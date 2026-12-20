import { describe, expect, it } from "vitest";
import {
  applyMove,
  checkers,
  countPieces,
  initialState,
  legalMoves,
  movesFrom,
  NO_PROGRESS_LIMIT,
  SIZE,
  type CheckersBoard,
  type CheckersCell,
  type CheckersState,
} from "./checkers";
import { otherSeat, type Seat } from "./types";

type Sq = [number, number];

interface Layout {
  /** Seat 1 man, seat 1 king, seat 2 man, seat 2 king. */
  r?: Sq[];
  R?: Sq[];
  b?: Sq[];
  B?: Sq[];
}

const KINDS = {
  r: { seat: 1, king: false },
  R: { seat: 1, king: true },
  b: { seat: 2, king: false },
  B: { seat: 2, king: true },
} as const;

/** A piece that has somewhere to go, parked out of the way so a round is not over before it starts. */
const BLACK_SPARE: Sq = [0, 1];
const RED_SPARE: Sq = [7, 0];

/** Builds a position from lists of squares. Only dark squares (row + col odd) may hold a piece. */
function position(
  layout: Layout,
  turn: Seat = 1,
  extra: Partial<Pick<CheckersState, "noProgressMoves" | "mustContinueFrom">> = {},
): CheckersState {
  const grid: CheckersCell[][] = Array.from({ length: SIZE }, () => Array<CheckersCell>(SIZE).fill(null));
  for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
    for (const [row, col] of layout[kind] ?? []) {
      if ((row + col) % 2 === 0) throw new Error(`(${row},${col}) is a light square`);
      if (grid[row][col] !== null) throw new Error(`(${row},${col}) is used twice`);
      grid[row][col] = { ...KINDS[kind] };
    }
  }
  return {
    board: grid,
    pieces: countPieces(grid),
    turn,
    outcome: { kind: "playing" },
    mustContinueFrom: null,
    noProgressMoves: 0,
    lastMove: null,
    ...extra,
  };
}

const moveOf = (seat: Seat, from: Sq, to: Sq) => ({
  seat,
  fromRow: from[0],
  fromCol: from[1],
  toRow: to[0],
  toCol: to[1],
});

/** Plays one hop for the seat on turn and returns the new state, or throws with the reason it was refused. */
function play(state: CheckersState, from: Sq, to: Sq): CheckersState {
  const result = applyMove(state, moveOf(state.turn, from, to));
  if ("reason" in result) throw new Error(`(${from}) to (${to}) refused: ${result.reason}`);
  return result.state;
}

/** What the engine says about a move, as the reason or "ok". */
function verdict(state: CheckersState, seat: Seat, from: Sq, to: Sq): string {
  const result = applyMove(state, moveOf(seat, from, to));
  return "reason" in result ? result.reason : "ok";
}

const hopKey = (from: Sq, to: Sq) => `${from[0]},${from[1]}>${to[0]},${to[1]}`;
const hops = (state: CheckersState) =>
  legalMoves(state)
    .map((m) => hopKey([m.from.row, m.from.col], [m.to.row, m.to.col]))
    .sort();
const captures = (state: CheckersState) => legalMoves(state).filter((m) => m.capture !== null);

const deepFreeze = <T,>(value: T): T => {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

// ---------------------------------------------------------------------------------------------------------

describe("checkers engine: the starting position", () => {
  const start = initialState();

  it("puts twelve men on the dark squares of the three rows nearest each player", () => {
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        const dark = (row + col) % 2 === 1;
        const expected = dark && row < 3 ? { seat: 2, king: false } : dark && row > 4 ? { seat: 1, king: false } : null;
        expect(start.board[row][col], `(${row},${col})`).toEqual(expected);
      }
    }
    expect(start.pieces).toEqual({ 1: 12, 2: 12 });
    expect(countPieces(start.board)).toEqual({ 1: 12, 2: 12 });
  });

  it("starts with nothing in progress", () => {
    expect(start.turn).toBe(1);
    expect(start.outcome).toEqual({ kind: "playing" });
    expect(start.mustContinueFrom).toBeNull();
    expect(start.noProgressMoves).toBe(0);
    expect(start.lastMove).toBeNull();
  });

  it("lets either seat open", () => {
    expect(initialState(2).turn).toBe(2);
    expect(checkers.initialState(1).turn).toBe(1);
  });

  it("offers seat 1 seven steps and no capture, and seat 2 the same", () => {
    expect(legalMoves(start)).toHaveLength(7);
    expect(legalMoves(start).every((m) => m.capture === null && m.from.row === 5 && m.to.row === 4)).toBe(true);
    const second = legalMoves(initialState(2));
    expect(second).toHaveLength(7);
    expect(second.every((m) => m.capture === null && m.from.row === 2 && m.to.row === 3)).toBe(true);
  });

  it("builds a separate board each time", () => {
    const other = initialState();
    expect(other.board).not.toBe(start.board);
    expect(other.board[5]).not.toBe(start.board[5]);
    expect(other.board[5][0]).not.toBe(start.board[5][0]);
  });
});

describe("checkers engine: plain steps", () => {
  it("lets a red man step forward (up) to either free diagonal and never back or sideways", () => {
    const s = position({ r: [[5, 2]], b: [BLACK_SPARE] });
    expect(hops(s)).toEqual(["5,2>4,1", "5,2>4,3"]);
  });

  it("lets a black man step forward (down) only", () => {
    const s = position({ b: [[2, 3]], r: [RED_SPARE] }, 2);
    expect(hops(s)).toEqual(["2,3>3,2", "2,3>3,4"]);
  });

  it("lets a king step all four ways", () => {
    expect(hops(position({ R: [[4, 3]], b: [BLACK_SPARE] }))).toEqual(["4,3>3,2", "4,3>3,4", "4,3>5,2", "4,3>5,4"]);
    expect(hops(position({ B: [[4, 3]], r: [RED_SPARE] }, 2))).toEqual(["4,3>3,2", "4,3>3,4", "4,3>5,2", "4,3>5,4"]);
  });

  it("keeps pieces on the board at the edges and corners", () => {
    expect(hops(position({ r: [[5, 0]], b: [BLACK_SPARE] }))).toEqual(["5,0>4,1"]);
    expect(hops(position({ r: [[5, 6]], b: [BLACK_SPARE] }))).toEqual(["5,6>4,5", "5,6>4,7"]);
    expect(hops(position({ r: [[4, 7]], b: [BLACK_SPARE] }))).toEqual(["4,7>3,6"]);
    expect(hops(position({ R: [[7, 0]], b: [BLACK_SPARE] }))).toEqual(["7,0>6,1"]);
    expect(hops(position({ R: [[0, 7]], b: [[6, 1]] }))).toEqual(["0,7>1,6"]);
  });

  it("moves the piece, empties its square, hands over the turn and records the hop", () => {
    const before = position({ r: [[5, 2]], b: [BLACK_SPARE] });
    const after = play(before, [5, 2], [4, 3]);
    expect(after.board[5][2]).toBeNull();
    expect(after.board[4][3]).toEqual({ seat: 1, king: false });
    expect(after.turn).toBe(2);
    expect(after.outcome).toEqual({ kind: "playing" });
    expect(after.pieces).toEqual({ 1: 1, 2: 1 });
    expect(after.mustContinueFrom).toBeNull();
    expect(after.lastMove).toEqual({ from: { row: 5, col: 2 }, to: { row: 4, col: 3 }, captured: null, crowned: false });
  });

  describe("refuses", () => {
    // Red man on (5,2) with a red man on (4,1) and two black men that block each other's jump.
    const base = position({ r: [[5, 2], [4, 1]], b: [[4, 3], [3, 4], BLACK_SPARE] });
    const cases: [string, Seat, Sq, Sq, string][] = [
      ["a man stepping back", 1, [5, 2], [6, 1], "illegal_move"],
      ["a man stepping back the other way", 1, [5, 2], [6, 3], "illegal_move"],
      ["a man stepping sideways", 1, [5, 2], [5, 0], "illegal_move"],
      ["a man stepping sideways to the right", 1, [5, 2], [5, 4], "illegal_move"],
      ["two squares straight ahead", 1, [5, 2], [3, 2], "illegal_move"],
      ["a two-square diagonal with nothing to jump", 1, [5, 2], [3, 0], "illegal_move"],
      ["a light square straight ahead", 1, [5, 2], [4, 2], "illegal_move"],
      ["a light square beside it", 1, [5, 2], [5, 3], "illegal_move"],
      ["a square held by its own man", 1, [5, 2], [4, 1], "occupied"],
      ["a square held by the opponent's man", 1, [5, 2], [4, 3], "occupied"],
      ["staying where it is", 1, [5, 2], [5, 2], "occupied"],
      ["an empty square as the start", 1, [6, 1], [5, 0], "illegal_move"],
      ["the opponent's piece as the start", 1, [4, 3], [5, 4], "illegal_move"],
      ["a move by the seat that is not on turn", 2, [4, 3], [5, 4], "not_your_turn"],
      ["a legal-looking move by the seat that is not on turn", 2, [0, 1], [1, 2], "not_your_turn"],
    ];
    for (const [label, seat, from, to, reason] of cases) {
      it(label, () => {
        expect(applyMove(base, moveOf(seat, from, to))).toEqual({ ok: false, reason });
      });
    }
  });

  describe("refuses a coordinate that is not a square", () => {
    const base = position({ r: [[5, 2]], b: [BLACK_SPARE] });
    const valid = { seat: 1, fromRow: 5, fromCol: 2, toRow: 4, toCol: 1 };
    const bad: [string, number][] = [
      ["-1", -1], ["8", 8], ["2.5", 2.5], ["NaN", NaN], ["Infinity", Infinity], ["-Infinity", -Infinity], ["1e21", 1e21],
    ];
    for (const field of ["fromRow", "fromCol", "toRow", "toCol"] as const) {
      for (const [label, value] of bad) {
        it(`${field} = ${label}`, () => {
          expect(applyMove(base, { ...valid, [field]: value })).toEqual({ ok: false, reason: "out_of_range" });
        });
      }
    }
    it("the honest version is fine", () => {
      expect(applyMove(base, valid).ok).toBe(true);
    });
  });

  describe("tells a wrong-typed coordinate from an off-board one", () => {
    const base = position({ r: [[5, 2]], b: [BLACK_SPARE] });
    const valid = { seat: 1, fromRow: 5, fromCol: 2, toRow: 4, toCol: 1 };
    const wrong: [string, unknown][] = [
      ["a string", "4"], ["null", null], ["undefined", undefined], ["a boolean", true], ["an array", [4]], ["an object", { valueOf: () => 4 }], ["a bigint", BigInt(4)],
    ];
    for (const field of ["fromRow", "fromCol", "toRow", "toCol"] as const) {
      for (const [label, value] of wrong) {
        it(`${field} as ${label} is an invalid move`, () => {
          expect(applyMove(base, { ...valid, [field]: value })).toEqual({ ok: false, reason: "invalid_move" });
        });
      }
    }
  });
});

describe("checkers engine: capturing", () => {
  it("jumps an adjacent opponent over to the empty square behind it and removes exactly that piece", () => {
    const s = position({ r: [[5, 2]], b: [[4, 3], BLACK_SPARE] });
    expect(hops(s)).toEqual(["5,2>3,4"]);
    const after = play(s, [5, 2], [3, 4]);
    expect(after.board[4][3]).toBeNull();
    expect(after.board[5][2]).toBeNull();
    expect(after.board[3][4]).toEqual({ seat: 1, king: false });
    expect(after.board[0][1]).toEqual({ seat: 2, king: false });
    expect(after.pieces).toEqual({ 1: 1, 2: 1 });
    expect(after.turn).toBe(2);
    expect(after.lastMove).toEqual({ from: { row: 5, col: 2 }, to: { row: 3, col: 4 }, captured: { row: 4, col: 3 }, crowned: false });
  });

  it("lets a man jump forward either way", () => {
    expect(hops(position({ r: [[5, 4]], b: [[4, 3], [4, 5], BLACK_SPARE] }))).toEqual(["5,4>3,2", "5,4>3,6"]);
  });

  it("lets a black man jump downward", () => {
    const s = position({ b: [[2, 3]], r: [[3, 2], RED_SPARE] }, 2);
    expect(hops(s)).toEqual(["2,3>4,1"]);
    expect(play(s, [2, 3], [4, 1]).board[3][2]).toBeNull();
  });

  it("does not let a man jump backward", () => {
    const red = position({ r: [[3, 4]], b: [[4, 3], BLACK_SPARE] });
    expect(captures(red)).toEqual([]);
    expect(hops(red)).toEqual(["3,4>2,3", "3,4>2,5"]);
    expect(verdict(red, 1, [3, 4], [5, 2])).toBe("illegal_move");
    const black = position({ b: [[4, 3]], r: [[3, 4], RED_SPARE] }, 2);
    expect(captures(black)).toEqual([]);
    expect(verdict(black, 2, [4, 3], [2, 5])).toBe("illegal_move");
  });

  it("lets a king jump backward", () => {
    const s = position({ R: [[3, 4]], b: [[4, 3], BLACK_SPARE] });
    expect(hops(s)).toEqual(["3,4>5,2"]);
  });

  describe("lets a king jump each of the four ways and removes the right piece", () => {
    const ways: [Sq, Sq][] = [[[3, 2], [2, 1]], [[3, 4], [2, 5]], [[5, 2], [6, 1]], [[5, 4], [6, 5]]];
    for (const [over, land] of ways) {
      it(`over (${over}) to (${land})`, () => {
        const s = position({ R: [[4, 3]], b: [over, BLACK_SPARE] });
        expect(hops(s)).toEqual([hopKey([4, 3], land)]);
        const after = play(s, [4, 3], land);
        expect(after.board[over[0]][over[1]]).toBeNull();
        expect(after.board[land[0]][land[1]]).toEqual({ seat: 1, king: true });
        expect(after.board[0][1]).toEqual({ seat: 2, king: false });
        expect(after.pieces).toEqual({ 1: 1, 2: 1 });
      });
    }
  });

  it("does not jump its own piece", () => {
    const s = position({ r: [[5, 2], [4, 3]], b: [BLACK_SPARE] });
    expect(captures(s)).toEqual([]);
    expect(verdict(s, 1, [5, 2], [3, 4])).toBe("illegal_move");
  });

  it("does not jump when the square behind is taken", () => {
    const s = position({ r: [[5, 2]], b: [[4, 3], [3, 4]] });
    expect(hops(s)).toEqual(["5,2>4,1"]);
    expect(verdict(s, 1, [5, 2], [3, 4])).toBe("occupied");
  });

  it("does not jump off the board", () => {
    const s = position({ r: [[2, 1]], b: [[1, 0], BLACK_SPARE] });
    expect(captures(s)).toEqual([]);
    expect(hops(s)).toEqual(["2,1>1,2"]);
  });

  it("jumps a king like any other piece", () => {
    const s = position({ r: [[5, 2]], B: [[4, 3]], b: [BLACK_SPARE] });
    const after = play(s, [5, 2], [3, 4]);
    expect(after.board[4][3]).toBeNull();
    expect(after.pieces).toEqual({ 1: 1, 2: 1 });
  });

  it("wins by taking the last piece", () => {
    const s = position({ r: [[5, 2]], b: [[4, 3]] });
    const after = play(s, [5, 2], [3, 4]);
    expect(after.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 1, 2: 0 } });
  });
});

describe("checkers engine: a capture has to be taken", () => {
  it("hides every plain step while any piece can jump", () => {
    const s = position({ r: [[5, 2], [5, 6]], b: [[4, 3], BLACK_SPARE] });
    expect(hops(s)).toEqual(["5,2>3,4"]);
    expect(verdict(s, 1, [5, 6], [4, 5])).toBe("illegal_move");
    expect(verdict(s, 1, [5, 2], [4, 1])).toBe("illegal_move");
  });

  it("applies to a king too, and to seat 2", () => {
    const king = position({ R: [[5, 2]], r: [[5, 6]], b: [[4, 3], BLACK_SPARE] });
    expect(hops(king)).toEqual(["5,2>3,4"]);
    const black = position({ b: [[2, 3], [0, 5]], r: [[3, 2], RED_SPARE] }, 2);
    expect(hops(black)).toEqual(["2,3>4,1"]);
    expect(verdict(black, 2, [0, 5], [1, 4])).toBe("illegal_move");
  });

  it("lets the player pick which capture, with no duty to take the longest", () => {
    const s = position({ r: [[5, 6], [7, 0]], b: [[4, 5], [6, 1], [4, 1], BLACK_SPARE] });
    expect(hops(s)).toEqual(["5,6>3,4", "7,0>5,2"]);
    // The one-hop capture is allowed although the other piece could take two.
    const short = play(s, [5, 6], [3, 4]);
    expect(short.turn).toBe(2);
    expect(short.mustContinueFrom).toBeNull();
    // The two-hop capture is allowed too, and has to be finished.
    const long = play(s, [7, 0], [5, 2]);
    expect(long.turn).toBe(1);
    expect(long.mustContinueFrom).toEqual({ row: 5, col: 2 });
  });

  it("does not force anything on a seat that has no capture", () => {
    const s = position({ r: [[5, 2]], b: [[4, 3], [3, 4], BLACK_SPARE] });
    expect(captures(s)).toEqual([]);
    expect(hops(s)).toEqual(["5,2>4,1"]);
  });
});

describe("checkers engine: multi-jumps", () => {
  // Red (6,1) can take (5,2) then (3,4). Red (6,5) has a jump of its own over (5,6).
  const chain = position({ r: [[6, 1], [6, 5]], b: [[5, 2], [3, 4], [5, 6], BLACK_SPARE] });

  it("offers both starting jumps", () => {
    expect(hops(chain)).toEqual(["6,1>4,3", "6,5>4,7"]);
  });

  it("keeps the turn after the first jump and says which piece has to go on", () => {
    const mid = play(chain, [6, 1], [4, 3]);
    expect(mid.turn).toBe(1);
    expect(mid.mustContinueFrom).toEqual({ row: 4, col: 3 });
    expect(mid.outcome).toEqual({ kind: "playing" });
    expect(mid.board[5][2]).toBeNull();
    expect(mid.pieces).toEqual({ 1: 2, 2: 3 });
    expect(mid.lastMove).toEqual({ from: { row: 6, col: 1 }, to: { row: 4, col: 3 }, captured: { row: 5, col: 2 }, crowned: false });
    expect(hops(mid)).toEqual(["4,3>2,5"]);
    expect(movesFrom(mid, 4, 3)).toHaveLength(1);
  });

  it("lets no other piece move, even one with a jump of its own", () => {
    const mid = play(chain, [6, 1], [4, 3]);
    expect(verdict(mid, 1, [6, 5], [4, 7])).toBe("illegal_move");
    expect(verdict(mid, 1, [6, 5], [5, 4])).toBe("illegal_move");
    expect(movesFrom(mid, 6, 5)).toEqual([]);
  });

  it("does not let the jumping piece stop or step", () => {
    const mid = play(chain, [6, 1], [4, 3]);
    expect(verdict(mid, 1, [4, 3], [3, 2])).toBe("illegal_move");
    expect(verdict(mid, 1, [4, 3], [3, 4])).toBe("occupied");
  });

  it("does not let the opponent move in the middle of a chain", () => {
    const mid = play(chain, [6, 1], [4, 3]);
    expect(verdict(mid, 2, [0, 1], [1, 2])).toBe("not_your_turn");
  });

  it("hands over the turn when the chain is finished", () => {
    const done = play(play(chain, [6, 1], [4, 3]), [4, 3], [2, 5]);
    expect(done.turn).toBe(2);
    expect(done.mustContinueFrom).toBeNull();
    expect(done.board[3][4]).toBeNull();
    expect(done.board[2][5]).toEqual({ seat: 1, king: false });
    expect(done.pieces).toEqual({ 1: 2, 2: 2 });
    expect(done.noProgressMoves).toBe(0);
  });

  it("follows a zigzag of three jumps", () => {
    const s = position({ r: [[7, 0]], b: [[6, 1], [4, 1], [2, 1], [2, 7]] });
    const one = play(s, [7, 0], [5, 2]);
    expect(one.mustContinueFrom).toEqual({ row: 5, col: 2 });
    const two = play(one, [5, 2], [3, 0]);
    expect(two.mustContinueFrom).toEqual({ row: 3, col: 0 });
    expect(two.turn).toBe(1);
    const three = play(two, [3, 0], [1, 2]);
    expect(three.mustContinueFrom).toBeNull();
    expect(three.turn).toBe(2);
    expect(three.board[1][2]).toEqual({ seat: 1, king: false });
    expect(three.pieces).toEqual({ 1: 1, 2: 1 });
  });

  it("does not call a round over while a chain is still going, and does once it ends", () => {
    const s = position({ r: [[7, 0]], b: [[6, 1], [4, 1], [2, 1]] });
    const one = play(s, [7, 0], [5, 2]);
    const two = play(one, [5, 2], [3, 0]);
    expect(two.outcome).toEqual({ kind: "playing" });
    const three = play(two, [3, 0], [1, 2]);
    expect(three.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 1, 2: 0 } });
  });

  describe("at a fork", () => {
    // After (6,1) takes (5,2) and lands on (4,3), it can take (3,2) and stop, or take (3,4) and go on.
    const fork = position({ r: [[6, 1]], b: [[5, 2], [3, 2], [3, 4], [1, 6], BLACK_SPARE] });
    const atFork = play(fork, [6, 1], [4, 3]);

    it("offers both branches", () => {
      expect(hops(atFork)).toEqual(["4,3>2,1", "4,3>2,5"]);
    });

    it("lets the player take the shorter branch", () => {
      const after = play(atFork, [4, 3], [2, 1]);
      expect(after.turn).toBe(2);
      expect(after.mustContinueFrom).toBeNull();
      expect(after.board[3][4]).toEqual({ seat: 2, king: false });
    });

    it("lets the player take the longer branch and then has to finish it", () => {
      const mid = play(atFork, [4, 3], [2, 5]);
      expect(mid.mustContinueFrom).toEqual({ row: 2, col: 5 });
      expect(hops(mid)).toEqual(["2,5>0,7"]);
    });
  });
});

describe("checkers engine: crowning ends the turn", () => {
  it("crowns a man that steps onto the far row", () => {
    const red = play(position({ r: [[1, 2]], b: [[6, 1]] }), [1, 2], [0, 3]);
    expect(red.board[0][3]).toEqual({ seat: 1, king: true });
    expect(red.lastMove?.crowned).toBe(true);
    expect(red.turn).toBe(2);
    const black = play(position({ b: [[6, 3]], r: [[1, 0]] }, 2), [6, 3], [7, 4]);
    expect(black.board[7][4]).toEqual({ seat: 2, king: true });
    expect(black.lastMove?.crowned).toBe(true);
  });

  it("does not crown a man that has not reached the far row", () => {
    const s = play(position({ r: [[5, 2]], b: [BLACK_SPARE] }), [5, 2], [4, 3]);
    expect(s.board[4][3]?.king).toBe(false);
    expect(s.lastMove?.crowned).toBe(false);
  });

  describe("a man that jumps onto the far row stops there, even if a king could jump on", () => {
    it("red: crowned on (0,3) with a black man on (1,2) it could take backwards", () => {
      const s = position({ r: [[2, 5]], b: [[1, 4], [1, 2], BLACK_SPARE] });
      expect(hops(s)).toEqual(["2,5>0,3"]);
      const after = play(s, [2, 5], [0, 3]);
      expect(after.board[0][3]).toEqual({ seat: 1, king: true });
      expect(after.lastMove).toEqual({ from: { row: 2, col: 5 }, to: { row: 0, col: 3 }, captured: { row: 1, col: 4 }, crowned: true });
      expect(after.mustContinueFrom).toBeNull();
      expect(after.turn).toBe(2);
      expect(after.board[1][2]).toEqual({ seat: 2, king: false });
      expect(after.outcome).toEqual({ kind: "playing" });
      // The seat that did not move is the one asked for a move now; red may not slip in a second hop.
      expect(verdict(after, 1, [0, 3], [2, 1])).toBe("not_your_turn");
      // The jump on really was there for the new king: the turn simply ended before it.
      expect(hops({ ...after, turn: 1 })).toContain("0,3>2,1");
    });

    it("black: crowned on (7,4) with a red man on (6,5) it could take backwards", () => {
      const s = position({ b: [[5, 2]], r: [[6, 3], [6, 5], RED_SPARE] }, 2);
      expect(hops(s)).toEqual(["5,2>7,4"]);
      const after = play(s, [5, 2], [7, 4]);
      expect(after.board[7][4]).toEqual({ seat: 2, king: true });
      expect(after.lastMove?.crowned).toBe(true);
      expect(after.mustContinueFrom).toBeNull();
      expect(after.turn).toBe(1);
      expect(after.board[6][5]).toEqual({ seat: 1, king: false });
    });

    it("but a king that reaches the far row keeps going", () => {
      const s = position({ R: [[2, 5]], b: [[1, 4], [1, 2], BLACK_SPARE] });
      const mid = play(s, [2, 5], [0, 3]);
      expect(mid.lastMove?.crowned).toBe(false);
      expect(mid.turn).toBe(1);
      expect(mid.mustContinueFrom).toEqual({ row: 0, col: 3 });
      expect(hops(mid)).toEqual(["0,3>2,1"]);
    });
  });

  it("lets a crowned piece move backward on its next turn", () => {
    const crowned = play(position({ r: [[1, 2]], b: [[6, 1]] }), [1, 2], [0, 3]);
    const next = play(crowned, [6, 1], [7, 0]);
    expect(hops(next)).toEqual(["0,3>1,2", "0,3>1,4"]);
  });
});

describe("checkers engine: the end of a round", () => {
  it("is won by the player whose opponent cannot move", () => {
    // Black's only man is stuck against the edge behind a red man; red moves another man.
    const s = position({ r: [[7, 6], [5, 0]], b: [[6, 7]] });
    const after = play(s, [5, 0], [4, 1]);
    expect(after.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 2, 2: 1 } });
  });

  it("goes on if the opponent still has a move elsewhere", () => {
    const s = position({ r: [[7, 6], [5, 0]], b: [[6, 7], [0, 1]] });
    expect(play(s, [5, 0], [4, 1]).outcome).toEqual({ kind: "playing" });
  });

  describe("once it is over", () => {
    const won = play(position({ r: [[5, 2]], b: [[4, 3]] }), [5, 2], [3, 4]);

    it("refuses every move for both seats", () => {
      for (const seat of [1, 2] as Seat[]) {
        expect(applyMove(won, moveOf(seat, [3, 4], [2, 3]))).toEqual({ ok: false, reason: "game_over" });
        expect(applyMove(won, moveOf(seat, [0, 0], [9, 9]))).toEqual({ ok: false, reason: "game_over" });
      }
    });

    it("has no legal moves", () => {
      expect(legalMoves(won)).toEqual([]);
      expect(movesFrom(won, 3, 4)).toEqual([]);
    });

    it("reports a malformed move before it reports that the round is over", () => {
      expect(applyMove(won, { seat: 1 })).toEqual({ ok: false, reason: "invalid_move" });
    });
  });
});

describe("checkers engine: the draw rule", () => {
  const kings = (noProgressMoves: number, turn: Seat = 1) =>
    position({ R: [[7, 0]], B: [[0, 7]] }, turn, { noProgressMoves });

  it("is 40 moves", () => {
    expect(NO_PROGRESS_LIMIT).toBe(40);
  });

  it("counts a king's step", () => {
    expect(play(kings(0), [7, 0], [6, 1]).noProgressMoves).toBe(1);
    expect(play(kings(7), [7, 0], [6, 1]).noProgressMoves).toBe(8);
  });

  it("counts both players' moves together", () => {
    const one = play(kings(0), [7, 0], [6, 1]);
    const two = play(one, [0, 7], [1, 6]);
    expect(two.noProgressMoves).toBe(2);
  });

  it("is drawn on the move that reaches the limit, and not the one before", () => {
    const first = play(kings(NO_PROGRESS_LIMIT - 2), [7, 0], [6, 1]);
    expect(first.noProgressMoves).toBe(NO_PROGRESS_LIMIT - 1);
    expect(first.outcome).toEqual({ kind: "playing" });
    const second = play(first, [0, 7], [1, 6]);
    expect(second.noProgressMoves).toBe(NO_PROGRESS_LIMIT);
    expect(second.outcome).toEqual({ kind: "draw" });
  });

  it("refuses further moves once drawn", () => {
    const drawn = play(play(kings(NO_PROGRESS_LIMIT - 2), [7, 0], [6, 1]), [0, 7], [1, 6]);
    expect(applyMove(drawn, moveOf(1, [6, 1], [5, 0]))).toEqual({ ok: false, reason: "game_over" });
    expect(applyMove(drawn, moveOf(2, [1, 6], [2, 5]))).toEqual({ ok: false, reason: "game_over" });
    expect(legalMoves(drawn)).toEqual([]);
  });

  it("starts again after a man moves", () => {
    const s = position({ R: [[7, 0]], r: [[5, 2]], B: [[0, 7]] }, 1, { noProgressMoves: 30 });
    expect(play(s, [5, 2], [4, 1]).noProgressMoves).toBe(0);
  });

  it("starts again after the other player's man moves", () => {
    const s = position({ R: [[7, 0]], B: [[0, 7]], b: [[2, 1]] }, 2, { noProgressMoves: NO_PROGRESS_LIMIT - 1 });
    const after = play(s, [2, 1], [3, 0]);
    expect(after.noProgressMoves).toBe(0);
    expect(after.outcome).toEqual({ kind: "playing" });
  });

  it("starts again after a capture, even on the move that would have drawn", () => {
    const s = position({ R: [[4, 3]], b: [[3, 4]], B: [[0, 7]] }, 1, { noProgressMoves: NO_PROGRESS_LIMIT - 1 });
    const after = play(s, [4, 3], [2, 5]);
    expect(after.noProgressMoves).toBe(0);
    expect(after.outcome).toEqual({ kind: "playing" });
  });

  it("gives way to a win on the same move", () => {
    // Red's king steps in behind black's last man, which is then stuck on the edge.
    const s = position({ R: [[6, 5]], b: [[6, 7]] }, 1, { noProgressMoves: NO_PROGRESS_LIMIT - 1 });
    const after = play(s, [6, 5], [7, 6]);
    expect(after.noProgressMoves).toBe(NO_PROGRESS_LIMIT);
    expect(after.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 1, 2: 1 } });
  });
});

describe("checkers engine: reading the board", () => {
  it("lists a piece's own hops and nothing for squares that cannot move", () => {
    const s = initialState();
    expect(movesFrom(s, 5, 0)).toHaveLength(1);
    expect(movesFrom(s, 5, 2)).toHaveLength(2);
    expect(movesFrom(s, 6, 1)).toEqual([]); // blocked behind the front row
    expect(movesFrom(s, 4, 3)).toEqual([]); // empty
    expect(movesFrom(s, 2, 1)).toEqual([]); // the other seat's piece
  });

  it("counts pieces", () => {
    const s = position({ r: [[5, 2]], R: [[4, 3]], b: [[0, 1], [0, 3]] });
    expect(countPieces(s.board)).toEqual({ 1: 2, 2: 2 });
  });
});

describe("checkers engine: purity", () => {
  it("never changes the state it was given, and hands back fresh pieces", () => {
    const s = deepFreeze(position({ r: [[5, 2], [6, 5]], b: [[4, 3], [3, 4], [5, 6], BLACK_SPARE] }));
    const before = JSON.stringify(s);
    expect(applyMove(s, moveOf(1, [6, 5], [4, 7])).ok).toBe(true);
    expect(JSON.stringify(s)).toBe(before);
    const start = deepFreeze(initialState());
    const startJson = JSON.stringify(start);
    const next = applyMove(start, moveOf(1, [5, 0], [4, 1]));
    expect(next.ok).toBe(true);
    expect(JSON.stringify(start)).toBe(startJson);
  });

  it("does not mutate a state across a whole multi-jump", () => {
    const s = deepFreeze(position({ r: [[7, 0]], b: [[6, 1], [4, 1], [2, 1], [2, 7]] }));
    const json = JSON.stringify(s);
    const one = deepFreeze(play(s, [7, 0], [5, 2]));
    const oneJson = JSON.stringify(one);
    const two = play(one, [5, 2], [3, 0]);
    expect(two.board[5][2]).toBeNull();
    expect(JSON.stringify(s)).toBe(json);
    expect(JSON.stringify(one)).toBe(oneJson);
  });

  it("leaves the state alone when it refuses a move", () => {
    const s = deepFreeze(initialState());
    const json = JSON.stringify(s);
    expect(applyMove(s, moveOf(1, [5, 0], [3, 2])).ok).toBe(false);
    expect(JSON.stringify(s)).toBe(json);
  });
});

// ---------------------------------------------------------------------------------------------------------

describe("checkers engine: a corrupt chain marker", () => {
  it("offers nothing and refuses every move when the piece that must keep jumping is not there", () => {
    // Cannot happen through applyMove, but legalMoves is public and must not read a piece that is missing.
    const corrupt = position({ r: [[5, 2]], b: [[0, 1]] }, 1, { mustContinueFrom: { row: 4, col: 3 } });
    expect(() => legalMoves(corrupt)).not.toThrow();
    expect(legalMoves(corrupt)).toEqual([]);
    const result = applyMove(corrupt, { seat: 1, fromRow: 5, fromCol: 2, toRow: 4, toCol: 3 });
    expect("reason" in result).toBe(true);
    expect(corrupt.board[5][2]).toEqual({ seat: 1, king: false });
  });
});

describe("checkers engine: hostile payloads", () => {
  const good = { seat: 1, fromRow: 5, fromCol: 2, toRow: 4, toCol: 1 };
  const hostile: unknown[] = [
    undefined, null, true, false, 0, 1, -1, NaN, Infinity, "", "play", "5,2>4,1", "{}",
    [], [5, 2, 4, 1], [[5, 2], [4, 1]], {}, { seat: 1 }, { fromRow: 5, fromCol: 2, toRow: 4, toCol: 1 },
    { seat: 1, fromRow: 5, fromCol: 2, toRow: 4 }, { seat: 1, fromRow: 5, fromCol: 2, toCol: 1 },
    { seat: 1, from: [5, 2], to: [4, 1] }, { seat: 1, from: { row: 5, col: 2 }, to: { row: 4, col: 1 } },
    { type: "move", from: [5, 2], to: [4, 1] },
    { ...good, seat: "1" }, { ...good, seat: null }, { ...good, seat: 0 }, { ...good, seat: 3 }, { ...good, seat: -1 },
    { ...good, seat: 1.5 }, { ...good, seat: [1] }, { ...good, seat: { valueOf: () => 1 } },
    { ...good, fromRow: "5" }, { ...good, fromCol: "2" }, { ...good, toRow: "4" }, { ...good, toCol: "1" },
    { ...good, fromRow: null }, { ...good, toCol: undefined }, { ...good, fromRow: [5] }, { ...good, toRow: true },
    { ...good, fromRow: { valueOf: () => 5 } }, { ...good, toCol: BigInt(1) },
    { ...good, extra: true }, { ...good, round: 0 }, { ...good, index: 19 }, { ...good, constructor: {} }, { ...good, toString: "x" },
    JSON.parse('{"__proto__":{"seat":1,"fromRow":5,"fromCol":2,"toRow":4,"toCol":1}}'),
    JSON.parse('{"seat":1,"fromRow":5,"fromCol":2,"toRow":4,"toCol":1,"__proto__":{"polluted":true}}'),
    JSON.parse('{"constructor":{"prototype":{"seat":1,"fromRow":5,"fromCol":2,"toRow":4,"toCol":1}}}'),
    Object.create(good),
    new Date(), new Map(Object.entries(good)), new Set([1, 5, 2, 4, 1]), /move/, new Error("move"),
    () => good, Symbol("move"), BigInt(5),
    { get seat(): number { throw new Error("getter"); }, fromRow: 5, fromCol: 2, toRow: 4, toCol: 1 },
    { seat: 1, fromRow: 5, fromCol: 2, toRow: 4, get toCol(): number { throw new Error("getter"); } },
    new Proxy({}, { get() { throw new Error("trap"); }, ownKeys() { throw new Error("trap"); } }),
    { ...good, fromRow: Number.MAX_VALUE }, { ...good, toCol: Number.MIN_VALUE }, { ...good, fromCol: 2 ** 53 },
    { ...good, toRow: "9".repeat(10_000) },
    Array.from({ length: 1000 }, (_, i) => i),
  ];

  it("has at least fifty of them", () => {
    expect(hostile.length).toBeGreaterThanOrEqual(50);
  });

  const midChain = play(position({ r: [[6, 1], [6, 5]], b: [[5, 2], [3, 4], [5, 6], BLACK_SPARE] }), [6, 1], [4, 3]);
  const finished = play(position({ r: [[5, 2]], b: [[4, 3]] }), [5, 2], [3, 4]);
  const states: Record<string, CheckersState> = { fresh: initialState(), midChain, finished };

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
    expect(applyMove(initialState(), good).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------
// An independent oracle. It does not think in hops: it lists every whole turn a player may make by walking
// each piece's jumps to the end, then the test plays the engine hop by hop along one of those turns and
// checks that, at every hop, the engine offers exactly the hops those turns allow.

type OBoard = string[][];

const toOracle = (board: CheckersBoard): OBoard =>
  board.map((row) => row.map((c) => (c === null ? "." : c.seat === 1 ? (c.king ? "R" : "r") : c.king ? "B" : "b")));
const ownedBy = (ch: string, seat: Seat) => (seat === 1 ? "rR" : "bB").includes(ch);
const seatOfChar = (ch: string): Seat => ("rR".includes(ch) ? 1 : 2);

interface OTurn {
  path: Sq[];
  captured: number;
  board: OBoard;
}

function oracleHops(b: OBoard, r: number, c: number): { to: Sq; over: Sq }[] {
  const ch = b[r][c];
  const seat = seatOfChar(ch);
  const rowDirs = ch === "R" || ch === "B" ? [-1, 1] : [seat === 1 ? -1 : 1];
  const found: { to: Sq; over: Sq }[] = [];
  for (const dr of rowDirs) {
    for (const dc of [-1, 1]) {
      const lr = r + 2 * dr;
      const lc = c + 2 * dc;
      if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;
      if (ownedBy(b[r + dr][c + dc], otherSeat(seat)) && b[lr][lc] === ".") found.push({ to: [lr, lc], over: [r + dr, c + dc] });
    }
  }
  return found;
}

function oracleTurns(b: OBoard, seat: Seat): OTurn[] {
  const jumpTurns: OTurn[] = [];
  const walk = (cur: OBoard, r: number, c: number, path: Sq[], taken: number) => {
    const next = oracleHops(cur, r, c);
    if (next.length === 0) {
      if (taken > 0) jumpTurns.push({ path, captured: taken, board: cur });
      return;
    }
    for (const { to, over } of next) {
      const after = cur.map((row) => row.slice());
      const ch = after[r][c];
      after[r][c] = ".";
      after[over[0]][over[1]] = ".";
      const crowns = (ch === "r" && to[0] === 0) || (ch === "b" && to[0] === 7);
      after[to[0]][to[1]] = crowns ? ch.toUpperCase() : ch;
      if (crowns) jumpTurns.push({ path: [...path, to], captured: taken + 1, board: after });
      else walk(after, to[0], to[1], [...path, to], taken + 1);
    }
  };
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (ownedBy(b[r][c], seat)) walk(b, r, c, [[r, c]], 0);
  if (jumpTurns.length > 0) return jumpTurns;

  const steps: OTurn[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const ch = b[r][c];
      if (!ownedBy(b[r][c], seat)) continue;
      const rowDirs = ch === "R" || ch === "B" ? [-1, 1] : [seat === 1 ? -1 : 1];
      for (const dr of rowDirs) {
        for (const dc of [-1, 1]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr > 7 || nc < 0 || nc > 7 || b[nr][nc] !== ".") continue;
          const after = b.map((row) => row.slice());
          after[r][c] = ".";
          const crowns = (ch === "r" && nr === 0) || (ch === "b" && nr === 7);
          after[nr][nc] = crowns ? ch.toUpperCase() : ch;
          steps.push({ path: [[r, c], [nr, nc]], captured: 0, board: after });
        }
      }
    }
  }
  return steps;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sameSquare = (a: Sq, b: Sq) => a[0] === b[0] && a[1] === b[1];
const tally = (b: OBoard) => {
  const count = { 1: 0, 2: 0 };
  for (const row of b) for (const ch of row) if (ch !== ".") count[seatOfChar(ch)] += 1;
  return count;
};

interface Stats {
  games: number;
  turns: number;
  multiJumps: number;
  crownedByJump: number;
  crownedByStep: number;
  kingCaptures: number;
  forcedCaptures: number;
  wins: number;
  draws: number;
  mostPlies: number;
}

function playRandomGame(seed: number, stats: Stats) {
  const rand = mulberry32(seed);
  let state = initialState(seed % 2 === 0 ? 1 : 2);
  let board = toOracle(state.board);
  let idle = 0;
  let plies = 0;
  stats.games += 1;

  while (state.outcome.kind === "playing") {
    plies += 1;
    if (plies > 500) throw new Error(`game ${seed} did not end`);
    const seat = state.turn;
    const turns = oracleTurns(board, seat);
    if (turns.length === 0) throw new Error(`game ${seed}: the engine kept playing a position with no moves`);
    const chosen = turns[Math.floor(rand() * turns.length)];
    const startChar = board[chosen.path[0][0]][chosen.path[0][1]];

    for (let i = 1; i < chosen.path.length; i++) {
      // On the first hop any piece may start, so nothing is fixed yet; after that only the chain's piece goes on.
      const prefix = i === 1 ? [] : chosen.path.slice(0, i);
      const expected = [
        ...new Set(
          turns
            .filter((t) => t.path.length > i && prefix.every((sq, k) => sameSquare(sq, t.path[k])))
            .map((t) => hopKey(t.path[i - 1], t.path[i])),
        ),
      ].sort();
      expect(hops(state), `game ${seed} ply ${plies} hop ${i}`).toEqual(expected);
      state = play(state, chosen.path[i - 1], chosen.path[i]);
      if (i < chosen.path.length - 1) {
        expect(state.turn).toBe(seat);
        expect(state.mustContinueFrom).toEqual({ row: chosen.path[i][0], col: chosen.path[i][1] });
        expect(state.outcome).toEqual({ kind: "playing" });
      }
    }

    expect(toOracle(state.board), `game ${seed} ply ${plies}`).toEqual(chosen.board);
    expect(state.pieces).toEqual(tally(chosen.board));
    expect(state.mustContinueFrom).toBeNull();
    idle = chosen.captured > 0 || startChar === "r" || startChar === "b" ? 0 : idle + 1;
    expect(state.noProgressMoves).toBe(idle);

    const replies = oracleTurns(chosen.board, otherSeat(seat));
    if (replies.length === 0) {
      expect(state.outcome).toEqual({ kind: "win", seat, line: tally(chosen.board) });
      stats.wins += 1;
    } else if (idle >= NO_PROGRESS_LIMIT) {
      expect(state.outcome).toEqual({ kind: "draw" });
      stats.draws += 1;
    } else {
      expect(state.outcome).toEqual({ kind: "playing" });
      expect(state.turn).toBe(otherSeat(seat));
    }

    stats.turns += 1;
    if (chosen.captured > 1) stats.multiJumps += 1;
    if (chosen.captured > 0) stats.forcedCaptures += 1;
    if (chosen.captured > 0 && (startChar === "R" || startChar === "B")) stats.kingCaptures += 1;
    const endChar = chosen.board[chosen.path[chosen.path.length - 1][0]][chosen.path[chosen.path.length - 1][1]];
    if (startChar === startChar.toLowerCase() && endChar === endChar.toUpperCase()) {
      if (chosen.captured > 0) stats.crownedByJump += 1;
      else stats.crownedByStep += 1;
    }
    board = chosen.board;
  }
  stats.mostPlies = Math.max(stats.mostPlies, plies);
}

describe("checkers engine: random games agree with an independent oracle", () => {
  it("offers exactly the oracle's hops, reaches the oracle's boards and ends when the oracle says so", () => {
    const stats: Stats = {
      games: 0, turns: 0, multiJumps: 0, crownedByJump: 0, crownedByStep: 0, kingCaptures: 0, forcedCaptures: 0, wins: 0, draws: 0, mostPlies: 0,
    };
    for (let seed = 1; seed <= 120; seed++) playRandomGame(seed, stats);
    // The games have to actually reach the interesting rules, or agreeing proves little.
    expect(stats.games).toBe(120);
    expect(stats.multiJumps).toBeGreaterThanOrEqual(20);
    expect(stats.crownedByStep).toBeGreaterThanOrEqual(20);
    expect(stats.crownedByJump).toBeGreaterThanOrEqual(1);
    expect(stats.kingCaptures).toBeGreaterThanOrEqual(20);
    expect(stats.forcedCaptures).toBeGreaterThanOrEqual(500);
    expect(stats.wins).toBeGreaterThanOrEqual(1);
    expect(stats.wins + stats.draws).toBe(120);
  }, 120_000);
});
