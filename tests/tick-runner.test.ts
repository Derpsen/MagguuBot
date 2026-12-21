import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTickRunner, settleWithin } from '../src/utils/tick-runner.ts';

function setup() {
  const logs: string[] = [];
  const log = { warn: (_: object, m: string) => void logs.push(m), error: (_: object, m: string) => void logs.push(m) };
  return { logs, runner: createTickRunner(log) };
}

test('drain waits until a tick that already posted has stored its state', async () => {
  const { runner } = setup();
  const steps: string[] = [];
  let posted!: () => void;
  runner.run('announcements', async () => {
    await new Promise<void>((r) => { posted = r; });
    steps.push('stored');
  }, 'failed');
  const drained = runner.drain().then(() => steps.push('drained'));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(steps, []);
  posted();
  await drained;
  assert.deepEqual(steps, ['stored', 'drained']);
});

test('overlapping runs of one key are skipped, other keys run, and a failure neither rejects nor blocks the key', async () => {
  const { runner, logs } = setup();
  let runs = 0;
  runner.run('a', async () => { runs++; throw new Error('boom'); }, 'a failed');
  runner.run('a', async () => { runs++; }, 'a failed');
  runner.run('b', async () => { runs++; }, 'b failed');
  await runner.drain();
  assert.equal(runs, 2);
  assert.deepEqual(logs, ['scheduler tick still running, skipping overlap', 'a failed']);
  runner.run('a', async () => { runs++; }, 'a failed');
  await runner.drain();
  assert.equal(runs, 3);
});

test('settleWithin reports the result and never waits longer than the limit', async () => {
  assert.equal(await settleWithin(Promise.resolve(), 1_000), true);
  assert.equal(await settleWithin(Promise.reject(new Error('x')), 1_000), true);
  assert.equal(await settleWithin(new Promise(() => {}), 10), false);
});

test('a synchronous throw is logged and releases the key', async () => {
  const { runner, logs } = setup();
  runner.run('a', () => { throw new Error('boom'); }, 'a failed');
  await runner.drain();
  runner.run('a', async () => {}, 'a failed');
  await runner.drain();
  assert.deepEqual(logs, ['a failed']);
});
