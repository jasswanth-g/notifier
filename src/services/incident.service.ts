// Incident business logic: create-or-deduplicate, query, status transitions.
import * as repo from '../repositories/incident.repository';
import { calculateFingerprint } from '../utils/fingerprint';
import { getNormalizedEnvKey } from '../utils/env';
import { storeConfig, limits } from '../config/index';
import type { Incident, ReportInput, OccurrenceInput, QueryFilters, Status, Severity } from '../types';

const SCHEMA_VERSION = 1;

function capText(text: string, max: number): string {
  return text.length > max ? `${text.substring(0, max)}\n... (truncated)` : text;
}

// Apply a recurring occurrence to an existing incident (mutates + returns it).
function applyOccurrence(incident: Incident, input: OccurrenceInput, serverNow: string, eventTime: string): Incident {
  incident.occurrenceCount += 1;
  incident.lastOccurrence = eventTime;
  incident.updatedAt = serverNow;

  if (input.exception && (!incident.exception || !incident.exception.includes(input.exception))) {
    const combined = incident.exception
      ? `${incident.exception}\n--- New Occurrence Exception ---\n${input.exception}`
      : input.exception;
    incident.exception = capText(combined, limits.EXCEPTION_MAX);
  }

  if (input.transactionId) {
    const tx = String(input.transactionId);
    if (!incident.transactionIds.includes(tx)) {
      incident.transactionIds.push(tx);
      if (incident.transactionIds.length > limits.TXID_MAX) {
        incident.transactionIds = incident.transactionIds.slice(-limits.TXID_MAX);
      }
    }
  }

  // Keep the latest `info` payload when provided
  if (input.info !== undefined && input.info !== null) {
    incident.info = input.info;
  }

  return incident;
}

export interface ReportResult {
  incident: Incident;
  deduplicated: boolean;
}

/**
 * Report an incident — either deduplicates into the active one or creates a new incident.
 */
export async function report(input: ReportInput): Promise<ReportResult> {
  const serverNow = new Date().toISOString();      // storage timestamp — always server-side
  const eventTime = input.timestamp || serverNow;  // event time — honors sender timestamp
  const environmentKey = getNormalizedEnvKey(input.environment);
  const fingerprint = calculateFingerprint(input.serviceName, input.environment, input.message);

  const activeId = await repo.getActiveId(environmentKey, fingerprint);
  if (activeId) {
    const existing = await repo.getByIdInEnv(environmentKey, activeId);
    if (existing && existing.status !== 'Resolved') {
      const updated = applyOccurrence(existing, input, serverNow, eventTime);
      await repo.save(updated);
      return { incident: updated, deduplicated: true };
    }
  }

  // New incident — allocate id + generate the env-prefixed, per-year incident key
  const id = await repo.nextId();
  const prefix = storeConfig.envPrefixes[environmentKey] || 'INC';
  const year = new Date(eventTime).getFullYear();
  const keySeq = await repo.nextKeySeq(prefix, year);
  const incidentKey = `${prefix}-${year}-${String(keySeq).padStart(storeConfig.keyPad, '0')}`;

  const incident: Incident = {
    schemaVersion: SCHEMA_VERSION,
    id,
    incidentKey,
    fingerprint,
    serviceName: input.serviceName,
    environment: input.environment,
    environmentKey,
    severity: input.severity,
    message: input.message,
    exception: input.exception ? capText(input.exception, limits.EXCEPTION_MAX) : null,
    transactionIds: input.transactionId ? [String(input.transactionId)] : [],
    info: input.info ?? null,
    status: 'Open',
    occurrenceCount: 1,
    firstOccurrence: eventTime,
    lastOccurrence: eventTime,
    createdAt: serverNow,
    updatedAt: serverNow,
    resolvedAt: null,
    notes: null,
  };

  await repo.save(incident);
  await repo.setActive(environmentKey, fingerprint, id);
  return { incident, deduplicated: false };
}

export interface QueryResult {
  total: number;
  items: Incident[];
}

export async function query({ filters = {}, limit = 50, offset = 0 }: { filters?: QueryFilters; limit?: number; offset?: number }): Promise<QueryResult> {
  // Read only the requested env, or every configured env when none is given.
  const envs = filters.environmentKey ? [filters.environmentKey] : repo.knownEnvs();
  let items = (await Promise.all(envs.map((env) => repo.listByEnv(env)))).flat();

  if (filters.serviceName) items = items.filter((i) => i.serviceName === filters.serviceName);
  if (filters.severity) items = items.filter((i) => i.severity === filters.severity);
  if (filters.status) items = items.filter((i) => i.status === filters.status);

  if (filters.searchText) {
    const s = filters.searchText.toLowerCase();
    items = items.filter((i) =>
      (i.message && i.message.toLowerCase().includes(s)) ||
      (i.exception && i.exception.toLowerCase().includes(s)) ||
      (i.notes && i.notes.toLowerCase().includes(s)) ||
      (i.transactionIds && i.transactionIds.join(' ').toLowerCase().includes(s))
    );
  }

  const rank: Record<Severity, number> = { critical: 1, error: 2, warning: 3, info: 4 };
  items.sort((a, b) => {
    const ra = rank[a.severity] || 5;
    const rb = rank[b.severity] || 5;
    if (ra !== rb) return ra - rb;
    return new Date(b.lastOccurrence).getTime() - new Date(a.lastOccurrence).getTime();
  });

  return { total: items.length, items: items.slice(offset, offset + limit) };
}

export async function getById(id: number): Promise<Incident | null> {
  return repo.getById(id);
}

export async function updateStatus(id: number, status: Status, notes?: string): Promise<Incident | null> {
  const incident = await repo.getById(id);
  if (!incident) return null;

  const env = incident.environmentKey;
  const now = new Date().toISOString();
  incident.status = status;
  if (notes !== undefined) incident.notes = notes;
  incident.updatedAt = now;
  incident.resolvedAt = status === 'Resolved' ? now : null;

  await repo.save(incident);

  if (status === 'Resolved') {
    // Stop deduplicating into it, and let it self-clear after the retention TTL.
    await repo.clearActive(env, incident.fingerprint);
    await repo.expireRecord(env, incident.id);
  } else {
    // Re-opened: keep it active and remove any pending expiry.
    await repo.setActive(env, incident.fingerprint, incident.id);
    await repo.persistRecord(env, incident.id);
  }
  return incident;
}

export async function metadata(): Promise<{ services: string[]; environments: string[] }> {
  const environments = repo.knownEnvs();
  // Derive the service list from live incidents (no maintained set).
  const items = (await Promise.all(environments.map((env) => repo.listByEnv(env)))).flat();
  const services = [...new Set(items.map((i) => i.serviceName))].sort();
  return { services, environments: [...environments].sort() };
}

export async function count(): Promise<number> {
  return repo.count();
}
