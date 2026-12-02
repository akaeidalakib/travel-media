import crypto from 'node:crypto';
import path from 'node:path';
import { fileTypeFromFile } from 'file-type';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import type { MediaKind, MediaVisibility } from '../utils/mediaSigning.js';
import {
  assertWithinDiskLimit,
  deleteFile,
  fileSize,
  invalidateUsageCache,
  mediaDir,
  moveFile,
  privateDir,
  sha256File,
} from './storage.service.js';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const DOCUMENT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export type ProcessedUpload = {
  key: string;
  url: string | null;
  thumbUrl: string | null;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  checksum: string;
};

export function kindLimit(kind: MediaKind): number {
  if (kind === 'image') return env.IMAGE_MAX_BYTES;
  if (kind === 'document') return env.DOCUMENT_MAX_BYTES;
  return env.VIDEO_MAX_BYTES;
}

function allowedFor(kind: MediaKind): Set<string> {
  if (kind === 'image') return IMAGE_TYPES;
  if (kind === 'document') return DOCUMENT_TYPES;
  return VIDEO_TYPES;
}

function normalizeMime(value: string | undefined): string {
  const mime = (value ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (mime === 'image/jpg' || mime === 'image/pjpeg') return 'image/jpeg';
  return mime;
}

/**
 * Validates, processes and stores one uploaded file.
 * The caller is responsible for removing the temp file on failure; this function
 * removes it in every path (moved or rejected).
 */
export async function processUpload(input: {
  tempPath: string;
  declaredMime?: string;
  kind: MediaKind;
  visibility: MediaVisibility;
}): Promise<ProcessedUpload> {
  const { tempPath, kind, visibility } = input;
  try {
    const size = await fileSize(tempPath);
    if (size === 0) throw ApiError.unprocessable('File is empty', 'EMPTY_FILE');
    if (size > kindLimit(kind)) {
      throw ApiError.unprocessable(
        `File exceeds the ${Math.round(kindLimit(kind) / 1024 / 1024)} MB limit`,
        'FILE_TOO_LARGE',
      );
    }

    const sniffed = await fileTypeFromFile(tempPath);
    if (!sniffed) {
      throw ApiError.unprocessable('Unsupported file type', 'UNSUPPORTED_FILE_TYPE');
    }
    const allowed = allowedFor(kind);
    if (!allowed.has(sniffed.mime)) {
      throw ApiError.unprocessable(
        `Unsupported file type for ${kind} uploads`,
        'UNSUPPORTED_FILE_TYPE',
      );
    }

    const declared = normalizeMime(input.declaredMime);
    if (declared && declared !== 'application/octet-stream' && declared !== sniffed.mime) {
      throw ApiError.unprocessable(
        'File content does not match its declared type',
        'FILE_TYPE_MISMATCH',
      );
    }

    await assertWithinDiskLimit(size);

    const id = crypto.randomUUID();

    if (kind === 'image' && sniffed.mime === 'image/gif') {
      const filename = `${id}.gif`;
      const target = path.join(mediaDir(), filename);
      await moveFile(tempPath, target);
      invalidateUsageCache();
      const storedSize = await fileSize(target);
      return {
        key: `media/${filename}`,
        url: `/media/${filename}`,
        thumbUrl: null,
        mimeType: 'image/gif',
        size: storedSize,
        checksum: await sha256File(target),
      };
    }

    if (kind === 'image') {
      const filename = `${id}.webp`;
      const thumbName = `${id}-thumb.webp`;
      const target = path.join(mediaDir(), filename);
      const thumbTarget = path.join(mediaDir(), thumbName);

      try {
        await sharp(tempPath, { failOn: 'none' })
          .rotate()
          .resize({
            width: env.IMAGE_MAX_DIMENSION,
            height: env.IMAGE_MAX_DIMENSION,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toFile(target);
      } catch {
        throw ApiError.unprocessable('Image could not be processed', 'INVALID_IMAGE');
      }

      await sharp(target)
        .resize({
          width: env.IMAGE_THUMB_DIMENSION,
          height: env.IMAGE_THUMB_DIMENSION,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 80 })
        .toFile(thumbTarget);

      invalidateUsageCache();
      const storedSize = await fileSize(target);
      const metadata = await sharp(target).metadata();
      return {
        key: `media/${filename}`,
        url: `/media/${filename}`,
        thumbUrl: `/media/${thumbName}`,
        mimeType: 'image/webp',
        size: storedSize,
        width: metadata.width,
        height: metadata.height,
        checksum: await sha256File(target),
      };
    }

    const extension = EXTENSIONS[sniffed.mime] ?? sniffed.ext;
    const filename = `${id}.${extension}`;
    const directory = visibility === 'public' ? mediaDir() : privateDir();
    const target = path.join(directory, filename);
    await moveFile(tempPath, target);
    invalidateUsageCache();
    const storedSize = await fileSize(target);
    const keyPrefix = visibility === 'public' ? 'media' : 'private';
    return {
      key: `${keyPrefix}/${filename}`,
      url: visibility === 'public' ? `/media/${filename}` : null,
      thumbUrl: null,
      mimeType: sniffed.mime,
      size: storedSize,
      checksum: await sha256File(target),
    };
  } finally {
    await deleteFile(tempPath);
  }
}
