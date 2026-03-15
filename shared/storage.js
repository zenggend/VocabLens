/*
 * storage.js
 *
 * This module encapsulates all IndexedDB logic for the VocabLens extension.
 * It exposes helper functions for managing words, phrases, translations and
 * settings. By centralising data access in this module we make it easier to
 * reason about the behaviour of the extension and ensure that all parts of
 * the system use the same persistence layer.
 */

const DB_NAME = 'vocabLensDB';
const DB_VERSION = 1;
let dbPromise;

/**
 * Opens the IndexedDB database, creating stores if necessary. This function
 * returns a promise that resolves with the database instance. It caches the
 * promise so that subsequent calls reuse the same connection.
 */
function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      // Words store: individual words keyed by the word text
      if (!db.objectStoreNames.contains('words')) {
        const store = db.createObjectStore('words', { keyPath: 'key' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('count', 'count', { unique: false });
      }
      // Phrases store: phrases and ngrams keyed by the phrase text
      if (!db.objectStoreNames.contains('phrases')) {
        const store = db.createObjectStore('phrases', { keyPath: 'key' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
        store.createIndex('count', 'count', { unique: false });
        store.createIndex('kind', 'kind', { unique: false });
      }
      // Translations store: caches translations by composite key
      if (!db.objectStoreNames.contains('translations')) {
        const store = db.createObjectStore('translations', { keyPath: 'key' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      // Settings store: key/value pairs for settings
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error);
    };
  });
  return dbPromise;
}

/**
 * Utility for performing a transaction on one or more object stores. The
 * callback receives the transaction and should perform the necessary
 * operations. Returns a promise that resolves when the transaction
 * completes.
 *
 * @param {string[]} storeNames
 * @param {'readonly'|'readwrite'} mode
 * @param {(tx) => void} callback
 */
async function withTransaction(storeNames, mode, callback) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    callback(tx);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * Retrieves a record from the specified store by key.
 * @param {string} storeName
 * @param {string} key
 * @returns {Promise<any>}
 */
async function getRecord(storeName, key) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([storeName], 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Puts (inserts or updates) a record into the specified store.
 * @param {string} storeName
 * @param {any} value
 * @returns {Promise<void>}
 */
async function putRecord(storeName, value) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([storeName], 'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.put(value);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Deletes a record from the specified store by key.
 * @param {string} storeName
 * @param {string} key
 * @returns {Promise<void>}
 */
async function deleteRecord(storeName, key) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([storeName], 'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Retrieves all records from a store. Optionally accepts an index name
 * and direction for sorting.
 * @param {string} storeName
 * @param {string} [index]
 * @param {'next'|'prev'} [direction]
 * @returns {Promise<any[]>}
 */
async function getAllRecords(storeName, index, direction = 'prev') {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([storeName], 'readonly');
    const store = tx.objectStore(storeName);
    const source = index ? store.index(index) : store;
    const request = source.openCursor(null, direction);
    const results = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        results.push(cursor.value);
        cursor.continue();
      } else {
        resolve(results);
      }
    };
    request.onerror = () => reject(request.error);
  });
}

// --- Translation cache operations ---

const TRANSLATION_TTL = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

/**
 * Gets a cached translation by its composite key.
 * @param {string} key
 * @returns {Promise<{translation: string, updatedAt: number} | undefined>}
 */
async function getTranslationCache(key) {
  const record = await getRecord('translations', key);
  if (!record) return undefined;
  const isFresh = Date.now() - record.updatedAt < TRANSLATION_TTL;
  return isFresh ? record : undefined;
}

/**
 * Stores a translation in the cache. The key should be the composite
 * source|target|text identifier and the value should contain at least
 * the translated text. updatedAt will be set automatically.
 * @param {string} key
 * @param {{translation: string}} data
 */
async function setTranslationCache(key, data) {
  const record = {
    key,
    translation: data.translation,
    updatedAt: Date.now()
  };
  await putRecord('translations', record);
}

// --- Vocabulary operations ---

/**
 * Saves a word or phrase to the appropriate store. It deduplicates existing
 * entries by key and updates the count and updatedAt fields accordingly.
 *
 * @param {string} text
 * @param {string} translation
 * @param {boolean} isPhrase Whether the entry is a phrase (true) or single word (false)
 * @param {string} [kind] Optional kind for phrases ('phrase' or 'ngram')
 */
async function saveVocabulary(text, translation, isPhrase, kind = 'phrase') {
  const storeName = isPhrase ? 'phrases' : 'words';
  const existing = await getRecord(storeName, text);
  const now = Date.now();
  if (existing) {
    existing.count = (existing.count || 0) + 1;
    existing.updatedAt = now;
    // Only update translation if we received a new one
    if (translation && translation !== existing.translation) {
      existing.translation = translation;
    }
    await putRecord(storeName, existing);
  } else {
    const record = {
      key: text,
      translation: translation || '',
      count: 1,
      createdAt: now,
      updatedAt: now
    };
    if (isPhrase) {
      record.kind = kind;
    }
    await putRecord(storeName, record);
  }
}

/**
 * Retrieves all words. Allows optional sorting by frequency (count), recency
 * (updatedAt) or alphabetically. Sorting is handled outside of IndexedDB
 * because sorting logic is fairly simple and the result set is typically
 * modest in size.
 *
 * @param {'frequency'|'recent'|'az'} sortBy
 * @returns {Promise<any[]>}
 */
async function getAllWords(sortBy = 'recent') {
  const records = await getAllRecords('words');
  return sortRecords(records, sortBy);
}

/**
 * Retrieves all phrases. Accepts the same sort options as getAllWords.
 * @param {'frequency'|'recent'|'az'} sortBy
 * @returns {Promise<any[]>}
 */
async function getAllPhrases(sortBy = 'recent') {
  const records = await getAllRecords('phrases');
  return sortRecords(records, sortBy);
}

function sortRecords(records, sortBy) {
  const sorted = [...records];
  if (sortBy === 'frequency') {
    sorted.sort((a, b) => (b.count || 0) - (a.count || 0));
  } else if (sortBy === 'recent') {
    sorted.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } else if (sortBy === 'az') {
    sorted.sort((a, b) => (a.key || '').localeCompare(b.key || ''));
  }
  return sorted;
}

/**
 * Deletes a vocabulary entry. Type determines whether to search in words or phrases.
 * @param {'word'|'phrase'} type
 * @param {string} key
 */
async function deleteVocabulary(type, key) {
  const storeName = type === 'phrase' ? 'phrases' : 'words';
  await deleteRecord(storeName, key);
}

/**
 * Deletes all vocabulary entries (words, phrases) and translations. This is used
 * for the Clear All feature in the popup. Note that settings are not deleted.
 */
async function clearAllVocabulary() {
  await withTransaction(['words', 'phrases', 'translations'], 'readwrite', tx => {
    tx.objectStore('words').clear();
    tx.objectStore('phrases').clear();
    tx.objectStore('translations').clear();
  });
}

// --- Settings operations ---

/**
 * Retrieves all settings as an object. If no settings are stored the
 * defaults are returned. Defaults mirror the specified behaviour in the
 * extension specification.
 *
 * @returns {Promise<Object>}
 */
async function getAllSettings() {
  const db = await openDatabase();
  const settings = {};
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['settings'], 'readonly');
    const store = tx.objectStore('settings');
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        settings[cursor.key] = cursor.value.value;
        cursor.continue();
      } else {
        resolve(applyDefaultSettings(settings));
      }
    };
    request.onerror = () => reject(request.error);
  });
}

const DEFAULT_SETTINGS = {
  showOverlay: true,
  autoTranslate: true,
  sourceLang: 'auto',
  targetLang: 'en',
  saveNgramsForPhrases: false,
  ocrApiKey: '',
  ocrLang: 'eng'
};

function applyDefaultSettings(current) {
  const result = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(current)) {
    result[key] = current[key];
  }
  return result;
}

/**
 * Retrieves a single setting value. Defaults to the fallback if unset.
 * @param {string} key
 * @returns {Promise<any>}
 */
async function getSetting(key) {
  const record = await getRecord('settings', key);
  if (record && 'value' in record) return record.value;
  return DEFAULT_SETTINGS[key];
}

/**
 * Saves a setting. Updates existing record or creates a new one.
 * Also syncs the value into chrome.storage.local for fast access from
 * content scripts. This helper should only be called from the background.
 * @param {string} key
 * @param {any} value
 */
async function setSetting(key, value) {
  await putRecord('settings', { key, value });
  // Sync into chrome.storage.local
  try {
    await chrome.storage.local.set({ [key]: value });
  } catch (e) {
    // In some contexts (e.g. testing) chrome.storage might not be available
    console.warn('Failed to sync setting to chrome.storage.local', e);
  }
}

/**
 * Syncs all settings from IndexedDB into chrome.storage.local. Should be
 * called on startup so that content scripts can quickly read settings without
 * opening IndexedDB from the page context.
 */
async function syncSettingsToLocalStorage() {
  const settings = await getAllSettings();
  try {
    await chrome.storage.local.set(settings);
  } catch (e) {
    console.warn('Failed to sync settings to chrome.storage.local', e);
  }
}

export {
  openDatabase,
  getTranslationCache,
  setTranslationCache,
  saveVocabulary,
  getAllWords,
  getAllPhrases,
  deleteVocabulary,
  clearAllVocabulary,
  getAllSettings,
  getSetting,
  setSetting,
  syncSettingsToLocalStorage
};