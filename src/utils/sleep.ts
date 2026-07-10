/** Resolve after `ms` milliseconds. Rejects if the signal aborts first. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new AbortError());
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new AbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Uniform random integer in [min, max] (inclusive). */
export function randomInt(min: number, max: number): number {
  if (max < min) [min, max] = [max, min];
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Sleep a random duration in [minMs, maxMs] — used to space out sends. */
export function randomDelay(minMs: number, maxMs: number, signal?: AbortSignal): Promise<void> {
  return sleep(randomInt(minMs, maxMs), signal);
}

export class AbortError extends Error {
  override name = "AbortError";
  constructor() {
    super("Operation aborted");
  }
}
