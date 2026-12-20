/** Vibrates where the browser allows it. Never throws; callers apply the Haptics setting. */
export function vibrate(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Some browsers throw when vibration is blocked (no recent tap, battery saver). Ignore.
  }
}
