import { describe, expect, it } from "vitest";
import { applyMove, initialState, TTT_LINES, type TttState } from "./tictactoe";
import type { Seat } from "./types";

type Step = [seat: Seat, index: number];

/** Plays every step, failing loudly if the engine refuses one that should be legal. */
function play(start: TttState, steps: Step[]): TttState {
  let state = start;
  steps.forEach(([seat, index], i) => {
    const result = applyMove(state, { seat, index });
    if ("reason" in result) throw new Error(`step ${i} (${seat} -> ${index}) refused: ${result.reason}`);
    state = result.state;
  });
  return state;
}

const deepFreeze = <T,>(value: T): T => {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe("tic tac toe engine: setup", () => {
  it("starts empty with seat 1 to move unless told otherwise", () => {
    const s = initialState();
    expect(s.board).toEqual(Array(9).fill(null));
    expect(s.turn).toBe(1);
    expect(s.outcome).toEqual({ kind: "playing" });
    expect(initialState(2).turn).toBe(2);
  });

  it("gives every round its own board", () => {
    expect(initialState().board).not.toBe(initialState().board);
  });

  it("has the eight lines, each sorted, each three distinct cells", () => {
    expect(TTT_LINES).toHaveLength(8);
    for (const line of TTT_LINES) {
      expect(new Set(line).size).toBe(3);
      expect([...line].sort((a, b) => a - b)).toEqual([...line]);
    }
  });
});

describe("tic tac toe engine: winning", () => {
  for (const seat of [1, 2] as const) {
    for (const line of TTT_LINES) {
      it(`seat ${seat} wins on ${line.join("-")}`, () => {
        const fillers = Array.from({ length: 9 }, (_, i) => i).filter((i) => !line.includes(i));
        const opp: Seat = seat === 1 ? 2 : 1;
        const state = play(initialState(seat), [
          [seat, line[0]],
          [opp, fillers[0]],
          [seat, line[1]],
          [opp, fillers[1]],
        ]);
        expect(state.outcome).toEqual({ kind: "playing" });
        const result = applyMove(state, { seat, index: line[2] });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.outcome).toEqual({ kind: "win", seat, line: [...line] });
        expect(result.state.outcome).toEqual(result.outcome);
      });
    }
  }

  it("lets the second mover win", () => {
    const state = play(initialState(1), [
      [1, 0], [2, 3], [1, 1], [2, 4], [1, 8], [2, 5],
    ]);
    expect(state.outcome).toEqual({ kind: "win", seat: 2, line: [3, 4, 5] });
  });

  it("reports a draw when the board fills with no line", () => {
    const state = play(initialState(1), [
      [1, 0], [2, 1], [1, 2], [2, 4], [1, 3], [2, 5], [1, 7], [2, 6], [1, 8],
    ]);
    expect(state.board.every((c) => c !== null)).toBe(true);
    expect(state.outcome).toEqual({ kind: "draw" });
  });

  it("calls a win on the ninth cell a win, not a draw", () => {
    const state = play(initialState(1), [
      [1, 0], [2, 1], [1, 2], [2, 3], [1, 4], [2, 5], [1, 7], [2, 6], [1, 8],
    ]);
    expect(state.board.every((c) => c !== null)).toBe(true);
    expect(state.outcome).toEqual({ kind: "win", seat: 1, line: [0, 4, 8] });
  });

  it("alternates the turn after each legal move", () => {
    const a = play(initialState(1), [[1, 4]]);
    expect(a.turn).toBe(2);
    const b = play(a, [[2, 0]]);
    expect(b.turn).toBe(1);
  });

  it("remembers where the newest mark went", () => {
    expect(initialState().lastIndex).toBeNull();
    expect(play(initialState(), [[1, 4], [2, 7]]).lastIndex).toBe(7);
  });
});

describe("tic tac toe engine: refusals", () => {
  const mid = () => play(initialState(1), [[1, 4], [2, 0]]);

  it("refuses an occupied cell, for either seat", () => {
    const state = mid();
    expect(applyMove(state, { seat: 1, index: 4 })).toEqual({ ok: false, reason: "occupied" });
    expect(applyMove(state, { seat: 1, index: 0 })).toEqual({ ok: false, reason: "occupied" });
  });

  it("refuses the wrong seat", () => {
    expect(applyMove(initialState(1), { seat: 2, index: 0 })).toEqual({ ok: false, reason: "not_your_turn" });
    expect(applyMove(initialState(2), { seat: 1, index: 0 })).toEqual({ ok: false, reason: "not_your_turn" });
    expect(applyMove(mid(), { seat: 2, index: 8 })).toEqual({ ok: false, reason: "not_your_turn" });
  });

  it.each([-1, 9, 10, 1.5, 0.1, NaN, Infinity, -Infinity, 2 ** 53, -(2 ** 53)])("refuses index %s", (index) => {
    expect(applyMove(initialState(), { seat: 1, index })).toEqual({ ok: false, reason: "out_of_range" });
  });

  it("refuses any move after a win", () => {
    const won = play(initialState(1), [[1, 0], [2, 3], [1, 1], [2, 4], [1, 2]]);
    expect(won.outcome.kind).toBe("win");
    expect(applyMove(won, { seat: 2, index: 8 })).toEqual({ ok: false, reason: "game_over" });
    expect(applyMove(won, { seat: 1, index: 8 })).toEqual({ ok: false, reason: "game_over" });
  });

  it("refuses any move after a draw", () => {
    const drawn = play(initialState(1), [
      [1, 0], [2, 1], [1, 2], [2, 4], [1, 3], [2, 5], [1, 7], [2, 6], [1, 8],
    ]);
    expect(applyMove(drawn, { seat: 2, index: 0 })).toEqual({ ok: false, reason: "game_over" });
  });

  it("never mutates the state it was given", () => {
    const frozen = deepFreeze(mid());
    const result = applyMove(frozen, { seat: 1, index: 8 });
    expect(result.ok).toBe(true);
    expect(frozen.board[8]).toBeNull();
    if (result.ok) expect(result.state.board).not.toBe(frozen.board);
    expect(() => applyMove(frozen, { seat: 1, index: 4 })).not.toThrow();
  });
});

describe("tic tac toe engine: hostile payloads", () => {
  const hostile: unknown[] = [
    undefined, null, true, false, 0, 1, -1, NaN, Infinity, "", "move", "0", "{}",
    [], [0], [1, 0], {}, { index: 0 }, { seat: 1 },
    { seat: 1, index: "0" }, { seat: "1", index: 0 }, { seat: 1, index: null }, { seat: 1, index: undefined },
    { seat: null, index: 0 }, { seat: undefined, index: 0 }, { seat: 0, index: 0 }, { seat: 3, index: 0 },
    { seat: -1, index: 0 }, { seat: 1.5, index: 0 }, { seat: [1], index: 0 }, { seat: { valueOf: () => 1 }, index: 0 },
    { seat: 1, index: [0] }, { seat: 1, index: { valueOf: () => 0 } }, { seat: 1, index: true },
    { seat: 1, index: 0, extra: true }, { seat: 1, index: 0, type: "move" }, { seat: 1, index: 0, round: 0 },
    { seat: 1, index: 0, constructor: {} }, { seat: 1, index: 0, toString: "x" },
    JSON.parse('{"__proto__":{"seat":1,"index":0}}'),
    JSON.parse('{"seat":1,"index":0,"__proto__":{"polluted":true}}'),
    JSON.parse('{"constructor":{"prototype":{"seat":1,"index":0}}}'),
    Object.create({ seat: 1, index: 0 }),
    new Date(), new Map([["seat", 1], ["index", 0]]), new Set([1, 0]), /seat/, new Error("seat"),
    () => ({ seat: 1, index: 0 }), Symbol("move"), BigInt(0),
    { get seat(): number { throw new Error("getter"); }, index: 0 },
    { seat: 1, get index(): number { throw new Error("getter"); } },
    new Proxy({}, { get() { throw new Error("trap"); }, ownKeys() { throw new Error("trap"); } }),
    { seat: 1, index: Number.MAX_VALUE }, { seat: 1, index: Number.MIN_VALUE },
    { seat: 1, index: "9".repeat(10_000) },
    Array.from({ length: 1000 }, (_, i) => i),
  ];

  it("has at least fifty of them", () => {
    expect(hostile.length).toBeGreaterThanOrEqual(50);
  });

  const states: Record<string, TttState> = {
    fresh: initialState(),
    midGame: play(initialState(), [[1, 4], [2, 0]]),
    won: play(initialState(), [[1, 0], [2, 3], [1, 1], [2, 4], [1, 2]]),
  };

  for (const [name, state] of Object.entries(states)) {
    it(`refuses all of them on a ${name} board, never throws, and leaves the state alone`, () => {
      const before = JSON.stringify(state);
      for (const payload of hostile) {
        let result: ReturnType<typeof applyMove> | undefined;
        expect(() => {
          result = applyMove(state, payload);
        }).not.toThrow();
        expect(result?.ok).toBe(false);
      }
      expect(JSON.stringify(state)).toBe(before);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });
  }

  it("still accepts the honest version of a move", () => {
    expect(applyMove(initialState(), { seat: 1, index: 0 }).ok).toBe(true);
  });
});
