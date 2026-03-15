import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifySelection,
  normalizeForStorage,
  truncateForTranslation
} from '../src/shared/utils/text.js';

test('classifySelection distinguishes words and phrases', () => {
  assert.deepEqual(classifySelection('browser').isWord, true);
  assert.deepEqual(classifySelection('browser extension').isPhrase, true);
});

test('normalizeForStorage keeps full phrases instead of splitting them', () => {
  assert.equal(
    normalizeForStorage('  Red Bull (2009-2010):   He used car #15  '),
    'Red Bull (2009-2010): He used car #15'
  );
});

test('truncateForTranslation marks truncated text', () => {
  const result = truncateForTranslation('abcdef', 4);
  assert.equal(result.text, 'abcd');
  assert.equal(result.truncated, true);
});
