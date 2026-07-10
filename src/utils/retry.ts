import { sleep } from "./sleep.js";
import { logger } from "./logger.js";

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  factor?: number;
  /** Return false to stop retrying and rethrow immediately. */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  label?: string;
  signal?: AbortSignal;
}

/**
 * Run `fn`, retrying on failure with exponential backoff + full jitter.
 * The last error is rethrown once retries are exhausted.
 */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const {
    retries = 3,
    baseDelayMs = 500,
    maxDelayMs = 15000,
    factor = 2,
    shouldRetry = () => true,
    label = "operation",
    signal,
  } = options;

  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      if (attempt > retries || !shouldRetry(err, attempt)) throw err;
      const exp = Math.min(maxDelayMs, baseDelayMs * factor ** (attempt - 1));
      const delay = Math.floor(Math.random() * exp); // full jitter
      logger.warn(`${label} failed (attempt ${attempt}/${retries}), retrying in ${delay}ms`, errMessage(err));
      await sleep(delay, signal);
    }
  }
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
