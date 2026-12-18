import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  FALLBACK_ADDON_VERSION,
  formatAddonVersion,
  resolveAddonVersion,
} from '../src/utils/addon-version.ts';

test('formatAddonVersion accepts optional v and rejects other shapes', () => {
  assert.equal(formatAddonVersion('12.1.9'), 'v12.1.9');
  assert.equal(formatAddonVersion('v12.1.10'), 'v12.1.10');
  assert.equal(formatAddonVersion(' V12.1.9 '), 'v12.1.9');
  assert.equal(formatAddonVersion('v12.1'), null);
  assert.equal(formatAddonVersion('12.1.9-rc.1'), null);
  assert.equal(formatAddonVersion('latest'), null);
  assert.equal(formatAddonVersion(''), null);
  assert.equal(formatAddonVersion(null), null);
});

test('resolveAddonVersion uses the last well-formed announced tag, else the shipped fallback', () => {
  assert.equal(resolveAddonVersion([]), `v${FALLBACK_ADDON_VERSION}`);
  assert.equal(resolveAddonVersion(['not-a-tag']), `v${FALLBACK_ADDON_VERSION}`);
  assert.equal(resolveAddonVersion(['v12.1.8', 'v12.1.10']), 'v12.1.10');
  assert.equal(resolveAddonVersion(['v12.1.8', 'skip-me', '12.1.11']), 'v12.1.11');
});

test('an empty announced-tag cache warns once and still returns the shipped fallback', () => {
  const warnings: string[] = [];
  const warn = (message: string) => { warnings.push(message); };
  assert.equal(resolveAddonVersion([], warn), `v${FALLBACK_ADDON_VERSION}`);
  assert.equal(resolveAddonVersion(['not-a-tag'], warn), `v${FALLBACK_ADDON_VERSION}`);
  assert.equal(warnings.length, 2);
  assert.equal(resolveAddonVersion(['12.1.11'], warn), 'v12.1.11');
  assert.equal(warnings.length, 2);
});

test('announced-tag readers pass the fallback warning through', () => {
  for (const rel of ['../src/discord/card-context.ts', '../src/rollout/live.ts']) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.match(src, /resolveAddonVersion\(loadAnnouncedTags\(\), warnAddonVersionFallback\)/);
  }
});

test('pinned FAQ source has no addon version v-token (version-check scans every src/ literal)', () => {
  const src = readFileSync(new URL('../src/embeds/cards.ts', import.meta.url), 'utf8');
  assert.equal(/\bv(\d+\.\d+\.\d+)\b/.test(src), false);
});
