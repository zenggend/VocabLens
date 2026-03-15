/**
 * @typedef {Object} WordRecord
 * @property {string} key
 * @property {string} keyLower
 * @property {string} translation
 * @property {string} translationLower
 * @property {number} count
 * @property {number} createdAt
 * @property {number} updatedAt
 */

/**
 * @typedef {Object} PhraseRecord
 * @property {string} key
 * @property {string} keyLower
 * @property {string} translation
 * @property {string} translationLower
 * @property {number} count
 * @property {number} createdAt
 * @property {number} updatedAt
 * @property {'phrase'} kind
 */

/**
 * @typedef {Object} Settings
 * @property {boolean} showOverlay
 * @property {boolean} autoTranslate
 * @property {string} sourceLang
 * @property {string} targetLang
 * @property {string} ocrApiKey
 */

export const COLLECTIONS = Object.freeze({
  WORDS: 'words',
  PHRASES: 'phrases'
});

export const PHRASE_KINDS = Object.freeze({
  PHRASE: 'phrase'
});

export const SORT_MODES = Object.freeze({
  FREQUENCY: 'frequency',
  RECENT: 'recent',
  ALPHA: 'alpha'
});
