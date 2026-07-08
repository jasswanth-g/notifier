// Redis client lifecycle (single shared connection).
import { createClient } from 'redis';
import { config } from './index';

type RedisClient = ReturnType<typeof createClient>;

let client: RedisClient | undefined;

export async function connect(): Promise<RedisClient> {
  client = createClient({ url: config.redis.url });
  client.on('error', (e: Error) => console.error('[REDIS ERROR]', e.message));
  await client.connect();
  return client;
}

export function getClient(): RedisClient {
  if (!client) throw new Error('Redis client not initialized. Call connect() first.');
  return client;
}

export async function ping(): Promise<string> {
  return getClient().ping();
}

export async function close(): Promise<void> {
  if (!client || !client.isOpen) return;
  // Bound the graceful quit so shutdown never hangs
  await Promise.race([
    client.quit().catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 1500)),
  ]);
}
