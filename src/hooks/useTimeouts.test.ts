// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTimeouts } from "./useTimeouts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useTimeouts", () => {
  it("runs scheduled callbacks and clears individual or all timeouts", () => {
    const { result, rerender } = renderHook(() => useTimeouts());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);

    const ran = vi.fn();
    const cancelled = vi.fn();
    const clearedAll = vi.fn();

    result.current.set(ran, 100);
    const id = result.current.set(cancelled, 100);
    result.current.clear(id);
    result.current.clear(null);
    vi.advanceTimersByTime(100);

    expect(ran).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();

    result.current.set(clearedAll, 200);
    result.current.clearAll();
    vi.advanceTimersByTime(200);
    expect(clearedAll).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels every pending timeout on unmount", () => {
    const { result, unmount } = renderHook(() => useTimeouts());
    const fn = vi.fn();
    result.current.set(fn, 50);
    result.current.set(fn, 500);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(fn).not.toHaveBeenCalled();
  });
});
