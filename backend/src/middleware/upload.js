import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';

const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads', 'private');

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

const documentStorage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const userFolder = req.user ? req.user._id.toString() : 'anonymous';
    const dest = path.join(UPLOAD_ROOT, userFolder);
    ensureDir(dest);
    cb(null, dest);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});

const DOC_MIME_ALLOWLIST = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const AUDIO_MIME_ALLOWLIST = new Set([
  'audio/webm',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/mp4',
  'video/webm',
]);

export const uploadDocument = multer({
  storage: documentStorage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (DOC_MIME_ALLOWLIST.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, JPG, PNG, and WEBP files are allowed'));
    }
  },
});

export const uploadAudio = multer({
  storage: documentStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.toLowerCase().split(';')[0].trim();
    if (AUDIO_MIME_ALLOWLIST.has(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported audio format. Please record or upload WebM, WAV, MP3, or OGG.'));
    }
  },
});
