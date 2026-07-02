// OpenAPI reusable schema components (scanned by swagger-jsdoc).

/**
 * @openapi
 * components:
 *   schemas:
 *     Incident:
 *       type: object
 *       properties:
 *         schemaVersion: { type: integer, example: 1 }
 *         id: { type: integer, example: 42 }
 *         incidentKey: { type: string, example: PROD-2026-000042 }
 *         fingerprint: { type: string }
 *         serviceName: { type: string, example: PaymentService }
 *         environment: { type: string, example: production }
 *         environmentKey: { type: string, enum: [production, testing, development] }
 *         severity: { type: string, enum: [info, warning, error, critical] }
 *         message: { type: string, example: "Stripe API connection timeout" }
 *         exception: { type: string, nullable: true }
 *         transactionIds: { type: array, items: { type: string } }
 *         info: { nullable: true, description: "Arbitrary JSON supplied by the sender" }
 *         status: { type: string, enum: [Open, Acknowledged, Resolved] }
 *         occurrenceCount: { type: integer, example: 1 }
 *         firstOccurrence: { type: string, format: date-time }
 *         lastOccurrence: { type: string, format: date-time }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *         notes: { type: string, nullable: true }
 *     IncidentInput:
 *       type: object
 *       required: [serviceName, environment, message]
 *       properties:
 *         serviceName: { type: string, example: PaymentService }
 *         environment: { type: string, example: production }
 *         message: { type: string, example: "Stripe API connection timeout" }
 *         severity: { type: string, enum: [info, warning, error, critical], description: "Optional, defaults to critical" }
 *         exception: { type: string }
 *         transactionId: { type: string, example: tx-890281 }
 *         timestamp: { type: string, format: date-time }
 *         info: { description: "Any JSON — stored verbatim", example: { region: us-east-1, attempt: 3 } }
 *     StatusUpdate:
 *       type: object
 *       required: [status]
 *       properties:
 *         status: { type: string, enum: [Open, Acknowledged, Resolved] }
 *         notes: { type: string }
 *     EnvSettings:
 *       type: object
 *       properties:
 *         notificationsEnabled: { type: boolean }
 *         customMessage: { type: string }
 *     Settings:
 *       type: object
 *       properties:
 *         production: { $ref: '#/components/schemas/EnvSettings' }
 *         testing: { $ref: '#/components/schemas/EnvSettings' }
 *         development: { $ref: '#/components/schemas/EnvSettings' }
 *     Health:
 *       type: object
 *       properties:
 *         status: { type: string, example: ok }
 *         redis: { type: boolean }
 *         incidents: { type: integer, nullable: true }
 *         webhookConfigured: { type: boolean }
 *         uptime: { type: integer }
 *         timestamp: { type: string, format: date-time }
 *     Error:
 *       type: object
 *       properties:
 *         error: { type: string }
 *         message: { type: string }
 */
export {};
