import { logger } from './logger.js';

/** One warning when the FAQ card has to keep the shipped addon version. The card text does not change. */
export function warnAddonVersionFallback(message: string): void {
  logger.warn(message);
}
