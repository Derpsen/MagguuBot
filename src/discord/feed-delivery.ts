/** Remembered keys per feed (guids plus `title:` keys). */
const MAX_SEEN_KEYS = 200;

export interface FeedItemIdentity {
  guid: string;
  title: string;
}

export function wasEmbedDelivered<T>(posted: T | null): posted is T {
  return posted !== null;
}

export function normalizeFeedTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/^\[(eu|us|kr|tw|cn)\]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function rememberDeliveredFeedItem(
  seen: Set<string>,
  item: FeedItemIdentity,
  delivered: boolean,
): boolean {
  if (!delivered) return false;

  seen.add(item.guid);
  const normalizedTitle = normalizeFeedTitle(item.title);
  if (normalizedTitle) seen.add(`title:${normalizedTitle}`);
  return true;
}

/**
 * Drops the oldest keys above the limit, but never a key of an item the feed still lists:
 * forgetting one of those would post it again.
 */
export function trimSeen(seen: Set<string>, listed: readonly FeedItemIdentity[]): Set<string> {
  let surplus = seen.size - MAX_SEEN_KEYS;
  if (surplus <= 0) return seen;
  const current = new Set(listed.flatMap((item) => [item.guid, `title:${normalizeFeedTitle(item.title)}`]));
  return new Set([...seen].filter((key) => current.has(key) || surplus-- <= 0));
}
