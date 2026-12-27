const express = require('express');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Load local .env file if present (does not overwrite existing environment variables)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const { initStore, readDb, writeDb } = require('./lib/store');
const {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  verifyAdminPin
} = require('./lib/security');
const { checkSatelliteCoverage, getCentroid } = require('./lib/forestCheck');
const { isPointInPolygon } = require('./lib/geofence');
const { dispatchNotifications, sendEmailAlert, sendNtfyPush } = require('./lib/notifier');

const app = express();
const PORT = process.env.PORT || 3000;

const UPLOADS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'bioshield-uploads')
  : path.join(__dirname, 'uploads');
const PAPERS_DIR = path.join(UPLOADS_DIR, 'papers');
const MEDIA_DIR = path.join(UPLOADS_DIR, 'media');

for (const dir of [UPLOADS_DIR, PAPERS_DIR, MEDIA_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Ensure storage is initialized on every serverless cold start
app.use(async (_req, _res, next) => {
  try {
    await initStore();
    next();
  } catch (err) {
    next(err);
  }
});

// Static public assets
app.use(express.static(path.join(__dirname, 'public')));

// Multer storage for land papers
const paperStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PAPERS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `paper_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});

const uploadPaper = multer({
  storage: paperStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(ext)) {
      return cb(new Error('Only PDF, JPG, PNG, or WEBP land documents are allowed.'));
    }
    cb(null, true);
  }
});

// Multer storage for intrusion photo/video capture
const mediaStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, `intrusion_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});

const uploadMedia = multer({
  storage: mediaStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.webm'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(ext)) {
      return cb(new Error('Only JPG, PNG, WEBP, MP4, or WEBM media files are allowed.'));
    }
    cb(null, true);
  }
});

// Auth middlewares
async function requireFarmer(req, res, next) {
  const token = req.cookies.bs_farmer;
  const session = verifySessionToken(token);
  if (!session || session.role !== 'farmer') {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  const db = await readDb();
  const farmer = db.farmers.find((f) => f.id === session.farmerId);
  if (!farmer) {
    return res.status(401).json({ error: 'Account not found.' });
  }
  req.farmer = farmer;
  next();
}

function requireAdmin(req, res, next) {
  const token = req.cookies.bs_admin;
  const session = verifySessionToken(token);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({ error: 'Admin PIN verification required.' });
  }
  next();
}

// Helper: sanitize farmer object for client
function sanitizeFarmer(f) {
  return {
    id: f.id,
    name: f.name,
    email: f.email,
    mobile: f.mobile,
    farmName: f.farmName,
    cropType: f.cropType,
    surveyNumber: f.surveyNumber,
    polygon: f.polygon,
    areaAcres: f.areaAcres,
    coverageWarning: f.coverageWarning,
    landPaperOriginalName: f.landPaperOriginalName,
    hasLandPaper: Boolean(f.landPaperPath),
    sensorKey: f.sensorKey || null,
    status: f.status,
    adminNote: f.adminNote || '',
    createdAt: f.createdAt,
    approvedAt: f.approvedAt || null
  };
}

// Active SSE clients keyed by farmerId for 24/7 live buzzer push
const sseClients = new Map();

function pushSseEvent(farmerId, eventName, payload) {
  const clients = sseClients.get(farmerId);
  if (!clients) return;
  const msg = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(msg);
  }
}

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    storage: process.env.DATABASE_URL ? 'postgres' : 'local-json'
  });
});

// Test email and ntfy mobile push delivery directly from dashboard
app.post('/api/test-email', requireFarmer, async (req, res) => {
  const testIntrusion = {
    entityType: 'animal',
    label: 'Test Alert',
    weightKg: 50,
    zoneLabel: 'Test Check',
    lat: 0,
    lng: 0,
    createdAt: new Date().toISOString()
  };
  const [emailRes, pushRes] = await Promise.all([
    sendEmailAlert(req.farmer, testIntrusion, null),
    sendNtfyPush(req.farmer, testIntrusion, null)
  ]);
  res.json({
    status: emailRes.status,
    detail: emailRes.detail,
    pushStatus: pushRes.status,
    pushDetail: pushRes.detail
  });
});

// Check satellite coverage for a polygon
app.post('/api/coverage-check', (req, res) => {
  const { coordinates } = req.body || {};
  const result = checkSatelliteCoverage(coordinates);
  res.json(result);
});

// Farmer Registration (Step-by-step wizard submits all validated steps)
app.post('/api/register', uploadPaper.single('landPaper'), async (req, res) => {
  try {
    const {
      name,
      email,
      mobile,
      password,
      farmName,
      cropType,
      surveyNumber,
      polygonJson,
      areaAcres
    } = req.body;

    if (!name || !email || !mobile || !password || !farmName || !surveyNumber || !polygonJson) {
      return res.status(400).json({ error: 'All required fields and farm boundary must be provided.' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Land ownership paper (RTC/Patta/7-12/Survey doc) is required.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanMobile = String(mobile).replace(/\s+/g, '').trim();

    if (!/^\d{10}$/.test(cleanMobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    let polygon;
    try {
      polygon = JSON.parse(polygonJson);
      if (!Array.isArray(polygon) || polygon.length < 3) {
        return res.status(400).json({ error: 'Please draw a valid farm area on the satellite map.' });
      }
    } catch {
      return res.status(400).json({ error: 'Invalid map boundary format.' });
    }

    const db = await readDb();
    const exists = db.farmers.find(
      (f) => f.email === cleanEmail || f.mobile === cleanMobile
    );
    if (exists) {
      return res.status(409).json({ error: 'An account with this email or mobile number already exists.' });
    }

    if (process.env.DATABASE_URL && req.file) {
      const buf = fs.readFileSync(req.file.path);
      db.files[req.file.filename] = {
        mimeType: req.file.mimetype || 'application/octet-stream',
        base64: buf.toString('base64')
      };
    }

    const coverageWarning = checkSatelliteCoverage(polygon);
    const farmer = {
      id: `frm_${crypto.randomBytes(6).toString('hex')}`,
      name: String(name).trim(),
      email: cleanEmail,
      mobile: cleanMobile,
      passwordHash: hashPassword(String(password)),
      farmName: String(farmName).trim(),
      cropType: String(cropType || 'Mixed Farm / Plantation').trim(),
      surveyNumber: String(surveyNumber).trim(),
      polygon,
      areaAcres: Number(areaAcres) || 0,
      coverageWarning,
      landPaperPath: req.file.filename,
      landPaperOriginalName: req.file.originalname,
      sensorKey: `bsk_${crypto.randomBytes(12).toString('hex')}`,
      status: 'pending',
      adminNote: '',
      createdAt: new Date().toISOString(),
      approvedAt: null
    };

    db.farmers.push(farmer);
    await writeDb(db);

    const token = createSessionToken({ role: 'farmer', farmerId: farmer.id });
    res.cookie('bs_farmer', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000
    });

    res.status(201).json({
      message: 'Registration submitted! Your land papers and map boundary are queued for Admin verification.',
      farmer: sanitizeFarmer(farmer)
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Registration failed.' });
  }
});

// Farmer Login (Requires Email + Registered Mobile + Password for strict security)
app.post('/api/login', async (req, res) => {
  const { email, mobile, password } = req.body || {};
  if (!email || !mobile || !password) {
    return res.status(400).json({ error: 'Email, registered mobile number, and password are all required.' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanMobile = String(mobile).replace(/\s+/g, '').trim();

  const db = await readDb();
  const farmer = db.farmers.find(
    (f) => f.email === cleanEmail && f.mobile === cleanMobile
  );

  if (!farmer || !verifyPassword(String(password), farmer.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email, mobile number, or password.' });
  }

  const token = createSessionToken({ role: 'farmer', farmerId: farmer.id });
  res.cookie('bs_farmer', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  });

  res.json({
    message: 'Login successful.',
    farmer: sanitizeFarmer(farmer)
  });
});

app.post('/api/logout', (_req, res) => {
  res.clearCookie('bs_farmer');
  res.json({ message: 'Logged out successfully.' });
});

// Current authenticated farmer profile + intrusions + insights
app.get('/api/farmer/me', requireFarmer, async (req, res) => {
  const db = await readDb();
  if (!req.farmer.sensorKey) {
    const idx = db.farmers.findIndex((f) => f.id === req.farmer.id);
    if (idx !== -1) {
      db.farmers[idx].sensorKey = `bsk_${crypto.randomBytes(12).toString('hex')}`;
      await writeDb(db);
      req.farmer.sensorKey = db.farmers[idx].sensorKey;
    }
  }
  const farmerIntrusions = db.intrusions
    .filter((i) => i.farmerId === req.farmer.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json({
    farmer: sanitizeFarmer(req.farmer),
    intrusions: farmerIntrusions,
    insights: computeInsights(farmerIntrusions)
  });
});

// 24/7 Server-Sent Events stream for instant browser/phone buzzer push
app.get('/api/events', requireFarmer, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const farmerId = req.farmer.id;
  if (!sseClients.has(farmerId)) sseClients.set(farmerId, new Set());
  sseClients.get(farmerId).add(res);

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = sseClients.get(farmerId);
    if (set) {
      set.delete(res);
      if (set.size === 0) sseClients.delete(farmerId);
    }
  });
});

// Farmer can edit their own approved farm name / crop or request boundary update
// Only the owner (authenticated farmer) or admin can edit.
app.put('/api/farmer/farm', requireFarmer, async (req, res) => {
  const { farmName, cropType, polygon } = req.body || {};
  const db = await readDb();
  const idx = db.farmers.findIndex((f) => f.id === req.farmer.id);
  if (idx === -1) return res.status(404).json({ error: 'Farmer not found.' });

  if (db.farmers[idx].status !== 'approved') {
    return res.status(403).json({
      error: 'Land details can only be edited after Admin approves your land papers.'
    });
  }

  if (farmName) db.farmers[idx].farmName = String(farmName).trim();
  if (cropType) db.farmers[idx].cropType = String(cropType).trim();
  if (Array.isArray(polygon) && polygon.length >= 3) {
    db.farmers[idx].polygon = polygon;
    db.farmers[idx].coverageWarning = checkSatelliteCoverage(polygon);
  }

  await writeDb(db);
  res.json({
    message: 'Farm details updated successfully.',
    farmer: sanitizeFarmer(db.farmers[idx])
  });
});

// Securely serve farmer's own land paper (only owner or admin)
app.get('/api/papers/:farmerId', async (req, res) => {
  const farmerSession = verifySessionToken(req.cookies.bs_farmer);
  const adminSession = verifySessionToken(req.cookies.bs_admin);
  const isOwner = farmerSession && farmerSession.role === 'farmer' && farmerSession.farmerId === req.params.farmerId;
  const isAdmin = adminSession && adminSession.role === 'admin';

  if (!isOwner && !isAdmin) {
    return res.status(403).json({ error: 'Access denied. Private land document.' });
  }

  const db = await readDb();
  const farmer = db.farmers.find((f) => f.id === req.params.farmerId);
  if (!farmer || !farmer.landPaperPath) {
    return res.status(404).json({ error: 'Document not found.' });
  }

  const filename = path.basename(farmer.landPaperPath);
  const fullPath = path.join(PAPERS_DIR, filename);
  if (fs.existsSync(fullPath)) {
    return res.sendFile(fullPath);
  }
  if (db.files && db.files[filename]) {
    const fileRec = db.files[filename];
    res.setHeader('Content-Type', fileRec.mimeType || 'application/octet-stream');
    return res.send(Buffer.from(fileRec.base64, 'base64'));
  }
  return res.status(404).json({ error: 'File missing on server.' });
});

// Securely serve intrusion media (only owner or admin)
app.get('/api/media/:farmerId/:filename', async (req, res) => {
  const farmerSession = verifySessionToken(req.cookies.bs_farmer);
  const adminSession = verifySessionToken(req.cookies.bs_admin);
  const isOwner = farmerSession && farmerSession.role === 'farmer' && farmerSession.farmerId === req.params.farmerId;
  const isAdmin = adminSession && adminSession.role === 'admin';

  if (!isOwner && !isAdmin) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const filename = path.basename(req.params.filename);
  const fullPath = path.join(MEDIA_DIR, filename);
  if (fs.existsSync(fullPath)) {
    return res.sendFile(fullPath);
  }
  const db = await readDb();
  if (db.files && db.files[filename]) {
    const fileRec = db.files[filename];
    res.setHeader('Content-Type', fileRec.mimeType || 'image/jpeg');
    return res.send(Buffer.from(fileRec.base64, 'base64'));
  }
  return res.status(404).json({ error: 'Media not found.' });
});

// Shared helper to record an intrusion, push 24/7 SSE buzzer, and dispatch Email/Mobile alerts
async function recordAndAlert(farmer, { entityType, label, weightKg, lat, lng, zoneLabel, mediaFilename, mediaType }) {
  const cleanType = entityType === 'human' ? 'human' : 'animal';
  const centroid = getCentroid(farmer.polygon) || { lat: 12.42, lng: 75.74 };
  const targetLat = lat !== undefined && lat !== null && lat !== '' ? Number(lat) : centroid.lat;
  const targetLng = lng !== undefined && lng !== null && lng !== '' ? Number(lng) : centroid.lng;

  const intrusion = {
    id: `int_${crypto.randomBytes(6).toString('hex')}`,
    farmerId: farmer.id,
    entityType: cleanType,
    label: String(label || (cleanType === 'human' ? 'Unidentified Person' : 'Wild Animal')).trim(),
    weightKg: Number(weightKg) || (cleanType === 'human' ? 68 : 120),
    lat: targetLat,
    lng: targetLng,
    zoneLabel: String(zoneLabel || 'Boundary Perimeter').trim(),
    mediaPath: mediaFilename ? `/api/media/${farmer.id}/${mediaFilename}` : null,
    mediaType,
    notificationSentTo: `${farmer.email} & +91-${farmer.mobile}`,
    deliveryStatus: null,
    acknowledged: false,
    createdAt: new Date().toISOString()
  };

  const mediaFilePath = mediaFilename ? path.join(MEDIA_DIR, path.basename(mediaFilename)) : null;
  const deliveryStatus = await dispatchNotifications(farmer, intrusion, mediaFilePath);
  intrusion.deliveryStatus = deliveryStatus;

  const db = await readDb();
  if (process.env.DATABASE_URL && mediaFilename && mediaFilePath && fs.existsSync(mediaFilePath)) {
    const ext = path.extname(mediaFilename).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webm' ? 'video/webm' : ext === '.mp4' ? 'video/mp4' : 'image/jpeg';
    db.files[path.basename(mediaFilename)] = {
      mimeType: mime,
      base64: fs.readFileSync(mediaFilePath).toString('base64')
    };
  }
  db.intrusions.push(intrusion);
  await writeDb(db);

  // Push live buzzer event to any open farmer dashboard/phone browser
  pushSseEvent(farmer.id, 'intrusion', intrusion);

  return intrusion;
}

// Record an intrusion from authenticated dashboard (live camera motion or manual sensor test)
app.post('/api/intrusions', requireFarmer, uploadMedia.single('media'), async (req, res) => {
  if (req.farmer.status !== 'approved') {
    return res.status(403).json({
      error: 'Alerts and buzzer monitoring activate only after Admin approves your land papers.'
    });
  }

  const { entityType, label, weightKg, lat, lng, zoneLabel, snapshotDataUrl } = req.body;
  let mediaFilename = null;
  let mediaType = null;

  if (req.file) {
    mediaFilename = req.file.filename;
    const ext = path.extname(req.file.filename).toLowerCase();
    mediaType = ['.mp4', '.webm'].includes(ext) ? 'video' : 'image';
  } else if (snapshotDataUrl && String(snapshotDataUrl).startsWith('data:image/')) {
    const match = String(snapshotDataUrl).match(/^data:image\/(png|jpeg|webp);base64,(.+)$/);
    if (match) {
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      mediaFilename = `snap_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(MEDIA_DIR, mediaFilename), Buffer.from(match[2], 'base64'));
      mediaType = 'image';
    }
  }

  const intrusion = await recordAndAlert(req.farmer, {
    entityType,
    label,
    weightKg,
    lat,
    lng,
    zoneLabel,
    mediaFilename,
    mediaType
  });

  res.status(201).json({
    message: `${intrusion.entityType === 'human' ? 'Human' : 'Animal'} intrusion recorded and alert dispatched.`,
    intrusion
  });
});

// 24/7 External Field Camera / IoT Sensor / GPS Geofence Endpoint
// Checks if (lat, lng) is INSIDE the farmer's marked satellite polygon before alerting!
app.post('/api/sensor/detect', uploadMedia.single('media'), async (req, res) => {
  const sensorKey = req.headers['x-sensor-key'] || req.body.sensorKey;
  if (!sensorKey) {
    return res.status(401).json({ error: 'Missing x-sensor-key header.' });
  }

  const db = await readDb();
  const farmer = db.farmers.find((f) => f.sensorKey === sensorKey);
  if (!farmer) {
    return res.status(403).json({ error: 'Invalid sensor key.' });
  }
  if (farmer.status !== 'approved') {
    return res.status(403).json({ error: 'Farm is not approved yet.' });
  }

  const { entityType, label, weightKg, lat, lng, zoneLabel } = req.body;
  if (lat !== undefined && lng !== undefined && lat !== '' && lng !== '') {
    const inside = isPointInPolygon(Number(lat), Number(lng), farmer.polygon);
    if (!inside) {
      return res.json({
        insideBoundary: false,
        alerted: false,
        message: 'Coordinate is outside your marked farm boundary. No alert triggered.'
      });
    }
  }

  let mediaFilename = null;
  let mediaType = null;
  if (req.file) {
    mediaFilename = req.file.filename;
    const ext = path.extname(req.file.filename).toLowerCase();
    mediaType = ['.mp4', '.webm'].includes(ext) ? 'video' : 'image';
  }

  const intrusion = await recordAndAlert(farmer, {
    entityType,
    label,
    weightKg,
    lat,
    lng,
    zoneLabel: zoneLabel || 'Field Sensor Boundary',
    mediaFilename,
    mediaType
  });

  res.status(201).json({
    insideBoundary: true,
    alerted: true,
    intrusion
  });
});

app.post('/api/intrusions/:id/acknowledge', requireFarmer, async (req, res) => {
  const db = await readDb();
  const item = db.intrusions.find((i) => i.id === req.params.id && i.farmerId === req.farmer.id);
  if (!item) return res.status(404).json({ error: 'Record not found.' });
  item.acknowledged = true;
  await writeDb(db);
  res.json({ message: 'Alert acknowledged.', intrusion: item });
});

// Delete a single recorded motion picture / intrusion log
app.delete('/api/intrusions/:id', requireFarmer, async (req, res) => {
  const db = await readDb();
  const idx = db.intrusions.findIndex((i) => i.id === req.params.id && i.farmerId === req.farmer.id);
  if (idx === -1) return res.status(404).json({ error: 'Record not found.' });

  const [removed] = db.intrusions.splice(idx, 1);
  if (removed.mediaPath) {
    const mname = path.basename(removed.mediaPath);
    const mp = path.join(MEDIA_DIR, mname);
    if (fs.existsSync(mp)) fs.unlinkSync(mp);
    if (db.files && db.files[mname]) delete db.files[mname];
  }
  await writeDb(db);
  res.json({ message: 'Recorded entry deleted.' });
});

// Delete all recorded motion pictures / intrusion logs for the logged-in farmer
app.delete('/api/intrusions', requireFarmer, async (req, res) => {
  const db = await readDb();
  const kept = [];
  for (const item of db.intrusions) {
    if (item.farmerId === req.farmer.id) {
      if (item.mediaPath) {
        const mname = path.basename(item.mediaPath);
        const mp = path.join(MEDIA_DIR, mname);
        if (fs.existsSync(mp)) fs.unlinkSync(mp);
        if (db.files && db.files[mname]) delete db.files[mname];
      }
    } else {
      kept.push(item);
    }
  }
  db.intrusions = kept;
  await writeDb(db);
  res.json({ message: 'All recorded entries cleared.' });
});

function computeInsights(intrusions) {
  const total = intrusions.length;
  const animalCount = intrusions.filter((i) => i.entityType === 'animal').length;
  const humanCount = intrusions.filter((i) => i.entityType === 'human').length;

  const zoneMap = {};
  for (const item of intrusions) {
    const z = item.zoneLabel || 'Boundary Perimeter';
    if (!zoneMap[z]) {
      zoneMap[z] = { zone: z, count: 0, animalCount: 0, humanCount: 0, lat: item.lat, lng: item.lng };
    }
    zoneMap[z].count += 1;
    if (item.entityType === 'animal') zoneMap[z].animalCount += 1;
    else zoneMap[z].humanCount += 1;
  }

  const alertZones = Object.values(zoneMap)
    .sort((a, b) => b.count - a.count)
    .map((z) => ({
      ...z,
      riskLevel: z.count >= 3 ? 'High Alert Zone' : z.count === 2 ? 'Watch Zone' : 'Low Activity'
    }));

  return { total, animalCount, humanCount, alertZones };
}

// --- ADMIN ROUTES (PIN Protected) ---
app.post('/api/admin/login', (req, res) => {
  const { pin } = req.body || {};
  if (!verifyAdminPin(pin)) {
    return res.status(401).json({ error: 'Incorrect Admin PIN.' });
  }
  const token = createSessionToken({ role: 'admin' });
  res.cookie('bs_admin', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 12 * 60 * 60 * 1000
  });
  res.json({ message: 'Admin authenticated.' });
});

app.post('/api/admin/logout', (_req, res) => {
  res.clearCookie('bs_admin');
  res.json({ message: 'Admin logged out.' });
});

app.get('/api/admin/farmers', requireAdmin, async (_req, res) => {
  const db = await readDb();
  const list = db.farmers
    .map(sanitizeFarmer)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ farmers: list });
});

app.post('/api/admin/farmers/:id/decision', requireAdmin, async (req, res) => {
  const { decision, adminNote } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Decision must be approved or rejected.' });
  }
  const db = await readDb();
  const farmer = db.farmers.find((f) => f.id === req.params.id);
  if (!farmer) return res.status(404).json({ error: 'Farmer registration not found.' });

  farmer.status = decision;
  farmer.adminNote = String(adminNote || '').trim();
  farmer.approvedAt = decision === 'approved' ? new Date().toISOString() : null;
  await writeDb(db);

  res.json({
    message: `Farmer registration ${decision}.`,
    farmer: sanitizeFarmer(farmer)
  });
});

// Data Deletion / Export Request (Privacy compliance)
app.post('/api/data-request', async (req, res) => {
  const { email, mobile, requestType, reason } = req.body || {};
  if (!email || !mobile || !['export', 'delete'].includes(requestType)) {
    return res.status(400).json({ error: 'Valid email, mobile number, and request type are required.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanMobile = String(mobile).replace(/\s+/g, '').trim();
  const db = await readDb();

  const farmer = db.farmers.find((f) => f.email === cleanEmail && f.mobile === cleanMobile);
  if (!farmer) {
    return res.status(404).json({ error: 'No matching account found for that email and mobile number.' });
  }

  if (requestType === 'export') {
    const intrusions = db.intrusions.filter((i) => i.farmerId === farmer.id);
    return res.json({
      message: 'Your data export is ready.',
      exportData: {
        account: sanitizeFarmer(farmer),
        intrusionRecords: intrusions
      }
    });
  }

  // Delete request: immediately remove farmer, intrusions, and uploaded land paper
  if (farmer.landPaperPath) {
    const fname = path.basename(farmer.landPaperPath);
    const p = path.join(PAPERS_DIR, fname);
    if (fs.existsSync(p)) fs.unlinkSync(p);
    if (db.files && db.files[fname]) delete db.files[fname];
  }
  for (const intr of db.intrusions) {
    if (intr.farmerId === farmer.id && intr.mediaPath) {
      const mname = path.basename(intr.mediaPath);
      const mp = path.join(MEDIA_DIR, mname);
      if (fs.existsSync(mp)) fs.unlinkSync(mp);
      if (db.files && db.files[mname]) delete db.files[mname];
    }
  }
  db.intrusions = db.intrusions.filter((i) => i.farmerId !== farmer.id);
  db.farmers = db.farmers.filter((f) => f.id !== farmer.id);
  db.dataRequests.push({
    id: `req_${crypto.randomBytes(4).toString('hex')}`,
    email: cleanEmail,
    requestType: 'delete',
    reason: String(reason || '').trim(),
    status: 'completed',
    createdAt: new Date().toISOString()
  });
  await writeDb(db);
  res.clearCookie('bs_farmer');

  res.json({
    message: 'Your account, land documents, and all intrusion records have been permanently deleted.'
  });
});

// Clean page routes
const PAGE_ROUTES = {
  '/': 'index.html',
  '/register': 'register.html',
  '/login': 'login.html',
  '/dashboard': 'dashboard.html',
  '/camera': 'camera.html',
  '/admin': 'admin.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/refund': 'refund.html',
  '/data-request': 'data-request.html'
};

for (const [route, file] of Object.entries(PAGE_ROUTES)) {
  app.get(route, (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', file));
  });
}

// Unknown /api/* routes return JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// JSON error handler for Multer / API errors
app.use((err, req, res, next) => {
  if (req.path.startsWith('/api')) {
    return res.status(err.status || 400).json({ error: err.message || 'Request failed.' });
  }
  next(err);
});

// Custom 404 page
app.use((_req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
});

if (require.main === module) {
  initStore()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`BioShield Farm Watch running at http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize storage:', err);
      process.exit(1);
    });
}

module.exports = app;
