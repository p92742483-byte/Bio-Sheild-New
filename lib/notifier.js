const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');

function getMailTransporter(portOverride, secureOverride) {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const rawPass = process.env.SMTP_PASS;
  if (!host || !user || !rawPass) return null;

  const pass = String(rawPass).replace(/\s+/g, '');
  const port = portOverride || Number(process.env.SMTP_PORT || 587);
  const secure = secureOverride !== undefined
    ? secureOverride
    : (port === 465 || String(process.env.SMTP_SECURE || 'false') === 'true');

  return nodemailer.createTransport({
    host,
    port,
    secure,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: { user, pass }
  });
}

async function sendViaResend(farmer, subject, text, mediaFilePath) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  const payload = {
    from: process.env.RESEND_FROM || 'BioShield Farm Watch <onboarding@resend.dev>',
    to: [farmer.email],
    subject,
    text
  };

  if (mediaFilePath && fs.existsSync(mediaFilePath)) {
    payload.attachments = [{
      filename: path.basename(mediaFilePath),
      content: fs.readFileSync(mediaFilePath).toString('base64')
    }];
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    return { status: 'failed', detail: data.message || `Resend error ${res.status}` };
  }
  return { status: 'sent', detail: `Email delivered via Resend to ${farmer.email}` };
}

async function sendEmailAlert(farmer, intrusion, mediaFilePath) {
  const isHuman = intrusion.entityType === 'human';
  const subject = `[BioShield ALERT - ${isHuman ? 'HUMAN ENTRY' : 'ANIMAL ENTRY'}] ${farmer.farmName}`;
  const text = [
    `BioShield 24/7 Farm Alert`,
    `Farm: ${farmer.farmName} (Survey: ${farmer.surveyNumber})`,
    `Alert Type: ${isHuman ? 'HUMAN ENTRY (Security Siren)' : 'ANIMAL ENTRY (Animal Buzzer)'}`,
    `Detected: ${intrusion.label} (~${intrusion.weightKg} kg)`,
    `Zone: ${intrusion.zoneLabel}`,
    `Coordinates: ${intrusion.lat}, ${intrusion.lng}`,
    `Time: ${new Date(intrusion.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`
  ].join('\n');

  if (process.env.RESEND_API_KEY) {
    try {
      return await sendViaResend(farmer, subject, text, mediaFilePath);
    } catch (err) {
      return { status: 'failed', detail: err.message };
    }
  }

  const transporter = getMailTransporter();
  if (!transporter) {
    return { status: 'not_configured', detail: 'Set SMTP_HOST, SMTP_USER, SMTP_PASS (or RESEND_API_KEY) to enable email alerts.' };
  }

  const mailOptions = {
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: farmer.email,
    subject,
    text,
    attachments: []
  };

  if (mediaFilePath && fs.existsSync(mediaFilePath)) {
    mailOptions.attachments.push({
      filename: path.basename(mediaFilePath),
      path: mediaFilePath
    });
  }

  try {
    await transporter.sendMail(mailOptions);
    return { status: 'sent', detail: `Email delivered to ${farmer.email}` };
  } catch (err) {
    // Fallback to port 465 SSL if port 587 timed out or failed
    if (Number(process.env.SMTP_PORT || 587) !== 465) {
      try {
        const sslTransporter = getMailTransporter(465, true);
        await sslTransporter.sendMail(mailOptions);
        return { status: 'sent', detail: `Email delivered via SSL (465) to ${farmer.email}` };
      } catch (err2) {
        return { status: 'failed', detail: err2.message || err.message };
      }
    }
    return { status: 'failed', detail: err.message };
  }
}

async function sendMobileAlert(farmer, intrusion) {
  const toIndia = `+91${farmer.mobile}`;
  const isHuman = intrusion.entityType === 'human';
  const smsBody = `BioShield ${isHuman ? 'HUMAN' : 'ANIMAL'} ALERT at ${farmer.farmName}: ${intrusion.label} (~${intrusion.weightKg} kg) entered ${intrusion.zoneLabel}.`;

  // Option A: Twilio SMS + Automated Voice Call (rings the farmer's phone)
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const fromNum = process.env.TWILIO_FROM;

  if (sid && token && fromNum) {
    const authHeader = 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64');
    const results = [];

    try {
      const smsRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({ To: toIndia, From: fromNum, Body: smsBody })
      });
      results.push(smsRes.ok ? 'SMS sent' : `SMS error ${smsRes.status}`);
    } catch (err) {
      results.push(`SMS failed: ${err.message}`);
    }

    // Automated Voice Call so the farmer's registered mobile phone rings with an alert
    try {
      const twiml = isHuman
        ? `<Response><Say voice="alice">Urgent BioShield Security Alert. Human entry detected at ${farmer.farmName} in ${intrusion.zoneLabel}. Please check your live map immediately.</Say><Pause length="1"/><Say voice="alice">Repeating: Human entry detected at ${farmer.farmName}.</Say></Response>`
        : `<Response><Say voice="alice">BioShield Animal Alert. ${intrusion.label} weighing around ${intrusion.weightKg} kilograms entered ${farmer.farmName} at ${intrusion.zoneLabel}.</Say></Response>`;

      const callRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({ To: toIndia, From: fromNum, Twiml: twiml })
      });
      results.push(callRes.ok ? 'Voice call initiated' : `Call error ${callRes.status}`);
    } catch (err) {
      results.push(`Call failed: ${err.message}`);
    }

    return { status: 'sent', detail: `${toIndia}: ${results.join(', ')}` };
  }

  // Option B: Fast2SMS (India SMS gateway)
  const fast2smsKey = process.env.FAST2SMS_API_KEY;
  if (fast2smsKey) {
    try {
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2smsKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          route: 'q',
          message: smsBody,
          language: 'english',
          flash: 0,
          numbers: farmer.mobile
        })
      });
      const data = await res.json();
      if (data.return) {
        return { status: 'sent', detail: `Fast2SMS sent to ${toIndia}` };
      }
      return { status: 'failed', detail: data.message || 'Fast2SMS error' };
    } catch (err) {
      return { status: 'failed', detail: err.message };
    }
  }

  return {
    status: 'not_configured',
    detail: 'Set TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM (SMS + Phone Ring) or FAST2SMS_API_KEY to enable real mobile alerts.'
  };
}

async function sendNtfyPush(farmer, intrusion, mediaFilePath) {
  const topic = process.env.NTFY_TOPIC || `bioshield-${farmer.mobile}`;
  const isHuman = intrusion.entityType === 'human';
  const title = `${isHuman ? 'HUMAN' : 'ANIMAL'} ENTRY: ${intrusion.label}`;
  const message = `${farmer.farmName} | ${intrusion.zoneLabel} (~${intrusion.weightKg} kg) at ${new Date(intrusion.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

  try {
    const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: {
        Title: title,
        Priority: isHuman ? 'urgent' : 'high',
        Tags: isHuman ? 'rotating_light,warning' : 'paw_prints,loudspeaker'
      },
      body: message
    });
    if (!res.ok) {
      return { status: 'failed', detail: `ntfy HTTP ${res.status}` };
    }
    return { status: 'sent', detail: `Push sent to ntfy.sh/${topic}` };
  } catch (err) {
    return { status: 'failed', detail: err.message };
  }
}

async function dispatchNotifications(farmer, intrusion, mediaFilePath) {
  const [emailResult, mobileResult, pushResult] = await Promise.all([
    sendEmailAlert(farmer, intrusion, mediaFilePath),
    sendMobileAlert(farmer, intrusion),
    sendNtfyPush(farmer, intrusion, mediaFilePath)
  ]);
  return { email: emailResult, mobile: mobileResult, push: pushResult };
}

module.exports = { dispatchNotifications, sendEmailAlert, sendNtfyPush };
