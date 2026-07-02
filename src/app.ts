// Express application wiring: middleware, static assets, Swagger UI, API routes, error handler.
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import apiRouter from './routes/index';
import { swaggerSpec } from './docs/swagger';
import { paths } from './config/index';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use(express.static(paths.public));

  app.use((req: Request, res: Response, next: NextFunction) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
  });

  // Interactive API docs
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  app.use('/api', apiRouter);

  // Centralized error handler
  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    console.error('[SERVER ERROR]', err);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  });

  return app;
}
