import { describe, expect, it } from "vitest";
import {
  applyMove,
  countDiscs,
  discsFlippedBy,
  initialState,
  legalMoves,
  SIZE,
  type ReversiBoard,
  type ReversiState,
} from "./reversi";
import type { Seat } from "./types";

/** Builds a position from 8 rows of 8, top to bottom: "." empty, "1" or "2" a disc. */
function position(rows: string[], turn: Seat = 1): ReversiState {
  if (rows.length !== 8 || rows.some((r) => r.length !== 8)) throw new Error("a position needs 8 rows of 8");
  const board = rows.map((row) => [...row].map((ch) => (ch === "1" ? 1 : ch === "2" ? 2 : null)));
  return {
    board,
    discs: countDiscs(board),
    turn,
    outcome: { kind: "playing" },
    flipped: [],
    lastMove: null,
    passed: null,
  };
}

const swapSeats = (rows: string[]) => rows.map((r) => r.replace(/[12]/g, (ch) => (ch === "1" ? "2" : "1")));

const blank = () => Array.from({ length: 8 }, () => Array<string>(8).fill("."));
const rowsOf = (grid: string[][]) => grid.map((r) => r.join(""));

const deepFreeze = <T,>(value: T): T => {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

function play(state: ReversiState, seat: Seat, row: number, col: number) {
  const result = applyMove(state, { seat, row, col });
  if ("reason" in result) throw new Error(`(${row},${col}) refused: ${result.reason}`);
  return result.state;
}

// --- An independent oracle: walk each ray to its end, then look at the first cell that is not the opponent's. ---
const RAYS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
function oracleFlips(board: ReversiBoard, row: number, col: number, seat: Seat): string[] {
  if (board[row][col] !== null) return [];
  const other: Seat = seat === 1 ? 2 : 1;
  const flips: string[] = [];
  for (const [dr, dc] of RAYS) {
    const ray: [number, number][] = [];
    for (let r = row + dr, c = col + dc; r >= 0 && r < 8 && c >= 0 && c < 8; r += dr, c += dc) ray.push([r, c]);
    const stop = ray.findIndex(([r, c]) => board[r][c] !== other);
    if (stop > 0 && board[ray[stop][0]][ray[stop][1]] === seat) {
      flips.push(...ray.slice(0, stop).map(([r, c]) => `${r},${c}`));
    }
  }
  return flips.sort();
}
const oracleMoves = (board: ReversiBoard, seat: Seat): [number, number][] => {
  const moves: [number, number][] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (oracleFlips(board, r, c, seat).length > 0) moves.push([r, c]);
  return moves;
};

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("reversi engine: setup", () => {
  it("starts with the four centre discs, diagonal pairs, and seat 1 to move unless told otherwise", () => {
    const s = initialState();
    expect(s.board).toHaveLength(8);
    s.board.forEach((row) => expect(row).toHaveLength(8));
    const occupied: [number, number, Seat][] = [[3, 3, 2], [3, 4, 1], [4, 3, 1], [4, 4, 2]];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const hit = occupied.find(([or, oc]) => or === r && oc === c);
        expect(s.board[r][c]).toBe(hit ? hit[2] : null);
      }
    }
    expect(s.discs).toEqual({ 1: 2, 2: 2 });
    expect(s.turn).toBe(1);
    expect(s.outcome).toEqual({ kind: "playing" });
    expect(s.flipped).toEqual([]);
    expect(s.lastMove).toBeNull();
    expect(s.passed).toBeNull();
    expect(initialState(2).turn).toBe(2);
  });

  it("gives the opening seat exactly four legal moves, whichever seat opens", () => {
    expect(legalMoves(initialState().board, 1)).toEqual([[2, 3], [3, 2], [4, 5], [5, 4]]);
    expect(legalMoves(initialState().board, 2)).toEqual([[2, 4], [3, 5], [4, 2], [5, 3]]);
    expect(legalMoves(initialState(2).board, 2)).toHaveLength(4);
  });

  it("plays a normal opening move: one disc turned, the turn passes, nobody passes", () => {
    const result = applyMove(initialState(), { seat: 1, row: 2, col: 3 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.flipped).toEqual(["3,3"]);
    expect(result.state.lastMove).toEqual({ row: 2, col: 3 });
    expect(result.state.discs).toEqual({ 1: 4, 2: 1 });
    expect(result.state.board[2][3]).toBe(1);
    expect(result.state.board[3][3]).toBe(1);
    expect(result.state.turn).toBe(2);
    expect(result.state.passed).toBeNull();
    expect(result.outcome).toEqual({ kind: "playing" });
    expect(result.state.outcome).toEqual({ kind: "playing" });
  });

  it("counts discs for each seat", () => {
    expect(countDiscs(position(["12......", "........", "........", "........", "........", "........", "........", "......21"]).board)).toEqual({ 1: 2, 2: 2 });
    expect(countDiscs(position(Array(8).fill("........")).board)).toEqual({ 1: 0, 2: 0 });
  });
});

describe("reversi engine: flanking in every direction", () => {
  const DIRS: [string, number, number][] = [
    ["north", -1, 0], ["north-east", -1, 1], ["east", 0, 1], ["south-east", 1, 1],
    ["south", 1, 0], ["south-west", 1, -1], ["west", 0, -1], ["north-west", -1, -1],
  ];

  for (const [name, dr, dc] of DIRS) {
    for (const run of [1, 2]) {
      for (const mover of [1, 2] as Seat[]) {
        it(`seat ${mover} turns ${run} disc${run > 1 ? "s" : ""} to the ${name}`, () => {
          const grid = blank();
          const opp = mover === 1 ? "2" : "1";
          for (let i = 1; i <= run; i++) grid[3 + dr * i][3 + dc * i] = opp;
          grid[3 + dr * (run + 1)][3 + dc * (run + 1)] = String(mover);
          const state = position(rowsOf(grid), mover);

          const result = applyMove(state, { seat: mover, row: 3, col: 3 });
          expect(result.ok).toBe(true);
          if (!result.ok) return;
          const expected = Array.from({ length: run }, (_, i) => `${3 + dr * (i + 1)},${3 + dc * (i + 1)}`);
          expect([...result.state.flipped].sort()).toEqual([...expected].sort());
          for (const key of expected) {
            const [r, c] = key.split(",").map(Number);
            expect(result.state.board[r][c]).toBe(mover);
          }
          expect(result.state.board[3][3]).toBe(mover);
          // Nothing else was touched.
          expect(result.state.discs[mover]).toBe(run + 2);
          expect(result.state.discs[mover === 1 ? 2 : 1]).toBe(0);
        });
      }
    }
  }

  it("turns discs in all eight directions at once", () => {
    const grid = blank();
    for (const [dr, dc] of RAYS) {
      grid[3 + dr][3 + dc] = "2";
      grid[3 + dr * 2][3 + dc * 2] = "1";
    }
    const state = position(rowsOf(grid), 1);
    const result = applyMove(state, { seat: 1, row: 3, col: 3 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.flipped).toHaveLength(8);
    expect(result.state.discs).toEqual({ 1: 17, 2: 0 });
  });

  it("turns discs in three directions from a corner, including discs on the edge", () => {
    // Corner (0,0): east run (0,1),(0,2) closed by (0,3); south run (1,0) closed by (2,0); diagonal (1,1) closed by (2,2).
    const grid = blank();
    grid[0][1] = "2"; grid[0][2] = "2"; grid[0][3] = "1";
    grid[1][0] = "2"; grid[2][0] = "1";
    grid[1][1] = "2"; grid[2][2] = "1";
    const corner = position(rowsOf(grid), 1);
    const result = applyMove(corner, { seat: 1, row: 0, col: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([...result.state.flipped].sort()).toEqual(["0,1", "0,2", "1,0", "1,1"]);
  });

  it("works from the opposite corner and along the bottom edge", () => {
    const grid = blank();
    grid[7][6] = "2"; grid[7][5] = "2"; grid[7][4] = "1"; // west along the bottom edge
    grid[6][7] = "2"; grid[5][7] = "1"; // north along the right edge
    grid[6][6] = "2"; grid[5][5] = "1"; // north-west diagonal
    const result = applyMove(position(rowsOf(grid), 1), { seat: 1, row: 7, col: 7 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([...result.state.flipped].sort()).toEqual(["6,6", "6,7", "7,5", "7,6"]);
  });

  it("does not turn anything unless the run is closed by the mover's own disc", () => {
    const cases: Record<string, (g: string[][]) => void> = {
      "a gap before the closing disc": (g) => { g[3][4] = "2"; g[3][5] = "."; g[3][6] = "1"; },
      "a run that ends at the edge": (g) => { g[3][4] = "2"; g[3][5] = "2"; g[3][6] = "2"; g[3][7] = "2"; },
      "an own disc right next door": (g) => { g[3][4] = "1"; },
      "an opponent disc with nothing behind it": (g) => { g[3][4] = "2"; },
      "a run closed by the wrong colour": (g) => { g[3][4] = "2"; g[3][5] = "2"; },
    };
    for (const [label, build] of Object.entries(cases)) {
      const grid = blank();
      build(grid);
      const state = position(rowsOf(grid), 1);
      expect(discsFlippedBy(state.board, 3, 3, 1), label).toEqual([]);
      const result = applyMove(state, { seat: 1, row: 3, col: 3 });
      expect(result, label).toEqual({ ok: false, reason: "illegal_move" });
    }
  });

  it("does not jump over an own disc in the middle of a run", () => {
    // 2 1 2 1: from the left, the first disc after the opponent run is an own disc, so only one turns.
    const grid = blank();
    grid[3][4] = "2"; grid[3][5] = "1"; grid[3][6] = "2"; grid[3][7] = "1";
    const result = applyMove(position(rowsOf(grid), 1), { seat: 1, row: 3, col: 3 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.flipped).toEqual(["3,4"]);
    expect(result.state.board[3][6]).toBe(2);
  });

  it("reports no flips for a cell off the board", () => {
    const s = initialState();
    expect(discsFlippedBy(s.board, -1, 0, 1)).toEqual([]);
    expect(discsFlippedBy(s.board, 0, 8, 1)).toEqual([]);
    expect(discsFlippedBy(s.board, 8, 8, 2)).toEqual([]);
  });
});

describe("reversi engine: refusing moves", () => {
  const s = initialState();

  it("refuses an occupied cell, even one that would otherwise flip", () => {
    expect(applyMove(s, { seat: 1, row: 3, col: 3 })).toEqual({ ok: false, reason: "occupied" });
    expect(applyMove(s, { seat: 1, row: 3, col: 4 })).toEqual({ ok: false, reason: "occupied" });
  });

  it("refuses a free cell that flips nothing", () => {
    expect(applyMove(s, { seat: 1, row: 0, col: 0 })).toEqual({ ok: false, reason: "illegal_move" });
    expect(applyMove(s, { seat: 1, row: 2, col: 4 })).toEqual({ ok: false, reason: "illegal_move" });
  });

  const outOfRange: [string, number, number][] = [
    ["row -1", -1, 0], ["row 8", 8, 0], ["col -1", 0, -1], ["col 8", 0, 8],
    ["fractional row", 2.5, 3], ["fractional col", 2, 3.5], ["NaN row", NaN, 3], ["NaN col", 2, NaN],
    ["infinite row", Infinity, 3], ["negative infinite col", 2, -Infinity], ["huge row", 1e21, 3],
  ];
  for (const [label, row, col] of outOfRange) {
    it(`refuses ${label}`, () => {
      expect(applyMove(s, { seat: 1, row, col })).toEqual({ ok: false, reason: "out_of_range" });
    });
  }

  // A coordinate of the wrong type is a malformed message, not a move to a bad square.
  const wrongType: [string, unknown, unknown][] = [
    ["string row", "2", 3], ["string col", 2, "3"], ["null row", null, 3], ["undefined col", 2, undefined],
    ["boolean row", true, 3], ["array col", 2, [3]], ["object row", { valueOf: () => 2 }, 3], ["bigint col", 2, BigInt(3)],
  ];
  for (const [label, row, col] of wrongType) {
    it(`calls a ${label} an invalid move, not an out-of-range one`, () => {
      expect(applyMove(s, { seat: 1, row, col })).toEqual({ ok: false, reason: "invalid_move" });
    });
  }

  it("refuses the seat that is not on turn, even for a move that is legal for the other seat", () => {
    expect(applyMove(s, { seat: 2, row: 2, col: 4 })).toEqual({ ok: false, reason: "not_your_turn" });
    // (2,3) is legal for seat 1 only.
    expect(applyMove(s, { seat: 2, row: 2, col: 3 })).toEqual({ ok: false, reason: "not_your_turn" });
  });

  it("refuses the same seat twice in a row when the opponent has a move", () => {
    const after = play(s, 1, 2, 3);
    expect(after.turn).toBe(2);
    expect(applyMove(after, { seat: 1, row: 3, col: 2 })).toEqual({ ok: false, reason: "not_your_turn" });
  });

  it("leaves the state alone when it refuses", () => {
    const frozen = deepFreeze(initialState());
    const before = JSON.stringify(frozen);
    for (const bad of [{ seat: 1, row: 0, col: 0 }, { seat: 2, row: 2, col: 4 }, { seat: 1, row: 9, col: 9 }, { seat: 1, row: 3, col: 3 }]) {
      expect(applyMove(frozen, bad).ok).toBe(false);
    }
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it("does not change the board it was given when it accepts, and returns a new one", () => {
    const frozen = deepFreeze(initialState());
    const before = JSON.stringify(frozen);
    const result = applyMove(frozen, { seat: 1, row: 2, col: 3 });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(frozen)).toBe(before);
    if (result.ok) expect(result.state.board).not.toBe(frozen.board);
  });
});

describe("reversi engine: passing and the end of the round", () => {
  // Seat 2 has a disc nobody can reach in the corner and a disc seat 1 can still capture.
  const PASS_ROWS = [
    "12......",
    "........",
    "........",
    "........",
    "....2111",
    "........",
    "........",
    ".......2",
  ];

  it("keeps the turn with the mover when the opponent has no move, and says who passed", () => {
    const state = position(PASS_ROWS, 1);
    const result = applyMove(state, { seat: 1, row: 0, col: 2 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(oracleMoves(result.state.board, 2)).toEqual([]);
    expect(oracleMoves(result.state.board, 1)).toContainEqual([4, 3]);
    expect(result.state.turn).toBe(1);
    expect(result.state.passed).toBe(2);
    expect(result.state.outcome).toEqual({ kind: "playing" });
  });

  it("lets the seat that passed be refused, and the mover play again", () => {
    const state = play(position(PASS_ROWS, 1), 1, 0, 2);
    expect(applyMove(state, { seat: 2, row: 4, col: 3 })).toEqual({ ok: false, reason: "not_your_turn" });
    const again = applyMove(state, { seat: 1, row: 4, col: 3 });
    expect(again.ok).toBe(true);
  });

  it("clears the pass note on the next move", () => {
    const afterPass = play(position(PASS_ROWS, 1), 1, 0, 2);
    expect(afterPass.passed).toBe(2);
    const next = play(afterPass, 1, 4, 3);
    expect(next.passed).toBeNull();
  });

  it("ends the round when neither seat can move, long before the board is full", () => {
    const afterPass = play(position(PASS_ROWS, 1), 1, 0, 2);
    const result = applyMove(afterPass, { seat: 1, row: 4, col: 3 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.discs).toEqual({ 1: 8, 2: 1 });
    expect(result.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 8, 2: 1 } });
    expect(result.state.outcome).toEqual(result.outcome);
    expect(result.state.discs[1] + result.state.discs[2]).toBeLessThan(64);
  });

  it("works the same with the seats swapped", () => {
    const state = position(swapSeats(PASS_ROWS), 2);
    const result = applyMove(state, { seat: 2, row: 0, col: 2 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.turn).toBe(2);
    expect(result.state.passed).toBe(1);
    const end = applyMove(result.state, { seat: 2, row: 4, col: 3 });
    expect(end.ok && end.outcome).toEqual({ kind: "win", seat: 2, line: { 1: 1, 2: 8 } });
  });

  it("ends at once when the last opposing disc is taken", () => {
    const grid = blank();
    grid[0][0] = "1"; grid[0][1] = "2";
    const result = applyMove(position(rowsOf(grid), 1), { seat: 1, row: 0, col: 2 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.discs).toEqual({ 1: 3, 2: 0 });
    expect(result.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 3, 2: 0 } });
  });

  it("fills the board and the last move wins it", () => {
    const grid = Array.from({ length: 8 }, () => Array<string>(8).fill("1"));
    grid[0][0] = "."; grid[0][1] = "2";
    const result = applyMove(position(rowsOf(grid), 1), { seat: 1, row: 0, col: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.discs).toEqual({ 1: 64, 2: 0 });
    expect(result.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 64, 2: 0 } });
  });

  it("calls a full board with equal discs a draw", () => {
    // 30 discs for seat 1, 33 for seat 2, one empty corner. The last move turns exactly one disc: 32 each.
    const grid = Array.from({ length: 8 }, () => Array<string>(8).fill("2"));
    grid[0][0] = ".";
    grid[0][2] = "1";
    let extra = 29;
    for (let r = 2; r < 8 && extra > 0; r++) {
      for (let c = 1; c < 8 && extra > 0; c++) {
        if (r === c) continue; // keep the corner's diagonal free of closing discs
        grid[r][c] = "1";
        extra--;
      }
    }
    const state = position(rowsOf(grid), 1);
    expect(state.discs).toEqual({ 1: 30, 2: 33 });
    const result = applyMove(state, { seat: 1, row: 0, col: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.flipped).toEqual(["0,1"]);
    expect(result.state.discs).toEqual({ 1: 32, 2: 32 });
    expect(result.outcome).toEqual({ kind: "draw" });
    expect(result.state.outcome).toEqual({ kind: "draw" });
  });

  it("refuses every move after the round is over, for either seat", () => {
    const grid = blank();
    grid[0][0] = "1"; grid[0][1] = "2";
    const over = play(position(rowsOf(grid), 1), 1, 0, 2);
    expect(over.outcome.kind).toBe("win");
    for (const seat of [1, 2] as Seat[]) {
      expect(applyMove(over, { seat, row: 4, col: 4 })).toEqual({ ok: false, reason: "game_over" });
      expect(applyMove(over, { seat, row: 0, col: 3 })).toEqual({ ok: false, reason: "game_over" });
    }
  });

  it("reports a malformed move before it reports that the round is over", () => {
    const grid = blank();
    grid[0][0] = "1"; grid[0][1] = "2";
    const over = play(position(rowsOf(grid), 1), 1, 0, 2);
    expect(applyMove(over, { seat: 1 })).toEqual({ ok: false, reason: "invalid_move" });
  });
});

describe("reversi engine: random games agree with an independent oracle", () => {
  it("accepts exactly the oracle's moves, turns exactly the oracle's discs and ends when the oracle says so", () => {
    let passes = 0;
    let earlyEnds = 0;
    let fullBoards = 0;
    let wins = 0;
    let draws = 0;

    for (let game = 0; game < 200; game++) {
      const rand = mulberry32(game + 1);
      let state = initialState(game % 2 === 0 ? 1 : 2);
      let moves = 0;
      // The oracle's move lists for the position in hand, when the last step already worked them out.
      let known: Record<Seat, [number, number][]> | null = null;

      while (state.outcome.kind === "playing") {
        const seat = state.turn;
        const legal = known ? known[seat] : oracleMoves(state.board, seat);
        expect(legal.length, `game ${game} move ${moves}: the seat on turn must have a move`).toBeGreaterThan(0);
        expect(legalMoves(state.board, seat)).toEqual(legal);

        // A random cell the oracle says is not legal is refused with a reason.
        const r0 = Math.floor(rand() * 8);
        const c0 = Math.floor(rand() * 8);
        if (!legal.some(([r, c]) => r === r0 && c === c0)) {
          const refused = applyMove(state, { seat, row: r0, col: c0 });
          expect(refused.ok).toBe(false);
          if ("reason" in refused) expect(refused.reason).toBe(state.board[r0][c0] === null ? "illegal_move" : "occupied");
        }

        const [row, col] = legal[Math.floor(rand() * legal.length)];
        const expectedFlips = oracleFlips(state.board, row, col, seat);
        const result = applyMove(state, { seat, row, col });
        if ("reason" in result) throw new Error(`game ${game}: oracle-legal (${row},${col}) refused: ${result.reason}`);
        const next = result.state;
        moves++;

        expect([...next.flipped].sort()).toEqual(expectedFlips);
        expect(next.board[row][col]).toBe(seat);
        expect(next.discs).toEqual(countDiscs(next.board));
        expect(next.discs[1] + next.discs[2]).toBe(4 + moves);
        expect(next.lastMove).toEqual({ row, col });

        const opponent: Seat = seat === 1 ? 2 : 1;
        const opponentMoves = oracleMoves(next.board, opponent);
        const moverMoves = oracleMoves(next.board, seat);
        const opponentCanMove = opponentMoves.length > 0;
        const moverCanMove = moverMoves.length > 0;
        known = { [seat]: moverMoves, [opponent]: opponentMoves } as Record<Seat, [number, number][]>;
        if (opponentCanMove) {
          expect(next.turn).toBe(opponent);
          expect(next.passed).toBeNull();
          expect(next.outcome.kind).toBe("playing");
        } else if (moverCanMove) {
          expect(next.turn).toBe(seat);
          expect(next.passed).toBe(opponent);
          expect(next.outcome.kind).toBe("playing");
          passes++;
        } else {
          expect(next.outcome.kind).not.toBe("playing");
        }
        state = next;
      }

      // The round is over: neither seat can move, the verdict follows the discs, and nothing more is accepted.
      expect(oracleMoves(state.board, 1)).toEqual([]);
      expect(oracleMoves(state.board, 2)).toEqual([]);
      const { 1: a, 2: b } = countDiscs(state.board);
      if (a === b) {
        expect(state.outcome).toEqual({ kind: "draw" });
        draws++;
      } else {
        expect(state.outcome).toEqual({ kind: "win", seat: a > b ? 1 : 2, line: { 1: a, 2: b } });
        wins++;
      }
      if (a + b < 64) earlyEnds++;
      else fullBoards++;
      expect(moves).toBeLessThanOrEqual(60);
      expect(applyMove(state, { seat: state.turn, row: 0, col: 0 })).toEqual({ ok: false, reason: "game_over" });
    }

    // The test would prove little if the interesting paths never came up.
    expect(passes).toBeGreaterThan(0);
    expect(earlyEnds).toBeGreaterThan(0);
    expect(fullBoards).toBeGreaterThan(0);
    expect(wins).toBeGreaterThan(0);
    expect(draws + wins).toBe(200);
  }, 30_000);
});

describe("reversi engine: hostile payloads", () => {
  const hostile: unknown[] = [
    undefined, null, true, false, 0, 1, -1, NaN, Infinity, "", "play", "3", "{}",
    [], [2], [1, 2, 3], {}, { row: 2 }, { seat: 1 }, { seat: 1, row: 2 }, { seat: 1, col: 3 }, { row: 2, col: 3 },
    { seat: 1, row: "2", col: 3 }, { seat: 1, row: 2, col: "3" }, { seat: "1", row: 2, col: 3 },
    { seat: 1, row: null, col: 3 }, { seat: 1, row: 2, col: undefined },
    { seat: null, row: 2, col: 3 }, { seat: 0, row: 2, col: 3 }, { seat: 3, row: 2, col: 3 },
    { seat: -1, row: 2, col: 3 }, { seat: 1.5, row: 2, col: 3 }, { seat: [1], row: 2, col: 3 },
    { seat: { valueOf: () => 1 }, row: 2, col: 3 }, { seat: 1, row: [2], col: 3 },
    { seat: 1, row: { valueOf: () => 2 }, col: 3 }, { seat: 1, row: true, col: 3 },
    { seat: 1, row: 2, col: 3, extra: true }, { seat: 1, row: 2, col: 3, round: 0 }, { seat: 1, row: 2, col: 3, index: 19 },
    { seat: 1, row: 2, col: 3, constructor: {} }, { seat: 1, row: 2, col: 3, toString: "x" }, { seat: 1, index: 19 },
    JSON.parse('{"__proto__":{"seat":1,"row":2,"col":3}}'),
    JSON.parse('{"seat":1,"row":2,"col":3,"__proto__":{"polluted":true}}'),
    JSON.parse('{"constructor":{"prototype":{"seat":1,"row":2,"col":3}}}'),
    Object.create({ seat: 1, row: 2, col: 3 }),
    new Date(), new Map([["seat", 1], ["row", 2], ["col", 3]]), new Set([1, 2, 3]), /seat/, new Error("seat"),
    () => ({ seat: 1, row: 2, col: 3 }), Symbol("move"), BigInt(2),
    { get seat(): number { throw new Error("getter"); }, row: 2, col: 3 },
    { seat: 1, get row(): number { throw new Error("getter"); }, col: 3 },
    new Proxy({}, { get() { throw new Error("trap"); }, ownKeys() { throw new Error("trap"); } }),
    { seat: 1, row: Number.MAX_VALUE, col: 3 }, { seat: 1, row: 2, col: Number.MIN_VALUE },
    { seat: 1, row: "9".repeat(10_000), col: 3 },
    Array.from({ length: 1000 }, (_, i) => i),
  ];

  it("has at least fifty of them", () => {
    expect(hostile.length).toBeGreaterThanOrEqual(50);
  });

  const midGame = play(play(initialState(), 1, 2, 3), 2, 2, 2);
  const grid = blank();
  grid[0][0] = "1"; grid[0][1] = "2";
  const states: Record<string, ReversiState> = {
    fresh: initialState(),
    midGame,
    finished: play(position(rowsOf(grid), 1), 1, 0, 2),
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
    expect(applyMove(initialState(), { seat: 1, row: 2, col: 3 }).ok).toBe(true);
  });
});
