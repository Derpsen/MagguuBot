import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { gunzipSync } from 'node:zlib';

const dir = join(import.meta.dirname, 'fixtures', 'bluetracker');
interface Digest { length: number; sha256: string; start?: string }
interface Expected { url: string; post: Record<string, string> | null; body: Digest | null; text: Digest }
// Recorded with the cheerio 1.2.0 implementation (b6956b6) from the real pages next to it.
const expected = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8')) as Record<string, Expected>;
const page = (file: string): string => gunzipSync(readFileSync(join(dir, file))).toString('utf8');
const digest = (s: string): Digest => ({ length: s.length, sha256: createHash('sha256').update(s).digest('hex') });
const URL_OK = 'https://www.bluetracker.gg/wow/topic/eu-en/123-example/';

let enrich: typeof import('../src/services/blue-tracker-enrich.ts');
let html: typeof import('../src/utils/html.ts');
let embeds: typeof import('../src/embeds/blue-tracker.ts');
before(async () => {
  Object.assign(process.env, { DISCORD_TOKEN: 'test-token', DISCORD_CLIENT_ID: 'c', DISCORD_GUILD_ID: 'g', WEBHOOK_SECRET: 'test-webhook-secret', LOG_LEVEL: 'fatal' });
  enrich = await import('../src/services/blue-tracker-enrich.ts');
  html = await import('../src/utils/html.ts');
  embeds = await import('../src/embeds/blue-tracker.ts');
});

test('real bluetracker pages give the same post as the cheerio implementation', () => {
  assert.equal(Object.keys(expected).length, 12);
  for (const [file, want] of Object.entries(expected)) {
    const got = enrich.parseTopic(page(file));
    const { body, ...post } = got ?? { body: null };
    assert.deepEqual(got && JSON.parse(JSON.stringify(post)), want.post, file);
    assert.deepEqual(body && { ...digest(body), start: body.slice(0, 200) }, want.body, file);
    assert.deepEqual(digest(html.htmlToText(page(file))), want.text, file);
  }
});

const post = (content: string): string =>
  `<div class="blue-post x"><author><img class="avatar" src="/a.png"><p class="is-size-5"><a>Kaivax</a></p></author>` +
  `<div class="post-content">${content}<div class="post-link"><a href="https://eu.forums.blizzard.com/1">src</a></div></div></div>`;

test('topic fields, markdown and entities', () => {
  const got = enrich.parseTopic(post(
    '<span class="post-number">#1</span><h2>T <b>x</b></h2><p>Gr&uuml;&szlig;e &amp;lt; <strong> b </strong><em>i</em> <code>c</code></p>' +
    '<ul><li>one<li>two</ul><a href="/rel">r</a><a>n</a><script>s()</script><!-- c --><template>t</template>' +
    '<img src="/static/images/i.png"><figure><img src="//cdn.example/1.jpg">cap</figure><img src="/2.jpg">',
  ));
  assert.deepEqual(got, {
    body: '**T x**\nGrüße &lt; **b***i* `c`\n\n• one\n• two\n\n[r](https://www.bluetracker.gg/rel)n',
    author: 'Kaivax',
    avatarUrl: 'https://www.bluetracker.gg/a.png',
    firstImage: 'https://cdn.example/1.jpg',
    externalLink: 'https://eu.forums.blizzard.com/1',
  });
  assert.equal(enrich.parseTopic('<div class="blue-posts">x</div>'), null);
  assert.equal(enrich.parseTopic('<div class="blue-post"></div>'), null);
  assert.equal(enrich.parseTopic('<div class="blue-post"><template><div class="post-content">x</div></template></div>'), null);
});

test('an oversized or too complex page is unavailable, not a retryable error', async () => {
  const max = enrich.BLUE_POST_MAX_BODY_BYTES;
  const ok = post('<p>Hotfix</p>');
  const atLimit = await enrich.enrichBluePost(URL_OK, async () => new Response(ok.padEnd(max, ' ')));
  assert.equal(atLimit.status, 'enriched');
  let cancelled = false;
  const endless = new ReadableStream<Uint8Array>({
    pull: (c) => c.enqueue(new Uint8Array(64 * 1024).fill(32)),
    cancel: () => { cancelled = true; },
  });
  const tooLarge = { status: 'unavailable', reason: 'too-large' };
  assert.deepEqual(await enrich.enrichBluePost(URL_OK, async () => new Response(endless)), tooLarge);
  assert.equal(cancelled, true);
  assert.deepEqual(
    await enrich.enrichBluePost(URL_OK, async () => new Response(ok, { headers: { 'content-length': String(max + 1) } })),
    tooLarge,
  );
  const deep = await enrich.enrichBluePost(URL_OK, async () => new Response(post('<div>'.repeat(5_000) + 'x')));
  assert.deepEqual(deep, { status: 'unavailable', reason: 'too-complex' });
});

const fill = (unit: string, size = 1_000_000): string => unit.repeat(Math.floor(size / unit.length));
const numbered = (unit: (i: number) => string, size: number): string => {
  let out = '';
  for (let i = 0; out.length < size; i++) out += unit(i);
  return out;
};
const HOSTILE: Record<string, () => string> = {
  'many <br>': () => fill('<br>'),
  'many <i></i>': () => fill('<i></i>'),
  'many <img>': () => fill('<img src=/a>'),
  'many blanks': () => fill('<i></i> '),
  'deep <div>': () => fill('<div>'),
  'deep <span>': () => fill('<span>'),
  'deep <b>text': () => fill('<b>x'),
  'deep <li><ul>': () => fill('<li><ul>'),
  'deep blue-post': () => fill('<div class=blue-post>'),
  'deep author path': () => fill('<author><p class=is-size-5>'),
  'reopened formatting': () => numbered((i) => `<b a=${i}>`, 500_000) + fill('<p>x', 500_000),
  'many attributes': () => `<div ${numbered((i) => `a${i} `, 1_000_000)}>x`,
};

test('1 MB of hostile HTML neither throws nor blocks the bot', async (t) => {
  for (const [name, build] of Object.entries(HOSTILE)) {
    await t.test(name, async () => {
      const raw = build();
      const start = performance.now();
      const result = await enrich.enrichBluePost(URL_OK, async () => new Response(`<div class="blue-post"><div class="post-content">${raw}`));
      const topicMs = performance.now() - start;
      assert.notEqual(result.status, 'transient-error');
      embeds.buildBlueTrackerEmbed({ guid: 'g', title: 'T', link: URL_OK, description: raw }, null);
      const totalMs = performance.now() - start;
      assert.ok(totalMs < 3_000, `${name}: topic ${topicMs.toFixed(0)} ms, total ${totalMs.toFixed(0)} ms`);
    });
  }
});
