import type { UploadTokenPayload } from '../utils/mediaSigning.js';

declare global {
  namespace Express {
    interface Request {
      mediaToken?: UploadTokenPayload;
    }
  }
}

export {};
