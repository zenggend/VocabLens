export const ERROR_CODES = Object.freeze({
  NO_NETWORK: 'NO_NETWORK',
  TRANSLATION_UNAVAILABLE: 'TRANSLATION_UNAVAILABLE',
  API_ERROR: 'API_ERROR',
  TIMEOUT: 'TIMEOUT',
  UNKNOWN_LANGUAGE: 'UNKNOWN_LANGUAGE',
  EMPTY_RESPONSE: 'EMPTY_RESPONSE',
  OCR_KEY_MISSING: 'OCR_KEY_MISSING',
  OCR_IMAGE_TOO_LARGE: 'OCR_IMAGE_TOO_LARGE',
  OCR_NO_TEXT: 'OCR_NO_TEXT',
  OCR_ERROR: 'OCR_ERROR',
  OCR_TIMEOUT: 'OCR_TIMEOUT',
  OCR_LIMIT: 'OCR_LIMIT',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  VALIDATION: 'VALIDATION',
  INTERNAL: 'INTERNAL'
});

export function createAppError(code, message, details = {}) {
  return {
    code,
    message,
    details
  };
}

export function isAppError(value) {
  return Boolean(value && typeof value === 'object' && value.code && value.message);
}

export function toAppError(error, fallback) {
  if (isAppError(error)) {
    return error;
  }

  return createAppError(
    fallback.code,
    error?.message || fallback.message,
    fallback.details ?? {}
  );
}
