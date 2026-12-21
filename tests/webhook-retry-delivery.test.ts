import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';

// Real webhook routes + real retry tick + real SQLite, fake Discord client: counts what would reach the channel.
const dir = mkdtempSync(join(tmpdir(), 'magguu-retry-'));
process.env.DISCORD_TOKEN ??= 'test-token-not-used';
process.env.DISCORD_CLIENT_ID ??= '1498095100000000001';
process.env.DISCORD_GUILD_ID ??= '1400000000000000099';
process.env.WEBHOOK_SECRET ??= 'test-secret-0123456789abcdef';
process.env.DATABASE_PATH = join(dir, 'bot.db');
process.env.LOG_LEVEL = 'fatal';
process.env.DISCORD_CHANNEL_HEALTH = '1400000000000000201';
process.env.DISCORD_CHANNEL_GRABS = '1400000000000000202';
process.env.DISCORD_CHANNEL_IMPORTS = '1400000000000000203';

const { asc } = await import('drizzle-orm');
const { db } = await import('../src/db/client.ts');
const { webhookEvents } = await import('../src/db/schema.ts');
const { setClient } = await import('../src/discord/client-ref.ts');
const { flushFeedBursts } = await import('../src/server/feed-bursts.ts');
const { runWebhookRetryTick } = await import('../src/server/webhook-retry.ts');
const { radarrWebhook } = await import('../src/server/webhooks/radarr.ts');
const { sonarrWebhook } = await import('../src/server/webhooks/sonarr.ts');

type Json = Record<string, unknown>;
const discord = { sent: [] as string[], edits: [] as string[], sendErrors: [] as unknown[], editErrors: [] as unknown[] };
let nextId = 1;

const titleOf = (payload: { embeds: Array<{ toJSON(): { title?: string; description?: string } }> }): string => {
  const e = payload.embeds[0]!.toJSON();
  return `${e.title ?? ''} ${e.description ?? ''}`;
};
const message = (id: string, channelId: string) => ({
  id,
  channelId,
  edit: async (payload: Parameters<typeof titleOf>[0] | Json) => {
    if (!('embeds' in payload)) return message(id, channelId);
    const err = discord.editErrors.shift();
    if (err) throw err;
    discord.edits.push(`${id}: ${titleOf(payload as never)}`);
    return message(id, channelId);
  },
});
const channel = (channelId: string) => ({
  id: channelId,
  isSendable: () => true,
  isTextBased: () => true,
  send: async (payload: never) => {
    const err = discord.sendErrors.shift();
    if (err) throw err;
    discord.sent.push(titleOf(payload));
    return message(`m${nextId++}`, channelId);
  },
  messages: { fetch: async (id: string) => message(id, channelId) },
});
setClient({ channels: { fetch: async (id: string) => channel(id) }, guilds: { cache: new Map() } } as never);

const outage = () => Object.assign(new Error('Service Unavailable'), { status: 503 });
const post = (route: typeof sonarrWebhook, body: Json) =>
  route.request('http://internal/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const originals = () => db.select().from(webhookEvents).orderBy(asc(webhookEvents.id)).all().filter((r) => r.replayOfEventId === null);
/** Runs every retry that could ever become due (1m, 5m, 15m, 1h, 6h), flushing held cards in between. */
const runAllRetries = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) {
    await runWebhookRetryTick(new Date(Date.now() + (i + 1) * 24 * 3_600_000));
    await flushFeedBursts();
  }
};

beforeEach(() => {
  discord.sent.length = discord.edits.length = discord.sendErrors.length = discord.editErrors.length = 0;
  db.delete(webhookEvents).run();
});

test('a delete card that failed once is retried exactly once, not re-held and re-posted by every later retry', async () => {
  discord.sendErrors.push(outage());
  await post(radarrWebhook, { eventType: 'MovieFileDelete', movie: { id: 1, title: 'Delete Me' } });
  await flushFeedBursts();
  assert.equal(discord.sent.length, 0);
  assert.equal(originals()[0]?.retryState, 'pending');

  await runAllRetries();
  assert.equal(discord.sent.length, 1);
  assert.equal(originals()[0]?.retryState, 'resolved');
});

test('a failed grab card is delivered by its first retry although the release is still in the dedupe window', async () => {
  discord.sendErrors.push(outage());
  await post(sonarrWebhook, {
    eventType: 'Grab', series: { id: 7, title: 'Retry Show' }, episodes: [{ seasonNumber: 1, episodeNumber: 2 }],
    release: { releaseTitle: 'Retry.Show.S01E02.1080p' }, downloadId: 'ABC123',
  });
  assert.equal(discord.sent.length, 0);

  await runWebhookRetryTick(new Date(Date.now() + 61_000));
  assert.equal(discord.sent.length, 1);
  assert.equal(originals()[0]?.retryState, 'resolved');
});

test('a failed SABnzbd card is posted by the retry itself, without a second three-minute deferral', async () => {
  db.insert(webhookEvents).values({
    source: 'sabnzbd', eventType: 'complete', payload: { event: 'complete', name: 'Some.Manual.Download' },
    status: 'failed', retryState: 'pending', nextRetryAt: new Date(),
  }).run();
  await runWebhookRetryTick(new Date(Date.now() + 1_000));
  assert.equal(discord.sent.length, 1);
  assert.equal(originals()[0]?.retryState, 'resolved');
});
