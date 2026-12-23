import { defaultTreeAdapter, parse, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

export type HtmlNode = DefaultTreeAdapterTypes.ChildNode;
export type HtmlElement = DefaultTreeAdapterTypes.Element;
export type HtmlParent = DefaultTreeAdapterTypes.ParentNode;
type Matcher = (el: HtmlElement) => boolean;

/** Real bluetracker pages have up to 5,000 elements. Reopened formatting tags can multiply a small input into millions. */
const MAX_ELEMENTS = 200_000;

export class HtmlTooComplexError extends Error {}

function limitedAdapter(): typeof defaultTreeAdapter {
  let count = 0;
  return {
    ...defaultTreeAdapter,
    createElement(...args) {
      if (++count > MAX_ELEMENTS) throw new HtmlTooComplexError(`HTML exceeds ${MAX_ELEMENTS} elements`);
      return defaultTreeAdapter.createElement(...args);
    },
  };
}

export function parseHtml(html: string): DefaultTreeAdapterTypes.Document {
  return parse(html, { treeAdapter: limitedAdapter() });
}

export function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node;
}

export function attr(el: HtmlElement, name: string): string | undefined {
  return el.attrs.findLast((a) => a.name === name)?.value;
}

export const byTag = (...names: string[]): Matcher => (el) => names.includes(el.tagName);

export function byClass(...names: string[]): Matcher {
  const re = new RegExp(`(?:^|\\s)(?:${names.join('|')})(?:$|\\s)`);
  return (el) => re.test(attr(el, 'class') ?? '');
}

function contentOf(node: HtmlParent): HtmlNode[] {
  return 'content' in node ? node.content.childNodes : node.childNodes;
}

/**
 * First descendant of `root` in document order that matches the last entry of `path` and has
 * ancestors below `root` matching the earlier entries in order (`a b c` in CSS). Subtrees
 * matching `skip` are ignored. Iterative, so deep nesting cannot overflow the stack.
 */
export function findFirst(root: HtmlParent, path: Matcher[], skip?: Matcher): HtmlElement | undefined {
  const stack: { node: HtmlNode; step: number }[] = [];
  const pushChildren = (parent: HtmlParent, step: number): void => {
    const children = contentOf(parent);
    for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i]!, step });
  };
  pushChildren(root, 0);
  for (let entry = stack.pop(); entry; entry = stack.pop()) {
    const { node, step } = entry;
    if (!isElement(node) || skip?.(node)) continue;
    const hit = path[step]!(node);
    if (hit && step === path.length - 1) return node;
    pushChildren(node, hit ? step + 1 : step);
  }
  return undefined;
}

/** Text of all descendants. With `lineBreaks`, `<br>` and the end of `<p>`, `<div>`, `<li>` add a newline. */
export function textContent(root: HtmlParent, lineBreaks = false): string {
  const out: string[] = [];
  const stack: (HtmlNode | string)[] = [];
  const pushChildren = (parent: HtmlParent): void => {
    const children = contentOf(parent);
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
  };
  pushChildren(root);
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (typeof node === 'string') out.push(node);
    else if (node.nodeName === '#text') out.push((node as DefaultTreeAdapterTypes.TextNode).value);
    else if (isElement(node)) {
      if (lineBreaks && node.tagName === 'br') out.push('\n');
      else {
        if (lineBreaks && ['p', 'div', 'li'].includes(node.tagName)) stack.push('\n');
        pushChildren(node);
      }
    }
  }
  return out.join('');
}

/**
 * Convert an HTML fragment to plain text using a real parser (parse5).
 * `<br>` and closing `</p>`, `</div>`, `</li>` become line breaks; all
 * entities are decoded exactly once (so `&amp;lt;` stays `&lt;`).
 * HTML beyond the element limit gives an empty string.
 */
export function htmlToText(s: string): string {
  let root: DefaultTreeAdapterTypes.DocumentFragment;
  try {
    root = parseFragment(s, { treeAdapter: limitedAdapter() });
  } catch (err) {
    if (err instanceof HtmlTooComplexError) return '';
    throw err;
  }
  return textContent(root, true)
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
