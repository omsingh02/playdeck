// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { useSettings } from "@/hooks/useSettings";
import { useGameEffects } from "@/hooks/useGameEffects";
import { installFakeAudio, stubVibrate, type FakeAudioHandle } from "@/test/fakeAudio";
import { useFeedback } from "./useFeedback";

const KEY = "party-games-settings";
const wrapper = ({ children }: { children: ReactNode }) => <SettingsProvider>{children}</SettingsProvider>;

function stubSettings(sound: boolean, haptic: boolean) {
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (k === KEY ? JSON.stringify({ soundEnabled: sound, hapticEnabled: haptic, musicEnabled: false }) : null),
    setItem: vi.fn(),
  });
}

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

describe("useFeedback", () => {
  it("hands out no audio context and never builds one when Sound is off", () => {
    stubSettings(false, true);
    const { result } = renderHook(() => useFeedback(), { wrapper });
    expect(result.current.audio()).toBeNull();
    expect(audio.instances).toHaveLength(0);
  });

  it("hands out the shared context when Sound is on", () => {
    stubSettings(true, true);
    const { result } = renderHook(() => useFeedback(), { wrapper });
    const a = result.current.audio();
    expect(a).not.toBeNull();
    expect(result.current.audio()).toBe(a);
    expect(audio.instances).toHaveLength(1);
  });

  it("shares one context between separate hook users", () => {
    stubSettings(true, true);
    const one = renderHook(() => useFeedback(), { wrapper });
    const two = renderHook(() => useFeedback(), { wrapper });
    expect(one.result.current.audio()).toBe(two.result.current.audio());
    expect(audio.instances).toHaveLength(1);
  });

  it("does not vibrate when Haptics is off", () => {
    stubSettings(true, false);
    const { result } = renderHook(() => useFeedback(), { wrapper });
    result.current.vibrate(20);
    expect(vib.spy).not.toHaveBeenCalled();
  });

  it("vibrates when Haptics is on", () => {
    stubSettings(false, true);
    const { result } = renderHook(() => useFeedback(), { wrapper });
    result.current.vibrate([10, 20]);
    expect(vib.spy).toHaveBeenCalledWith([10, 20]);
  });

  it("obeys a toggle made after mount through the same function it handed out earlier", () => {
    stubSettings(true, true);
    const { result } = renderHook(() => ({ fb: useFeedback(), settings: useSettings() }), { wrapper });
    const { audio: getAudio, vibrate } = result.current.fb;

    expect(getAudio()).not.toBeNull();
    act(() => result.current.settings.toggleSound());
    act(() => result.current.settings.toggleHaptic());

    expect(getAudio()).toBeNull();
    vibrate(10);
    expect(vib.spy).not.toHaveBeenCalled();

    act(() => result.current.settings.toggleHaptic());
    vibrate(10);
    expect(vib.spy).toHaveBeenCalledTimes(1);
  });
});

describe("useGameEffects follows the settings", () => {
  it("makes no sound and no vibration when both are off", () => {
    stubSettings(false, false);
    const { result } = renderHook(() => useGameEffects(), { wrapper });
    act(() => {
      result.current.playMove();
      result.current.playWin();
      result.current.playLose();
      result.current.playError();
    });
    expect(audio.oscillators()).toBe(0);
    expect(audio.instances).toHaveLength(0);
    expect(vib.spy).not.toHaveBeenCalled();
  });

  it("plays sound but not haptics when only Sound is on", () => {
    stubSettings(true, false);
    const { result } = renderHook(() => useGameEffects(), { wrapper });
    act(() => result.current.playMove());
    expect(audio.oscillators()).toBe(2);
    expect(vib.spy).not.toHaveBeenCalled();
  });

  it("vibrates but stays silent when only Haptics is on", () => {
    stubSettings(false, true);
    const { result } = renderHook(() => useGameEffects(), { wrapper });
    act(() => result.current.playMove());
    expect(audio.oscillators()).toBe(0);
    expect(vib.spy).toHaveBeenCalledWith(10);
  });

  it("does both when both are on, on the one shared context", () => {
    stubSettings(true, true);
    const a = renderHook(() => useGameEffects(), { wrapper });
    const b = renderHook(() => useGameEffects(), { wrapper });
    act(() => a.result.current.playWin());
    act(() => b.result.current.playWin());
    expect(audio.oscillators()).toBe(8);
    expect(audio.instances).toHaveLength(1);
    expect(vib.spy).toHaveBeenCalledTimes(2);
  });
});
