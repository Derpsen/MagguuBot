import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

// Pins what the scheduler registers (intervals, optional ticks, full cleanup) without running a single tick.
const dir = mkdtempSync(join(tmpdir(), 'magguu-scheduler-'));
process.env.DISCORD_TOKEN ??= 'test-token-not-used';
process.env.DISCORD_CLIENT_ID ??= '1498095100000000001';
process.env.DISCORD_GUILD_ID ??= '1400000000000000099';
process.env.WEBHOOK_SECRET ??= 'test-secret-0123456789abcdef';
process.env.DATABASE_PATH = join(dir, 'bot.db');
process.env.LOG_LEVEL = 'fatal';
process.env.WOW_BLUE_TRACKER_URL = 'https://example.org/feed';
process.env.MAGGUUUI_READ_TOKEN = 'read-token-not-used';
process.env.ADDON_RELEASE_POLL_MINUTES = '7';

const { config } = await import('../src/config.ts');
const { startScheduler, stopScheduler } = await import('../src/discord/scheduler.ts');

const real = { setInterval, clearInterval, setImmediate };
after(() => Object.assign(globalThis, real));
let seq = 0;
const live = new Map<number, number>();
let boots = 0;
Object.assign(globalThis, {
  setInterval: (_fn: () => void, ms: number) => { live.set(++seq, ms); return seq; },
  clearInterval: (id: number) => { live.delete(id); },
  setImmediate: () => { boots++; },
});
const minutes = (): number[] => [...live.values()].map((ms) => ms / 60_000).sort((a, b) => a - b);

const ALWAYS = [
  0.5, 0.5, 0.5, 0.5, 0.5, 0.5, // reminders, raid reminders, announcements, giveaways, Plex pause flush, Plex card
  1, 1, 1, 1, 1, // countdowns, movie night, download live, webhook retry, stale Plex sessions
  2, 4, 5, // channel topics, FAQ top, new-added digest
  15, 15, 15, 15, // RSS, birthdays, server health, welcome counter
  30, 30, // ticket auto-close, Plex weekly
  60, 60, 60, 60, 60, 60, // website FAQ, weekly digest, backup, Plex activity cleanup, unseen report, self-check
];
const sorted = (values: number[]): number[] => [...values].sort((a, b) => a - b);

test('every tick keeps its interval, starting twice adds nothing, stopping clears all of them', () => {
  startScheduler();
  assert.deepEqual(minutes(), sorted([...ALWAYS, 15, 7])); // + Blue Tracker, addon release poll
  assert.equal(boots, 1);
  startScheduler();
  assert.equal(live.size, ALWAYS.length + 2);
  assert.equal(boots, 1);
  stopScheduler();
  assert.equal(live.size, 0);
});

test('Blue Tracker and the addon release poll only run when configured; the scheduler can start again', () => {
  Object.assign(config, { WOW_BLUE_TRACKER_URL: undefined, MAGGUUUI_READ_TOKEN: undefined });
  startScheduler();
  assert.deepEqual(minutes(), sorted(ALWAYS));
  stopScheduler();
  assert.equal(live.size, 0);
});
