import test from 'node:test';
import assert from 'node:assert/strict';

import { buildVocabularyCsv } from '../src/shared/utils/csv.js';

test('buildVocabularyCsv escapes commas, quotes and new lines', () => {
  const csv = buildVocabularyCsv(
    [
      {
        key: 'hello, world',
        translation: 'He said "hi"',
        count: 2,
        updatedAt: Date.UTC(2025, 0, 1)
      }
    ],
    [
      {
        key: 'line one',
        translation: 'line\ntwo',
        count: 1,
        updatedAt: Date.UTC(2025, 0, 2)
      }
    ]
  );

  assert.match(csv, /"hello, world"/);
  assert.match(csv, /"He said ""hi"""/);
  assert.match(csv, /"line\ntwo"/);
});
