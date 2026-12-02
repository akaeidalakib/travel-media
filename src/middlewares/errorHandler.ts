import type { ErrorRequestHandler, RequestHandler } from 'express';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ApiError, type ErrorDetail } from '../utils/ApiError.js';

export const notFound: RequestHandler = (req, _res, next) => {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`, 'ROUTE_NOT_FOUND'));
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  let apiError: ApiError;

  if (error instanceof ApiError) {
    apiError = error;
  } else if (error?.name === 'MulterError') {
    apiError =
      error.code === 'LIMIT_FILE_SIZE'
        ? ApiError.unprocessable('File is too large', 'FILE_TOO_LARGE')
        : ApiError.unprocessable('File upload failed', 'FILE_UPLOAD_ERROR');
  } else if (error?.type === 'entity.too.large') {
    apiError = ApiError.unprocessable('Request body is too large', 'BODY_TOO_LARGE');
  } else {
    logger.error({ err: error, path: req.originalUrl, method: req.method }, 'Unhandled error');
    apiError = ApiError.internal(
      env.isProduction ? 'Internal server error' : (error?.message ?? 'Internal server error'),
    );
  }

  if (apiError.statusCode >= 500) {
    logger.error({ err: error, path: req.originalUrl, method: req.method }, apiError.message);
  }

  const body: Record<string, unknown> = {
    success: false,
    error: {
      code: apiError.code,
      message: apiError.message,
    },
  };

  const details: ErrorDetail[] | undefined = apiError.details;
  if (details?.length) {
    (body.error as Record<string, unknown>).details = details;
  }

  res.status(apiError.statusCode).json(body);
};
