/**
 * localStorage wrappers that never throw. Storage can be blocked (private
 * mode, strict cookie settings, embedded webviews) or full, and an uncaught
 * throw inside an event handler or state updater would unmount the app.
 * A failed read returns the fallback; a failed write returns false and the
 * value simply lasts for this tab.
 */

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Storage blocked: behave as if the key was never saved.
    return null;
  }
}

export function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // Storage blocked or full: the value lasts for this tab only.
    return false;
  }
}

/** Reads a non-negative integer, e.g. a high score. Anything else gives `fallback`. */
export function safeGetNumber(key: string, fallback = 0): number {
  const raw = safeGet(key);
  if (raw === null || !/^\d+$/.test(raw)) return fallback;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : fallback;
}

/**
 * Compares `score` against the stored high score, saves it only when strictly
 * higher, and returns the resulting best score. Reads live storage so a stale
 * render closure can never overwrite a higher score from an earlier round.
 */
export function recordHighScore(key: string, score: number): number {
  const stored = safeGetNumber(key);
  if (Number.isSafeInteger(score) && score > stored) {
    safeSet(key, String(score));
    return score;
  }
  return stored;
}
