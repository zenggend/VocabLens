/*
 * ocr.js
 *
 * Provides an API for performing OCR on images using the OCR.space service. It
 * fetches images, converts them into PNG via an offscreen canvas and sends
 * the base64-encoded image to OCR.space. The module handles limits such as
 * file size and provides informative error messages.
 */

/**
 * Performs OCR on an image at the given URL. Requires an OCR.space API key.
 * @param {string} imageUrl
 * @param {string} apiKey
 * @param {string} lang Language code supported by OCR.space (e.g. 'eng')
 * @returns {Promise<{ text?: string, error?: string }>}
 */
export async function performOCR(imageUrl, apiKey, lang = 'eng') {
  if (!apiKey) {
    return { error: 'OCR API key is not set' };
  }
  try {
    // Fetch image as blob
    const response = await fetch(imageUrl);
    if (!response.ok) {
      return { error: 'Failed to fetch image' };
    }
    const blob = await response.blob();
    // Limit size to ~5MB
    const maxSize = 5 * 1024 * 1024;
    if (blob.size > maxSize) {
      return { error: 'Image is too large' };
    }
    // Decode image into a bitmap
    const bitmap = await createImageBitmap(blob);
    // Render bitmap onto offscreen canvas to convert format
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await canvas.convertToBlob({ type: 'image/png' });
    const arrayBuffer = await pngBlob.arrayBuffer();
    const base64Image = 'data:image/png;base64,' + arrayBufferToBase64(arrayBuffer);
    // Build form data for OCR API
    const formData = new FormData();
    formData.append('base64Image', base64Image);
    formData.append('language', lang);
    formData.append('isOverlayRequired', 'false');
    formData.append('OCREngine', '2');
    // Send request to OCR.space
    const ocrResponse = await fetch('https://api.ocr.space/parse/image', {
      method: 'POST',
      headers: {
        apikey: apiKey
      },
      body: formData
    });
    if (!ocrResponse.ok) {
      return { error: 'OCR request failed' };
    }
    const data = await ocrResponse.json();
    if (data.IsErroredOnProcessing) {
      const msg = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join(', ') : data.ErrorMessage;
      return { error: msg || 'OCR processing error' };
    }
    if (data.ParsedResults && data.ParsedResults.length > 0) {
      const text = data.ParsedResults.map(r => r.ParsedText).join('\n');
      if (!text.trim()) {
        return { error: 'No text found in image' };
      }
      return { text };
    }
    return { error: 'Empty OCR response' };
  } catch (err) {
    return { error: err.message || 'OCR error' };
  }
}

/**
 * Converts an ArrayBuffer into a base64 string. Used to prepare image data
 * for the OCR API.
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}