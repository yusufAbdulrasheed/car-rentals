import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config/index.js';
import { errorHandler, notFound } from './middleware/error.js';
import { apiLimiter } from './middleware/rateLimit.js';
import routes from './routes/index.js';
import { UPLOAD_DIR } from './services/storage.js';

export function createApp() {
  const app = express();

  // Set to the number of reverse proxies in front of the app so rate limiting sees the real client IP.
  if (config.isProd) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Cloudinary serves images from its own domain, so the API itself does not need to allow third-party images.
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }));
  app.use(morgan(config.isProd ? 'combined' : 'dev'));
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', (_req, res) => {
    res.status(200).send('OK');
  });

  // Only used when Cloudinary is not configured (local development).
  if (!config.cloudinary.enabled) {
    app.use(
      '/api/uploads',
      express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true, index: false, dotfiles: 'deny', setHeaders: (r) => r.setHeader('X-Content-Type-Options', 'nosniff') }),
    );
  }
  app.use('/api', apiLimiter, routes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
