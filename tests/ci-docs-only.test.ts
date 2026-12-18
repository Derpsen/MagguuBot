import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

function docsOnly(paths: string[]): boolean {
  const run = spawnSync('python3', ['tools/ci-docs-only.py'], { input: paths.join('\n'), encoding: 'utf8' });
  assert.equal(run.status === 0 || run.status === 1, true, run.stderr);
  return run.status === 0;
}

test('docs-only is true only when every path is markdown or under docs/', () => {
  assert.equal(docsOnly(['AGENTS.md', 'docs/MEMORY-ARCHIVE.md', 'README.md']), true);
  assert.equal(docsOnly(['src/index.ts']), false);
  assert.equal(docsOnly(['AGENTS.md', 'src/index.ts']), false);
  assert.equal(docsOnly([]), false);
  assert.equal(docsOnly(['docs/not-markdown.txt']), true);
});
