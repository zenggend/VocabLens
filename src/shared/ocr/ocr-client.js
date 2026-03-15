import { OCR_TIMEOUT_MS } from '../config.js';
import { ERROR_CODES, createAppError } from '../utils/errors.js';
import { fetchWithTimeout, mapFetchError } from '../utils/network.js';
import { imageUrlToBase64Png } from './image-pipeline.js';

function mapOcrApiError(message) {
  const normalized = String(message || '').toLowerCase();

  if (normalized.includes('maximum number of requests') || normalized.includes('limit')) {
    return createAppError(ERROR_CODES.OCR_LIMIT, 'API limit exceeded.');
  }

  if (normalized.includes('timeout')) {
    return createAppError(ERROR_CODES.OCR_TIMEOUT, 'Request timeout.');
  }

  if (normalized.includes('file size') || normalized.includes('too large')) {
    return createAppError(ERROR_CODES.OCR_IMAGE_TOO_LARGE, 'Image is too large.');
  }

  return createAppError(ERROR_CODES.OCR_ERROR, 'OCR processing error.', { rawMessage: message });
}

function collectParsedText(data) {
  const combined = data?.ParsedResults?.map((entry) => entry.ParsedText || '').join('\n').trim();
  if (!combined) {
    throw createAppError(ERROR_CODES.OCR_NO_TEXT, 'No text found in image.');
  }

  return combined;
}

async function requestOcr(base64Image, apiKey, language) {
  const formData = new FormData();
  formData.set('base64Image', base64Image);
  formData.set('language', language || 'eng');
  formData.set('isOverlayRequired', 'false');
  formData.set('OCREngine', '2');

  let response;
  try {
    response = await fetchWithTimeout('https://api.ocr.space/parse/image', {
      method: 'POST',
      headers: {
        apikey: apiKey
      },
      body: formData
    }, OCR_TIMEOUT_MS);
  } catch (error) {
    const mapped = mapFetchError(error, ERROR_CODES.OCR_ERROR, 'OCR request failed.');
    if (mapped.code === ERROR_CODES.TIMEOUT) {
      throw createAppError(ERROR_CODES.OCR_TIMEOUT, 'Request timeout.');
    }
    throw mapped;
  }

  if (response.status === 429) {
    throw createAppError(ERROR_CODES.OCR_LIMIT, 'API limit exceeded.');
  }

  if (!response.ok) {
    throw createAppError(ERROR_CODES.OCR_ERROR, `OCR request failed with HTTP ${response.status}.`);
  }

  const data = await response.json();

  if (data?.IsErroredOnProcessing) {
    const rawMessage = Array.isArray(data?.ErrorMessage)
      ? data.ErrorMessage.join(' ')
      : data?.ErrorMessage || data?.ErrorDetails;
    throw mapOcrApiError(rawMessage);
  }

  return {
    text: collectParsedText(data)
  };
}

export async function performOcrFromSource(input) {
  if (!input.apiKey) {
    throw createAppError(
      ERROR_CODES.OCR_KEY_MISSING,
      'OCR API key is not set. Open settings and add your OCR.space API key.'
    );
  }

  const base64Image = input.base64Image || await imageUrlToBase64Png(input.imageUrl);
  return await requestOcr(base64Image, input.apiKey, 'eng');
}
