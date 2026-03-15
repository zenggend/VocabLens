import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { MESSAGE_TYPES } from '../src/shared/messaging/contracts.js';
import {
  detectLanguageForText,
  guessLanguageFromScript
} from '../src/shared/translator/detect-language.js';
import { buildVocabularyCsv } from '../src/shared/utils/csv.js';
import {
  classifySelection,
  normalizeForStorage,
  truncateForTranslation
} from '../src/shared/utils/text.js';

const root = process.cwd();
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));

const requiredPermissions = ['contextMenus', 'storage', 'tts', 'activeTab', 'scripting', 'tabs'];
for (const permission of requiredPermissions) {
  assert.ok(manifest.permissions.includes(permission), `Missing permission: ${permission}`);
}

const requiredAssets = [
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  manifest.options_page
].filter(Boolean);

for (const asset of requiredAssets) {
  assert.ok(existsSync(resolve(root, asset)), `Missing manifest asset: ${asset}`);
}

assert.equal(classifySelection('Browser').isWord, true);
assert.equal(classifySelection('browser extension').isPhrase, true);

assert.equal(
  normalizeForStorage('  Red Bull (2009-2010):   He used car #15  '),
  'Red Bull (2009-2010): He used car #15'
);

const truncation = truncateForTranslation('abcdefgh', 5);
assert.equal(truncation.text, 'abcde');
assert.equal(truncation.truncated, true);

assert.equal(guessLanguageFromScript('\u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440'), 'ru');
assert.equal(guessLanguageFromScript('\u65e5\u672c\u8a9e\u306e\u6587\u7ae0'), 'ja');
assert.equal(await detectLanguageForText('\u0645\u0631\u062d\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645'), 'ar');
assert.equal(await detectLanguageForText('Bonjour, ou est la bibliotheque?'), 'fr');
assert.equal(await detectLanguageForText('Istanbul guzel bir sehir'), 'tr');
assert.equal(await detectLanguageForText('Simple browser text'), 'en');

const csv = buildVocabularyCsv(
  [{ key: 'hello, world', translation: 'hi', count: 2, updatedAt: Date.UTC(2025, 0, 1) }],
  [{ key: 'line one', translation: 'line\ntwo', count: 1, updatedAt: Date.UTC(2025, 0, 2) }]
);
assert.ok(csv.includes('"hello, world"'));
assert.ok(csv.includes('"line\ntwo"'));

assert.ok(MESSAGE_TYPES.ENSURE_CONTENT_SCRIPT);
assert.ok(MESSAGE_TYPES.OCR_IMAGE_URL);
assert.ok(MESSAGE_TYPES.SAVE_VOCAB);

console.log('Local smoke passed: manifest, message contracts, text flows, language detection, and local utility coverage are consistent.');
