// Swagger/OpenAPI spec built from JSDoc annotations across routes + components.
import swaggerJSDoc from 'swagger-jsdoc';

export const swaggerSpec = swaggerJSDoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Pulse API',
      version: '1.0.0',
      description: 'Pulse — The heartbeat of your microservices. Centralized incident notification service.',
    },
    tags: [
      { name: 'Incidents' },
      { name: 'Settings' },
      { name: 'Notifications' },
      { name: 'Health' },
    ],
  },
  // Scanned relative to the process working directory (project root).
  apis: ['./src/routes/*.ts', './src/docs/*.ts'],
});
