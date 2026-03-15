import {
  MAX_OCR_CANVAS_EDGE,
  MAX_OCR_FILE_BYTES,
  MAX_OCR_PIXELS,
  OCR_TIMEOUT_MS
} from '../config.js';
import { ERROR_CODES, createAppError } from '../utils/errors.js';
import { fetchWithTimeout, mapFetchError } from '../utils/network.js';

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

function scaleDimensions(width, height) {
  const aspect = width / height;
  const pixelCount = width * height;

  if (pixelCount <= MAX_OCR_PIXELS && width <= MAX_OCR_CANVAS_EDGE && height <= MAX_OCR_CANVAS_EDGE) {
    return { width, height };
  }

  const scaleFromPixels = Math.sqrt(MAX_OCR_PIXELS / pixelCount);
  const scaleFromWidth = MAX_OCR_CANVAS_EDGE / width;
  const scaleFromHeight = MAX_OCR_CANVAS_EDGE / height;
  const scale = Math.min(scaleFromPixels, scaleFromWidth, scaleFromHeight);

  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale * (1 / aspect) * aspect))
  };
}

export async function fetchImageAsBlob(imageUrl) {
  let response;
  try {
    response = await fetchWithTimeout(imageUrl, {}, OCR_TIMEOUT_MS);
  } catch (error) {
    throw mapFetchError(error, ERROR_CODES.OCR_ERROR, 'Unable to fetch the image.');
  }

  if (!response.ok) {
    throw createAppError(ERROR_CODES.OCR_ERROR, `Image request failed with HTTP ${response.status}.`);
  }

  const blob = await response.blob();
  if (blob.size > MAX_OCR_FILE_BYTES) {
    throw createAppError(ERROR_CODES.OCR_IMAGE_TOO_LARGE, 'Image is too large.');
  }

  return blob;
}

export async function imageBlobToBase64Png(blob) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw createAppError(ERROR_CODES.OCR_ERROR, 'OCR processing error.');
  }

  const dimensions = scaleDimensions(bitmap.width, bitmap.height);
  const canvas = new OffscreenCanvas(dimensions.width, dimensions.height);
  const context = canvas.getContext('2d', { alpha: false });

  if (!context) {
    throw createAppError(ERROR_CODES.OCR_ERROR, 'OCR processing error.');
  }

  context.drawImage(bitmap, 0, 0, dimensions.width, dimensions.height);
  const pngBlob = await canvas.convertToBlob({ type: 'image/png' });

  if (pngBlob.size > MAX_OCR_FILE_BYTES) {
    throw createAppError(ERROR_CODES.OCR_IMAGE_TOO_LARGE, 'Image is too large.');
  }

  const buffer = await pngBlob.arrayBuffer();
  return `data:image/png;base64,${arrayBufferToBase64(buffer)}`;
}

export async function imageUrlToBase64Png(imageUrl) {
  const blob = await fetchImageAsBlob(imageUrl);
  return await imageBlobToBase64Png(blob);
}
