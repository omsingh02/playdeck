// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { installFakeAudio, type FakeAudioHandle } from "@/test/fakeAudio";
import { getAudioContext } from "./audioContext";

let audio: FakeAudioHandle | null = null;
afterEach(() => {
  audio?.dispose();
  audio = null;
});

describe("getAudioContext", () => {
  it("returns null when the browser has no Web Audio at all", () => {
    expect(getAudioContext()).toBeNull();
  });

  it("creates one context and reuses it on every later call", () => {
    audio = installFakeAudio();
    const first = getAudioContext();
    const second = getAudioContext();
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(audio.instances).toHaveLength(1);
  });

  it("falls back to the Safari-prefixed constructor", () => {
    audio = installFakeAudio({ webkitOnly: true });
    expect(getAudioContext()).not.toBeNull();
    expect(audio.instances).toHaveLength(1);
  });

  it("resumes a suspended context so audio plays after the first tap", () => {
    audio = installFakeAudio({ state: "suspended" });
    getAudioContext();
    expect(audio.instances[0].resume).toHaveBeenCalledTimes(1);
  });

  it("does not resume a context that is already running", () => {
    audio = installFakeAudio({ state: "running" });
    getAudioContext();
    getAudioContext();
    expect(audio.instances[0].resume).not.toHaveBeenCalled();
  });

  it("swallows a rejected resume() instead of leaking an unhandled rejection", async () => {
    audio = installFakeAudio({ state: "suspended", resumeRejects: true });
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    try {
      expect(getAudioContext()).not.toBeNull();
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });

  it("returns null when the constructor throws, then recovers on the next call", () => {
    audio = installFakeAudio();
    audio.failNextConstruct = true;
    expect(getAudioContext()).toBeNull();
    expect(getAudioContext()).not.toBeNull();
  });

  it("replaces a context that something else closed", () => {
    audio = installFakeAudio();
    const first = getAudioContext();
    audio.instances[0].state = "closed";
    const second = getAudioContext();
    expect(second).not.toBe(first);
    expect(audio.instances).toHaveLength(2);
  });
});
