// API route table — mounted under /api by app.ts
import { Router } from 'express';
import * as incident from '../controllers/incident.controller';
import * as settings from '../controllers/settings.controller';
import * as notification from '../controllers/notification.controller';
import { health } from '../controllers/health.controller';

const router = Router();

/**
 * @openapi
 * /api/health:
 *   get:
 *     tags: [Health]
 *     summary: Liveness/readiness probe
 *     responses:
 *       200: { description: Service healthy, content: { application/json: { schema: { $ref: '#/components/schemas/Health' } } } }
 *       503: { description: Redis unreachable }
 */
router.get('/health', health);

/**
 * @openapi
 * /api/settings:
 *   get:
 *     tags: [Settings]
 *     summary: Get per-environment alert settings
 *     responses:
 *       200: { description: Current settings, content: { application/json: { schema: { $ref: '#/components/schemas/Settings' } } } }
 *   post:
 *     tags: [Settings]
 *     summary: Update per-environment alert settings (partial, merged)
 *     requestBody:
 *       content: { application/json: { schema: { $ref: '#/components/schemas/Settings' } } }
 *     responses:
 *       200: { description: Saved }
 */
router.get('/settings', settings.get);
router.post('/settings', settings.update);

/**
 * @openapi
 * /api/incidents:
 *   post:
 *     tags: [Incidents]
 *     summary: Report an incident (create or deduplicate)
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/IncidentInput' } } }
 *     responses:
 *       201: { description: New incident created, content: { application/json: { schema: { $ref: '#/components/schemas/Incident' } } } }
 *       200: { description: Deduplicated into an existing incident }
 *       400: { description: Validation error, content: { application/json: { schema: { $ref: '#/components/schemas/Error' } } } }
 *   get:
 *     tags: [Incidents]
 *     summary: Query the incident feed
 *     parameters:
 *       - { in: query, name: serviceName, schema: { type: string } }
 *       - { in: query, name: environment, schema: { type: string } }
 *       - { in: query, name: severity, schema: { type: string, enum: [info, warning, error, critical] } }
 *       - { in: query, name: status, schema: { type: string, enum: [Open, Acknowledged, Resolved] } }
 *       - { in: query, name: searchText, schema: { type: string } }
 *       - { in: query, name: limit, schema: { type: integer, default: 50 } }
 *       - { in: query, name: offset, schema: { type: integer, default: 0 } }
 *     responses:
 *       200: { description: Paginated incidents }
 */
router.post('/incidents', incident.create);
router.get('/incidents', incident.list);

/**
 * @openapi
 * /api/incidents/metadata:
 *   get:
 *     tags: [Incidents]
 *     summary: Distinct service names and environments
 *     responses:
 *       200: { description: Metadata }
 */
router.get('/incidents/metadata', incident.metadata); // must precede /incidents/:id

/**
 * @openapi
 * /api/incidents/{id}:
 *   get:
 *     tags: [Incidents]
 *     summary: Fetch a single incident by numeric id
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Incident, content: { application/json: { schema: { $ref: '#/components/schemas/Incident' } } } }
 *       404: { description: Not found }
 *   patch:
 *     tags: [Incidents]
 *     summary: Update status / notes
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content: { application/json: { schema: { $ref: '#/components/schemas/StatusUpdate' } } }
 *     responses:
 *       200: { description: Updated }
 *       400: { description: Validation error }
 *       404: { description: Not found }
 */
router.get('/incidents/:id', incident.getOne);
router.patch('/incidents/:id', incident.patch);

/**
 * @openapi
 * /api/notifications/log:
 *   get:
 *     tags: [Notifications]
 *     summary: Recent dispatched/suppressed notifications
 *     responses:
 *       200: { description: Log entries }
 */
router.get('/notifications/log', notification.logs);

export default router;
