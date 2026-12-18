#!/usr/bin/env node
// Read-only: print package.json override keys that differ between this checkout and a git ref.
// Does not merge, rebase, or edit either side.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function overrideChanges(base, head) {
  const keys = new Set([...Object.keys(base ?? {}), ...Object.keys(head ?? {})]);
  const changes = [];
  for (const key of [...keys].sort()) {
    const left = base?.[key] ?? null;
    const right = head?.[key] ?? null;
    if (JSON.stringify(left) !== JSON.stringify(right)) changes.push({ key, base: left, head: right });
  }
  return changes;
}

function overrides(pkg) {
  return pkg?.overrides ?? {};
}

function main() {
  const ref = process.argv[2];
  if (!ref || ref.startsWith('-')) {
    console.error('usage: node tools/override-drift.mjs <git-ref>');
    process.exit(2);
  }
  const base = overrides(JSON.parse(readFileSync('package.json', 'utf8')));
  const headText = execFileSync('git', ['show', `${ref}:package.json`], { encoding: 'utf8' });
  const changes = overrideChanges(base, overrides(JSON.parse(headText)));
  if (changes.length === 0) {
    console.log(`${ref}: overrides match this checkout`);
    return;
  }
  for (const change of changes) {
    console.log(`${change.key}: checkout ${JSON.stringify(change.base)} -> ${ref} ${JSON.stringify(change.head)}`);
  }
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
