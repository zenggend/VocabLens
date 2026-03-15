import { POPUP_RETRY_DELAYS } from '../config.js';
import { createAppError, ERROR_CODES, isAppError } from '../utils/errors.js';

export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createSuccessResponse(data = {}) {
  return { ok: true, data };
}

export function createErrorResponse(error) {
  const normalized = isAppError(error)
    ? error
    : createAppError(ERROR_CODES.INTERNAL, error?.message || 'Unexpected error.');

  return { ok: false, error: normalized };
}

export function unwrapResponse(response) {
  if (!response) {
    throw createAppError(ERROR_CODES.INTERNAL, 'Empty response from extension.');
  }

  if (response.ok) {
    return response.data;
  }

  throw response.error || createAppError(ERROR_CODES.INTERNAL, 'Extension request failed.');
}

export function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(createAppError(ERROR_CODES.INTERNAL, chrome.runtime.lastError.message));
        return;
      }

      resolve(response);
    });
  });
}

export async function sendRuntimeMessageWithRetry(message, options = {}) {
  const delays = options.delays ?? POPUP_RETRY_DELAYS;
  let lastError;

  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      const response = await sendRuntimeMessage(message);
      return unwrapResponse(response);
    } catch (error) {
      lastError = error;
      if (attempt < delays.length) {
        await delay(delays[attempt]);
      }
    }
  }

  throw lastError;
}

export function sendTabMessage(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) {
        reject(createAppError(ERROR_CODES.INTERNAL, chrome.runtime.lastError.message));
        return;
      }

      resolve(response);
    });
  });
}
