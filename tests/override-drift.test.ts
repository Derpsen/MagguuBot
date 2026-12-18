import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overrideChanges } from '../tools/override-drift.mjs';

test('overrideChanges lists only keys whose value differs and does not merge', () => {
  const base = { 'css-what': '8.1.0', ws: '8.23.1', cheerio: { undici: '7.30.2' } };
  const same = overrideChanges(base, { ...base });
  assert.deepEqual(same, []);
  const changed = overrideChanges(base, { ...base, 'css-what': '6.2.2', extra: '1' });
  assert.deepEqual(changed, [
    { key: 'css-what', base: '8.1.0', head: '6.2.2' },
    { key: 'extra', base: null, head: '1' },
  ]);
});
