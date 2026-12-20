import { describe, expect, it } from "vitest";
import {
  applyMove,
  boxKey,
  GRID,
  initialState,
  lineKey,
  TOTAL_BOXES,
  type DotsLine,
  type DotsState,
} from "./dotsandboxes";
import { otherSeat, type Seat } from "./types";

// The board is spelled out here on purpose, so the tests do not lean on the engine's own constants.
const H = (row: number, col: number): DotsLine => ({ type: "h", row, col });
const V = (row: number, col: number): DotsLine => ({ type: "v", row, col });

/** All forty lines: five rows of four horizontal lines, then four rows of five vertical lines. */
const ALL_LINES: DotsLine[] = [];
for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) ALL_LINES.push(H(r, c));
for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) ALL_LINES.push(V(r, c));

/** The four sides of the box whose top-left dot is (row, col). */
const sidesOf = (row: number, col: number): DotsLine[] => [H(row, col), H(row + 1, col), V(row, col), V(row, col + 1)];

const ALL_BOXES: [number, number][] = [];
for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) ALL_BOXES.push([r, c]);

// --- An independent oracle: look at every box and ask whether its four sides are all drawn. ---
const oracleClosed = (drawn: ReadonlySet<string>): [number, number][] =>
  ALL_BOXES.filter(([r, c]) => sidesOf(r, c).every((side) => drawn.has(lineKey(side))));

/** Every box that has `line` as one of its sides, found by asking each box rather than by arithmetic. */
const oracleBorders = (line: DotsLine): [number, number][] =>
  ALL_BOXES.filter(([r, c]) => sidesOf(r, c).some((side) => lineKey(side) === lineKey(line)));

const keysOf = (lines: DotsLine[]) => new Set(lines.map(lineKey));

const deepFreeze = <T,>(value: T): T => {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

/** A position with these lines drawn and no box closed yet. Everything else is as at the start. */
function position(lines: DotsLine[], turn: Seat = 1): DotsState {
  const drawn = keysOf(lines);
  if (oracleClosed(drawn).length > 0) throw new Error("position() cannot hold a closed box; use lastBox()");
  const owned: Record<string, Seat> = {};
  for (const key of drawn) owned[key] = 1;
  return { ...initialState(turn), lines: owned };
}

/**
 * A round one line from the end. `owners` is sixteen characters, one per box in reading
 * order: "1" or "2" for a taken box, "." for the one box the missing line will close.
 */
function lastBox(owners: string, missing: DotsLine, turn: Seat): DotsState {
  if (owners.length !== 16 || owners.split(".").length !== 2) throw new Error("sixteen boxes, exactly one open");
  const open = ALL_BOXES[owners.indexOf(".")];
  if (!oracleBorders(missing).some(([r, c]) => r === open[0] && c === open[1])) {
    throw new Error("the missing line must border the open box");
  }
  const lines: Record<string, Seat> = {};
  for (const line of ALL_LINES) if (lineKey(line) !== lineKey(missing)) lines[lineKey(line)] = 1;
  const boxes: Record<string, Seat> = {};
  const scores = { 1: 0, 2: 0 };
  ALL_BOXES.forEach(([r, c], i) => {
    const owner = owners[i];
    if (owner === "1" || owner === "2") {
      const seat = Number(owner) as Seat;
      boxes[boxKey(r, c)] = seat;
      scores[seat] += 1;
    }
  });
  return { ...initialState(turn), lines, boxes, scores };
}

/** Owners for `lastBox`: the open box first, then `ones` boxes for seat 1 and `twos` for seat 2. */
const board = (ones: number, twos: number) => {
  if (ones + twos !== 15) throw new Error("fifteen taken boxes plus one open");
  return "." + "1".repeat(ones) + "2".repeat(twos);
};

/** A box on the edge has one neighbour on that side, so its outer line closes at most one box. */
const isEdgeLine = ({ type, row, col }: DotsLine) => (type === "h" ? row === 0 || row === 4 : col === 0 || col === 4);

function play(state: DotsState, seat: Seat, line: DotsLine) {
  const result = applyMove(state, { seat, ...line });
  if ("reason" in result) throw new Error(`${lineKey(line)} refused: ${result.reason}`);
  return result.state;
}

/** A small deterministic generator, so a failing game can be replayed. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("dots and boxes engine: setup and keys", () => {
  it("starts empty with seat 1 to move unless told otherwise", () => {
    const fresh = initialState();
    expect(fresh.turn).toBe(1);
    expect(fresh.lines).toEqual({});
    expect(fresh.boxes).toEqual({});
    expect(fresh.scores).toEqual({ 1: 0, 2: 0 });
    expect(fresh.outcome).toEqual({ kind: "playing" });
    expect(fresh.lastMove).toBeNull();
    expect(fresh.completed).toEqual([]);
    expect(initialState(2).turn).toBe(2);
  });

  it("is a five by five field of dots with sixteen boxes", () => {
    expect(GRID).toBe(5);
    expect(TOTAL_BOXES).toBe(16);
    expect(ALL_LINES).toHaveLength(40);
  });

  it("names a line by its direction and its starting dot", () => {
    expect(lineKey(H(0, 1))).toBe("h-0-1");
    expect(lineKey(V(3, 4))).toBe("v-3-4");
    expect(boxKey(2, 3)).toBe("2-3");
  });

  it("gives a horizontal and a vertical line with the same numbers different keys", () => {
    expect(lineKey(H(1, 2))).not.toBe(lineKey(V(1, 2)));
    expect(lineKey(H(0, 0))).not.toBe(lineKey(V(0, 0)));
  });

  it("gives all forty lines forty different keys", () => {
    expect(new Set(ALL_LINES.map(lineKey)).size).toBe(40);
  });

  it("does not change the key a line is stored under", () => {
    const state = play(initialState(), 1, V(2, 3));
    expect(Object.keys(state.lines)).toEqual(["v-2-3"]);
    expect(state.lines["v-2-3"]).toBe(1);
    expect(state.lastMove).toEqual(V(2, 3));
  });
});

describe("dots and boxes engine: which lines exist", () => {
  it.each(ALL_LINES.map((line) => [lineKey(line), line] as const))("accepts %s on a fresh board", (_key, line) => {
    expect(applyMove(initialState(), { seat: 1, ...line }).ok).toBe(true);
  });

  it.each([
    ["a horizontal line below the bottom row of dots", H(5, 0)],
    ["a horizontal line starting at the last dot", H(0, 4)],
    ["a vertical line below the last row of boxes", V(4, 0)],
    ["a vertical line to the right of the last dot", V(0, 5)],
    ["a horizontal line above the top row", H(-1, 0)],
    ["a horizontal line left of the first dot", H(0, -1)],
    ["a vertical line above the top row", V(-1, 0)],
    ["a vertical line left of the first dot", V(0, -1)],
    ["a horizontal line far away", H(100, 100)],
    ["a vertical line far away", V(100, 100)],
  ])("refuses %s as out of range", (_label, line) => {
    const state = initialState();
    const before = JSON.stringify(state);
    expect(applyMove(state, { seat: 1, ...line })).toEqual({ ok: false, reason: "out_of_range" });
    expect(JSON.stringify(state)).toBe(before);
  });

  it("does not mix up the ranges of the two directions", () => {
    // Column 4 exists only for vertical lines and row 4 only for horizontal ones.
    expect(applyMove(initialState(), { seat: 1, ...V(0, 4) }).ok).toBe(true);
    expect(applyMove(initialState(), { seat: 1, ...H(4, 0) }).ok).toBe(true);
    expect(applyMove(initialState(), { seat: 1, ...H(0, 4) })).toEqual({ ok: false, reason: "out_of_range" });
    expect(applyMove(initialState(), { seat: 1, ...V(4, 0) })).toEqual({ ok: false, reason: "out_of_range" });
  });

  it.each([
    ["a fractional row", { type: "h", row: 0.5, col: 0 }],
    ["a fractional column", { type: "v", row: 0, col: 1.5 }],
    ["NaN", { type: "h", row: NaN, col: 0 }],
    ["Infinity", { type: "h", row: 0, col: Infinity }],
    ["minus Infinity", { type: "v", row: -Infinity, col: 0 }],
    ["a huge number", { type: "h", row: 1e9, col: 0 }],
  ])("refuses %s as out of range", (_label, line) => {
    expect(applyMove(initialState(), { seat: 1, ...line })).toEqual({ ok: false, reason: "out_of_range" });
  });

  it("treats minus zero as the line at zero", () => {
    const result = applyMove(initialState(), { seat: 1, type: "h", row: -0, col: 0 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(Object.keys(result.state.lines)).toEqual(["h-0-0"]);
  });
});

describe("dots and boxes engine: closing boxes", () => {
  it.each(ALL_LINES.map((line) => [lineKey(line), line] as const))("%s closes nothing on an empty board", (_key, line) => {
    const state = play(initialState(), 1, line);
    expect(state.completed).toEqual([]);
    expect(state.boxes).toEqual({});
    expect(state.scores).toEqual({ 1: 0, 2: 0 });
  });

  it.each(ALL_LINES.map((line) => [lineKey(line), line] as const))(
    "%s closes exactly the boxes it borders once their other sides are drawn",
    (_key, line) => {
      const borders = oracleBorders(line);
      // Edge lines border one box and inner lines two. This pins the oracle itself.
      expect(borders).toHaveLength(isEdgeLine(line) ? 1 : 2);

      const others = new Map<string, DotsLine>();
      for (const [r, c] of borders) for (const side of sidesOf(r, c)) others.set(lineKey(side), side);
      others.delete(lineKey(line));

      const result = applyMove(position([...others.values()], 1), { seat: 1, ...line });
      if ("reason" in result) throw new Error(result.reason);
      expect([...result.state.completed].sort()).toEqual(borders.map(([r, c]) => boxKey(r, c)).sort());
      expect(result.state.scores).toEqual({ 1: borders.length, 2: 0 });
      for (const [r, c] of borders) expect(result.state.boxes[boxKey(r, c)]).toBe(1);
      expect(Object.keys(result.state.boxes)).toHaveLength(borders.length);
    },
  );

  it("closes one of two neighbouring boxes when the other still lacks a side", () => {
    // Box (0,0) has three sides. Box (0,1) has only its top and right: it also needs its bottom.
    const state = position([H(0, 0), H(1, 0), V(0, 0), H(0, 1), V(0, 2)], 1);
    const result = play(state, 1, V(0, 1));
    expect(result.completed).toEqual(["0-0"]);
    expect(result.scores).toEqual({ 1: 1, 2: 0 });
    expect(result.boxes).toEqual({ "0-0": 1 });
  });

  it("closes two boxes with one line", () => {
    const state = position([H(0, 0), H(1, 0), V(0, 0), H(0, 1), H(1, 1), V(0, 2)], 2);
    const result = play(state, 2, V(0, 1));
    expect([...result.completed].sort()).toEqual(["0-0", "0-1"]);
    expect(result.scores).toEqual({ 1: 0, 2: 2 });
    expect(result.boxes).toEqual({ "0-0": 2, "0-1": 2 });
  });

  it("gives the boxes to the seat that drew the closing line, not to the seat that drew the sides", () => {
    let state = initialState();
    state = play(state, 1, H(0, 0)); // seat 1
    state = play(state, 2, H(1, 0)); // seat 2
    state = play(state, 1, V(0, 0)); // seat 1
    state = play(state, 2, V(0, 1)); // seat 2 closes it
    expect(state.boxes).toEqual({ "0-0": 2 });
    expect(state.scores).toEqual({ 1: 0, 2: 1 });
  });

  it("reports only the boxes the newest line closed, and clears them on the next move", () => {
    let state = position([H(0, 0), H(1, 0), V(0, 0)], 1);
    state = play(state, 1, V(0, 1));
    expect(state.completed).toEqual(["0-0"]);
    state = play(state, 1, H(4, 3));
    expect(state.completed).toEqual([]);
    expect(state.boxes).toEqual({ "0-0": 1 });
  });

});

describe("dots and boxes engine: whose turn it is", () => {
  it("passes the turn after a line that closes nothing", () => {
    const state = play(initialState(), 1, H(0, 0));
    expect(state.turn).toBe(2);
    expect(play(state, 2, V(1, 1)).turn).toBe(1);
  });

  it("keeps the turn after a line that closes a box", () => {
    const state = play(position([H(0, 0), H(1, 0), V(0, 0)], 1), 1, V(0, 1));
    expect(state.turn).toBe(1);
  });

  it("keeps the turn after a line that closes two boxes", () => {
    const state = position([H(0, 0), H(1, 0), V(0, 0), H(0, 1), H(1, 1), V(0, 2)], 2);
    expect(play(state, 2, V(0, 1)).turn).toBe(2);
  });

  it("lets the seat that closed a box go again, then hands over when it closes nothing", () => {
    let state = position([H(0, 0), H(1, 0), V(0, 0)], 1);
    state = play(state, 1, V(0, 1)); // closes: seat 1 again
    state = play(state, 1, H(4, 0)); // closes nothing: seat 2
    expect(state.turn).toBe(2);
  });

  it("refuses the other seat while the first still has the turn", () => {
    const state = play(position([H(0, 0), H(1, 0), V(0, 0)], 1), 1, V(0, 1));
    expect(applyMove(state, { seat: 2, ...H(4, 0) })).toEqual({ ok: false, reason: "not_your_turn" });
  });

  it("refuses the same seat twice in a row when the first line closed nothing", () => {
    const state = play(initialState(), 1, H(0, 0));
    expect(applyMove(state, { seat: 1, ...H(0, 1) })).toEqual({ ok: false, reason: "not_your_turn" });
  });

  it("refuses a seat that is not on turn even for a line that would close a box for it", () => {
    const state = position([H(0, 0), H(1, 0), V(0, 0)], 1);
    expect(applyMove(state, { seat: 2, ...V(0, 1) })).toEqual({ ok: false, reason: "not_your_turn" });
  });

  it("opens with whichever seat the round was started for", () => {
    expect(applyMove(initialState(2), { seat: 1, ...H(0, 0) })).toEqual({ ok: false, reason: "not_your_turn" });
    expect(applyMove(initialState(2), { seat: 2, ...H(0, 0) }).ok).toBe(true);
  });
});

describe("dots and boxes engine: lines already drawn", () => {
  it("refuses a line drawn before, by either seat", () => {
    let state = play(initialState(), 1, H(2, 1));
    expect(applyMove(state, { seat: 2, ...H(2, 1) })).toEqual({ ok: false, reason: "occupied" });
    state = play(state, 2, H(0, 0));
    expect(applyMove(state, { seat: 1, ...H(2, 1) })).toEqual({ ok: false, reason: "occupied" });
    expect(applyMove(state, { seat: 1, ...H(0, 0) })).toEqual({ ok: false, reason: "occupied" });
  });

  it("does not take a vertical line for the horizontal line with the same numbers", () => {
    const state = play(initialState(), 1, H(1, 1));
    expect(applyMove(state, { seat: 2, ...V(1, 1) }).ok).toBe(true);
  });

  it("refuses the last side of a box that was already closed", () => {
    const state = play(position([H(0, 0), H(1, 0), V(0, 0)], 1), 1, V(0, 1));
    expect(applyMove(state, { seat: 1, ...V(0, 1) })).toEqual({ ok: false, reason: "occupied" });
  });

  it("accepts each of the forty lines once and refuses each one the second time", () => {
    let state = initialState();
    for (const line of ALL_LINES) {
      if (state.outcome.kind !== "playing") break;
      expect(applyMove(state, { seat: state.turn, ...line }).ok).toBe(true);
      state = play(state, state.turn, line);
      if (state.outcome.kind === "playing") {
        expect(applyMove(state, { seat: state.turn, ...line })).toEqual({ ok: false, reason: "occupied" });
      }
    }
    expect(Object.keys(state.lines)).toHaveLength(40);
  });

  it("leaves the state alone when it refuses", () => {
    const state = play(initialState(), 1, H(0, 0));
    const before = JSON.stringify(state);
    applyMove(state, { seat: 2, ...H(0, 0) });
    applyMove(state, { seat: 1, ...H(0, 1) });
    applyMove(state, { seat: 2, ...H(9, 9) });
    expect(JSON.stringify(state)).toBe(before);
  });

  it("does not change the state it was given when it accepts, and returns new objects", () => {
    const state = deepFreeze(play(initialState(), 1, H(0, 0)));
    const result = applyMove(state, { seat: 2, ...V(0, 0) });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state).not.toBe(state);
      expect(result.state.lines).not.toBe(state.lines);
      expect(Object.keys(state.lines)).toEqual(["h-0-0"]);
    }
  });
});

describe("dots and boxes engine: the end of the round", () => {
  it("ends the round when the last box is taken and scores sum to sixteen", () => {
    let state = initialState();
    for (const line of ALL_LINES) {
      if (state.outcome.kind !== "playing") break;
      state = play(state, state.turn, line);
    }
    expect(state.outcome.kind).not.toBe("playing");
    expect(state.scores[1] + state.scores[2]).toBe(16);
    expect(Object.keys(state.boxes)).toHaveLength(16);
    expect(Object.keys(state.lines)).toHaveLength(40);
  });

  it("leaves the round running until the last box, however many lines are down", () => {
    let state = initialState();
    for (const line of ALL_LINES.slice(0, 39)) state = play(state, state.turn, line);
    // 39 of 40 lines: at most one box is still open, so the round cannot be over yet.
    expect(Object.keys(state.lines)).toHaveLength(39);
    expect(state.outcome).toEqual({ kind: "playing" });
  });

  it("lets the last box win it for the seat ahead", () => {
    const state = lastBox(board(8, 7), H(0, 0), 1);
    expect(state.scores).toEqual({ 1: 8, 2: 7 });
    const result = applyMove(state, { seat: 1, ...H(0, 0) });
    if ("reason" in result) throw new Error(result.reason);
    expect(result.state.scores).toEqual({ 1: 9, 2: 7 });
    expect(result.state.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 9, 2: 7 } });
    expect(result.outcome).toEqual(result.state.outcome);
  });

  it("calls a 8 to 8 finish a draw", () => {
    const state = lastBox(board(8, 7), H(0, 0), 2);
    const result = applyMove(state, { seat: 2, ...H(0, 0) });
    if ("reason" in result) throw new Error(result.reason);
    expect(result.state.scores).toEqual({ 1: 8, 2: 8 });
    expect(result.state.outcome).toEqual({ kind: "draw" });
  });

  it("lets the seat that took the last box lose", () => {
    // Seat 1 closes the last box and is still behind, 7 to 9.
    const state = lastBox(board(6, 9), H(0, 0), 1);
    expect(state.scores).toEqual({ 1: 6, 2: 9 });
    const result = applyMove(state, { seat: 1, ...H(0, 0) });
    if ("reason" in result) throw new Error(result.reason);
    expect(result.state.scores).toEqual({ 1: 7, 2: 9 });
    expect(result.state.outcome).toEqual({ kind: "win", seat: 2, line: { 1: 7, 2: 9 } });
  });

  it("scores a clean sweep of sixteen to nothing as a win", () => {
    const state = lastBox(board(15, 0), H(0, 0), 1);
    const result = applyMove(state, { seat: 1, ...H(0, 0) });
    if ("reason" in result) throw new Error(result.reason);
    expect(result.state.scores).toEqual({ 1: 16, 2: 0 });
    expect(result.state.outcome).toEqual({ kind: "win", seat: 1, line: { 1: 16, 2: 0 } });
  });

  it("works the same with the seats swapped", () => {
    const state = lastBox(board(7, 8), H(0, 0), 2);
    const result = applyMove(state, { seat: 2, ...H(0, 0) });
    if ("reason" in result) throw new Error(result.reason);
    expect(result.state.outcome).toEqual({ kind: "win", seat: 2, line: { 1: 7, 2: 9 } });
  });

  it("refuses every line for both seats once the round is over", () => {
    const state = lastBox(board(8, 7), H(0, 0), 1);
    const done = play(state, 1, H(0, 0));
    expect(done.outcome.kind).toBe("win");
    for (const seat of [1, 2] as const) {
      for (const line of ALL_LINES) {
        expect(applyMove(done, { seat, ...line })).toEqual({ ok: false, reason: "game_over" });
      }
    }
  });

  it("reports a malformed move before it reports that the round is over", () => {
    const done = play(lastBox(board(8, 7), H(0, 0), 1), 1, H(0, 0));
    expect(applyMove(done, { seat: 1 })).toEqual({ ok: false, reason: "invalid_move" });
    expect(applyMove(done, null)).toEqual({ ok: false, reason: "invalid_move" });
  });

  it("refuses a line after the last box even if the move names a line that never existed", () => {
    const done = play(lastBox(board(8, 7), H(0, 0), 1), 1, H(0, 0));
    expect(applyMove(done, { seat: 1, ...H(50, 50) })).toEqual({ ok: false, reason: "game_over" });
  });
});

describe("dots and boxes engine: random games agree with an independent oracle", () => {
  it("accepts exactly what the oracle accepts, closes exactly the boxes it closes and ends when it ends", () => {
    const rand = seeded(20261221);
    let doubles = 0;
    let draws = 0;
    let wins = 0;

    for (let game = 0; game < 300; game++) {
      const first: Seat = rand() < 0.5 ? 1 : 2;
      let state = initialState(first);
      const drawn = new Set<string>();
      const owner = new Map<string, Seat>();
      const oracleScores = { 1: 0, 2: 0 };

      for (let guard = 0; guard < 5000; guard++) {
        const line = ALL_LINES[Math.floor(rand() * ALL_LINES.length)];
        const key = lineKey(line);
        const wrongSeat = rand() < 0.15;
        const seat = wrongSeat ? otherSeat(state.turn) : state.turn;
        const before = JSON.stringify(state);
        const result = applyMove(state, { seat, ...line });
        expect(JSON.stringify(state)).toBe(before);

        if (wrongSeat) {
          expect(result).toEqual({ ok: false, reason: "not_your_turn" });
          continue;
        }
        if (drawn.has(key)) {
          expect(result).toEqual({ ok: false, reason: "occupied" });
          continue;
        }
        if ("reason" in result) throw new Error(`game ${game}: ${key} refused: ${result.reason}`);

        const closedBefore = new Set(oracleClosed(drawn).map(([r, c]) => boxKey(r, c)));
        drawn.add(key);
        const closedNow = oracleClosed(drawn)
          .map(([r, c]) => boxKey(r, c))
          .filter((box) => !closedBefore.has(box));
        for (const box of closedNow) owner.set(box, seat);
        oracleScores[seat] += closedNow.length;

        const next = result.state;
        expect([...next.completed].sort()).toEqual([...closedNow].sort());
        expect(next.scores).toEqual(oracleScores);
        expect(Object.keys(next.boxes).sort()).toEqual([...owner.keys()].sort());
        for (const [box, who] of owner) expect(next.boxes[box]).toBe(who);
        expect(Object.keys(next.lines).sort()).toEqual([...drawn].sort());
        expect(next.turn).toBe(closedNow.length > 0 ? seat : otherSeat(seat));
        expect(next.lastMove).toEqual(line);
        if (closedNow.length === 2) doubles += 1;

        // Every box closed exactly when its line went down, so the round is over when all forty are.
        const over = drawn.size === 40;
        expect(next.outcome.kind === "playing").toBe(!over);
        expect(result.outcome).toEqual(next.outcome);
        state = next;
        if (over) break;
      }

      expect(drawn.size).toBe(40);
      expect(oracleScores[1] + oracleScores[2]).toBe(16);
      if (oracleScores[1] === oracleScores[2]) {
        expect(state.outcome).toEqual({ kind: "draw" });
        draws += 1;
      } else {
        expect(state.outcome).toEqual({
          kind: "win",
          seat: oracleScores[1] > oracleScores[2] ? 1 : 2,
          line: oracleScores,
        });
        wins += 1;
      }
      expect(applyMove(state, { seat: state.turn, ...ALL_LINES[0] })).toEqual({ ok: false, reason: "game_over" });
    }

    // The games must actually have covered the interesting cases.
    expect(doubles).toBeGreaterThan(0);
    expect(wins).toBeGreaterThan(0);
    expect(draws).toBeGreaterThan(0);
    expect(draws + wins).toBe(300);
  }, 60_000);
});

describe("dots and boxes engine: a burst of moves", () => {
  // Twenty distinct lines that close six boxes along the way, handed from seat to seat as the rules say.
  const BURST: DotsLine[] = [
    H(0, 0), V(0, 0), H(1, 0), V(0, 1), // closes (0,0)
    H(0, 1), V(0, 2), H(1, 1), // closes (0,1)
    H(2, 0), V(1, 0), V(1, 1), // closes (1,0)
    H(2, 1), V(1, 2), // closes (1,1)
    H(0, 2), H(0, 3), V(0, 3), V(0, 4), H(1, 2), H(1, 3), V(1, 3), V(1, 4),
  ];

  it("is twenty different lines", () => {
    expect(BURST).toHaveLength(20);
    expect(new Set(BURST.map(lineKey)).size).toBe(20);
  });

  it("lands in the same place applied all at once as applied one at a time through the wire", () => {
    // All at once: nothing between the moves but the engine.
    const burst = BURST.reduce<DotsState>((state, line) => play(state, state.turn, line), initialState());

    // One at a time: each state goes through JSON, as a state that crossed a network would.
    let slow = initialState();
    for (const line of BURST) {
      slow = JSON.parse(JSON.stringify(play(slow, slow.turn, line))) as DotsState;
    }

    expect(slow).toEqual(burst);
    expect(Object.keys(burst.lines)).toHaveLength(20);
    expect(burst.scores[1] + burst.scores[2]).toBe(Object.keys(burst.boxes).length);
    // (0,0), (0,1), (1,0), (1,1), (0,2) and (0,3). The two boxes under (0,2) and (0,3) still lack their bottoms.
    expect(Object.keys(burst.boxes).sort()).toEqual(["0-0", "0-1", "0-2", "0-3", "1-0", "1-1"]);
  });

  it("gives the same result applied to a frozen state", () => {
    const loose = BURST.reduce<DotsState>((state, line) => play(state, state.turn, line), initialState());
    let frozen = deepFreeze(initialState());
    for (const line of BURST) frozen = deepFreeze(play(frozen, frozen.turn, line));
    expect(frozen).toEqual(loose);
  });

  it("refuses a second copy of every line in it, as a duplicated message would arrive", () => {
    let state = initialState();
    for (const line of BURST) {
      state = play(state, state.turn, line);
      // The same line arriving a second time, as a duplicated message would.
      expect(applyMove(state, { seat: state.turn, ...line })).toEqual({ ok: false, reason: "occupied" });
    }
    expect(Object.keys(state.lines)).toHaveLength(20);
  });
});

describe("dots and boxes engine: hostile payloads", () => {
  const good = { seat: 1, type: "h", row: 0, col: 0 };
  const hostile: unknown[] = [
    undefined, null, true, false, 0, 1, -1, NaN, Infinity, "", "move", "h-0-0", "{}",
    [], ["h", 0, 0], [1, 2, 3], {}, { row: 0 }, { seat: 1 }, { seat: 1, type: "h" }, { seat: 1, row: 0, col: 0 },
    { type: "h", row: 0, col: 0 }, { seat: 1, type: "h", row: 0 }, { seat: 1, type: "h", col: 0 },
    { seat: 1, type: "h", row: "0", col: 0 }, { seat: 1, type: "h", row: 0, col: "0" },
    { seat: "1", type: "h", row: 0, col: 0 }, { seat: null, type: "h", row: 0, col: 0 },
    { seat: 0, type: "h", row: 0, col: 0 }, { seat: 3, type: "h", row: 0, col: 0 },
    { seat: -1, type: "h", row: 0, col: 0 }, { seat: 1.5, type: "h", row: 0, col: 0 },
    { seat: [1], type: "h", row: 0, col: 0 }, { seat: { valueOf: () => 1 }, type: "h", row: 0, col: 0 },
    { seat: 1, type: "H", row: 0, col: 0 }, { seat: 1, type: "horizontal", row: 0, col: 0 },
    { seat: 1, type: "", row: 0, col: 0 }, { seat: 1, type: null, row: 0, col: 0 },
    { seat: 1, type: 1, row: 0, col: 0 }, { seat: 1, type: ["h"], row: 0, col: 0 },
    { seat: 1, type: { toString: () => "h" }, row: 0, col: 0 }, { seat: 1, type: "h ", row: 0, col: 0 },
    { seat: 1, type: "__proto__", row: 0, col: 0 }, { seat: 1, type: "constructor", row: 0, col: 0 },
    { seat: 1, type: "h", row: null, col: 0 }, { seat: 1, type: "h", row: 0, col: undefined },
    { seat: 1, type: "h", row: [0], col: 0 }, { seat: 1, type: "h", row: { valueOf: () => 0 }, col: 0 },
    { seat: 1, type: "h", row: true, col: 0 },
    { ...good, extra: true }, { ...good, round: 0 }, { ...good, index: 3 }, { ...good, line: good },
    { ...good, constructor: {} }, { ...good, toString: "x" },
    // The shape the board sent before this engine existed.
    { seat: 1, line: { type: "h", row: 0, col: 0 } }, { type: "move", line: { type: "h", row: 0, col: 0 } },
    JSON.parse('{"__proto__":{"seat":1,"type":"h","row":0,"col":0}}'),
    JSON.parse('{"seat":1,"type":"h","row":0,"col":0,"__proto__":{"polluted":true}}'),
    JSON.parse('{"constructor":{"prototype":{"seat":1,"type":"h","row":0,"col":0}}}'),
    Object.create(good),
    new Date(), new Map([["seat", 1]]), new Set([1, 2, 3]), /seat/, new Error("seat"),
    () => good, Symbol("move"), BigInt(2),
    { get seat(): number { throw new Error("getter"); }, type: "h", row: 0, col: 0 },
    { seat: 1, type: "h", get row(): number { throw new Error("getter"); }, col: 0 },
    new Proxy({}, { get() { throw new Error("trap"); }, ownKeys() { throw new Error("trap"); } }),
    { seat: 1, type: "h", row: Number.MAX_VALUE, col: 0 }, { seat: 1, type: "h", row: 0, col: Number.MIN_VALUE },
    { seat: 1, type: "h", row: "9".repeat(10_000), col: 0 },
    Array.from({ length: 1000 }, (_, i) => i),
  ];

  it("has at least fifty of them", () => {
    expect(hostile.length).toBeGreaterThanOrEqual(50);
  });

  const midGame = play(play(play(initialState(), 1, H(0, 0)), 2, V(0, 0)), 1, H(1, 0));
  const states: Record<string, DotsState> = {
    fresh: initialState(),
    midGame,
    finished: play(lastBox(board(8, 7), H(0, 0), 1), 1, H(0, 0)),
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
    expect(applyMove(initialState(), good).ok).toBe(true);
  });
});
