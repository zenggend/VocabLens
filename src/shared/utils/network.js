import { NETWORK_TIMEOUT_MS } from '../config.js';
import { ERROR_CODES, createAppError } from './errors.js';

export async function fetchWithTimeout(resource, options = {}, timeoutMs = NETWORK_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(resource, {
      ...options,
      signal: options.signal ?? controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export function mapFetchError(error, fallbackCode = ERROR_CODES.API_ERROR, fallbackMessage = 'Request failed.') {
  const message = String(error?.message || '');

  if (error?.name === 'AbortError') {
    return createAppError(ERROR_CODES.TIMEOUT, 'Request timeout.');
  }

  if (/Failed to fetch|NetworkError|network/i.test(message)) {
    return createAppError(ERROR_CODES.NO_NETWORK, 'No network connection or request was blocked.');
  }

  return createAppError(fallbackCode, fallbackMessage, { originalMessage: message });
}
