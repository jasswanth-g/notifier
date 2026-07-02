// HTTP layer for incidents: validate requests, call the service, shape responses.
import type { Request, Response, NextFunction } from 'express';
import * as incidentService from '../services/incident.service';
import * as notificationService from '../services/notification.service';
import { getNormalizedEnvKey } from '../utils/env';
import { limits } from '../config/index';
import type { QueryFilters, Severity, Status } from '../types';

const VALID_SEVERITIES: Severity[] = ['info', 'warning', 'error', 'critical'];
const VALID_STATUSES: Status[] = ['Open', 'Acknowledged', 'Resolved'];

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { serviceName, environment, severity, message, errorMessage, timestamp, info } = req.body;

    // `message` is required (errorMessage accepted as a legacy alias)
    const resolvedMessage = String(message ?? errorMessage ?? '').trim().slice(0, limits.MESSAGE_MAX);

    if (!serviceName || !environment || !resolvedMessage) {
      res.status(400).json({ error: 'Bad Request', message: 'Missing required fields: serviceName, environment, message' });
      return;
    }

    // Severity is optional, case-insensitive, whitespace-tolerant, defaults to "critical"
    const resolvedSeverity = String(severity ?? '').trim().toLowerCase() || 'critical';
    if (!VALID_SEVERITIES.includes(resolvedSeverity as Severity)) {
      res.status(400).json({ error: 'Bad Request', message: `Invalid severity. Must be one of: ${VALID_SEVERITIES.join(', ')}` });
      return;
    }

    const { incident, deduplicated } = await incidentService.report({
      serviceName,
      environment,
      severity: resolvedSeverity as Severity,
      message: resolvedMessage,
      timestamp: timestamp || new Date().toISOString(),
      info: info || null,
    });

    if (deduplicated) {
      console.log(`[DEDUPLICATED] ${incident.incidentKey} grouped. Total count: ${incident.occurrenceCount}`);
      res.status(200).json({ message: 'Incident reported and deduplicated.', deduplicated: true, incident });
      return;
    }

    console.log(`[NEW INCIDENT] ${incident.incidentKey} created (id ${incident.id}).`);
    notificationService.dispatch(incident)
      .then((result) => console.log(`[NOTIFICATIONS] Dispatch complete for ${incident.incidentKey}:`, result))
      .catch((err) => console.error(`[NOTIFICATIONS ERROR] Dispatch failed for ${incident.incidentKey}:`, err));

    res.status(201).json({ message: 'Incident reported and created.', deduplicated: false, incident });
  } catch (error) {
    next(error);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { serviceName, environment, severity, status, searchText, limit, offset } = req.query;

    const filters: QueryFilters = {};
    if (serviceName) filters.serviceName = String(serviceName);
    if (environment) filters.environmentKey = getNormalizedEnvKey(String(environment));
    if (severity) filters.severity = String(severity);
    if (status) filters.status = String(status);
    if (searchText) filters.searchText = String(searchText);

    const lim = parseInt(String(limit ?? '50'));
    const off = parseInt(String(offset ?? '0'));

    const { total, items } = await incidentService.query({ filters, limit: lim, offset: off });
    res.status(200).json({ total, limit: lim, offset: off, items });
  } catch (error) {
    next(error);
  }
}

export async function metadata(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await incidentService.metadata());
  } catch (error) {
    next(error);
  }
}

export async function getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const incident = await incidentService.getById(parseInt(String(req.params.id)));
    if (!incident) {
      res.status(404).json({ error: 'Not Found', message: 'Incident not found' });
      return;
    }
    res.status(200).json(incident);
  } catch (error) {
    next(error);
  }
}

export async function patch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { status, notes } = req.body;
    if (!status) {
      res.status(400).json({ error: 'Bad Request', message: 'Missing required field: status' });
      return;
    }
    if (!VALID_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Bad Request', message: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` });
      return;
    }

    const incident = await incidentService.updateStatus(parseInt(String(req.params.id)), status as Status, notes);
    if (!incident) {
      res.status(404).json({ error: 'Not Found', message: 'Incident not found' });
      return;
    }

    console.log(`[STATUS UPDATE] ${incident.incidentKey} updated to ${status}.`);
    res.status(200).json({ message: 'Incident updated successfully.', incident });
  } catch (error) {
    next(error);
  }
}
