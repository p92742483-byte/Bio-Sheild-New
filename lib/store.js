const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const DEFAULT_DB = {
  farmers: [],
  intrusions: [],
  dataRequests: [],
  files: {}
};

let pool = null;
let memoryCache = null;
let initPromise = null;

function usePostgres() {
  return Boolean(process.env.DATABASE_URL);
}

function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
    });
  }
  return pool;
}

async function initStore() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (usePostgres()) {
      const p = getPool();
      await p.query(`
        CREATE TABLE IF NOT EXISTS bioshield_state (
          id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
      const res = await p.query('SELECT payload FROM bioshield_state WHERE id = $1', ['main']);
      if (res.rows.length > 0 && res.rows[0].payload) {
        const parsed = res.rows[0].payload;
        memoryCache = {
          farmers: Array.isArray(parsed.farmers) ? parsed.farmers : [],
          intrusions: Array.isArray(parsed.intrusions) ? parsed.intrusions : [],
          dataRequests: Array.isArray(parsed.dataRequests) ? parsed.dataRequests : [],
          files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {}
        };
      } else {
        memoryCache = { ...DEFAULT_DB, files: {} };
        await p.query(
          'INSERT INTO bioshield_state (id, payload) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
          ['main', JSON.stringify(memoryCache)]
        );
      }
      console.log('Storage mode: PostgreSQL (persistent across restarts)');
    } else {
      ensureLocalDb();
      console.log('Storage mode: Local JSON (data/db.json)');
    }
  })().catch((err) => {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

function ensureLocalDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_DB, null, 2), 'utf8');
  }
}

async function readDb() {
  if (usePostgres()) {
    await initStore();
    const p = getPool();
    try {
      const res = await p.query('SELECT payload FROM bioshield_state WHERE id = $1', ['main']);
      if (res.rows.length > 0 && res.rows[0].payload) {
        const parsed = res.rows[0].payload;
        memoryCache = {
          farmers: Array.isArray(parsed.farmers) ? parsed.farmers : [],
          intrusions: Array.isArray(parsed.intrusions) ? parsed.intrusions : [],
          dataRequests: Array.isArray(parsed.dataRequests) ? parsed.dataRequests : [],
          files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {}
        };
        return memoryCache;
      }
    } catch (err) {
      console.error('Failed to read from PostgreSQL:', err.message);
    }
    return memoryCache || { ...DEFAULT_DB, files: {} };
  }
  ensureLocalDb();
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      farmers: Array.isArray(parsed.farmers) ? parsed.farmers : [],
      intrusions: Array.isArray(parsed.intrusions) ? parsed.intrusions : [],
      dataRequests: Array.isArray(parsed.dataRequests) ? parsed.dataRequests : [],
      files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {}
    };
  } catch {
    return { ...DEFAULT_DB, files: {} };
  }
}

async function writeDb(db) {
  if (usePostgres()) {
    memoryCache = db;
    const p = getPool();
    try {
      await p.query(
        `INSERT INTO bioshield_state (id, payload, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
        ['main', JSON.stringify(db)]
      );
    } catch (err) {
      console.error('Failed to persist state to PostgreSQL:', err.message);
    }
    return;
  }
  ensureLocalDb();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

module.exports = { initStore, readDb, writeDb };
