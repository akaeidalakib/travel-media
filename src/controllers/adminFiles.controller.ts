import type { Request, Response } from 'express';
import { deleteKey, listPublicMedia, usedBytes } from '../services/storage.service.js';
import { ApiError } from '../utils/ApiError.js';
import { sendNoContent, sendPaginated } from '../utils/response.js';

function wildcardKey(req: Request): string {
  const raw = (req.params as Record<string, string | undefined>)[0];
  if (!raw) throw ApiError.badRequest('A file key is required', 'KEY_REQUIRED');
  try {
    return decodeURIComponent(raw);
  } catch {
    throw ApiError.badRequest('Invalid file key', 'INVALID_KEY');
  }
}

export async function list(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 50), 500);

  const all = await listPublicMedia();
  const items = all.slice((page - 1) * limit, page * limit);
  const total = all.length;

  sendPaginated(res, items, {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  await deleteKey(wildcardKey(req));
  sendNoContent(res);
}

export async function usage(_req: Request, res: Response): Promise<void> {
  res.json({ success: true, data: { usedBytes: await usedBytes() } });
}
