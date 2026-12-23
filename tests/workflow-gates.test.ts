import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('Trivy always rebuilds the runtime stage without widening the severity gate', () => {
  const src = readFileSync(new URL('../.github/workflows/docker-scan.yml', import.meta.url), 'utf8');
  assert.match(src, /no-cache-filters: runtime\n/);
  assert.match(src, /severity: CRITICAL,HIGH/);
  assert.equal(src.includes('limit-severities-for-sarif'), false);
});

test('image scan gate reports on every PR and only scans image inputs', () => {
  const src = readFileSync(new URL('../.github/workflows/docker-scan.yml', import.meta.url), 'utf8');
  const on = src.slice(src.indexOf('\non:'), src.indexOf('\njobs:'));
  assert.equal(/^\s+paths:/m.test(on), false);
  assert.match(src, /name: image scan gate/);
  assert.match(src, /if: needs\.changes\.outputs\.image == 'true'/);
  assert.ok(src.includes(String.raw`grep -qxE 'Dockerfile|\.dockerignore|package\.json|package-lock\.json'`));
  assert.match(src, /case "\$SCAN" in success\|skipped\) exit 0 ;; \*\) exit 1 ;; esac/);
  assert.equal(src.includes('"${{'), false);
});

test('npm test and pre-push stay limited to two concurrent files', () => {
  const src = readFileSync(new URL('../.githooks/pre-push', import.meta.url), 'utf8');
  assert.match(src, /node --import tsx --test --test-concurrency=2 tests\/\*\.test\.ts/);
  assert.equal(/rl 900 npm test/.test(src), false);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: { test: string } };
  assert.equal(pkg.scripts.test, 'node --import tsx --test --test-concurrency=2 tests/*.test.ts');
});

test('CI keeps the typecheck job on docs-only diffs and skips npm only then', () => {
  const src = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(src, /name: typecheck \(node \$\{\{ matrix\.node \}\}\)/);
  assert.equal(src.includes('paths-ignore:'), false);
  assert.match(src, /python3 tools\/ci-docs-only\.py/);
  assert.match(src, /if: steps\.scope\.outputs\.docs_only != 'true'/);
  assert.match(src, /EVENT_NAME: \$\{\{ github\.event_name \}\}/);
  assert.equal(src.includes('"${{ github.'), false);
});
