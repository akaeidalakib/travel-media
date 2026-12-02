import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { copyFile, mkdir, readdir, rename, rm, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

// Always <media-backend>/uploads, for both `src` (tsx) and `dist` (compiled).
const SERVICE_UPLOADS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../uploads',
);

let storageRootOverride: string | null = null;

/** Test-only: point storage at an isolated directory. */
export function setStorageRootForTests(dir: string | null): void {
  storageRootOverride = dir ? path.resolve(dir) : null;
}

function storageRoot(): string {
  return storageRootOverride ?? SERVICE_UPLOADS;
}

export function root(): string {
  return storageRoot();
}

export function mediaDir(): string {
  return path.join(root(), 'media');
}

export function privateDir(): string {
  return path.join(root(), 'private');
}

export function tmpDir(): string {
  return path.join(root(), 'tmp');
}

export function ensureDirs(): void {
  mkdirSync(mediaDir(), { recursive: true });
  mkdirSync(privateDir(), { recursive: true });
  mkdirSync(tmpDir(), { recursive: true });
}

/** Resolves a storage key inside the uploads folder, rejecting any escape attempt. */
export function resolveKey(key: string): string {
  const base = root();
  const full = path.resolve(base, key);
  if (full === base || !full.startsWith(`${base}${path.sep}`)) {
    throw ApiError.badRequest('Invalid storage key', 'INVALID_STORAGE_KEY');
  }
  return full;
}

export async function moveFile(from: string, to: string): Promise<void> {
  await mkdir(path.dirname(to), { recursive: true });
  try {
    await rename(from, to);
  } catch (error) {
    if ((error as { code?: string }).code !== 'EXDEV') throw error;
    await copyFile(from, to);
    await unlink(from);
  }
}

export async function fileSize(filePath: string): Promise<number> {
  return (await stat(filePath)).size;
}

export function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(filePath)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

export async function deleteFile(filePath: string): Promise<void> {
  try {
    await rm(filePath, { force: true });
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') throw error;
  }
}

export async function deleteKey(key: string): Promise<void> {
  const full = resolveKey(key);
  if (full === mediaDir() || full === privateDir() || full === root() || full === tmpDir()) {
    throw ApiError.badRequest('Invalid storage key', 'INVALID_STORAGE_KEY');
  }
  await deleteFile(full);
}

export type StoredFile = {
  key: string;
  filename: string;
  sizeBytes: number;
  uploadedAt: string;
};

export async function listPublicMedia(): Promise<StoredFile[]> {
  ensureDirs();
  const entries = await readdir(mediaDir(), { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const info = await stat(path.join(mediaDir(), entry.name));
        return {
          key: `media/${entry.name}`,
          filename: entry.name,
          sizeBytes: info.size,
          uploadedAt: info.mtime.toISOString(),
        };
      }),
  );
  return files.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

let usageCache: { at: number; bytes: number } | null = null;
const USAGE_CACHE_MS = 30_000;

export function invalidateUsageCache(): void {
  usageCache = null;
}

async function walkSize(dir: string): Promise<number> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let total = 0;
  for (const entry of entries) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await walkSize(target);
    else if (entry.isFile()) {
      try {
        total += (await stat(target)).size;
      } catch {
        // File disappeared mid-scan; ignore.
      }
    }
  }
  return total;
}

export async function usedBytes(): Promise<number> {
  if (usageCache && Date.now() - usageCache.at < USAGE_CACHE_MS) return usageCache.bytes;
  const bytes = await walkSize(root());
  usageCache = { at: Date.now(), bytes };
  return bytes;
}

/** Throws 507 when accepting another `extraBytes` would exceed the disk cap. */
export async function assertWithinDiskLimit(extraBytes: number): Promise<void> {
  const used = await usedBytes();
  if (used + extraBytes > env.MEDIA_DISK_LIMIT_BYTES) {
    throw ApiError.insufficientStorage(
      `Media storage limit reached (${Math.round(env.MEDIA_DISK_LIMIT_BYTES / 1024 / 1024)} MB)`,
    );
  }
}
