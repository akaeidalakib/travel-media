import type { Response } from 'express';

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export function sendData<T>(res: Response, data: T, statusCode = 200): Response {
  return res.status(statusCode).json({ success: true, data });
}

export function sendCreated<T>(res: Response, data: T): Response {
  return sendData(res, data, 201);
}

export function sendPaginated<T>(
  res: Response,
  items: T[],
  meta: PaginationMeta,
): Response {
  return res.status(200).json({ success: true, data: items, meta });
}

export function sendNoContent(res: Response): Response {
  return res.status(204).send();
}
