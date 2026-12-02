import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { ensureDirs, tmpDir } from '../services/storage.service.js';

const MAX_UPLOAD_BYTES = Math.max(
  env.IMAGE_MAX_BYTES,
  env.DOCUMENT_MAX_BYTES,
  env.VIDEO_MAX_BYTES,
);

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    // Re-create on demand: cleanups may remove the folder.
    ensureDirs();
    callback(null, tmpDir());
  },
  filename: (_req, _file, callback) => {
    callback(null, `${crypto.randomUUID()}.upload`);
  },
});

export const uploadSingle = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
}).single('file');
