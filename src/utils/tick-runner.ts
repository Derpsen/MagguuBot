export interface TickLog {
  warn(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

export interface TickRunner {
  /** Starts the task unless the previous run of the same key is still active. Never throws or rejects. */
  run(key: string, task: () => Promise<void>, failureMessage: string): void;
  /** Resolves once every task that is running now has settled. */
  drain(): Promise<void>;
}

/** Overlap guard for scheduler ticks that also knows what is in flight, so a shutdown can wait for it. */
export function createTickRunner(log: TickLog): TickRunner {
  const active = new Map<string, Promise<void>>();
  return {
    run(key, task, failureMessage) {
      if (active.has(key)) {
        log.warn({ tick: key }, 'scheduler tick still running, skipping overlap');
        return;
      }
      active.set(
        key,
        (async () => task())()
          .catch((err) => log.error({ err }, failureMessage))
          .finally(() => active.delete(key)),
      );
    },
    async drain() {
      await Promise.all(active.values());
    },
  };
}

/** Waits for `work`, but at most `ms`. Returns whether it settled in time. */
export async function settleWithin(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  try {
    return await Promise.race([work.then(() => true, () => true), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
