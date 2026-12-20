// @vitest-environment jsdom
import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { useBattleshipAudio } from "@/components/games/battleship/audio";
import { installFakeAudio, stubVibrate, type FakeAudioHandle } from "@/test/fakeAudio";

/**
 * Sound and Haptics are independent switches. Battleship used to read the
 * audio context first and return when it was missing, so turning Sound off
 * also silenced the vibration the player had asked for.
 */

const KEY = "party-games-settings";

function stubSettings(sound: boolean, haptic: boolean) {
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (k === KEY ? JSON.stringify({ soundEnabled: sound, hapticEnabled: haptic, musicEnabled: false }) : null),
    setItem: vi.fn(),
  });
}

const wrapper = ({ children }: { children: ReactNode }) => <SettingsProvider>{children}</SettingsProvider>;

/** Every cue that has a haptic pattern. playPing is sound-only by design. */
const VIBRATING_CUES = ["playFire", "playSplash", "playHit", "playSunk", "playWin", "playLose", "playClick", "playError"] as const;

let audio: FakeAudioHandle;
let vib: ReturnType<typeof stubVibrate>;

beforeEach(() => {
  audio = installFakeAudio();
  vib = stubVibrate();
});

afterEach(() => {
  audio.dispose();
  vib.restore();
  vi.unstubAllGlobals();
});

describe("Battleship feedback", () => {
  it.each(VIBRATING_CUES)("%s vibrates but stays silent when only Haptics is on", (cue) => {
    stubSettings(false, true);
    const { result } = renderHook(() => useBattleshipAudio(), { wrapper });
    result.current[cue]();
    expect(audio.sources()).toBe(0);
    expect(audio.instances).toHaveLength(0);
    expect(vib.spy).toHaveBeenCalledTimes(1);
  });

  it.each(VIBRATING_CUES)("%s makes sound but does not vibrate when only Sound is on", (cue) => {
    stubSettings(true, false);
    const { result } = renderHook(() => useBattleshipAudio(), { wrapper });
    result.current[cue]();
    expect(audio.sources()).toBeGreaterThan(0);
    expect(vib.spy).not.toHaveBeenCalled();
  });

  it.each(VIBRATING_CUES)("%s does nothing when Sound and Haptics are both off", (cue) => {
    stubSettings(false, false);
    const { result } = renderHook(() => useBattleshipAudio(), { wrapper });
    result.current[cue]();
    expect(audio.sources()).toBe(0);
    expect(audio.instances).toHaveLength(0);
    expect(vib.spy).not.toHaveBeenCalled();
  });

  it("still vibrates when Web Audio is unavailable", () => {
    stubSettings(true, true);
    audio.dispose();
    const { result } = renderHook(() => useBattleshipAudio(), { wrapper });
    result.current.playHit();
    expect(vib.spy).toHaveBeenCalledTimes(1);
  });

  it("playPing is sound-only and never vibrates", () => {
    stubSettings(true, true);
    const { result } = renderHook(() => useBattleshipAudio(), { wrapper });
    result.current.playPing();
    expect(audio.oscillators()).toBe(1);
    expect(vib.spy).not.toHaveBeenCalled();
  });
});
