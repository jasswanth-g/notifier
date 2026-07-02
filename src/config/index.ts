// Central configuration: merges config.json (connections/identity) with .env (app/SMTP).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

interface AppConfig {
  redis: { url: string; keyPrefix?: string };
  teams?: { webhookUrl?: string };
  incidentKey?: { padding?: number; envPrefixes?: Record<string, string> };
  indices?: {
    order?: { key: string; sortBy: string };
    dedup?: { key: string; field: string };
    filter?: { fields: string[] };
  };
}

export const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8')) as AppConfig;

export const paths = {
  root: ROOT,
  public: path.join(ROOT, 'public'),
};

export const env = {
  PORT: process.env.PORT || 3000,
  APP_URL: process.env.APP_URL || 'http://localhost:3000',
  // Teams webhook lives in config.json (falls back to env for compatibility)
  TEAMS_WEBHOOK_URL: config.teams?.webhookUrl || process.env.TEAMS_WEBHOOK_URL || '',
  SMTP: {
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM,
    to: process.env.NOTIFICATION_EMAIL,
  },
};

// Store & index configuration derived from config.json
export const storeConfig = {
  prefix: config.redis?.keyPrefix || 'pulse',
  keyPad: config.incidentKey?.padding || 6,
  envPrefixes: config.incidentKey?.envPrefixes || { production: 'PROD', testing: 'TEST', development: 'DEV' },
  order: config.indices?.order || { key: 'incidents:index', sortBy: 'lastOccurrence' },
  dedup: config.indices?.dedup || { key: 'active', field: 'fingerprint' },
  filterFields: config.indices?.filter?.fields || ['serviceName', 'environmentKey', 'severity', 'status'],
};

// Storage limits
export const limits = {
  EXCEPTION_MAX: 4000, // cap stored stack-trace length
  TXID_MAX: 25,        // cap retained transaction ids
  LOG_MAX: 500,        // cap notification log entries
  MESSAGE_MAX: 1000,   // cap incident message length
};
