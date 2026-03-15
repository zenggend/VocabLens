export const EXTENSION_NAME = 'VocabLens';

export const DB_NAME = 'vocab-lens-db';
export const DB_VERSION = 2;

export const STORES = Object.freeze({
  WORDS: 'words',
  PHRASES: 'phrases',
  TRANSLATIONS: 'translations',
  SETTINGS: 'settings',
  META: 'meta'
});

export const MAX_SELECTION_CHARS = 1000;
export const OCR_TRANSLATION_CHARS = 1000;
export const TRANSLATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const TRANSLATION_RATE_DELAY_MS = 700;
export const NETWORK_TIMEOUT_MS = 12000;
export const OCR_TIMEOUT_MS = 30000;
export const MAX_OCR_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_OCR_PIXELS = 16_000_000;
export const MAX_OCR_CANVAS_EDGE = 3200;
export const POPUP_RETRY_DELAYS = [180, 360, 720];

export const DEFAULT_SETTINGS = Object.freeze({
  showOverlay: true,
  autoTranslate: true,
  sourceLang: 'auto',
  targetLang: 'ru',
  ocrApiKey: ''
});
