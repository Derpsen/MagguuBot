import assert from 'node:assert/strict';
import { test } from 'node:test';
import { htmlToText } from '../src/utils/html.js';

test('decodes double-escaped entities only once', () => {
  assert.equal(htmlToText('a &amp;lt; b'), 'a &lt; b');
});
test('escaped script tag becomes literal text', () => {
  assert.equal(htmlToText('&lt;script&gt;alert(1)&lt;/script&gt;'), '<script>alert(1)</script>');
});
test('strips nested and malformed tags', () => {
  assert.equal(htmlToText('<div><b>x<i>y</i></b></div>'), 'xy');
  assert.equal(htmlToText('<scr<script>ipt>z'), 'ipt>z');
});
test('br/p become newlines, nbsp and quotes decoded', () => {
  assert.equal(htmlToText('<p>a&nbsp;b</p><p>&quot;c&#39;</p>x<br/>y'), 'a b\n"c\'\nx\ny');
  assert.equal(htmlToText('<p>a</p>\n\n\n<p>b</p>'), 'a\n\nb');
});
// parse5 7.0.0-8.1.0 threw a RangeError here (GHSA-wp8c-jm64-5g84).
test('two consecutive low surrogates do not crash the parser', () => {
  assert.equal(htmlToText('<p>a\uDC00\uDC00b</p>'), 'a\uDC00\uDC00b');
});
test('feed markup: lists, comments, entities and unclosed tags', () => {
  assert.equal(
    htmlToText('<h2>Gr&uuml;&szlig;e</h2><ul><li>eins<li><b>zwei</b></ul><!-- weg --><a href="/x">Link</a><img src="/a.png"> &#8364;5 🔥'),
    'Grüßeeins\nzwei\nLink €5 🔥',
  );
  assert.equal(htmlToText('<table><tr><td>a<td>b</table><template>c<br>d</template>'), 'abc\nd');
  assert.equal(htmlToText(''), '');
});

const fill = (unit: string, size = 1_000_000): string => unit.repeat(Math.floor(size / unit.length));
const numbered = (unit: (i: number) => string, size: number): string => {
  const parts: string[] = [];
  for (let i = 0, length = 0; length < size; i++) length += parts[parts.push(unit(i)) - 1]!.length;
  return parts.join('');
};
const HOSTILE: Record<string, [html: () => string, text: string]> = {
  'many <br>': [() => fill('<br>') + 'x', ''], // over the element limit
  'many <i></i>': [() => fill('<i></i>') + 'x', 'x'],
  'many <img>': [() => fill('<img src=/a>') + 'x', 'x'],
  'many blanks': [() => fill('<i></i> ') + 'x', 'x'],
  'deep <div>': [() => fill('<div>', 900_000) + 'x', 'x'],
  'deep <span>': [() => fill('<span>') + 'x', 'x'],
  'deep <b>': [() => fill('<b>', 500_000) + 'x', 'x'],
  'deep <li><ul>': [() => fill('<li><ul>') + 'x', ''],
  'reopened formatting': [() => '<p>' + numbered((i) => `<b a=${i}>`, 500_000) + fill('<p>x', 500_000), ''],
  'many attributes': [() => `<div ${numbered((i) => `a${i} `, 1_000_000)}>x`, 'x'],
};

test('1 MB of hostile HTML neither throws nor blocks the bot', async (t) => {
  for (const [name, [build, text]] of Object.entries(HOSTILE)) {
    await t.test(name, () => {
      const raw = build();
      const start = performance.now();
      const got = htmlToText(raw);
      const ms = performance.now() - start;
      assert.equal(got, text);
      assert.ok(ms < 3_000, `${ms.toFixed(0)} ms`);
    });
  }
});
