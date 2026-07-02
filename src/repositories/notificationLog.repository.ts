// Notification log persistence (capped Redis list).
import { getClient } from '../config/redis';
import { k } from '../utils/keys';
import { limits } from '../config/index';
import type { NotificationLogEntry } from '../types';

export async function append(entry: NotificationLogEntry): Promise<void> {
  const client = getClient();
  await client.lPush(k('notifications', 'log'), JSON.stringify(entry));
  await client.lTrim(k('notifications', 'log'), 0, limits.LOG_MAX - 1);
}

export async function list(limit = 100): Promise<NotificationLogEntry[]> {
  const raws = await getClient().lRange(k('notifications', 'log'), 0, limit - 1);
  return raws.map((r) => JSON.parse(r) as NotificationLogEntry);
}
