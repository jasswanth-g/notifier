// Liveness/readiness probe.
import type { Request, Response } from 'express';
import * as redis from '../config/redis';
import * as incidentService from '../services/incident.service';

export async function health(req: Request, res: Response): Promise<void> {
  let redisOk = false;
  let incidents: number | null = null;
  try {
    redisOk = (await redis.ping()) === 'PONG';
    incidents = await incidentService.count();
  } catch {
    redisOk = false;
  }

  res.status(redisOk ? 200 : 503).json({
    status: redisOk ? 'ok' : 'degraded',
    redis: redisOk,
    incidents,
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
