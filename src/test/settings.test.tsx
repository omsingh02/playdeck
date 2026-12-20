// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { useSettings } from "@/hooks/useSettings";

const KEY = "party-games-settings";
const wrapper = ({ children }: { children: ReactNode }) => <SettingsProvider>{children}</SettingsProvider>;

function stubStorage(initial?: string) {
  const setItem = vi.fn();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (k === KEY && initial !== undefined ? initial : null),
    setItem,
  });
  return setItem;
}

afterEach(() => vi.unstubAllGlobals());

describe("SettingsProvider", () => {
  it("uses defaults when nothing is stored", () => {
    stubStorage();
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.soundEnabled).toBe(true);
    expect(result.current.hapticEnabled).toBe(true);
    expect(result.current.musicEnabled).toBe(false);
  });

  it("falls back to defaults on corrupt JSON", () => {
    stubStorage("{not json");
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.soundEnabled).toBe(true);
    expect(result.current.musicEnabled).toBe(false);
  });

  it("ignores stored values that are not booleans", () => {
    stubStorage(JSON.stringify({ soundEnabled: "no", hapticEnabled: 0, musicEnabled: "yes" }));
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.soundEnabled).toBe(true);
    expect(result.current.hapticEnabled).toBe(true);
    expect(result.current.musicEnabled).toBe(false);
  });

  it("does not crash when storage throws, and the toggle still works for this tab", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    });
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.soundEnabled).toBe(true);
    act(() => result.current.toggleSound());
    expect(result.current.soundEnabled).toBe(false);
  });

  it("restores saved values", () => {
    stubStorage(JSON.stringify({ soundEnabled: false, hapticEnabled: false, musicEnabled: true }));
    const { result } = renderHook(() => useSettings(), { wrapper });
    expect(result.current.soundEnabled).toBe(false);
    expect(result.current.hapticEnabled).toBe(false);
    expect(result.current.musicEnabled).toBe(true);
  });

  it("toggling one setting persists all three and leaves the others alone", () => {
    const setItem = stubStorage();
    const { result } = renderHook(() => useSettings(), { wrapper });
    act(() => result.current.toggleMusic());
    expect(result.current.musicEnabled).toBe(true);
    expect(result.current.soundEnabled).toBe(true);
    expect(setItem).toHaveBeenCalledWith(
      KEY,
      JSON.stringify({ soundEnabled: true, hapticEnabled: true, musicEnabled: true }),
    );
  });

  it("useSettings outside a provider throws a clear error", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useSettings())).toThrow(/SettingsProvider/);
    vi.restoreAllMocks();
  });
});
