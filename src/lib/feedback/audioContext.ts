/**
 * The one AudioContext every game shares.
 *
 * Browsers cap how many contexts a page can hold and start each one suspended
 * until a user gesture, so a private context per game wastes a slot and can
 * stay silent on iOS Safari. This module builds one lazily and hands it out.
 */

let shared: AudioContext | null = null;

function resumeIfSuspended(ctx: AudioContext) {
  if (ctx.state !== "suspended") return;
  // resume() rejects when autoplay is still blocked. Audio is optional, so ignore it.
  ctx.resume().catch(() => {});
}

/** Returns the shared context, or null when Web Audio is missing or blocked. */
export function getAudioContext(): AudioContext | null {
  if (shared && shared.state !== "closed") {
    resumeIfSuspended(shared);
    return shared;
  }
  shared = null;
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    shared = new Ctor();
  } catch {
    return null;
  }
  resumeIfSuspended(shared);
  return shared;
}
