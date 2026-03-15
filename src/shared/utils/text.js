import { MAX_SELECTION_CHARS, OCR_TRANSLATION_CHARS } from '../config.js';

const WORD_PATTERN = /[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu;

export function normalizeWhitespace(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeForStorage(text) {
  return normalizeWhitespace(text);
}

export function isSelectionTooLong(text, maxLength = MAX_SELECTION_CHARS) {
  return String(text ?? '').trim().length > maxLength;
}

export function truncateForTranslation(text, maxLength = OCR_TRANSLATION_CHARS) {
  const normalized = String(text ?? '').trim();
  if (normalized.length <= maxLength) {
    return { text: normalized, truncated: false };
  }

  return {
    text: normalized.slice(0, maxLength),
    truncated: true
  };
}

export function classifySelection(text) {
  const normalized = normalizeForStorage(text);
  const tokens = tokenizeWords(normalized);
  return {
    normalized,
    isWord: tokens.length === 1 && normalized === tokens[0],
    isPhrase: tokens.length > 1
  };
}

export function tokenizeWords(text) {
  return String(text ?? '').match(WORD_PATTERN) ?? [];
}

export function splitOcrLines(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function tokeniseForDisplay(text) {
  const tokens = [];
  const source = String(text ?? '');
  let current = '';

  for (const char of source) {
    if (/\s/.test(char)) {
      if (current) {
        tokens.push({ value: current, kind: 'word' });
        current = '';
      }
      tokens.push({ value: char, kind: 'space' });
    } else {
      current += char;
    }
  }

  if (current) {
    tokens.push({ value: current, kind: 'word' });
  }

  return tokens;
}

export function formatRelativeDate(timestamp) {
  if (!timestamp) {
    return '';
  }

  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}
