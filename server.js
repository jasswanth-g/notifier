import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';

// Load environment configurations
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DATABASE_PATH || './incidents.json';
const SETTINGS_FILE = './settings.json';
const LOGS_DIR = './logs';
const LOG_FILE = path.join(LOGS_DIR, 'notifications.log');

// Ensure directories exist
if (!fs.existsSync(LOGS_DIR)) {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

// ----------------------------------------------------
// IN-MEMORY JSON DATABASE DRIVER
// ----------------------------------------------------
let incidents = [];

function loadDatabase() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const data = fs.readFileSync(DB_PATH, 'utf8');
      incidents = JSON.parse(data || '[]');
      console.log(`Database loaded successfully. ${incidents.length} incidents resolved from ${DB_PATH}`);
    } else {
      incidents = [];
      saveDatabase();
      console.log(`Initialized empty database file at ${DB_PATH}`);
    }
  } catch (error) {
    console.error('Error loading database file. Initializing in-memory backup:', error);
    incidents = [];
  }
}

function saveDatabase() {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(incidents, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing to database file:', error);
  }
}

// Fingerprint calculation
function calculateFingerprint(serviceName, environment, errorMessage) {
  const normService = (serviceName || 'unknown').trim().toLowerCase();
  const normEnv = (environment || 'unknown').trim().toLowerCase();
  const normMsg = (errorMessage || '').trim().toLowerCase();
  
  const content = `${normService}:${normEnv}:${normMsg}`;
  return crypto.createHash('sha256').update(content).digest('hex');
}

// ----------------------------------------------------
// ENVIRONMENT ALERTS SETTINGS DRIVER
// ----------------------------------------------------
let envSettings = {};

function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = fs.readFileSync(SETTINGS_FILE, 'utf8');
      envSettings = JSON.parse(data || '{}');
      console.log('Environment alert settings loaded successfully.');
    } else {
      // Default configurations
      envSettings = {
        production: {
          notificationsEnabled: true,
          customMessage: '[PROD ALERT] Attention: A critical error was detected in Production!'
        },
        testing: {
          notificationsEnabled: false,
          customMessage: '[TEST ALERT] Standard testing exception logged.'
        },
        development: {
          notificationsEnabled: false,
          customMessage: '[DEV ALERT] Local development stack trace logged.'
        }
      };
      saveSettings();
      console.log('Default environment settings created.');
    }
  } catch (error) {
    console.error('Error loading settings file:', error);
  }
}

function saveSettings() {
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(envSettings, null, 2), 'utf8');
  } catch (error) {
    console.error('Error saving settings file:', error);
  }
}

// Helper to normalize environment key
function getNormalizedEnvKey(envString) {
  const env = (envString || '').trim().toLowerCase();
  if (env.includes('prod')) return 'production';
  if (env.includes('test') || env.includes('stage')) return 'testing';
  return 'development'; // Default fallback
}

// ----------------------------------------------------
// NOTIFICATION ROUTER LOGIC
// ----------------------------------------------------
const SEVERITY_COLORS = {
  critical: 'D9383A',
  error: 'E25C3C',
  warning: 'F1A12C',
  info: '3B82F6',
};

const SEVERITY_EMOJIS = {
  critical: '🚨 CRITICAL',
  error: '❌ ERROR',
  warning: '⚠️ WARNING',
  info: 'ℹ️ INFO',
};

function logNotificationToFile(incident, channels, customMessage = '') {
  const logEntry = {
    timestamp: new Date().toISOString(),
    notifiedChannels: channels,
    customMessagePrefix: customMessage || null,
    incident: {
      id: incident.id,
      serviceName: incident.serviceName,
      environment: incident.environment,
      severity: incident.severity,
      errorMessage: incident.errorMessage,
      transactionId: incident.transactionId,
      firstOccurrence: incident.firstOccurrence,
    }
  };
  
  fs.appendFileSync(LOG_FILE, JSON.stringify(logEntry) + '\n', 'utf8');
  console.log(`[SIMULATOR LOGGED] Alert logged to ${LOG_FILE} for ${incident.serviceName} (${incident.severity})`);
}

// Teams integration
async function sendTeamsNotification(webhookUrl, incident, customPrefix = '') {
  const themeColor = SEVERITY_COLORS[incident.severity] || '6B7280';
  const emoji = SEVERITY_EMOJIS[incident.severity] || '🔔 ALERT';
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  
  // Format message with custom prefix
  const displayMsg = customPrefix 
    ? `${customPrefix}\n\n${incident.errorMessage}` 
    : incident.errorMessage;
  
  const cardData = {
    '@type': 'MessageCard',
    '@context': 'http://schema.org/extensions',
    'themeColor': themeColor,
    'summary': `Incident Alert: ${emoji} in ${incident.serviceName}`,
    'sections': [
      {
        'activityTitle': `[${emoji}] Centralized Incident Alert`,
        'activitySubtitle': `Service: **${incident.serviceName}** | Env: **${incident.environment.toUpperCase()}**`,
        'facts': [
          { 'name': 'Severity', 'value': incident.severity.toUpperCase() },
          { 'name': 'Message', 'value': displayMsg },
          { 'name': 'Transaction ID', 'value': incident.transactionId || 'N/A' },
          { 'name': 'First Detected', 'value': incident.firstOccurrence },
          { 'name': 'Dashboard Link', 'value': `[View Dashboard](${appUrl})` }
        ],
        'markdown': true
      }
    ]
  };
  
  if (incident.exception) {
    const exceptionText = incident.exception.length > 500 
      ? incident.exception.substring(0, 500) + '... (truncated)' 
      : incident.exception;
    
    cardData.sections.push({
      'title': 'Stack Trace / Exception Detail',
      'text': `\`\`\`\n${exceptionText}\n\`\`\`,`,
      'markdown': true
    });
  }
  
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cardData)
    });
    
    if (!response.ok) {
      throw new Error(`Teams Webhook responded with status ${response.status}`);
    }
    console.log(`[TEAMS SUCCESS] Sent card for incident ID ${incident.id}`);
    return true;
  } catch (error) {
    console.error('[TEAMS ERROR] Failed to send Teams notification:', error.message);
    return false;
  }
}

// Email integration
async function sendEmailNotification(incident, customPrefix = '') {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, NOTIFICATION_EMAIL } = process.env;
  if (!SMTP_HOST || !NOTIFICATION_EMAIL) return false;
  
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: parseInt(SMTP_PORT || '587'),
    secure: parseInt(SMTP_PORT) === 465,
    auth: SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined
  });
  
  const emoji = SEVERITY_EMOJIS[incident.severity] || '🔔 ALERT';
  const subject = `[${emoji}] ${incident.serviceName.toUpperCase()} - ${incident.environment.toUpperCase()} Incident`;
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  
  // Format message with custom prefix
  const displayMsg = customPrefix 
    ? `<div style="background: #f1f5f9; padding: 12px; border-left: 4px solid #3b82f6; border-radius: 4px; font-weight: bold; margin-bottom: 16px; color: #1e3a8a;">${customPrefix}</div><p>${incident.errorMessage}</p>`
    : `<p>${incident.errorMessage}</p>`;
  
  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border-top: 8px solid #${SEVERITY_COLORS[incident.severity] || '6b7280'}; border-radius: 4px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); padding: 24px;">
      <h2>${emoji} Incident Reported</h2>
      <p>Service: <strong>${incident.serviceName}</strong> | Environment: <strong>${incident.environment}</strong></p>
      <hr style="border: 0; border-top: 1px solid #eee;" />
      ${displayMsg}
      ${incident.transactionId ? `<p><strong>Transaction ID:</strong> ${incident.transactionId}</p>` : ''}
      <p><strong>Detected Time:</strong> ${incident.firstOccurrence}</p>
      ${incident.exception ? `<p><strong>Exception Stack Trace:</strong></p><pre style="background: #f9f9f9; padding: 12px; border-radius: 4px; overflow-x: auto; color: #ef4444;">${incident.exception}</pre>` : ''}
      <p style="margin-top: 24px; text-align: center;"><a href="${appUrl}" style="background: #2563eb; color: #fff; padding: 8px 16px; text-decoration: none; border-radius: 4px; font-weight: bold;">Go to Dashboard</a></p>
    </div>
  `;
  
  try {
    await transporter.sendMail({
      from: SMTP_FROM || '"Incident Service" <noreply@incidents.local>',
      to: NOTIFICATION_EMAIL,
      subject: subject,
      html: htmlContent
    });
    console.log(`[EMAIL SUCCESS] Sent alert to ${NOTIFICATION_EMAIL}`);
    return true;
  } catch (error) {
    console.error('[EMAIL ERROR] Failed to send email:', error.message);
    return false;
  }
}

async function sendNotification(incident) {
  if (incident.severity === 'info') {
    return { teams: false, email: false, simulated: false };
  }
  
  const envKey = getNormalizedEnvKey(incident.environment);
  const settings = envSettings[envKey] || { notificationsEnabled: false, customMessage: '' };
  
  // 1. Suppression Check: Skip notifications if manually disabled for this environment
  if (!settings.notificationsEnabled) {
    console.log(`[NOTIFIER] Notifications are disabled for environment '${envKey}'. Alert suppressed.`);
    // Log to simulated log with suppressed status
    logNotificationToFile(incident, { teams: false, email: false, simulated: 'suppressed' }, `[ALERT DISABLED FOR ${envKey.toUpperCase()}]`);
    return { teams: false, email: false, simulated: 'suppressed' };
  }
  
  const customPrefix = settings.customMessage || '';
  const notified = { teams: false, email: false, simulated: false };
  
  // 2. Dispatch with custom prefix message
  const teamsWebhookUrl = process.env.TEAMS_WEBHOOK_URL;
  if (teamsWebhookUrl) {
    notified.teams = await sendTeamsNotification(teamsWebhookUrl, incident, customPrefix);
  }
  
  notified.email = await sendEmailNotification(incident, customPrefix);
  
  logNotificationToFile(incident, notified, customPrefix);
  notified.simulated = true;
  
  return notified;
}

// ----------------------------------------------------
// MIDDLEWARE CONFIGURATION
// ----------------------------------------------------
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Load DB & Settings
loadDatabase();
loadSettings();

// ----------------------------------------------------
// REST API ENDPOINTS
// ----------------------------------------------------

/**
 * GET /api/settings
 * Query notification configurations for environments
 */
app.get('/api/settings', (req, res) => {
  return res.status(200).json(envSettings);
});

/**
 * POST /api/settings
 * Update notification configurations for environments
 */
app.post('/api/settings', (req, res) => {
  const { production, testing, development } = req.body;
  
  if (production) envSettings.production = { ...envSettings.production, ...production };
  if (testing) envSettings.testing = { ...envSettings.testing, ...testing };
  if (development) envSettings.development = { ...envSettings.development, ...development };
  
  saveSettings();
  console.log('Environment alert configurations updated:', envSettings);
  return res.status(200).json({ message: 'Settings saved successfully', settings: envSettings });
});

/**
 * POST /api/incidents
 * Main endpoint called by microservices to log incidents
 */
app.post('/api/incidents', async (req, res, next) => {
  try {
    const { serviceName, environment, severity, errorMessage, exception, transactionId, timestamp } = req.body;
    
    if (!serviceName || !environment || !severity || !errorMessage) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Missing required fields: serviceName, environment, severity, errorMessage'
      });
    }
    
    const validSeverities = ['info', 'warning', 'error', 'critical'];
    if (!validSeverities.includes(severity.toLowerCase())) {
      return res.status(400).json({
        error: 'Bad Request',
        message: `Invalid severity. Must be one of: ${validSeverities.join(', ')}`
      });
    }
    
    const fingerprint = calculateFingerprint(serviceName, environment, errorMessage);
    
    const activeIndex = incidents.findIndex(
      inc => inc.fingerprint === fingerprint && inc.status !== 'Resolved'
    );
    
    const timeStr = timestamp || new Date().toISOString();
    
    if (activeIndex !== -1) {
      const current = incidents[activeIndex];
      current.occurrenceCount += 1;
      current.lastOccurrence = timeStr;
      
      if (exception && (!current.exception || !current.exception.includes(exception))) {
        current.exception = current.exception 
          ? `${current.exception}\n--- New Occurrence Exception ---\n${exception}`
          : exception;
      }
      
      if (transactionId && (!current.transactionId || !current.transactionId.includes(transactionId))) {
        current.transactionId = current.transactionId
          ? `${current.transactionId}, ${transactionId}`
          : transactionId;
      }
      
      saveDatabase();
      console.log(`[DEDUPLICATED] Incident ID ${current.id} grouped. Total count: ${current.occurrenceCount}`);
      
      return res.status(200).json({
        message: 'Incident reported and deduplicated.',
        deduplicated: true,
        incident: current
      });
    } else {
      const newId = incidents.length > 0 ? Math.max(...incidents.map(i => i.id)) + 1 : 1;
      
      const newIncident = {
        id: newId,
        fingerprint,
        serviceName,
        environment,
        severity: severity.toLowerCase(),
        errorMessage,
        exception: exception || null,
        transactionId: transactionId || null,
        status: 'Open',
        occurrenceCount: 1,
        firstOccurrence: timeStr,
        lastOccurrence: timeStr,
        notes: null
      };
      
      incidents.push(newIncident);
      saveDatabase();
      console.log(`[NEW INCIDENT] Incident ID ${newIncident.id} created.`);
      
      sendNotification(newIncident)
        .then(res => console.log(`[NOTIFICATIONS] Dispatch complete for ID ${newIncident.id}:`, res))
        .catch(err => console.error(`[NOTIFICATIONS ERROR] Dispatch failed for ID ${newIncident.id}:`, err));
      
      return res.status(201).json({
        message: 'Incident reported and created.',
        deduplicated: false,
        incident: newIncident
      });
    }
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/incidents
 * Query, search, and paginated incident feed
 */
app.get('/api/incidents', (req, res) => {
  const { serviceName, environment, severity, status, searchText, limit = 50, offset = 0 } = req.query;
  
  let filtered = [...incidents];
  
  if (serviceName) {
    filtered = filtered.filter(i => i.serviceName === serviceName);
  }
  
  if (environment) {
    // Exact match or fuzzy match
    const filterKey = getNormalizedEnvKey(environment);
    filtered = filtered.filter(i => getNormalizedEnvKey(i.environment) === filterKey);
  }
  
  if (severity) {
    filtered = filtered.filter(i => i.severity === severity);
  }
  if (status) {
    filtered = filtered.filter(i => i.status === status);
  }
  
  if (searchText) {
    const search = searchText.toLowerCase();
    filtered = filtered.filter(i => 
      (i.errorMessage && i.errorMessage.toLowerCase().includes(search)) ||
      (i.exception && i.exception.toLowerCase().includes(search)) ||
      (i.notes && i.notes.toLowerCase().includes(search)) ||
      (i.transactionId && i.transactionId.toLowerCase().includes(search))
    );
  }
  
  const total = filtered.length;
  
  const severityRank = { critical: 1, error: 2, warning: 3, info: 4 };
  filtered.sort((a, b) => {
    const rankA = severityRank[a.severity] || 5;
    const rankB = severityRank[b.severity] || 5;
    if (rankA !== rankB) return rankA - rankB;
    return new Date(b.lastOccurrence) - new Date(a.lastOccurrence);
  });
  
  const paginated = filtered.slice(parseInt(offset), parseInt(offset) + parseInt(limit));
  
  return res.status(200).json({
    total,
    limit: parseInt(limit),
    offset: parseInt(offset),
    items: paginated
  });
});

/**
 * GET /api/incidents/metadata
 * Get unique service and environment values
 */
app.get('/api/incidents/metadata', (req, res) => {
  const services = [...new Set(incidents.map(i => i.serviceName))].sort();
  const environments = [...new Set(incidents.map(i => getNormalizedEnvKey(i.environment)))].sort();
  
  return res.status(200).json({ services, environments });
});

/**
 * GET /api/incidents/stats
 * Dashboard aggregated analytics details
 */
app.get('/api/incidents/stats', (req, res) => {
  const severity = { critical: 0, error: 0, warning: 0, info: 0 };
  const status = { Open: 0, Acknowledged: 0, Resolved: 0 };
  const servicesMap = {};
  
  incidents.forEach(i => {
    if (severity[i.severity] !== undefined) severity[i.severity]++;
    if (status[i.status] !== undefined) status[i.status]++;
    
    if (!servicesMap[i.serviceName]) {
      servicesMap[i.serviceName] = { count: 0, occurrences: 0 };
    }
    servicesMap[i.serviceName].count++;
    servicesMap[i.serviceName].occurrences += i.occurrenceCount;
  });
  
  const topServices = Object.keys(servicesMap)
    .map(name => ({
      service: name,
      incidentCount: servicesMap[name].count,
      totalOccurrences: servicesMap[name].occurrences
    }))
    .sort((a, b) => b.incidentCount - a.incidentCount)
    .slice(0, 5);
    
  const daysAgoLimit = new Date();
  daysAgoLimit.setDate(daysAgoLimit.getDate() - 30);
  
  const timeMap = {};
  incidents.forEach(i => {
    const itemDate = new Date(i.lastOccurrence);
    if (itemDate >= daysAgoLimit) {
      const dateStr = i.lastOccurrence.substring(0, 10);
      if (!timeMap[dateStr]) {
        timeMap[dateStr] = { count: 0, totalOccurrences: 0 };
      }
      timeMap[dateStr].count++;
      timeMap[dateStr].totalOccurrences += i.occurrenceCount;
    }
  });
  
  const incidentsOverTime = Object.keys(timeMap)
    .map(date => ({
      date,
      count: timeMap[date].count,
      totalOccurrences: timeMap[date].totalOccurrences
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
    
  return res.status(200).json({
    severity,
    status,
    topServices,
    incidentsOverTime
  });
});

/**
 * GET /api/notifications/log
 * Fetch tail of simulation log file
 */
app.get('/api/notifications/log', (req, res) => {
  try {
    if (!fs.existsSync(LOG_FILE)) {
      return res.status(200).json({ logs: [] });
    }
    const data = fs.readFileSync(LOG_FILE, 'utf8');
    const logs = data
      .trim()
      .split('\n')
      .filter(line => line.trim().length > 0)
      .map(line => JSON.parse(line))
      .reverse();
      
    return res.status(200).json({ logs: logs.slice(0, 100) });
  } catch (error) {
    return res.status(500).json({ error: 'Server Error', message: error.message });
  }
});

/**
 * GET /api/incidents/:id
 */
app.get('/api/incidents/:id', (req, res) => {
  const incident = incidents.find(i => i.id === parseInt(req.params.id));
  if (!incident) {
    return res.status(404).json({ error: 'Not Found', message: 'Incident not found' });
  }
  return res.status(200).json(incident);
});

/**
 * PATCH /api/incidents/:id
 */
app.patch('/api/incidents/:id', (req, res) => {
  const { status, notes } = req.body;
  
  if (!status) {
    return res.status(400).json({ error: 'Bad Request', message: 'Missing required field: status' });
  }
  
  const validStatuses = ['Open', 'Acknowledged', 'Resolved'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Bad Request', message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
  }
  
  const idx = incidents.findIndex(i => i.id === parseInt(req.params.id));
  if (idx === -1) {
    return res.status(404).json({ error: 'Not Found', message: 'Incident not found' });
  }
  
  incidents[idx].status = status;
  if (notes !== undefined) {
    incidents[idx].notes = notes;
  }
  
  saveDatabase();
  console.log(`[STATUS UPDATE] Incident ID ${req.params.id} updated to ${status}.`);
  
  return res.status(200).json({
    message: 'Incident updated successfully.',
    incident: incidents[idx]
  });
});

app.use((err, req, res, next) => {
  console.error('[SERVER ERROR]', err);
  res.status(500).json({ error: 'Internal Server Error', message: err.message });
});

app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`Pulse Incident Notification Service (SIMPLIFIED)`);
  console.log(`Database File : ${DB_PATH}`);
  console.log(`Settings File : ${SETTINGS_FILE}`);
  console.log(`Running on    : http://localhost:${PORT}`);
  console.log(`====================================================`);
});
