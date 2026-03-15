/*
 * translator.js
 *
 * Implements translation logic with caching and rate limiting. Translations are
 * resolved using MyMemory first and fall back to LibreTranslate if MyMemory
 * fails or returns no data. The module also performs automatic language
 * detection via chrome.i18n.detectLanguage when the source language is set
 * to 'auto'.
 */

import { getTranslationCache, setTranslationCache } from './storage.js';

// Rate limit between requests (milliseconds)
const RATE_DELAY = 700;
let queue = [];
let lastCall = 0;
let processing = false;

/**
 * Main translation function. It returns a promise that resolves with an
 * object containing either a 'translation' property or an 'error'
 * property. The translation logic respects caching and rate limiting.
 *
 * @param {string} text
 * @param {string} sourceLang
 * @param {string} targetLang
 * @returns {Promise<{translation: string, error?: string}>}
 */
export function translate(text, sourceLang, targetLang) {
  text = (text || '').trim();
  if (!text) {
    return Promise.resolve({ translation: '' });
  }
  return new Promise((resolve) => {
    const item = { text, sourceLang, targetLang, resolve };
    queue.push(item);
    processQueue();
  });
}

async function processQueue() {
  if (processing) return;
  processing = true;
  while (queue.length) {
    const { text, sourceLang, targetLang, resolve } = queue.shift();
    try {
      // Determine source language if auto
      let actualSource = sourceLang;
      if (!sourceLang || sourceLang === 'auto') {
        actualSource = await detectLanguage(text);
      }
      const key = `${actualSource}|${targetLang}|${text}`;
      const cached = await getTranslationCache(key);
      if (cached) {
        resolve({ translation: cached.translation });
        continue;
      }
      // Respect rate limit
      const waitTime = Math.max(0, RATE_DELAY - (Date.now() - lastCall));
      if (waitTime > 0) {
        await new Promise((r) => setTimeout(r, waitTime));
      }
      lastCall = Date.now();
      // Attempt MyMemory first
      let result = await translateWithMyMemory(text, actualSource, targetLang);
      if (!result || !result.translation) {
        // Fallback to LibreTranslate
        result = await translateWithLibre(text, actualSource, targetLang);
      }
      if (result && result.translation) {
        await setTranslationCache(key, { translation: result.translation });
        resolve({ translation: result.translation });
      } else {
        resolve({ translation: '', error: result?.error || 'Translation unavailable' });
      }
    } catch (err) {
      resolve({ translation: '', error: err?.message || 'Translation error' });
    }
  }
  processing = false;
}

/**
 * Uses Chrome's built-in language detection to infer the source language. When
 * detection fails, defaults to 'auto'.
 *
 * @param {string} text
 * @returns {Promise<string>}
 */
async function detectLanguage(text) {
  try {
    const result = await chrome.i18n.detectLanguage(text);
    if (result && result.languages && result.languages.length) {
      return result.languages[0].language;
    }
  } catch (err) {
    console.warn('Language detection failed', err);
  }
  return 'auto';
}

/**
 * Calls MyMemory translation API. Returns {translation} or {error}.
 *
 * @param {string} text
 * @param {string} source
 * @param {string} target
 */
async function translateWithMyMemory(text, source, target) {
  try {
    const encoded = encodeURIComponent(text);
    const langpair = `${source}|${target}`;
    const url = `https://api.mymemory.translated.net/get?q=${encoded}&langpair=${langpair}`;
    const response = await fetch(url);
    if (!response.ok) {
      return { error: 'Network error' };
    }
    const data = await response.json();
    if (data.responseStatus === 200 && data.responseData) {
      const translation = data.responseData.translatedText;
      if (translation) {
        return { translation };
      }
    }
    // Check for error messages in MyMemory response
    if (data.responseDetails) {
      return { error: data.responseDetails };
    }
    return { error: 'No translation' };
  } catch (err) {
    return { error: err.message || 'MyMemory error' };
  }
}

/**
 * Calls LibreTranslate API. Returns {translation} or {error}.
 *
 * @param {string} text
 * @param {string} source
 * @param {string} target
 */
async function translateWithLibre(text, source, target) {
  try {
    // Use the hosted instance at libretranslate.com. The API accepts POST with form data.
    const url = 'https://libretranslate.com/translate';
    const params = new URLSearchParams();
    params.append('q', text);
    params.append('source', source);
    params.append('target', target);
    params.append('format', 'text');
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    if (!response.ok) {
      return { error: 'Network error' };
    }
    const data = await response.json();
    if (data && data.translatedText) {
      return { translation: data.translatedText };
    }
    return { error: data?.error || 'No translation' };
  } catch (err) {
    return { error: err.message || 'LibreTranslate error' };
  }
}

// Expose individual translators for testing if needed
export {
  detectLanguage,
  translateWithMyMemory,
  translateWithLibre
};