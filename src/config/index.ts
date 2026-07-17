// Central configuration — everything lives in config.json (no .env).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

interface AppConfig {
  redis: { url: string; keyPrefix?: string };
  app?: { port?: number; url?: string };
  smtp?: { host?: string; port?: number; user?: string; pass?: string; from?: string; notificationEmail?: string };
  incidentKey?: { padding?: number; envPrefixes?: Record<string, string> };
  indices?: {
    order?: { key: string; sortBy: string };
    dedup?: { key: string; field: string };
    filter?: { fields: string[] };
  };
  environments?: string[];
  retention?: { resolvedHours?: number };
}

export const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8')) as AppConfig;

export const paths = {
  root: ROOT,
  public: path.join(ROOT, 'public'),
};

export const app = {
  port: config.app?.port || 3000,
  url: config.app?.url || 'http://localhost:3000',
};

export const smtp = {
  host: config.smtp?.host || '',
  port: config.smtp?.port || 587,
  user: config.smtp?.user || '',
  pass: config.smtp?.pass || '',
  from: config.smtp?.from || '',
  to: config.smtp?.notificationEmail || '',
};

// The environments this Pulse instance serves — used to enumerate the per-env
// key namespaces (pulse:<env>:…) when querying and for id lookups.
export const environments: string[] = config.environments ?? [
  'testing',
  'development',
  'staging',
  'production',
];

// A resolved incident is given this TTL (hours) and self-clears from Redis when
// it lapses — i.e. it's gone by the next day. Default 24h.
export const retention = {
  resolvedHours: config.retention?.resolvedHours ?? 24,
};

// Store & index configuration derived from config.json
export const storeConfig = {
  prefix: config.redis?.keyPrefix || 'pulse',
  keyPad: config.incidentKey?.padding || 6,
  envPrefixes: config.incidentKey?.envPrefixes || { production: 'PROD', staging: 'STG', testing: 'TEST', development: 'DEV' },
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
