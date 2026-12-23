import {
  attr,
  byClass,
  byTag,
  findFirst,
  HtmlTooComplexError,
  isElement,
  parseHtml,
  textContent,
  type HtmlElement,
  type HtmlNode,
} from '../utils/html.js';
import { BodyTooLargeError, readResponseBytesLimited } from '../utils/http-body.js';
import { logger } from '../utils/logger.js';
import { safeFetch } from '../utils/safe-fetch.js';
import { scrubString } from '../utils/scrub.js';

export interface EnrichedBluePost {
  body: string;
  author?: string;
  avatarUrl?: string;
  firstImage?: string;
  externalLink?: string;
}

export type BluePostEnrichmentResult =
  | { status: 'enriched'; post: EnrichedBluePost }
  | {
      status: 'unavailable';
      reason: 'invalid-url' | 'unsupported-host' | 'no-post-content' | 'http-rejected' | 'too-large' | 'too-complex';
      httpStatus?: number;
    }
  | { status: 'transient-error'; error: string };

export type BluePostFetcher = (url: string, init?: RequestInit) => Promise<Response>;

export function isTransientBluePostEnrichment(
  result: BluePostEnrichmentResult | null,
): result is Extract<BluePostEnrichmentResult, { status: 'transient-error' }> {
  return result?.status === 'transient-error';
}

const TIMEOUT_MS = 6_000;
/** Largest real page seen (2026-12-23): 295 KB. */
export const BLUE_POST_MAX_BODY_BYTES = 2 * 1024 * 1024;
/** Bounds the recursion in renderNode; each level copies its inner text once. */
const MAX_RENDER_DEPTH = 256;
const HOST_NAME = 'www.bluetracker.gg';
const HOST = `https://${HOST_NAME}`;

export async function enrichBluePost(
  url: string,
  fetcher: BluePostFetcher = safeFetch,
): Promise<BluePostEnrichmentResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { status: 'unavailable', reason: 'invalid-url' };
  }
  if (parsed.protocol !== 'https:' || parsed.host !== HOST_NAME) {
    return { status: 'unavailable', reason: 'unsupported-host' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetcher(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MagguuBot/1.0 (+https://github.com/magguu)',
        Accept: 'text/html',
      },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      logger.debug({ url, status: res.status }, 'blue-tracker enrich: http error');
      if (res.status >= 500 || res.status === 408 || res.status === 425 || res.status === 429) {
        return { status: 'transient-error', error: `HTTP ${res.status}` };
      }
      return { status: 'unavailable', reason: 'http-rejected', httpStatus: res.status };
    }
    const html = new TextDecoder().decode(await readResponseBytesLimited(res, BLUE_POST_MAX_BODY_BYTES));
    const post = parseTopic(html);
    return post
      ? { status: 'enriched', post }
      : { status: 'unavailable', reason: 'no-post-content' };
  } catch (err) {
    if (err instanceof BodyTooLargeError || err instanceof HtmlTooComplexError) {
      controller.abort();
      logger.warn({ url, err }, 'blue-tracker enrich: page over limit, posting without its text');
      return { status: 'unavailable', reason: err instanceof BodyTooLargeError ? 'too-large' : 'too-complex' };
    }
    logger.debug({ url, err }, 'blue-tracker enrich: fetch error');
    return {
      status: 'transient-error',
      error: scrubString(err instanceof Error ? err.message : String(err)),
    };
  } finally {
    clearTimeout(timer);
  }
}

const isTemplate = byTag('template');
const hasAvatarClass = byClass('avatar');
const isAvatar = (el: HtmlElement): boolean => el.tagName === 'img' && hasAvatarClass(el);
const notContent = (() => {
  const meta = byClass('post-number', 'post-link');
  const embedded = byTag('iframe', 'script', 'style');
  return (el: HtmlElement): boolean => meta(el) || embedded(el);
})();
const notText = (() => {
  const media = byClass('video-container', 'video', 'image');
  const figure = byTag('aside', 'figure');
  return (el: HtmlElement): boolean => notContent(el) || figure(el) || media(el);
})();

function imageUrl(el: HtmlElement): string {
  const src = el.tagName === 'img' ? absoluteUrl(attr(el, 'src')) : '';
  return src.includes('/static/images/') ? '' : src;
}

export function parseTopic(html: string): EnrichedBluePost | null {
  const post = findFirst(parseHtml(html), [byClass('blue-post')]);
  if (!post) return null;

  const find = (...path: Parameters<typeof findFirst>[1]): HtmlElement | undefined => findFirst(post, path, isTemplate);
  const authorLink = find(byTag('author'), byClass('is-size-5'), byTag('a'));
  const author = (authorLink && textContent(authorLink).trim()) || undefined;
  const avatar = find(byTag('author'), isAvatar);
  const rawAvatar = avatar && attr(avatar, 'src');
  const avatarUrl = rawAvatar ? absoluteUrl(rawAvatar) : undefined;
  const sourceLink = find(byClass('post-link'), byTag('a'));
  const externalLink = (sourceLink && attr(sourceLink, 'href')) || undefined;

  const content = find(byClass('post-content'));
  if (!content) return null;

  const image = findFirst(content, [(el) => Boolean(imageUrl(el))], notContent);
  const firstImage = image && imageUrl(image);

  const body = collapseWhitespace(renderChildren(content, 0));
  if (!body) return null;

  return { body, author, avatarUrl, firstImage, externalLink };
}

function absoluteUrl(src: string | undefined): string {
  if (!src) return '';
  if (src.startsWith('http://') || src.startsWith('https://')) return src;
  if (src.startsWith('//')) return `https:${src}`;
  if (src.startsWith('/')) return `${HOST}${src}`;
  return `${HOST}/${src}`;
}

function renderChildren(el: HtmlElement, depth: number): string {
  if (depth > MAX_RENDER_DEPTH) throw new HtmlTooComplexError(`HTML nested deeper than ${MAX_RENDER_DEPTH} levels`);
  return el.childNodes.map((child) => renderNode(child, depth + 1)).join('');
}

function renderNode(node: HtmlNode, depth: number): string {
  if ('value' in node) return node.value.replace(/\s+/g, ' ');
  if (!isElement(node) || notText(node)) return '';

  const tag = node.tagName.toLowerCase();
  const inner = renderChildren(node, depth);

  switch (tag) {
    case 'br':
      return '\n';
    case 'hr':
      return '\n---\n';
    case 'p':
    case 'div':
      return `${inner.trim()}\n\n`;
    case 'h1':
    case 'h2':
      return `\n**${stripInlineMd(inner)}**\n`;
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return `\n__${stripInlineMd(inner)}__\n`;
    case 'strong':
    case 'b':
      return inner.trim() ? `**${inner.trim()}**` : '';
    case 'em':
    case 'i':
      return inner.trim() ? `*${inner.trim()}*` : '';
    case 'code':
      return inner.trim() ? `\`${inner.trim()}\`` : '';
    case 'a': {
      const href = attr(node, 'href')?.trim();
      const text = inner.trim();
      if (!text) return '';
      if (!href) return text;
      return `[${text}](${absoluteUrl(href)})`;
    }
    case 'ul':
    case 'ol':
      return `\n${inner}\n`;
    case 'li':
      return `• ${inner.trim()}\n`;
    case 'span':
      return inner;
    default:
      return inner;
  }
}

function stripInlineMd(s: string): string {
  return s
    .replace(/\*\*/g, '')
    .replace(/(?<!\\)\*/g, '')
    .replace(/\n+/g, ' ')
    .trim();
}

function collapseWhitespace(s: string): string {
  return s
    .replace(/(?<![ \t])[ \t]+\n/g, '\n') // lookbehind: long blank runs stay linear
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
