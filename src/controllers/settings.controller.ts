// HTTP layer for environment alert settings.
import type { Request, Response, NextFunction } from 'express';
import * as settingsService from '../services/settings.service';

export async function get(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await settingsService.get());
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const settings = await settingsService.update(req.body);
    console.log('Environment alert configurations updated.');
    res.status(200).json({ message: 'Settings saved successfully', settings });
  } catch (error) {
    next(error);
  }
}
