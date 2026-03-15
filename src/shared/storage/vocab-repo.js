import { STORES } from '../config.js';
import { COLLECTIONS, PHRASE_KINDS, SORT_MODES } from '../types/models.js';
import { classifySelection, normalizeForStorage } from '../utils/text.js';
import { clearStore, deleteRecord, getAllRecords, getRecord, putRecord } from './db.js';

function collectionToStore(collection) {
  return collection === COLLECTIONS.PHRASES ? STORES.PHRASES : STORES.WORDS;
}

function toSearchableRecord(base, kind) {
  return {
    ...base,
    keyLower: base.key.toLowerCase(),
    translationLower: String(base.translation ?? '').toLowerCase(),
    ...(kind ? { kind } : {})
  };
}

async function saveIntoStore(storeName, key, translation, kind) {
  const existing = await getRecord(storeName, key);
  const now = Date.now();

  if (existing) {
    const nextRecord = {
      ...existing,
      translation: translation || existing.translation || '',
      translationLower: String(translation || existing.translation || '').toLowerCase(),
      count: (existing.count || 0) + 1,
      updatedAt: now
    };

    await putRecord(storeName, nextRecord);
    return nextRecord;
  }

  const fresh = toSearchableRecord(
    {
      key,
      translation: translation || '',
      count: 1,
      createdAt: now,
      updatedAt: now
    },
    kind
  );

  await putRecord(storeName, fresh);
  return fresh;
}

export async function saveVocabularyEntry(input) {
  const text = normalizeForStorage(input.text);
  if (!text) {
    throw new Error('Nothing to save.');
  }

  const classification = classifySelection(text);
  const collection = input.collection
    ?? (classification.isPhrase ? COLLECTIONS.PHRASES : COLLECTIONS.WORDS);
  const storeName = collectionToStore(collection);
  const kind = collection === COLLECTIONS.PHRASES
    ? input.kind ?? PHRASE_KINDS.PHRASE
    : undefined;

  const primary = await saveIntoStore(storeName, text, input.translation ?? '', kind);

  return {
    collection,
    primary,
    saved: [primary]
  };
}

export async function getVocabularyCollection(collection, sortBy = SORT_MODES.RECENT) {
  const records = await getAllRecords(collectionToStore(collection));
  return sortRecords(records, sortBy);
}

export async function deleteVocabularyItem(collection, key) {
  await deleteRecord(collectionToStore(collection), key);
}

export async function clearVocabulary() {
  await Promise.all([
    clearStore(STORES.WORDS),
    clearStore(STORES.PHRASES),
    clearStore(STORES.TRANSLATIONS)
  ]);
}

export function sortRecords(records, sortBy = SORT_MODES.RECENT) {
  const next = [...records];

  if (sortBy === SORT_MODES.FREQUENCY) {
    next.sort((left, right) => (right.count || 0) - (left.count || 0));
    return next;
  }

  if (sortBy === SORT_MODES.ALPHA) {
    next.sort((left, right) => left.key.localeCompare(right.key));
    return next;
  }

  next.sort((left, right) => (right.updatedAt || 0) - (left.updatedAt || 0));
  return next;
}
