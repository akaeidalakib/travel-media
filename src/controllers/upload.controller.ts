import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { processUpload } from '../services/image.service.js';
import { ApiError } from '../utils/ApiError.js';
import { makeReceipt } from '../utils/mediaSigning.js';
import { sendCreated } from '../utils/response.js';

const RECEIPT_TTL_MS = 30 * 60 * 1000;

export async function upload(req: Request, res: Response): Promise<void> {
  const token = req.mediaToken;
  if (!token) throw ApiError.unauthorized('Upload token required', 'UPLOAD_TOKEN_REQUIRED');
  if (!req.file?.path) throw ApiError.unprocessable('A file is required', 'FILE_REQUIRED');

  const processed = await processUpload({
    tempPath: req.file.path,
    declaredMime: req.file.mimetype,
    kind: token.kind,
    visibility: token.visibility,
  });

  const exp = Date.now() + RECEIPT_TTL_MS;
  const receipt = makeReceipt(
    {
      sub: token.sub,
      key: processed.key,
      size: processed.size,
      mimeType: processed.mimeType,
      checksum: processed.checksum,
      nonce: token.nonce,
      exp,
    },
    env.MEDIA_SIGNING_SECRET,
  );

  sendCreated(res, {
    ...processed,
    receipt,
    expiresAt: new Date(exp).toISOString(),
  });
}
