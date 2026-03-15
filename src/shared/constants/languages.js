export const TRANSLATION_LANGUAGES = Object.freeze([
  { code: 'auto', label: 'Auto detect' },
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Russian' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'tr', label: 'Turkish' },
  { code: 'uk', label: 'Ukrainian' },
  { code: 'pl', label: 'Polish' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ar', label: 'Arabic' },
  { code: 'he', label: 'Hebrew' },
  { code: 'hi', label: 'Hindi' }
]);

const LANGUAGE_ALIASES = new Map([
  ['auto', 'auto'],
  ['eng', 'en'],
  ['en-us', 'en'],
  ['en-gb', 'en'],
  ['rus', 'ru'],
  ['ukr', 'uk'],
  ['pol', 'pl'],
  ['spa', 'es'],
  ['fra', 'fr'],
  ['fre', 'fr'],
  ['deu', 'de'],
  ['ger', 'de'],
  ['ita', 'it'],
  ['por', 'pt'],
  ['pt-br', 'pt'],
  ['pt-pt', 'pt'],
  ['tur', 'tr'],
  ['jpn', 'ja'],
  ['kor', 'ko'],
  ['chi', 'zh'],
  ['chi_sim', 'zh'],
  ['chi_tra', 'zh'],
  ['zho', 'zh'],
  ['cmn', 'zh'],
  ['heb', 'he'],
  ['iw', 'he'],
  ['ara', 'ar'],
  ['hin', 'hi']
]);

export function normalizeLanguageCode(code, options = {}) {
  const { allowAuto = false } = options;
  if (!code) {
    return allowAuto ? 'auto' : '';
  }

  const lowered = String(code).trim().toLowerCase().replace(/_/g, '-');
  if (!lowered) {
    return allowAuto ? 'auto' : '';
  }

  if (allowAuto && lowered === 'auto') {
    return 'auto';
  }

  if (LANGUAGE_ALIASES.has(lowered)) {
    return LANGUAGE_ALIASES.get(lowered);
  }

  if (lowered.startsWith('zh')) {
    return 'zh';
  }

  if (lowered.includes('-')) {
    return normalizeLanguageCode(lowered.split('-')[0], options);
  }

  return lowered;
}

export function getLanguageLabel(code, source = TRANSLATION_LANGUAGES) {
  const normalized = normalizeLanguageCode(code, { allowAuto: true });
  return source.find((entry) => normalizeLanguageCode(entry.code, { allowAuto: true }) === normalized)?.label ?? normalized;
}
