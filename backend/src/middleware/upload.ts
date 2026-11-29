import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import { prepare, isFileTypeAllowed } from '../database';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Uploads land in a temp directory first; routes validate them and then move
// them into the configured storage (Object Storage or local disk) with
// storage.storeUploadedFile().
const TEMP_UPLOAD_DIR = path.join(UPLOAD_DIR, 'temp');
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(TEMP_UPLOAD_DIR)) {
      fs.mkdirSync(TEMP_UPLOAD_DIR, { recursive: true });
    }
    cb(null, TEMP_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

/**
 * Validates file upload dynamically against `file_type_config` database table.
 * Handles CSV MIME type inconsistencies (Excel, Google Sheets, text editors sending
 * application/vnd.ms-excel, text/plain, or application/octet-stream instead of text/csv).
 */
export async function validateUploadFileType(
  originalname: string,
  mimetype: string
): Promise<{ allowed: boolean; extension: string; effectiveMimeType: string; reason?: string }> {
  const ext = path.extname(originalname).replace(/^\./, '').toLowerCase();
  const rawMime = (mimetype || '').toLowerCase();

  // CSV MIME type quirks:
  // Browsers frequently send .csv files as application/vnd.ms-excel, text/plain, or application/octet-stream instead of text/csv.
  const isCsvExt = ext === 'csv';
  const isAmbiguousCsvMime = [
    'application/vnd.ms-excel',
    'text/plain',
    'application/octet-stream',
    'application/csv',
    'text/x-csv',
    'text/comma-separated-values',
    'text/csv',
  ].includes(rawMime);

  let effectiveMime = rawMime;
  if (isCsvExt && (isAmbiguousCsvMime || !rawMime)) {
    effectiveMime = 'text/csv';
  }

  // 1. Check physical file extension dynamically against file_type_config
  if (ext) {
    try {
      const entry = (await prepare(
        'SELECT enabled, mimeType FROM file_type_config WHERE extension = $1'
      ).get(ext)) as { enabled: boolean; mimeType: string } | undefined;

      if (entry) {
        if (!entry.enabled) {
          return {
            allowed: false,
            extension: ext,
            effectiveMimeType: effectiveMime,
            reason: `File type .${ext} is disabled by administrator`,
          };
        }
        return {
          allowed: true,
          extension: ext,
          effectiveMimeType: effectiveMime || entry.mimeType || 'application/octet-stream',
        };
      }
    } catch (dbErr) {
      console.warn('[UploadValidation] Error querying file_type_config by extension:', dbErr);
    }
  }

  // 2. Fallback check: check if MIME type is recognized and enabled in file_type_config
  if (effectiveMime && effectiveMime !== 'application/octet-stream') {
    try {
      const mimeEntry = (await prepare(
        'SELECT enabled, extension FROM file_type_config WHERE mimeType = $1'
      ).get(effectiveMime)) as { enabled: boolean; extension: string } | undefined;

      if (mimeEntry) {
        if (!mimeEntry.enabled) {
          return {
            allowed: false,
            extension: ext || mimeEntry.extension,
            effectiveMimeType: effectiveMime,
            reason: `MIME type ${effectiveMime} is disabled by administrator`,
          };
        }
        return {
          allowed: true,
          extension: ext || mimeEntry.extension,
          effectiveMimeType: effectiveMime,
        };
      }
    } catch (dbErr) {
      console.warn('[UploadValidation] Error querying file_type_config by mimeType:', dbErr);
    }
  }

  // 3. Fallback check: query isFileTypeAllowed
  const isAllowed = await isFileTypeAllowed(ext);
  return {
    allowed: isAllowed,
    extension: ext,
    effectiveMimeType: effectiveMime,
    reason: isAllowed ? undefined : `File type .${ext} is not allowed`,
  };
}

export const fileFilter = (
  _req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  validateUploadFileType(file.originalname, file.mimetype)
    .then((result) => {
      if (!result.allowed) {
        const error: any = new Error(result.reason || `File type .${result.extension} is not allowed`);
        error.status = 400;
        cb(error);
      } else {
        // Correct/normalize MIME type on the file object
        file.mimetype = result.effectiveMimeType;
        cb(null, true);
      }
    })
    .catch((err) => {
      console.error('[UploadValidation] fileFilter unexpected error:', err);
      // Fallback: if extension is CSV, allow it
      const ext = path.extname(file.originalname).replace(/^\./, '').toLowerCase();
      if (ext === 'csv') {
        file.mimetype = 'text/csv';
        cb(null, true);
      } else {
        cb(err);
      }
    });
};

export function fixOriginalName(originalname: string): string {
  return Buffer.from(originalname, 'latin1').toString('utf8');
}

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE || String(500 * 1024 * 1024), 10),
  },
});

export const UPLOAD_DIR_PATH = UPLOAD_DIR;
