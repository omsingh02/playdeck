import { vi } from "vitest";

/**
 * Minimal Web Audio double. It records how many oscillators were created so a
 * test can assert "sound off means nothing was synthesized".
 */

const makeParam = () => ({
  value: 0,
  setValueAtTime: () => {},
  linearRampToValueAtTime: () => {},
  exponentialRampToValueAtTime: () => {},
  cancelScheduledValues: () => {},
});

// connect() returns its argument so chains like osc.connect(g).connect(dest) work.
// `context` mirrors AudioNode.context, which code uses to tell which context owns a node.
const makeNode = <T extends object>(extra: T, context?: unknown) => ({
  ...extra,
  context,
  connect: <N,>(next: N) => next,
  disconnect: () => {},
});

export interface FakeAudioOptions {
  /** Initial context state. Browsers start suspended until a user gesture. */
  state?: AudioContextState;
  /** Make resume() reject, as a blocked autoplay policy can. */
  resumeRejects?: boolean;
  /** Expose only the Safari-prefixed constructor. */
  webkitOnly?: boolean;
}

class FakeAudioContext {
  state: AudioContextState;
  currentTime = 0;
  sampleRate = 44100;
  destination = makeNode({});
  oscillatorsCreated = 0;
  bufferSourcesCreated = 0;
  resume = vi.fn(async () => {
    if (this.resumeRejects) throw new Error("resume blocked");
    this.state = "running";
  });

  constructor(state: AudioContextState, private resumeRejects: boolean) {
    this.state = state;
  }

  createOscillator() {
    this.oscillatorsCreated += 1;
    return makeNode({
      type: "sine",
      frequency: makeParam(),
      detune: makeParam(),
      start: () => {},
      stop: () => {},
    }, this);
  }

  createGain() {
    return makeNode({ gain: makeParam() }, this);
  }

  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(Math.max(1, Math.floor(length))) };
  }

  /** Noise bursts (splash, fire, hit) are buffer sources, not oscillators. */
  createBufferSource() {
    this.bufferSourcesCreated += 1;
    return makeNode({ buffer: null, start: () => {}, stop: () => {} }, this);
  }

  createBiquadFilter() {
    return makeNode({ type: "lowpass", frequency: makeParam(), Q: makeParam() }, this);
  }
}

export interface FakeAudioHandle {
  instances: FakeAudioContext[];
  /** Total oscillators created across every context. */
  oscillators: () => number;
  /** Oscillators plus noise buffer sources: everything that actually makes a sound. */
  sources: () => number;
  /** When true, the next constructor call throws, as a locked-down browser can. */
  failNextConstruct: boolean;
  /** Closes every context (so the shared module recreates one) and removes the globals. */
  dispose: () => void;
}

export function installFakeAudio(options: FakeAudioOptions = {}): FakeAudioHandle {
  const handle: FakeAudioHandle = {
    instances: [],
    oscillators: () => handle.instances.reduce((n, c) => n + c.oscillatorsCreated, 0),
    sources: () => handle.instances.reduce((n, c) => n + c.oscillatorsCreated + c.bufferSourcesCreated, 0),
    failNextConstruct: false,
    dispose: () => {
      handle.instances.forEach((c) => { c.state = "closed"; });
      Reflect.deleteProperty(window, "AudioContext");
      Reflect.deleteProperty(window, "webkitAudioContext");
    },
  };

  class Ctor extends FakeAudioContext {
    constructor() {
      super(options.state ?? "running", options.resumeRejects ?? false);
      if (handle.failNextConstruct) {
        handle.failNextConstruct = false;
        throw new Error("AudioContext blocked");
      }
      handle.instances.push(this);
    }
  }

  const key = options.webkitOnly ? "webkitAudioContext" : "AudioContext";
  Object.defineProperty(window, key, { value: Ctor, configurable: true, writable: true });
  return handle;
}

/** Installs a navigator.vibrate spy and returns it. Call the returned cleanup in afterEach. */
export function stubVibrate() {
  const spy = vi.fn(() => true);
  Object.defineProperty(navigator, "vibrate", { value: spy, configurable: true, writable: true });
  return { spy, restore: () => { Reflect.deleteProperty(navigator, "vibrate"); } };
}
