import { TRANSLATION_RATE_DELAY_MS } from '../config.js';
import { normalizeLanguageCode } from '../constants/languages.js';
import { getCachedTranslation, setCachedTranslation } from '../storage/translation-cache-repo.js';
import { ERROR_CODES, createAppError } from '../utils/errors.js';
import { detectLanguageForText } from './detect-language.js';
import { translateWithLibre, translateWithMyMemory } from './providers.js';

let queueTail = Promise.resolve();
let lastNetworkStartedAt = 0;
const inflightTranslations = new Map();

function scheduleNetworkTask(task) {
  const nextTask = queueTail.then(async () => {
    const waitMs = Math.max(0, TRANSLATION_RATE_DELAY_MS - (Date.now() - lastNetworkStartedAt));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    lastNetworkStartedAt = Date.now();
    return await task();
  });

  queueTail = nextTask.catch(() => undefined);
  return nextTask;
}

export async function resolveSourceLanguage(text, sourceLang) {
  const preferred = normalizeLanguageCode(sourceLang, { allowAuto: true });
  if (preferred && preferred !== 'auto') {
    return preferred;
  }

  const detected = await detectLanguageForText(text);
  if (!detected) {
    throw createAppError(ERROR_CODES.UNKNOWN_LANGUAGE, 'Unknown source language.');
  }

  return detected;
}

export async function translateText(input) {
  const text = String(input.text ?? '').trim();
  if (!text) {
    throw createAppError(ERROR_CODES.VALIDATION, 'Nothing to translate.');
  }

  const sourceLang = await resolveSourceLanguage(text, input.sourceLang);
  const targetLang = normalizeLanguageCode(input.targetLang);

  if (!targetLang) {
    throw createAppError(ERROR_CODES.UNKNOWN_LANGUAGE, 'Unknown target language.');
  }

  if (sourceLang === targetLang) {
    return {
      translation: text,
      sourceLangResolved: sourceLang,
      provider: 'same-language',
      fromCache: false
    };
  }

  const cached = await getCachedTranslation(sourceLang, targetLang, text);
  if (cached) {
    return {
      translation: cached.translation,
      sourceLangResolved: sourceLang,
      provider: cached.provider,
      fromCache: true
    };
  }

  const cacheKey = `${sourceLang}|${targetLang}|${text}`;
  if (inflightTranslations.has(cacheKey)) {
    return inflightTranslations.get(cacheKey);
  }

  const pending = scheduleNetworkTask(async () => {
    const cachedAgain = await getCachedTranslation(sourceLang, targetLang, text);
    if (cachedAgain) {
      return {
        translation: cachedAgain.translation,
        sourceLangResolved: sourceLang,
        provider: cachedAgain.provider,
        fromCache: true
      };
    }

    let result;
    try {
      result = await translateWithMyMemory(text, sourceLang, targetLang);
    } catch (myMemoryError) {
      result = await translateWithLibre(text, sourceLang, targetLang);
      result.fallbackFrom = myMemoryError;
    }

    await setCachedTranslation({
      sourceLang,
      targetLang,
      text,
      translation: result.translation,
      provider: result.provider
    });

    return {
      translation: result.translation,
      sourceLangResolved: sourceLang,
      provider: result.provider,
      fromCache: false
    };
  });

  inflightTranslations.set(cacheKey, pending);

  try {
    return await pending;
  } finally {
    inflightTranslations.delete(cacheKey);
  }
}
