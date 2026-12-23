import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';

// Polled feeds, giveaways and announcements against a real SQLite file, a fake Discord client and a stubbed fetch (no network).
const dir = mkdtempSync(join(tmpdir(), 'magguu-scheduled-'));
process.env.DISCORD_TOKEN ??= 'test-token-not-used';
process.env.DISCORD_CLIENT_ID ??= '1498095100000000001';
process.env.DISCORD_GUILD_ID ??= '1400000000000000099';
process.env.WEBHOOK_SECRET ??= 'test-secret-0123456789abcdef';
process.env.DATABASE_PATH = join(dir, 'bot.db');
process.env.WOW_BLUE_TRACKER_URL = 'http://93.184.216.34/blue';
process.env.DISCORD_CHANNEL_BLIZZARD = '1400000000000000301';
process.env.LOG_LEVEL = 'fatal';

const { db } = await import('../src/db/client.ts');
const { giveaways, rssFeeds, scheduledAnnouncements } = await import('../src/db/schema.ts');
const { setClient } = await import('../src/discord/client-ref.ts');
const { runBlueTrackerTick } = await import('../src/discord/blue-tracker.ts');
const { tickGiveaways } = await import('../src/discord/giveaway.ts');
const { runRssFeedTick } = await import('../src/discord/rss-manager.ts');
const { processDueAnnouncements } = await import('../src/discord/scheduler.ts');
const { nextRecurringFireAt } = await import('../src/utils/schedule.ts');

interface Payload { content?: string; embeds?: Array<{ toJSON(): { title?: string; url?: string; description?: string; author?: { name: string; icon_url?: string }; image?: unknown } }> }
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
const fetched: string[] = [];
globalThis.fetch = (async (url: string | URL | Request) => {
  fetched.push(String(url));
  return new Response(feedXml);
}) as typeof fetch;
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
  sent.length = sendErrors.length = fetched.length = 0;
  db.delete(rssFeeds).run();
  db.delete(giveaways).run();
  db.delete(scheduledAnnouncements).run();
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

test('blue tracker posts the RSS text and link, never loads the topic page and skips known or short items', async () => {
  const blue = (n: number, text: string): string =>
    `<item><guid>b${n}</guid><title>[EU] Hotfixes ${n}</title><link>https://www.bluetracker.gg/wow/topic/eu-en/${n}/</link>` +
    `<description><![CDATA[${text}]]></description><dc:creator>Kaivax</dc:creator></item>`;
  const long = `<p>Klassen&uuml;bersicht &amp;lt;neu&amp;gt;</p><ul><li>eins</li><li>zwei</li></ul>${'<p>Text.</p>'.repeat(30)}`;
  setFeed([blue(1, long)]);
  await runBlueTrackerTick(); // bootstrap, posts nothing
  assert.equal(sent.length, 0);

  setFeed([blue(3, '<p>kurz</p>'), blue(2, long), blue(1, long)]);
  await runBlueTrackerTick();
  await runBlueTrackerTick();
  assert.equal(sent.length, 1);
  const card = JSON.parse(JSON.stringify(sent[0]!.embeds![0])) as ReturnType<NonNullable<Payload['embeds']>[number]['toJSON']>;
  assert.match(card.title!, /Hotfixes 2$/);
  assert.equal(card.url, 'https://www.bluetracker.gg/wow/topic/eu-en/2/');
  assert.match(card.description!, /^Klassenübersicht &lt;neu&gt;\neins\nzwei\nText\./);
  assert.deepEqual(card.author, { name: 'Blizzard · Kaivax' });
  assert.equal(card.image, undefined);
  assert.deepEqual(new Set(fetched), new Set(['http://93.184.216.34/blue']));
});

test('a giveaway whose announcement failed keeps the drawn winners on the next tick', async () => {
  const participants = Array.from({ length: 200 }, (_, i) => String(1_400_000_000_000_010_000n + BigInt(i)));
  db.insert(giveaways).values({
    guildId: process.env.DISCORD_GUILD_ID!, channelId: channel.id, messageId: 'gone', prize: 'Preis', winnersCount: 3,
    endsAt: new Date(Date.now() - 1_000), hostId: '1400000000000007777', participants,
  }).run();
  sendErrors.push(new Error('Service Unavailable'));
  await tickGiveaways();
  const drawn = db.select().from(giveaways).get()!;
  assert.equal(drawn.ended, false);
  assert.equal(drawn.winners.length, 3);

  await tickGiveaways();
  const done = db.select().from(giveaways).get()!;
  assert.equal(done.ended, true);
  assert.deepEqual(done.winners, drawn.winners);
  assert.equal(sent.length, 1);
  for (const id of drawn.winners) assert.ok(sent[0]!.content!.includes(id));
});

test('a monthly announcement on the 31st uses the last day of short months and returns to the 31st', () => {
  const dates: string[] = [];
  let at = new Date(2027, 0, 31, 18, 0);
  for (let i = 0; i < 5; i++) {
    at = nextRecurringFireAt(at, 'monthly', at, 31);
    dates.push(`${at.getMonth() + 1}-${at.getDate()} ${at.getHours()}`);
  }
  assert.deepEqual(dates, ['2-28 18', '3-31 18', '4-30 18', '5-31 18', '6-30 18']);
  assert.deepEqual(nextRecurringFireAt(new Date(2026, 11, 31, 9), 'monthly', new Date(2027, 1, 10), 31), new Date(2027, 1, 28, 9));
  assert.deepEqual(nextRecurringFireAt(new Date(2027, 0, 1, 9), 'weekly', new Date(2027, 0, 9)), new Date(2027, 0, 15, 9));
  assert.deepEqual(nextRecurringFireAt(new Date(2027, 0, 1, 9), 'daily', new Date(2027, 0, 9, 10)), new Date(2027, 0, 10, 9));
});

test('the monthly day survives a short month in the database', async () => {
  const now = new Date();
  // Last fired on a clamped day: the stored day (31) decides, not the current fire date.
  const fireAt = new Date(now.getFullYear(), now.getMonth(), 0, 0, 0);
  db.insert(scheduledAnnouncements).values({
    guildId: process.env.DISCORD_GUILD_ID!, channelId: channel.id, title: 'Monatlich', message: 'Text',
    fireAt, recurrence: 'monthly', recurrenceDay: 31, createdBy: '1400000000000007777',
  }).run();
  await processDueAnnouncements();
  const row = db.select().from(scheduledAnnouncements).get()!;
  assert.equal(sent.length, 1);
  assert.equal(row.recurrenceDay, 31);
  assert.deepEqual(row.fireAt, nextRecurringFireAt(fireAt, 'monthly', now, 31));
  assert.equal(row.fireAt.getDate(), new Date(row.fireAt.getFullYear(), row.fireAt.getMonth() + 1, 0).getDate());
});
