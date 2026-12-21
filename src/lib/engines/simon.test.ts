import { describe, expect, it } from "vitest";
import {
  createSimonState,
  finishShowing,
  pressSimon,
  sequenceSpeedMs,
  startSimon,
} from "./simon";

describe("simon engine", () => {
  it("starts idle and seeds a single-pad sequence on start", () => {
    const idle = createSimonState();
    expect(idle).toEqual({ sequence: [], playerIdx: 0, score: 0, status: "idle" });

    const started = startSimon(() => 0.5);
    expect(started).toEqual({ sequence: [2], playerIdx: 0, score: 0, status: "showing" });
  });

  it("transitions from showing to input and ignores finishShowing outside showing", () => {
    const idle = createSimonState();
    expect(finishShowing(idle)).toBe(idle);

    const showing = startSimon(() => 0.1);
    const input = finishShowing(showing);
    expect(input.status).toBe("input");
    expect(input.playerIdx).toBe(0);
  });

  it("ignores presses while not in input status", () => {
    const showing = startSimon(() => 0);
    expect(pressSimon(showing, 0).state).toBe(showing);
  });

  it("grows the sequence by one when the player finishes a round", () => {
    const seq = [0.1, 0.4, 0.9];
    let idx = 0;
    const rng = () => seq[idx++];

    let state = finishShowing(startSimon(rng));
    expect(state.sequence).toEqual([0]);

    const r1 = pressSimon(state, 0, rng);
    expect(r1.correct).toBe(true);
    expect(r1.roundCleared).toBe(true);
    expect(r1.state.score).toBe(1);
    expect(r1.state.sequence).toEqual([0, 1]);
    expect(r1.state.status).toBe("showing");

    state = finishShowing(r1.state);
    const r2a = pressSimon(state, 0, rng);
    expect(r2a.correct).toBe(true);
    expect(r2a.roundCleared).toBe(false);
    expect(r2a.state.playerIdx).toBe(1);

    const r2b = pressSimon(r2a.state, 1, rng);
    expect(r2b.correct).toBe(true);
    expect(r2b.roundCleared).toBe(true);
    expect(r2b.state.score).toBe(2);
    expect(r2b.state.sequence).toEqual([0, 1, 3]);
  });

  it("ends the game on the first wrong input", () => {
    const state = finishShowing(startSimon(() => 0.2));
    const result = pressSimon(state, 3);
    expect(result.correct).toBe(false);
    expect(result.roundCleared).toBe(false);
    expect(result.state.status).toBe("gameover");
    expect(result.state.score).toBe(0);
  });

  it("shortens flash duration monotonically down to 180 ms", () => {
    let prev = sequenceSpeedMs(1);
    for (let len = 2; len <= 40; len++) {
      const ms = sequenceSpeedMs(len);
      expect(ms).toBeLessThanOrEqual(prev);
      expect(ms).toBeGreaterThanOrEqual(180);
      prev = ms;
    }
    expect(sequenceSpeedMs(40)).toBe(180);
  });
});
