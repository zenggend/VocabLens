import { STORES, TRANSLATION_CACHE_TTL_MS } from '../config.js';
import { deleteRecord, getRecord, putRecord } from './db.js';

export function buildTranslationCacheKey(sourceLang, targetLang, text) {
  return `${sourceLang}|${targetLang}|${text}`;
}

export async function getCachedTranslation(sourceLang, targetLang, text) {
  const key = buildTranslationCacheKey(sourceLang, targetLang, text);
  const record = await getRecord(STORES.TRANSLATIONS, key);

  if (!record) {
    return null;
  }

  if (record.expiresAt <= Date.now()) {
    await deleteRecord(STORES.TRANSLATIONS, key);
    return null;
  }

  return record;
}

export async function setCachedTranslation(entry) {
  const now = Date.now();
  const record = {
    ...entry,
    key: buildTranslationCacheKey(entry.sourceLang, entry.targetLang, entry.text),
    createdAt: now,
    updatedAt: now,
    expiresAt: now + TRANSLATION_CACHE_TTL_MS
  };

  await putRecord(STORES.TRANSLATIONS, record);

  return record;
}
