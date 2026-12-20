import { useCallback, useEffect, useRef } from "react";
import { useSettings } from "@/hooks/useSettings";
import { getAudioContext } from "./audioContext";
import { vibrate as rawVibrate } from "./haptics";

/**
 * The single gate between a game and the device.
 *
 * `audio()` returns the shared context, or null when Sound is off or Web Audio
 * is unavailable. Callers synthesize only when it returns a context, so a game
 * keeps its own sound design but cannot ignore the setting. `vibrate()` is a
 * no-op when Haptics is off.
 *
 * Both functions are stable and read the latest settings, so a toggle takes
 * effect at once, even inside a timer or async loop that captured them earlier.
 */
export function useFeedback() {
  const { soundEnabled, hapticEnabled } = useSettings();
  const enabled = useRef({ soundEnabled, hapticEnabled });
  useEffect(() => {
    enabled.current = { soundEnabled, hapticEnabled };
  }, [soundEnabled, hapticEnabled]);

  const audio = useCallback(() => (enabled.current.soundEnabled ? getAudioContext() : null), []);
  const vibrate = useCallback((pattern: number | number[]) => {
    if (enabled.current.hapticEnabled) rawVibrate(pattern);
  }, []);

  return { audio, vibrate };
}
