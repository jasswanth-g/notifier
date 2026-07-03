// Entrypoint: connect Redis, seed defaults, start the HTTP server.
import { createApp } from './app';
import * as redis from './config/redis';
import * as settingsService from './services/settings.service';
import { app as appConfig, storeConfig } from './config/index';

async function start(): Promise<void> {
  try {
    await redis.connect();
    await settingsService.seedDefaults();
    console.log(`[STORE] Connected to Redis. Namespace: "${storeConfig.prefix}:"`);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[FATAL] Could not connect to Redis. Check config.json "redis.url".');
    console.error('       ', msg);
    process.exit(1);
  }

  const server = createApp();
  server.listen(appConfig.port, () => {
    console.log('====================================================');
    console.log('Pulse — The heartbeat of your microservices');
    console.log('Store         : Redis');
    console.log(`API docs      : http://localhost:${appConfig.port}/api-docs`);
    console.log(`Running on    : http://localhost:${appConfig.port}`);
    console.log('====================================================');
  });
}

// Graceful shutdown
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    console.log(`\n[SHUTDOWN] Received ${signal}, closing Redis connection...`);
    await redis.close();
    process.exit(0);
  });
}

start();
