import { normalizeLanguageCode } from '../constants/languages.js';
import { detectChromeLanguage } from '../utils/chrome-api.js';

const SCRIPT_PATTERNS = [
  { code: 'ru', pattern: /\p{Script=Cyrillic}/u },
  { code: 'ja', pattern: /[\p{Script=Hiragana}\p{Script=Katakana}]/u },
  { code: 'ko', pattern: /\p{Script=Hangul}/u },
  { code: 'zh', pattern: /\p{Script=Han}/u },
  { code: 'ar', pattern: /\p{Script=Arabic}/u },
  { code: 'he', pattern: /\p{Script=Hebrew}/u },
  { code: 'hi', pattern: /\p{Script=Devanagari}/u },
  { code: 'el', pattern: /\p{Script=Greek}/u }
];

const LATIN_LANGUAGE_HINTS = [
  {
    code: 'fr',
    patterns: [/\bbonjour\b/i, /\bmerci\b/i, /\bbibliotheque\b/i, /\bfrancais\b/i, /\bavec\b/i, /\best\b/i, /\bou\b/i]
  },
  {
    code: 'tr',
    patterns: [/\bistanbul\b/i, /\bguzel\b/i, /\bsehir\b/i, /\bmerhaba\b/i, /\btesekkur\b/i, /\bcok\b/i, /\bdegil\b/i]
  },
  {
    code: 'es',
    patterns: [/\bhola\b/i, /\bgracias\b/i, /\bbiblioteca\b/i, /\busted\b/i, /\bporque\b/i, /\bpara\b/i]
  },
  {
    code: 'de',
    patterns: [/\bhallo\b/i, /\bdanke\b/i, /\bbibliothek\b/i, /\bund\b/i, /\bnicht\b/i, /\bbitte\b/i]
  }
];

function guessLatinLanguageByKeywords(text) {
  let bestMatch = { code: '', score: 0 };

  for (const language of LATIN_LANGUAGE_HINTS) {
    const score = language.patterns.reduce((sum, pattern) => sum + (pattern.test(text) ? 1 : 0), 0);
    if (score > bestMatch.score) {
      bestMatch = { code: language.code, score };
    }
  }

  return bestMatch.score >= 2 ? bestMatch.code : '';
}

export function guessLanguageFromScript(text) {
  const source = String(text ?? '');
  if (!source.trim()) {
    return '';
  }

  for (const entry of SCRIPT_PATTERNS) {
    if (entry.pattern.test(source)) {
      return entry.code;
    }
  }

  if (/[A-Za-z]/.test(source)) {
    const keywordGuess = guessLatinLanguageByKeywords(source);
    if (keywordGuess) {
      return keywordGuess;
    }

    if (/[\u00f1\u00bf\u00a1]/i.test(source)) {
      return 'es';
    }

    if (/[\u00e4\u00f6\u00fc\u00df]/i.test(source)) {
      return 'de';
    }

    if (/[\u00e7\u00e9\u00e8\u00ea\u00e0\u00f9\u0153]/i.test(source)) {
      return 'fr';
    }

    if (/[\u011f\u0131\u015f\u0130]/i.test(source)) {
      return 'tr';
    }

    return 'en';
  }

  return '';
}

export async function detectLanguageForText(text) {
  const source = String(text ?? '').trim();
  if (!source) {
    return '';
  }

  try {
    if (typeof chrome !== 'undefined' && chrome?.i18n?.detectLanguage) {
      const detection = await detectChromeLanguage(source);
      const candidate = detection?.languages?.find((entry) => entry.language && entry.language !== 'und');
      const normalized = normalizeLanguageCode(candidate?.language);
      if (normalized) {
        return normalized;
      }
    }
  } catch {
    // Best-effort fallback below.
  }

  return guessLanguageFromScript(source);
}
