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

// Shutdown — exit immediately so tsx (watch/stop) never has to force-kill.
// Redis is closed best-effort; per-request writes are already awaited, so
// there is no in-flight critical state to drain.
let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[SHUTDOWN] Received ${signal}, exiting...`);
  redis.close().catch(() => undefined); // best-effort; do not block exit
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => shutdown(signal));
}

start();
