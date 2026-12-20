import { describe, expect, it } from "vitest";
import { applyMove, COLS, initialState, lowestOpenRow, ROWS, type C4Board, type C4State } from "./connectfour";
import type { Seat } from "./types";

/** Builds a position from rows listed top to bottom: "." empty, "1" or "2" a disc. */
function position(rows: string[], turn: Seat = 1): C4State {
  const board: C4Board = rows.map((row) => [...row].map((ch) => (ch === "1" ? 1 : ch === "2" ? 2 : null)));
  return { board, turn, outcome: { kind: "playing" }, lastMove: null };
}

function playColumns(columns: number[], first: Seat = 1): C4State {
  let state = initialState(first);
  columns.forEach((col, i) => {
    const result = applyMove(state, { seat: state.turn, col });
    if ("reason" in result) throw new Error(`move ${i + 1} (column ${col}) refused: ${result.reason}`);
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

// An independent list of every possible four-in-a-row, used as the oracle.
type Cell = [number, number];
const ALL_LINES: { kind: "across" | "down" | "diag"; cells: Cell[] }[] = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const dirs: [number, number, "across" | "down" | "diag"][] = [[0, 1, "across"], [1, 0, "down"], [1, 1, "diag"], [1, -1, "diag"]];
    for (const [dr, dc, kind] of dirs) {
      const cells = [0, 1, 2, 3].map((i): Cell => [r + dr * i, c + dc * i]);
      if (cells.every(([a, b]) => a >= 0 && a < ROWS && b >= 0 && b < COLS)) ALL_LINES.push({ kind, cells });
    }
  }
}
const sortCells = (cells: Cell[]) => [...cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/** A board where `line` has every cell but `last` in `seat`'s colour and `last`'s column is filled up to it. */
function almostFour(cells: Cell[], last: Cell, seat: Seat, flip?: Cell): C4State {
  const opp: Seat = seat === 1 ? 2 : 1;
  const grid: (Seat | null)[][] = Array.from({ length: ROWS }, () => Array<Seat | null>(COLS).fill(null));
  for (const [r, c] of cells) if (r !== last[0] || c !== last[1]) grid[r][c] = seat;
  for (let r = last[0] + 1; r < ROWS; r++) if (grid[r][last[1]] === null) grid[r][last[1]] = opp;
  if (flip) grid[flip[0]][flip[1]] = opp;
  return { board: grid, turn: seat, outcome: { kind: "playing" }, lastMove: null };
}

// Found by an independent brute-force search (not by this engine): alternating seats, seat 1 first.
const DRAW_GAME = [6, 0, 4, 1, 0, 1, 3, 3, 2, 5, 3, 2, 4, 6, 1, 5, 5, 4, 4, 6, 2, 6, 3, 3, 4, 0, 6, 3, 4, 6, 1, 1, 1, 5, 5, 2, 2, 5, 2, 0, 0, 0];
const LAST_DISC_WINS = [6, 4, 3, 3, 5, 6, 3, 6, 0, 4, 5, 3, 6, 3, 4, 3, 4, 1, 2, 2, 6, 6, 0, 0, 0, 2, 2, 2, 1, 1, 2, 0, 4, 5, 1, 4, 5, 0, 1, 1, 5, 5];

describe("connect four engine: setup and gravity", () => {
  it("starts as an empty 6 by 7 board with seat 1 to move unless told otherwise", () => {
    const s = initialState();
    expect(s.board).toHaveLength(6);
    s.board.forEach((row) => expect(row).toEqual(Array(7).fill(null)));
    expect(s.turn).toBe(1);
    expect(s.outcome).toEqual({ kind: "playing" });
    expect(s.lastMove).toBeNull();
    expect(initialState(2).turn).toBe(2);
  });

  it("drops each disc onto the lowest free row and reports where it landed", () => {
    const first = applyMove(initialState(), { seat: 1, col: 2 });
    expect(first.ok && first.state.board[5][2]).toBe(1);
    expect(first.ok && first.state.lastMove).toEqual({ row: 5, col: 2 });
    const second = first.ok ? applyMove(first.state, { seat: 2, col: 2 }) : first;
    expect(second.ok && second.state.board[4][2]).toBe(2);
    expect(second.ok && second.state.lastMove).toEqual({ row: 4, col: 2 });
  });

  it("alternates the turn", () => {
    expect(playColumns([0]).turn).toBe(2);
    expect(playColumns([0, 1]).turn).toBe(1);
  });

  it("lowestOpenRow reports the free row, or -1 for a full column", () => {
    expect(lowestOpenRow(initialState().board, 0)).toBe(5);
    expect(lowestOpenRow(playColumns([3, 3, 3, 3, 3, 3]).board, 3)).toBe(-1);
    expect(lowestOpenRow(playColumns([3, 3, 3, 3, 3]).board, 3)).toBe(0);
  });
});

describe("connect four engine: finding fours", () => {
  it("has 69 possible lines (24 across, 21 down, 24 diagonal)", () => {
    expect(ALL_LINES).toHaveLength(69);
  });

  for (const kind of ["across", "down", "diag"] as const) {
    for (const seat of [1, 2] as const) {
      it(`wins on every ${kind} line whichever of its discs lands last (seat ${seat})`, () => {
        let checked = 0;
        for (const { cells, kind: k } of ALL_LINES) {
          if (k !== kind) continue;
          // In a vertical line only the top disc can be the last to land.
          const candidates = kind === "down" ? [cells[0]] : cells;
          for (const last of candidates) {
            const start = almostFour(cells, last, seat);
            const result = applyMove(start, { seat, col: last[1] });
            const label = `${kind} ${JSON.stringify(cells)} last ${JSON.stringify(last)}`;
            expect(result.ok, label).toBe(true);
            if (!result.ok) continue;
            expect(result.state.lastMove, label).toEqual({ row: last[0], col: last[1] });
            expect(result.outcome, label).toEqual({ kind: "win", seat, line: sortCells(cells) });
            checked++;
          }
        }
        expect(checked).toBeGreaterThan(0);
      });

      it(`does not call three of ${kind} lines a win when one disc belongs to the other seat (seat ${seat})`, () => {
        for (const { cells, kind: k } of ALL_LINES) {
          if (k !== kind) continue;
          const candidates = kind === "down" ? [cells[0]] : cells;
          for (const last of candidates) {
            const flip = cells.find((c) => c[0] !== last[0] || c[1] !== last[1]) as Cell;
            const result = applyMove(almostFour(cells, last, seat, flip), { seat, col: last[1] });
            expect(result.ok && result.outcome.kind, `${kind} ${JSON.stringify(cells)}`).toBe("playing");
          }
        }
      });
    }
  }

  it("the exhaustive runs above include lines that touch column 0, column 6, row 0 and row 5", () => {
    const touches = (test: (cell: Cell) => boolean) => ALL_LINES.filter((l) => l.cells.some(test)).length;
    expect(touches(([, c]) => c === 0)).toBeGreaterThan(0);
    expect(touches(([, c]) => c === COLS - 1)).toBeGreaterThan(0);
    expect(touches(([r]) => r === 0)).toBeGreaterThan(0);
    expect(touches(([r]) => r === ROWS - 1)).toBeGreaterThan(0);
    // A diagonal that runs corner to corner of its box, at both ends of the board.
    const hasLine = (cells: Cell[]) =>
      ALL_LINES.some((l) => JSON.stringify(sortCells(l.cells)) === JSON.stringify(sortCells(cells)));
    expect(hasLine([[0, 0], [1, 1], [2, 2], [3, 3]])).toBe(true);
    expect(hasLine([[2, 3], [3, 4], [4, 5], [5, 6]])).toBe(true);
    expect(hasLine([[5, 0], [4, 1], [3, 2], [2, 3]])).toBe(true);
    expect(hasLine([[3, 3], [2, 4], [1, 5], [0, 6]])).toBe(true);
  });

  it("returns the whole run when one disc joins two groups into five", () => {
    const state = position([
      ".......",
      ".......",
      ".......",
      ".......",
      ".......",
      "11.11..",
    ]);
    const result = applyMove(state, { seat: 1, col: 2 });
    expect(result.ok && result.outcome).toEqual({
      kind: "win",
      seat: 1,
      line: [[5, 0], [5, 1], [5, 2], [5, 3], [5, 4]],
    });
  });

  it("does not let a run wrap from the end of one row to the start of the next", () => {
    // Read as one flat list, (4,5) (4,6) (5,0) (5,1) are four in a row. On the board they are not.
    const state = position([
      ".......",
      ".......",
      ".......",
      ".......",
      ".....11",
      "1......",
    ]);
    const result = applyMove(state, { seat: 1, col: 1 });
    expect(result.ok && result.state.lastMove).toEqual({ row: 5, col: 1 });
    expect(result.ok && result.outcome.kind).toBe("playing");
  });

  it("does not treat an opponent disc inside a run as a gap to jump", () => {
    const state = position([
      ".......",
      ".......",
      ".......",
      ".......",
      ".......",
      "11.21..",
    ]);
    const result = applyMove(state, { seat: 1, col: 2 });
    expect(result.ok && result.outcome.kind).toBe("playing");
  });
});

describe("connect four engine: how a round ends", () => {
  it("reports a draw when the 42nd disc completes no four", () => {
    let state = initialState();
    DRAW_GAME.forEach((col, i) => {
      const result = applyMove(state, { seat: state.turn, col });
      expect(result.ok, `move ${i + 1}`).toBe(true);
      if (!result.ok) return;
      if (i < 41) expect(result.outcome.kind, `move ${i + 1}`).toBe("playing");
      state = result.state;
    });
    expect(state.outcome).toEqual({ kind: "draw" });
    expect(state.board.every((row) => row.every((c) => c !== null))).toBe(true);
  });

  it("calls a win on the 42nd disc a win, not a draw", () => {
    let state = initialState();
    LAST_DISC_WINS.forEach((col, i) => {
      const result = applyMove(state, { seat: state.turn, col });
      expect(result.ok, `move ${i + 1}`).toBe(true);
      if (!result.ok) return;
      if (i < 41) expect(result.outcome.kind, `move ${i + 1}`).toBe("playing");
      state = result.state;
    });
    expect(state.board.every((row) => row.every((c) => c !== null))).toBe(true);
    expect(state.outcome.kind).toBe("win");
    if (state.outcome.kind === "win") {
      expect(state.outcome.seat).toBe(2);
      expect(state.outcome.line.length).toBeGreaterThanOrEqual(4);
      state.outcome.line.forEach(([r, c]) => expect(state.board[r][c]).toBe(2));
    }
  });
});

describe("connect four engine: refusals", () => {
  it("refuses a full column and leaves the turn with the same seat", () => {
    const full = playColumns([3, 3, 3, 3, 3, 3]);
    expect(full.outcome.kind).toBe("playing");
    expect(applyMove(full, { seat: full.turn, col: 3 })).toEqual({ ok: false, reason: "column_full" });
    expect(applyMove(full, { seat: full.turn, col: 2 }).ok).toBe(true);
  });

  it.each([-1, 7, 8, 100, 1.5, 0.5, NaN, Infinity, -Infinity, 2 ** 53])("refuses column %s", (col) => {
    expect(applyMove(initialState(), { seat: 1, col })).toEqual({ ok: false, reason: "out_of_range" });
  });

  it("refuses the wrong seat", () => {
    expect(applyMove(initialState(1), { seat: 2, col: 0 })).toEqual({ ok: false, reason: "not_your_turn" });
    expect(applyMove(initialState(2), { seat: 1, col: 0 })).toEqual({ ok: false, reason: "not_your_turn" });
    expect(applyMove(playColumns([0]), { seat: 1, col: 0 })).toEqual({ ok: false, reason: "not_your_turn" });
  });

  it("refuses any move after a win, even to a column with room", () => {
    const won = playColumns([0, 1, 0, 1, 0, 1, 0]);
    expect(won.outcome).toMatchObject({ kind: "win", seat: 1 });
    expect(applyMove(won, { seat: 2, col: 2 })).toEqual({ ok: false, reason: "game_over" });
    expect(applyMove(won, { seat: 1, col: 2 })).toEqual({ ok: false, reason: "game_over" });
  });

  it("refuses any move after a draw", () => {
    const drawn = playColumns(DRAW_GAME);
    expect(applyMove(drawn, { seat: drawn.turn, col: 0 })).toEqual({ ok: false, reason: "game_over" });
  });

  it("never mutates the state it was given", () => {
    const frozen = deepFreeze(playColumns([3, 4]));
    const result = applyMove(frozen, { seat: 1, col: 3 });
    expect(result.ok).toBe(true);
    expect(frozen.board[4][3]).toBeNull();
    if (result.ok) expect(result.state.board).not.toBe(frozen.board);
  });
});

describe("connect four engine: hostile payloads", () => {
  const hostile: unknown[] = [
    undefined, null, true, false, 0, 1, -1, NaN, Infinity, "", "drop", "3", "{}",
    [], [3], [1, 3], {}, { col: 0 }, { seat: 1 },
    { seat: 1, col: "0" }, { seat: "1", col: 0 }, { seat: 1, col: null }, { seat: 1, col: undefined },
    { seat: null, col: 0 }, { seat: undefined, col: 0 }, { seat: 0, col: 0 }, { seat: 3, col: 0 },
    { seat: -1, col: 0 }, { seat: 1.5, col: 0 }, { seat: [1], col: 0 }, { seat: { valueOf: () => 1 }, col: 0 },
    { seat: 1, col: [0] }, { seat: 1, col: { valueOf: () => 0 } }, { seat: 1, col: true },
    { seat: 1, col: 0, row: 5 }, { seat: 1, col: 0, extra: true }, { seat: 1, col: 0, round: 0 },
    { seat: 1, col: 0, constructor: {} }, { seat: 1, col: 0, toString: "x" }, { seat: 1, index: 0 },
    JSON.parse('{"__proto__":{"seat":1,"col":0}}'),
    JSON.parse('{"seat":1,"col":0,"__proto__":{"polluted":true}}'),
    JSON.parse('{"constructor":{"prototype":{"seat":1,"col":0}}}'),
    Object.create({ seat: 1, col: 0 }),
    new Date(), new Map([["seat", 1], ["col", 0]]), new Set([1, 0]), /seat/, new Error("seat"),
    () => ({ seat: 1, col: 0 }), Symbol("move"), BigInt(0),
    { get seat(): number { throw new Error("getter"); }, col: 0 },
    { seat: 1, get col(): number { throw new Error("getter"); } },
    new Proxy({}, { get() { throw new Error("trap"); }, ownKeys() { throw new Error("trap"); } }),
    { seat: 1, col: Number.MAX_VALUE }, { seat: 1, col: Number.MIN_VALUE },
    { seat: 1, col: "9".repeat(10_000) },
    Array.from({ length: 1000 }, (_, i) => i),
  ];

  it("has at least fifty of them", () => {
    expect(hostile.length).toBeGreaterThanOrEqual(50);
  });

  const states: Record<string, C4State> = {
    fresh: initialState(),
    midGame: playColumns([3, 4, 3]),
    won: playColumns([0, 1, 0, 1, 0, 1, 0]),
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
    expect(applyMove(initialState(), { seat: 1, col: 0 }).ok).toBe(true);
  });
});
