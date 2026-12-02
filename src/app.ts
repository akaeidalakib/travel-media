import compression from 'compression';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import * as adminFilesController from './controllers/adminFiles.controller.js';
import * as fileController from './controllers/file.controller.js';
import * as uploadController from './controllers/upload.controller.js';
import { errorHandler, notFound } from './middlewares/errorHandler.js';
import { uploadLimiter } from './middlewares/rateLimit.js';
import { requireService } from './middlewares/requireService.js';
import { requireUploadToken } from './middlewares/requireUploadToken.js';
import { uploadSingle } from './middlewares/upload.js';
import { ensureDirs, mediaDir, usedBytes } from './services/storage.service.js';
import { asyncHandler } from './utils/asyncHandler.js';

export function createApp(): Express {
  ensureDirs();

  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Public images are embedded by the storefront on another origin.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      credentials: false,
      origin: (origin, callback) => {
        // Server-to-server and curl requests have no Origin header.
        if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(pinoHttp({ logger, autoLogging: !env.isTest }));

  // Public, immutable media. Long cache; CORP lets other origins embed it.
  app.use(
    '/media',
    express.static(mediaDir(), {
      index: false,
      dotfiles: 'deny',
      maxAge: '30d',
      immutable: true,
      setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  app.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const used = await usedBytes();
      res.json({
        success: true,
        data: { status: 'ok', usedBytes: used, diskLimitBytes: env.MEDIA_DISK_LIMIT_BYTES },
      });
    }),
  );

  app.post(
    '/v1/upload',
    uploadLimiter,
    requireUploadToken,
    uploadSingle,
    asyncHandler(uploadController.upload),
  );
  app.get('/v1/files/*', asyncHandler(fileController.servePrivate));
  app.delete(
    '/v1/files/*',
    uploadLimiter,
    requireUploadToken,
    asyncHandler(fileController.removeOwn),
  );

  app.get('/v1/admin/files', requireService, asyncHandler(adminFilesController.list));
  app.delete('/v1/admin/files/*', requireService, asyncHandler(adminFilesController.remove));
  app.get('/v1/admin/usage', requireService, asyncHandler(adminFilesController.usage));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
