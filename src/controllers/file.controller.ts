import type { Request, Response } from 'express';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { env } from '../config/env.js';
import { deleteKey, resolveKey } from '../services/storage.service.js';
import { ApiError } from '../utils/ApiError.js';
import { verifyDownload } from '../utils/mediaSigning.js';
import { sendNoContent } from '../utils/response.js';

function wildcardKey(req: Request): string {
  const raw = (req.params as Record<string, string | undefined>)[0];
  if (!raw) throw ApiError.badRequest('A file key is required', 'KEY_REQUIRED');
  try {
    return decodeURIComponent(raw);
  } catch {
    throw ApiError.badRequest('Invalid file key', 'INVALID_KEY');
  }
}

function safeDownloadName(value: unknown): string {
  const name = typeof value === 'string' ? value : 'download';
  return name.replace(/["\r\n]/g, '_').slice(0, 200);
}

/** Streams a private file only when the signed `exp`/`sig` pair is valid. */
export async function servePrivate(req: Request, res: Response): Promise<void> {
  const keyValue = wildcardKey(req);
  if (!keyValue.startsWith('private/') && !keyValue.startsWith('media/')) {
    throw ApiError.forbidden('File is not downloadable', 'FILE_NOT_DOWNLOADABLE');
  }

  const exp = Number(req.query.exp);
  const signature = typeof req.query.sig === 'string' ? req.query.sig : '';
  verifyDownload(keyValue, exp, signature, env.MEDIA_SIGNING_SECRET);

  const full = resolveKey(keyValue);
  let info;
  try {
    info = await stat(full);
  } catch {
    throw ApiError.notFound('File not found', 'MEDIA_NOT_FOUND');
  }
  if (!info.isFile()) throw ApiError.notFound('File not found', 'MEDIA_NOT_FOUND');

  const headers: Record<string, string> = {
    'Cache-Control': 'private, no-store',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  if (typeof req.query.download === 'string') {
    const name = safeDownloadName(req.query.download);
    headers['Content-Disposition'] =
      `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`;
  }

  res.sendFile(path.resolve(full), { headers });
}

/** Deletes a file previously uploaded with the same (or any valid) upload token. */
export async function removeOwn(req: Request, res: Response): Promise<void> {
  const keyValue = wildcardKey(req);
  await deleteKey(keyValue);
  sendNoContent(res);
}
