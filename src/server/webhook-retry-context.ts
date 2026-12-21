import { AsyncLocalStorage } from 'node:async_hooks';

export interface WebhookReplayContext {
  replayOfEventId: number;
  suppressRetrySchedule: boolean;
  source: string;
  eventType: string;
  /** When the original delivery was recorded. */
  receivedAt?: Date;
}

const storage = new AsyncLocalStorage<WebhookReplayContext>();

export function withWebhookReplayContext<T>(context: WebhookReplayContext, task: () => Promise<T>): Promise<T> {
  return storage.run(context, task);
}

export function getWebhookReplayContext(): WebhookReplayContext | undefined {
  return storage.getStore();
}

/** True while retrying an event whose card already shows something newer: applying it would revert the card. */
export function isSupersededReplay(cardUpdatedAt: Date | null | undefined): boolean {
  const receivedAt = storage.getStore()?.receivedAt;
  return Boolean(receivedAt && cardUpdatedAt && cardUpdatedAt.getTime() > receivedAt.getTime());
}
