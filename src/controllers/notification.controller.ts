// HTTP layer for the notification log.
import type { Request, Response, NextFunction } from 'express';
import * as notificationService from '../services/notification.service';

export async function logs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ logs: await notificationService.recentLogs(100) });
  } catch (error) {
    next(error);
  }
}
