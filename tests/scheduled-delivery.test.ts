import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';

// Polled feeds against a real SQLite file, a fake Discord client and a stubbed fetch (no network).
const dir = mkdtempSync(join(tmpdir(), 'magguu-scheduled-'));
process.env.DISCORD_TOKEN ??= 'test-token-not-used';
process.env.DISCORD_CLIENT_ID ??= '1498095100000000001';
process.env.DISCORD_GUILD_ID ??= '1400000000000000099';
process.env.WEBHOOK_SECRET ??= 'test-secret-0123456789abcdef';
process.env.DATABASE_PATH = join(dir, 'bot.db');
process.env.LOG_LEVEL = 'fatal';

const { db } = await import('../src/db/client.ts');
const { rssFeeds } = await import('../src/db/schema.ts');
const { setClient } = await import('../src/discord/client-ref.ts');
const { runRssFeedTick } = await import('../src/discord/rss-manager.ts');

interface Payload { content?: string; embeds?: Array<{ toJSON(): { title?: string } }> }
const sent: Payload[] = [];
const sendErrors: unknown[] = [];
const channel = {
  id: '1400000000000000301',
  isSendable: () => true,
  isTextBased: () => true,
  send: async (payload: Payload) => {
    const err = sendErrors.shift();
    if (err) throw err;
    sent.push(payload);
    return { id: `m${sent.length}`, channelId: '1400000000000000301' };
  },
  messages: { fetch: async () => null },
};
setClient({ channels: { fetch: async () => channel }, guilds: { cache: new Map() } } as never);

let feedXml = '';
globalThis.fetch = (async () => new Response(feedXml)) as typeof fetch;
const item = (n: number, link = `https://example.org/${n}`): string =>
  `<item><guid>g${n}</guid><title>Post number ${n}</title><link>${link}</link></item>`;
/** Newest first, like real feeds. */
const setFeed = (items: string[]): void => {
  feedXml = `<rss><channel>${items.join('')}</channel></rss>`;
};
const addFeed = (): void => {
  db.insert(rssFeeds).values({
    guildId: process.env.DISCORD_GUILD_ID!, name: 'Test', url: 'http://93.184.216.34/feed', channelId: channel.id,
    createdBy: '1400000000000007777',
  } as never).run();
};
const titles = (): string[] => sent.map((p) => p.embeds![0]!.toJSON().title!.replace(/^📰\s*/, ''));

beforeEach(() => {
  sent.length = sendErrors.length = 0;
  db.delete(rssFeeds).run();
});

test('a long feed never re-posts items that are still listed once the seen list is trimmed', async () => {
  addFeed();
  const window = (newest: number): string[] => Array.from({ length: 120 }, (_, i) => item(newest - i));
  setFeed(window(120));
  await runRssFeedTick(); // bootstrap, posts nothing
  assert.equal(sent.length, 0);

  for (let newest = 121; newest <= 220; newest++) {
    setFeed(window(newest));
    await runRssFeedTick();
  }
  assert.deepEqual(titles(), Array.from({ length: 100 }, (_, i) => `Post number ${121 + i}`));
});

test('an item with an unusable link is posted without a link and does not block the feed', async () => {
  addFeed();
  setFeed([item(1)]);
  await runRssFeedTick();
  setFeed([item(3), item(2, '/relative/path'), item(1)]);
  await runRssFeedTick();
  assert.deepEqual(titles(), ['Post number 2', 'Post number 3']);
  assert.equal(db.select().from(rssFeeds).get()?.lastError, null);
});
