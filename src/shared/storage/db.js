import { DB_NAME, DB_VERSION, STORES } from '../config.js';

let dbPromise;

export function openDatabase() {
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORES.WORDS)) {
        const wordsStore = db.createObjectStore(STORES.WORDS, { keyPath: 'key' });
        wordsStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        wordsStore.createIndex('count', 'count', { unique: false });
        wordsStore.createIndex('keyLower', 'keyLower', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.PHRASES)) {
        const phrasesStore = db.createObjectStore(STORES.PHRASES, { keyPath: 'key' });
        phrasesStore.createIndex('updatedAt', 'updatedAt', { unique: false });
        phrasesStore.createIndex('count', 'count', { unique: false });
        phrasesStore.createIndex('kind', 'kind', { unique: false });
        phrasesStore.createIndex('keyLower', 'keyLower', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.TRANSLATIONS)) {
        const translationsStore = db.createObjectStore(STORES.TRANSLATIONS, { keyPath: 'key' });
        translationsStore.createIndex('expiresAt', 'expiresAt', { unique: false });
        translationsStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
        db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

export async function getRecord(storeName, key) {
  const db = await openDatabase();
  return await new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putRecord(storeName, value) {
  const db = await openDatabase();
  return await new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readwrite').objectStore(storeName).put(value);
    request.onsuccess = () => resolve(value);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteRecord(storeName, key) {
  const db = await openDatabase();
  return await new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readwrite').objectStore(storeName).delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function clearStore(storeName) {
  const db = await openDatabase();
  return await new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readwrite').objectStore(storeName).clear();
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function getAllRecords(storeName) {
  const db = await openDatabase();
  return await new Promise((resolve, reject) => {
    const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result ?? []);
    request.onerror = () => reject(request.error);
  });
}
