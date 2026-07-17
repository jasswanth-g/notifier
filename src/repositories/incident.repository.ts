// Incident persistence in Redis, namespaced per environment. Everything for an
// environment lives under `pulse:<env>:…`:
//   pulse:<env>:incident:<id>        — the record (JSON); gets a TTL on resolve
//   pulse:<env>:index                — order index (sorted set by lastOccurrence)
//   pulse:<env>:active:<fingerprint> — dedup pointer
// The set of environments comes from config (not a maintained set), and there
// are NO secondary filter/service sets — filtering + metadata are derived in the
// service layer — so a resolved incident's TTL cleans it up with no orphans.
import { getClient } from '../config/redis';
import { k } from '../utils/keys';
import { environments, retention } from '../config/index';
import type { Incident } from '../types';

// --- key helpers ---
const recordKey = (env: string, id: number | string) => k(env, 'incident', id);
const indexKey = (env: string) => k(env, 'index');
const activeKey = (env: string, fingerprint: string) => k(env, 'active', fingerprint);

// --- counters (global, so ids are unique across envs) ---
export async function nextId(): Promise<number> {
  return getClient().incr(k('incidents', 'seq'));
}
export async function nextKeySeq(prefix: string, year: number | string): Promise<number> {
  return getClient().incr(k('incidentkey', 'seq', prefix, String(year)));
}

// --- persistence ---
export async function save(incident: Incident): Promise<void> {
  const client = getClient();
  const env = incident.environmentKey;
  await client.set(recordKey(env, incident.id), JSON.stringify(incident));
  await client.zAdd(indexKey(env), [
    { score: new Date(incident.lastOccurrence).getTime(), value: String(incident.id) },
  ]);
}

export async function getByIdInEnv(env: string, id: number | string): Promise<Incident | null> {
  const raw = await getClient().get(recordKey(env, id));
  return raw ? (JSON.parse(raw) as Incident) : null;
}

/** Look up an incident by id across the configured envs (for id-only routes). */
export async function getById(id: number | string): Promise<Incident | null> {
  if (!environments.length) return null;
  const raws = await getClient().mGet(environments.map((e) => recordKey(e, id)));
  const raw = raws.find((r): r is string => r !== null);
  return raw ? (JSON.parse(raw) as Incident) : null;
}

// --- dedup (per env) ---
export async function getActiveId(env: string, fingerprint: string): Promise<string | null> {
  return getClient().get(activeKey(env, fingerprint));
}
export async function setActive(env: string, fingerprint: string, id: number | string): Promise<void> {
  await getClient().set(activeKey(env, fingerprint), String(id));
}
export async function clearActive(env: string, fingerprint: string): Promise<void> {
  await getClient().del(activeKey(env, fingerprint));
}

// --- retention: resolved incidents self-clear via a record TTL ---
export async function expireRecord(env: string, id: number | string): Promise<void> {
  await getClient().expire(recordKey(env, id), retention.resolvedHours * 3600);
}
export async function persistRecord(env: string, id: number | string): Promise<void> {
  await getClient().persist(recordKey(env, id));
}

// --- querying ---
/** Environments this instance serves (from config). */
export function knownEnvs(): string[] {
  return environments;
}

/**
 * All incidents in an env, self-healing: ids whose record has expired (TTL)
 * are pruned from the order index so counts and listings stay clean.
 */
export async function listByEnv(env: string): Promise<Incident[]> {
  const client = getClient();
  const ids = await client.zRange(indexKey(env), 0, -1);
  if (!ids.length) return [];

  const raws = await client.mGet(ids.map((id) => recordKey(env, id)));
  const items: Incident[] = [];
  const stale: string[] = [];
  ids.forEach((id, i) => {
    const raw = raws[i];
    if (raw) items.push(JSON.parse(raw) as Incident);
    else stale.push(id);
  });
  if (stale.length) await client.zRem(indexKey(env), stale);
  return items;
}

export async function count(): Promise<number> {
  const client = getClient();
  const counts = await Promise.all(knownEnvs().map((e) => client.zCard(indexKey(e))));
  return counts.reduce((sum, c) => sum + c, 0);
}
