import { normalizeLanguageCode } from '../constants/languages.js';
import { ERROR_CODES, createAppError } from '../utils/errors.js';
import { fetchWithTimeout, mapFetchError } from '../utils/network.js';

const LIBRE_ENDPOINTS = [
  'https://libretranslate.com/translate',
  'https://translate.argosopentech.com/translate'
];

function normalizeProviderLanguage(code, options = {}) {
  return normalizeLanguageCode(code, options);
}

function mapProviderStatus(provider, status) {
  if (status === 429) {
    return createAppError(ERROR_CODES.API_ERROR, `${provider} rate limit exceeded.`);
  }

  if (status >= 500) {
    return createAppError(ERROR_CODES.TRANSLATION_UNAVAILABLE, `${provider} is temporarily unavailable.`);
  }

  return createAppError(ERROR_CODES.API_ERROR, `${provider} returned HTTP ${status}.`);
}

export async function translateWithMyMemory(text, sourceLang, targetLang) {
  const source = normalizeProviderLanguage(sourceLang);
  const target = normalizeProviderLanguage(targetLang);

  if (!source || !target) {
    throw createAppError(ERROR_CODES.UNKNOWN_LANGUAGE, 'Unknown language code.');
  }

  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', text);
  url.searchParams.set('langpair', `${source}|${target}`);

  let response;
  try {
    response = await fetchWithTimeout(url.toString());
  } catch (error) {
    throw mapFetchError(error, ERROR_CODES.TRANSLATION_UNAVAILABLE, 'MyMemory request failed.');
  }

  if (!response.ok) {
    throw mapProviderStatus('MyMemory', response.status);
  }

  const data = await response.json();
  const translation = data?.responseData?.translatedText?.trim();

  if (data?.responseStatus !== 200) {
    throw createAppError(
      ERROR_CODES.API_ERROR,
      data?.responseDetails || 'MyMemory returned an API error.',
      { provider: 'mymemory' }
    );
  }

  if (!translation) {
    throw createAppError(ERROR_CODES.EMPTY_RESPONSE, 'MyMemory returned an empty response.', {
      provider: 'mymemory'
    });
  }

  return {
    translation,
    provider: 'mymemory'
  };
}

export async function translateWithLibre(text, sourceLang, targetLang) {
  const source = normalizeProviderLanguage(sourceLang);
  const target = normalizeProviderLanguage(targetLang);
  let lastError = null;

  for (const endpoint of LIBRE_ENDPOINTS) {
    let response;
    try {
      response = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          q: text,
          source,
          target,
          format: 'text'
        })
      });
    } catch (error) {
      lastError = mapFetchError(error, ERROR_CODES.TRANSLATION_UNAVAILABLE, 'LibreTranslate request failed.');
      continue;
    }

    if (!response.ok) {
      lastError = mapProviderStatus('LibreTranslate', response.status);
      continue;
    }

    const data = await response.json();
    const translation = data?.translatedText?.trim();

    if (!translation) {
      lastError = createAppError(ERROR_CODES.EMPTY_RESPONSE, 'LibreTranslate returned an empty response.', {
        provider: 'libretranslate',
        endpoint
      });
      continue;
    }

    return {
      translation,
      provider: endpoint.includes('argosopentech') ? 'argostranslate' : 'libretranslate'
    };
  }

  throw lastError || createAppError(ERROR_CODES.TRANSLATION_UNAVAILABLE, 'LibreTranslate is unavailable.');
}
