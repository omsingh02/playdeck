// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { stubVibrate } from "@/test/fakeAudio";
import { vibrate } from "./haptics";

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});

describe("vibrate", () => {
  it("does nothing and does not throw where the Vibration API is missing", () => {
    expect("vibrate" in navigator).toBe(false);
    expect(() => vibrate(10)).not.toThrow();
  });

  it("passes a single duration through", () => {
    const v = stubVibrate();
    restore = v.restore;
    vibrate(12);
    expect(v.spy).toHaveBeenCalledWith(12);
  });

  it("passes a pattern through", () => {
    const v = stubVibrate();
    restore = v.restore;
    vibrate([50, 30, 50]);
    expect(v.spy).toHaveBeenCalledWith([50, 30, 50]);
  });

  it("swallows an error thrown by the browser", () => {
    const v = stubVibrate();
    restore = v.restore;
    v.spy.mockImplementation(() => { throw new Error("NotAllowedError"); });
    expect(() => vibrate(10)).not.toThrow();
  });
});
