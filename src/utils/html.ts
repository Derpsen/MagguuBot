import { defaultTreeAdapter, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

type HtmlNode = DefaultTreeAdapterTypes.ChildNode;
type HtmlParent = DefaultTreeAdapterTypes.ParentNode;

/** Reopened formatting tags can multiply a small input into millions of elements. */
const MAX_ELEMENTS = 200_000;

class HtmlTooComplexError extends Error {}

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

/** Text of all descendants; `<br>` and the end of `<p>`, `<div>`, `<li>` add a newline. Iterative, so depth is no limit. */
function textWithBreaks(root: HtmlParent): string {
  const out: string[] = [];
  const stack: (HtmlNode | string)[] = [];
  const pushChildren = (parent: HtmlParent): void => {
    const children = 'content' in parent ? parent.content.childNodes : parent.childNodes;
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
  };
  pushChildren(root);
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (typeof node === 'string') out.push(node);
    else if ('value' in node) out.push(node.value);
    else if ('tagName' in node) {
      if (node.tagName === 'br') {
        out.push('\n');
        continue;
      }
      if (['p', 'div', 'li'].includes(node.tagName)) stack.push('\n');
      pushChildren(node);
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
  return textWithBreaks(root)
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
