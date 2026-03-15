import test from 'node:test';
import assert from 'node:assert/strict';

import {
  detectLanguageForText,
  guessLanguageFromScript
} from '../src/shared/translator/detect-language.js';

test('guessLanguageFromScript detects Cyrillic', () => {
  assert.equal(guessLanguageFromScript('\u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440'), 'ru');
});

test('guessLanguageFromScript detects CJK and ASCII fallback', () => {
  assert.equal(guessLanguageFromScript('\u65e5\u672c\u8a9e\u306e\u6587\u7ae0'), 'ja');
  assert.equal(guessLanguageFromScript('Simple browser text'), 'en');
});

test('detectLanguageForText falls back correctly for multiple languages', async () => {
  assert.equal(await detectLanguageForText('\u0645\u0631\u062d\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645'), 'ar');
  assert.equal(await detectLanguageForText('Bonjour, ou est la bibliotheque?'), 'fr');
  assert.equal(await detectLanguageForText('Istanbul guzel bir sehir'), 'tr');
  assert.equal(await detectLanguageForText('Simple browser text'), 'en');
});
