// Incident persistence + index maintenance in Redis. No business logic here.
import { getClient } from '../config/redis';
import { k } from '../utils/keys';
import { storeConfig } from '../config/index';
import type { Incident, QueryFilters } from '../types';

const { order, dedup, filterFields } = storeConfig;

// --- id / key counters ---
export async function nextId(): Promise<number> {
  return getClient().incr(k('incidents', 'seq'));
}

export async function nextKeySeq(prefix: string, year: number | string): Promise<number> {
  return getClient().incr(k('incidentkey', 'seq', prefix, String(year)));
}

// --- persistence + indices ---
export async function save(incident: Incident, prev: Incident | null): Promise<void> {
  const client = getClient();
  await client.set(k('incident', incident.id), JSON.stringify(incident));

  // Order index (sorted set by lastOccurrence)
  const score = new Date(incident.lastOccurrence).getTime();
  await client.zAdd(k(order.key), [{ score, value: String(incident.id) }]);

  // Secondary filter indices (one set per field value)
  const current = incident as unknown as Record<string, unknown>;
  const previous = prev as unknown as Record<string, unknown> | null;
  for (const field of filterFields) {
    const newVal = current[field];
    const oldVal = previous ? previous[field] : undefined;
    if (oldVal !== undefined && oldVal !== null && oldVal !== '' && oldVal !== newVal) {
      await client.sRem(k('idx', field, String(oldVal)), String(incident.id));
    }
    if (newVal !== undefined && newVal !== null && newVal !== '') {
      await client.sAdd(k('idx', field, String(newVal)), String(incident.id));
    }
  }
}

export async function getById(id: number | string): Promise<Incident | null> {
  const raw = await getClient().get(k('incident', id));
  return raw ? (JSON.parse(raw) as Incident) : null;
}

export async function getByIds(ids: string[]): Promise<Incident[]> {
  if (!ids.length) return [];
  const raws = await getClient().mGet(ids.map((id) => k('incident', id)));
  return raws.filter((r): r is string => r !== null).map((r) => JSON.parse(r) as Incident);
}

// --- dedup index ---
export async function getActiveId(fingerprint: string): Promise<string | null> {
  return getClient().get(k(dedup.key, fingerprint));
}

export async function setActive(fingerprint: string, id: number | string): Promise<void> {
  await getClient().set(k(dedup.key, fingerprint), String(id));
}

export async function clearActive(fingerprint: string): Promise<void> {
  await getClient().del(k(dedup.key, fingerprint));
}

// --- querying ---
export async function candidateIds(filters: QueryFilters): Promise<string[]> {
  const client = getClient();
  const setKeys: string[] = [];
  if (filters.serviceName) setKeys.push(k('idx', 'serviceName', filters.serviceName));
  if (filters.environmentKey) setKeys.push(k('idx', 'environmentKey', filters.environmentKey));
  if (filters.severity) setKeys.push(k('idx', 'severity', filters.severity));
  if (filters.status) setKeys.push(k('idx', 'status', filters.status));

  if (setKeys.length === 1) return client.sMembers(setKeys[0]);
  if (setKeys.length > 1) return client.sInter(setKeys);
  return client.zRange(k(order.key), 0, -1);
}

export async function allIds(): Promise<string[]> {
  return getClient().zRange(k(order.key), 0, -1);
}

export async function count(): Promise<number> {
  return getClient().zCard(k(order.key));
}
