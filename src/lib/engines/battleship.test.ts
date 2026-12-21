import { describe, expect, it } from "vitest";
import {
  FLEET,
  FLEET_CELLS,
  GRID_SIZE,
  answerFor,
  applyMove,
  battleship,
  battleshipLocal,
  createBattleshipEngine,
  expectedAnswer,
  initialState,
  lineCells,
  parseFleet,
  shipCells,
  type BattleshipState,
  type Cell,
  type Placement,
  type SunkShip,
} from "./battleship";
import { otherSeat, type MoveResult, type Seat } from "./types";

type Result = MoveResult<BattleshipState, { 1: number; 2: number }>;

const COMMIT = "a".repeat(64);
const SALT = "b".repeat(32);

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}

const ship = (name: string, row: number, col: number, orientation: Placement["orientation"]): Placement => ({
  name,
  size: (FLEET.find((s) => s.name === name) as { size: number }).size,
  row,
  col,
  orientation,
});

/** Rows 0 to 4, one ship per row, all lying across from column 0. */
const FLEET_A: Placement[] = deepFreeze([
  ship("Carrier", 0, 0, "horizontal"),
  ship("Battleship", 1, 0, "horizontal"),
  ship("Cruiser", 2, 0, "horizontal"),
  ship("Submarine", 3, 0, "horizontal"),
  ship("Destroyer", 4, 0, "horizontal"),
]);
/** Columns 9 down to 5, one ship per column, all standing from row 0. */
const FLEET_B: Placement[] = deepFreeze([
  ship("Carrier", 0, 9, "vertical"),
  ship("Battleship", 0, 8, "vertical"),
  ship("Cruiser", 0, 7, "vertical"),
  ship("Submarine", 0, 6, "vertical"),
  ship("Destroyer", 0, 5, "vertical"),
]);
const FLEETS: Record<Seat, Placement[]> = { 1: FLEET_A, 2: FLEET_B };

const cellsOf = (fleet: readonly Placement[]): Cell[] => fleet.flatMap(shipCells);
const play = (state: BattleshipState, seat: Seat, fields: Record<string, unknown>): Result => applyMove(state, { ...fields, seat });
const reasonOf = (result: Result): string => ("reason" in result ? result.reason : "accepted");
const must = (result: Result): BattleshipState => {
  if ("reason" in result) throw new Error(`move was rejected: ${result.reason}`);
  return result.state;
};

/** Both players committed: shots may be fired. */
function battle(first: Seat = 1): BattleshipState {
  let state = initialState(first);
  state = must(play(state, 1, { kind: "ready", commit: COMMIT }));
  state = must(play(state, 2, { kind: "ready", commit: COMMIT }));
  return state;
}

/** `shooter` fires at (row, col) and the other player answers from `defender`'s real fleet. */
function shoot(state: BattleshipState, shooter: Seat, row: number, col: number, defender: readonly Placement[]): BattleshipState {
  const fired = must(play(state, shooter, { kind: "fire", row, col }));
  return must(play(fired, otherSeat(shooter), answerFor(defender, state.shots[shooter], row, col)));
}

/** Rows 5 to 9 are water for both fleets above. */
const WATER: Cell[] = Array.from({ length: 50 }, (_, i): Cell => [5 + Math.floor(i / 10), i % 10]);

/**
 * An honest game that `winner` wins: they sink all of the other fleet, in fleet order, while the other player
 * fires into open water. Every state along the way is frozen, so any move that edits one would throw.
 */
function finishedGame(winner: Seat = 1, first: Seat = winner) {
  const targets = cellsOf(FLEETS[otherSeat(winner)]);
  let hit = 0;
  let miss = 0;
  let state = deepFreeze(battle(first));
  let guard = 0;
  while (state.outcome.kind === "playing") {
    if (++guard > 200) throw new Error("the game did not end");
    const seat = state.turn;
    const [row, col] = seat === winner ? targets[hit++] : WATER[miss++];
    state = deepFreeze(shoot(state, seat, row, col, FLEETS[otherSeat(seat)]));
  }
  return state;
}

/** A state with seat 1's shot at `pending` waiting for seat 2's answer, built directly so each check can be isolated. */
function awaiting(opts: { hits?: Cell[]; misses?: Cell[]; pending: Cell; sunk?: SunkShip[]; extra?: BattleshipState["shots"][1] }): BattleshipState {
  const base = battle();
  const shots = [
    ...(opts.hits ?? []).map(([row, col]) => ({ row, col, result: "hit" as const })),
    ...(opts.misses ?? []).map(([row, col]) => ({ row, col, result: "miss" as const })),
    ...(opts.extra ?? []),
    { row: opts.pending[0], col: opts.pending[1], result: null },
  ];
  return {
    ...base,
    turn: 2,
    shots: { ...base.shots, 1: shots },
    sunk: { ...base.sunk, 1: opts.sunk ?? [] },
    pending: { by: 1, row: opts.pending[0], col: opts.pending[1] },
  };
}

const claim = (state: BattleshipState, name: string, cells: unknown) =>
  play(state, 2, {
    kind: "answer",
    row: (state.pending as { row: number }).row,
    col: (state.pending as { col: number }).col,
    result: "sunk",
    ship: { name, cells },
  });

describe("the standard fleet", () => {
  it("is five ships of 5, 4, 3, 3 and 2 cells on a 10 by 10 board", () => {
    expect(FLEET.map((s) => `${s.name}:${s.size}`)).toEqual(["Carrier:5", "Battleship:4", "Cruiser:3", "Submarine:3", "Destroyer:2"]);
    expect(FLEET_CELLS).toBe(17);
    expect(GRID_SIZE).toBe(10);
  });

  it("lays a ship right (horizontal) or down (vertical) from its first cell", () => {
    expect(lineCells(2, 3, 3, "horizontal")).toEqual([[2, 3], [2, 4], [2, 5]]);
    expect(lineCells(2, 3, 3, "vertical")).toEqual([[2, 3], [3, 3], [4, 3]]);
    expect(shipCells(ship("Destroyer", 7, 7, "vertical"))).toEqual([[7, 7], [8, 7]]);
  });
});

describe("parseFleet", () => {
  const plain = (fleet: readonly Placement[]) => fleet.map((s) => ({ ...s }));

  it("accepts a legal fleet and hands it back in standard order with the same fields", () => {
    expect(parseFleet(plain(FLEET_A))).toEqual(FLEET_A);
    expect(parseFleet(plain(FLEET_B))).toEqual(FLEET_B);
  });

  it("puts ships in standard order whatever order they arrive in, so one fleet has one JSON", () => {
    const shuffled = [FLEET_A[3], FLEET_A[0], FLEET_A[4], FLEET_A[2], FLEET_A[1]].map((s) => ({ ...s }));
    const parsed = parseFleet(shuffled) as Placement[];
    expect(parsed.map((s) => s.name)).toEqual(FLEET.map((s) => s.name));
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(FLEET_A));
  });

  it("returns new objects and drops the key order it was given", () => {
    const input = plain(FLEET_A);
    const parsed = parseFleet(input) as Placement[];
    expect(parsed[0]).not.toBe(input[0]);
    const reordered = input.map((s) => ({ orientation: s.orientation, col: s.col, row: s.row, size: s.size, name: s.name }));
    expect(JSON.stringify(parseFleet(reordered))).toBe(JSON.stringify(FLEET_A));
  });

  it("allows ships that touch, and ships flush against the edge", () => {
    const touching = [
      ship("Carrier", 0, 5, "horizontal"),
      ship("Battleship", 1, 6, "horizontal"),
      ship("Cruiser", 2, 7, "horizontal"),
      ship("Submarine", 9, 7, "horizontal"),
      ship("Destroyer", 7, 9, "vertical"),
    ];
    expect(parseFleet(touching)).not.toBeNull();
  });

  it("refuses a ship that runs off the board", () => {
    for (const bad of [
      ship("Carrier", 0, 6, "horizontal"),
      ship("Carrier", 6, 0, "vertical"),
      ship("Carrier", -1, 0, "vertical"),
      ship("Carrier", 0, -1, "horizontal"),
      ship("Carrier", 10, 0, "horizontal"),
      ship("Carrier", 0, 10, "vertical"),
    ]) {
      const fleet = plain(FLEET_A);
      fleet[0] = bad;
      expect(parseFleet(fleet), JSON.stringify(bad)).toBeNull();
    }
  });

  it("refuses ships that share a cell", () => {
    const fleet = plain(FLEET_A);
    fleet[1] = ship("Battleship", 0, 4, "vertical");
    expect(parseFleet(fleet)).toBeNull();
    const cross = plain(FLEET_A);
    cross[4] = ship("Destroyer", 0, 2, "vertical");
    expect(parseFleet(cross)).toBeNull();
  });

  it("refuses anything but the five standard ships, each once", () => {
    expect(parseFleet(plain(FLEET_A).slice(0, 4))).toBeNull();
    expect(parseFleet([...plain(FLEET_A), ship("Destroyer", 9, 0, "horizontal")])).toBeNull();
    expect(parseFleet([])).toBeNull();
    const twoCarriers = plain(FLEET_A);
    twoCarriers[1] = ship("Carrier", 1, 0, "horizontal");
    expect(parseFleet(twoCarriers)).toBeNull();
    const renamed = plain(FLEET_A);
    renamed[4] = { ...renamed[4], name: "Raft" };
    expect(parseFleet(renamed)).toBeNull();
  });

  it("refuses a ship with the wrong size, in either direction", () => {
    for (const size of [1, 3, 4, 6, 0, -2, 2.5, NaN]) {
      const fleet = plain(FLEET_A);
      fleet[0] = { ...fleet[0], size };
      expect(parseFleet(fleet), String(size)).toBeNull();
    }
  });

  it("refuses an unknown orientation and fields of the wrong type", () => {
    const wrong: Array<Record<string, unknown>> = [
      { orientation: "diagonal" },
      { orientation: "Horizontal" },
      { orientation: undefined },
      { row: "0" },
      { col: null },
      { row: 0.5 },
      { col: NaN },
      { row: Infinity },
      { name: 5 },
    ];
    for (const change of wrong) {
      const fleet: Array<Record<string, unknown>> = plain(FLEET_A);
      fleet[0] = { ...fleet[0], ...change };
      expect(parseFleet(fleet), JSON.stringify(change)).toBeNull();
    }
  });

  it("refuses a ship with a field too many or too few", () => {
    const extra: Array<Record<string, unknown>> = plain(FLEET_A);
    extra[0] = { ...extra[0], hits: 0 };
    expect(parseFleet(extra)).toBeNull();
    const missing: Array<Record<string, unknown>> = plain(FLEET_A);
    delete missing[2].orientation;
    expect(parseFleet(missing)).toBeNull();
  });

  it("refuses what is not a list of ship records", () => {
    for (const raw of [null, undefined, 5, "fleet", {}, { length: 5 }, [1, 2, 3, 4, 5], [null, null, null, null, null], [[], [], [], [], []]]) {
      expect(parseFleet(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  it("does not throw on a getter that throws", () => {
    const trap = plain(FLEET_A) as Array<Record<string, unknown>>;
    trap[0] = Object.defineProperty({ ...trap[0] }, "row", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    expect(parseFleet(trap)).toBeNull();
  });
});

describe("what a shot does", () => {
  it("is a miss on open water", () => {
    expect(expectedAnswer(FLEET_A, [], 9, 9)).toEqual({ result: "miss", ship: null });
    expect(expectedAnswer(FLEET_A, [], 5, 0)).toEqual({ result: "miss", ship: null });
  });

  it("is a hit on a ship that has cells left", () => {
    expect(expectedAnswer(FLEET_A, [], 0, 0)).toEqual({ result: "hit", ship: null });
    expect(expectedAnswer(FLEET_A, [[0, 0], [0, 1], [0, 2], [0, 3]], 5, 0)).toEqual({ result: "miss", ship: null });
    expect(expectedAnswer(FLEET_A, [[0, 0], [0, 1], [0, 2], [0, 3]], 0, 3)).toEqual({ result: "hit", ship: null });
  });

  it("sinks a ship with the shot that takes its last cell, naming it and giving its cells", () => {
    expect(expectedAnswer(FLEET_A, [[4, 0]], 4, 1)).toEqual({
      result: "sunk",
      ship: { name: "Destroyer", cells: [[4, 0], [4, 1]] },
    });
    expect(expectedAnswer(FLEET_B, [[0, 6], [1, 6]], 2, 6)).toEqual({
      result: "sunk",
      ship: { name: "Submarine", cells: [[0, 6], [1, 6], [2, 6]] },
    });
  });

  it("C9: a hit on a second ship after the first has sunk is a hit, not a second sinking", () => {
    // The Destroyer (4,0)-(4,1) is gone. A shot at the Cruiser (2,0)-(2,2) must not count it as sunk.
    const earlier: Cell[] = [[4, 0], [4, 1]];
    expect(expectedAnswer(FLEET_A, earlier, 2, 0)).toEqual({ result: "hit", ship: null });
    expect(expectedAnswer(FLEET_A, [...earlier, [2, 0]], 2, 1)).toEqual({ result: "hit", ship: null });
    expect(expectedAnswer(FLEET_A, [...earlier, [2, 0], [2, 1]], 2, 2)).toEqual({
      result: "sunk",
      ship: { name: "Cruiser", cells: [[2, 0], [2, 1], [2, 2]] },
    });
  });

  it("answers with a move that has a ship only when one sank", () => {
    const miss = answerFor(FLEET_A, [], 9, 9);
    const hit = answerFor(FLEET_A, [], 0, 0);
    const sunk = answerFor(FLEET_A, [{ row: 4, col: 0 }], 4, 1);
    expect(miss).toEqual({ kind: "answer", row: 9, col: 9, result: "miss" });
    expect(Object.keys(miss)).toEqual(["kind", "row", "col", "result"]);
    expect(hit).toEqual({ kind: "answer", row: 0, col: 0, result: "hit" });
    expect(Object.keys(hit)).not.toContain("ship");
    expect(sunk).toEqual({ kind: "answer", row: 4, col: 1, result: "sunk", ship: { name: "Destroyer", cells: [[4, 0], [4, 1]] } });
  });

  it("counts earlier shots whatever their results, and ignores shots that were never answered", () => {
    const earlier = [
      { row: 4, col: 0, result: "hit" as const },
      { row: 9, col: 9, result: null },
    ];
    expect(answerFor(FLEET_A, earlier, 4, 1).result).toBe("sunk");
  });
});

describe("a new round", () => {
  it("online starts in setup with nobody committed, and the first seat on turn", () => {
    for (const first of [1, 2] as const) {
      const state = battleship.initialState(first);
      expect(state).toEqual({
        phase: "setup",
        turn: first,
        outcome: { kind: "playing" },
        commits: { 1: null, 2: null },
        shots: { 1: [], 2: [] },
        sunk: { 1: [], 2: [] },
        pending: null,
        last: null,
        reveals: { 1: null, 2: null },
      });
    }
  });

  it("defaults to seat 1 moving first", () => {
    expect(battleship.initialState().turn).toBe(1);
    expect(initialState().turn).toBe(1);
  });

  it("on one device starts in battle, because both fleets stay with the component", () => {
    const state = battleshipLocal.initialState(2);
    expect(state.phase).toBe("battle");
    expect(state.turn).toBe(2);
    expect(createBattleshipEngine({ local: true }).initialState(1).phase).toBe("battle");
    expect(createBattleshipEngine().initialState(1).phase).toBe("setup");
    expect(createBattleshipEngine({ local: false }).initialState(1).phase).toBe("setup");
  });

  it("gives every round its own state, so one round cannot leak into the next", () => {
    const a = battleship.initialState(1);
    const b = battleship.initialState(1);
    expect(a).not.toBe(b);
    expect(a.shots[1]).not.toBe(b.shots[1]);
  });
});

describe("committing fleets", () => {
  it("records each commitment and starts the battle once both are in", () => {
    let state = initialState(2);
    state = must(play(state, 1, { kind: "ready", commit: COMMIT }));
    expect(state.commits).toEqual({ 1: COMMIT, 2: null });
    expect(state.phase).toBe("setup");

    state = must(play(state, 2, { kind: "ready", commit: "c".repeat(64) }));
    expect(state.commits).toEqual({ 1: COMMIT, 2: "c".repeat(64) });
    expect(state.phase).toBe("battle");
    // Whoever the round says goes first still does.
    expect(state.turn).toBe(2);
  });

  it("lets either player commit first, whoever is on turn", () => {
    for (const first of [1, 2] as const) {
      for (const seat of [1, 2] as const) {
        expect(play(initialState(first), seat, { kind: "ready", commit: COMMIT }).ok, `${first}/${seat}`).toBe(true);
      }
    }
  });

  it("will not take a second commitment from the same player, which would let them change their fleet", () => {
    const once = must(play(initialState(), 1, { kind: "ready", commit: COMMIT }));
    expect(reasonOf(play(once, 1, { kind: "ready", commit: "d".repeat(64) }))).toBe("illegal_move");
    expect(reasonOf(play(once, 1, { kind: "ready", commit: COMMIT }))).toBe("illegal_move");
  });

  it("will not take a commitment once the battle has started", () => {
    expect(reasonOf(play(battle(), 1, { kind: "ready", commit: COMMIT }))).toBe("illegal_move");
    expect(reasonOf(play(battleshipLocal.initialState(), 1, { kind: "ready", commit: COMMIT }))).toBe("illegal_move");
  });

  it("keeps shots out of setup", () => {
    const state = initialState();
    expect(reasonOf(play(state, 1, { kind: "fire", row: 0, col: 0 }))).toBe("illegal_move");
    const half = must(play(state, 1, { kind: "ready", commit: COMMIT }));
    expect(reasonOf(play(half, 1, { kind: "fire", row: 0, col: 0 }))).toBe("illegal_move");
    expect(reasonOf(play(state, 1, { kind: "answer", row: 0, col: 0, result: "miss" }))).toBe("illegal_move");
  });

  it("accepts only a lower-case SHA-256 hex digest as a commitment", () => {
    for (const bad of ["", "a".repeat(63), "a".repeat(65), "A".repeat(64), "g".repeat(64), ` ${"a".repeat(63)}`, 5, null, undefined, ["a".repeat(64)]]) {
      expect(reasonOf(play(initialState(), 1, { kind: "ready", commit: bad })), String(bad)).toBe("invalid_move");
    }
    expect(reasonOf(play(initialState(), 1, { kind: "ready" }))).toBe("invalid_move");
    expect(reasonOf(play(initialState(), 1, { kind: "ready", commit: COMMIT, ships: [] }))).toBe("invalid_move");
  });
});

describe("firing", () => {
  it("records the shot without an answer, hands the turn to the player who must answer, and remembers it", () => {
    const state = must(play(battle(), 1, { kind: "fire", row: 3, col: 4 }));
    expect(state.shots[1]).toEqual([{ row: 3, col: 4, result: null }]);
    expect(state.shots[2]).toEqual([]);
    expect(state.pending).toEqual({ by: 1, row: 3, col: 4 });
    expect(state.turn).toBe(2);
    expect(state.last).toEqual({ kind: "fire", by: 1, row: 3, col: 4 });
    expect(state.outcome).toEqual({ kind: "playing" });
  });

  it("lets only the seat on turn fire, and the round's first seat is the one that opens", () => {
    expect(reasonOf(play(battle(1), 2, { kind: "fire", row: 0, col: 0 }))).toBe("not_your_turn");
    expect(reasonOf(play(battle(2), 1, { kind: "fire", row: 0, col: 0 }))).toBe("not_your_turn");
    expect(play(battle(2), 2, { kind: "fire", row: 0, col: 0 }).ok).toBe(true);
  });

  it("will not let the shooter fire again before the answer comes", () => {
    const fired = must(play(battle(), 1, { kind: "fire", row: 0, col: 0 }));
    expect(reasonOf(play(fired, 1, { kind: "fire", row: 0, col: 1 }))).toBe("not_your_turn");
  });

  it("will not let the player who has to answer fire first", () => {
    const fired = must(play(battle(), 1, { kind: "fire", row: 0, col: 0 }));
    expect(reasonOf(play(fired, 2, { kind: "fire", row: 5, col: 5 }))).toBe("illegal_move");
  });

  it("rejects cells off the board, at every edge", () => {
    for (const [row, col] of [[-1, 0], [0, -1], [10, 0], [0, 10], [10, 10], [-1, -1], [100, 3], [3, 100]]) {
      expect(reasonOf(play(battle(), 1, { kind: "fire", row, col })), `${row},${col}`).toBe("out_of_range");
    }
  });

  it("rejects cells that are not whole numbers", () => {
    for (const [row, col] of [[0.5, 0], [0, 0.5], [NaN, 0], [0, NaN], [Infinity, 0], [0, -Infinity], [1e-9, 0]]) {
      expect(reasonOf(play(battle(), 1, { kind: "fire", row, col })), `${row},${col}`).toBe("out_of_range");
    }
  });

  it("accepts all four corners", () => {
    for (const [row, col] of [[0, 0], [0, 9], [9, 0], [9, 9]]) {
      expect(play(battle(), 1, { kind: "fire", row, col }).ok, `${row},${col}`).toBe(true);
    }
  });

  it("rejects a cell the shooter already fired at, whatever the answer was", () => {
    let state = battle();
    state = shoot(state, 1, 9, 9, FLEET_B); // miss
    state = shoot(state, 2, 0, 0, FLEET_A); // hit
    expect(reasonOf(play(state, 1, { kind: "fire", row: 9, col: 9 }))).toBe("occupied");
    state = shoot(state, 1, 0, 9, FLEET_B); // hit
    state = shoot(state, 2, 9, 9, FLEET_A); // miss
    expect(reasonOf(play(state, 1, { kind: "fire", row: 0, col: 9 }))).toBe("occupied");
  });

  it("lets both players shoot at the same cell, since each is firing at a different board", () => {
    let state = battle();
    state = shoot(state, 1, 6, 6, FLEET_B);
    expect(play(state, 2, { kind: "fire", row: 6, col: 6 }).ok).toBe(true);
  });

  it("does not touch the state it was given, accepted or not", () => {
    const state = deepFreeze(battle());
    const fired = deepFreeze(must(play(state, 1, { kind: "fire", row: 2, col: 2 })));
    expect(state.shots[1]).toEqual([]);
    expect(state.pending).toBeNull();
    expect(reasonOf(play(fired, 1, { kind: "fire", row: 2, col: 2 }))).toBe("not_your_turn");
    expect(fired.shots[1]).toEqual([{ row: 2, col: 2, result: null }]);
  });
});

describe("answering", () => {
  it("fills in a miss, keeps the turn with the player who answered, and clears the pending shot", () => {
    const fired = must(play(battle(), 1, { kind: "fire", row: 9, col: 9 }));
    const state = must(play(fired, 2, answerFor(FLEET_B, [], 9, 9)));
    expect(state.shots[1]).toEqual([{ row: 9, col: 9, result: "miss" }]);
    expect(state.pending).toBeNull();
    expect(state.turn).toBe(2);
    expect(state.sunk[1]).toEqual([]);
    expect(state.last).toEqual({ kind: "answer", by: 1, row: 9, col: 9, result: "miss", ship: null });
    expect(state.outcome).toEqual({ kind: "playing" });
  });

  it("fills in a hit without sinking anything", () => {
    const state = shoot(battle(), 1, 0, 5, FLEET_B);
    expect(state.shots[1]).toEqual([{ row: 0, col: 5, result: "hit" }]);
    expect(state.sunk[1]).toEqual([]);
    expect(state.last).toEqual({ kind: "answer", by: 1, row: 0, col: 5, result: "hit", ship: null });
  });

  it("reports a sunk ship by name with its cells, so the shooter never needs the layout", () => {
    let state = shoot(battle(), 1, 0, 5, FLEET_B);
    state = shoot(state, 2, 9, 9, FLEET_A);
    state = shoot(state, 1, 1, 5, FLEET_B);
    expect(state.shots[1]).toEqual([
      { row: 0, col: 5, result: "hit" },
      { row: 1, col: 5, result: "sunk" },
    ]);
    expect(state.sunk[1]).toEqual([{ name: "Destroyer", cells: [[0, 5], [1, 5]] }]);
    expect(state.sunk[2]).toEqual([]);
    expect(state.last).toEqual({ kind: "answer", by: 1, row: 1, col: 5, result: "sunk", ship: { name: "Destroyer", cells: [[0, 5], [1, 5]] } });
  });

  it("works the same for seat 2 as the shooter", () => {
    let state = battle(2);
    state = shoot(state, 2, 4, 0, FLEET_A);
    state = shoot(state, 1, 9, 9, FLEET_B);
    state = shoot(state, 2, 4, 1, FLEET_A);
    expect(state.sunk[2]).toEqual([{ name: "Destroyer", cells: [[4, 0], [4, 1]] }]);
    expect(state.sunk[1]).toEqual([]);
    expect(state.turn).toBe(1);
  });

  it("C9: a later hit on another ship is a hit, and the cell is marked", () => {
    let state = battle();
    // Seat 1 sinks seat 2's Destroyer at (0,5)-(1,5), then hits the Submarine at (0,6).
    state = shoot(state, 1, 0, 5, FLEET_B);
    state = shoot(state, 2, 9, 9, FLEET_A);
    state = shoot(state, 1, 1, 5, FLEET_B);
    state = shoot(state, 2, 9, 8, FLEET_A);
    state = shoot(state, 1, 0, 6, FLEET_B);
    expect(state.shots[1][2]).toEqual({ row: 0, col: 6, result: "hit" });
    expect(state.sunk[1].map((s) => s.name)).toEqual(["Destroyer"]);
    expect(state.last).toMatchObject({ result: "hit", ship: null });
  });

  it("will not let the shooter answer their own shot", () => {
    const fired = must(play(battle(), 1, { kind: "fire", row: 0, col: 0 }));
    expect(reasonOf(play(fired, 1, { kind: "answer", row: 0, col: 0, result: "miss" }))).toBe("not_your_turn");
  });

  it("has nothing to answer when no shot is waiting", () => {
    expect(reasonOf(play(battle(), 2, { kind: "answer", row: 0, col: 0, result: "miss" }))).toBe("illegal_move");
    expect(reasonOf(play(battle(), 1, { kind: "answer", row: 0, col: 0, result: "miss" }))).toBe("illegal_move");
    const answered = shoot(battle(), 1, 9, 9, FLEET_B);
    expect(reasonOf(play(answered, 2, { kind: "answer", row: 9, col: 9, result: "miss" }))).toBe("illegal_move");
  });

  it("must be about the cell that was shot", () => {
    const fired = must(play(battle(), 1, { kind: "fire", row: 3, col: 3 }));
    expect(reasonOf(play(fired, 2, { kind: "answer", row: 3, col: 4, result: "miss" }))).toBe("illegal_move");
    expect(reasonOf(play(fired, 2, { kind: "answer", row: 4, col: 3, result: "miss" }))).toBe("illegal_move");
    expect(reasonOf(play(fired, 2, { kind: "answer", row: 0, col: 0, result: "hit" }))).toBe("illegal_move");
    expect(play(fired, 2, { kind: "answer", row: 3, col: 3, result: "miss" }).ok).toBe(true);
  });

  it("rejects an answer about a cell off the board or not a whole number", () => {
    const fired = must(play(battle(), 1, { kind: "fire", row: 3, col: 3 }));
    for (const [row, col] of [[-1, 3], [3, 10], [10, 10], [3.5, 3], [NaN, 3]]) {
      expect(reasonOf(play(fired, 2, { kind: "answer", row, col, result: "miss" })), `${row},${col}`).toBe("out_of_range");
    }
  });

  it("does not let the same shot be answered twice", () => {
    const fired = must(play(battle(), 1, { kind: "fire", row: 3, col: 3 }));
    const once = must(play(fired, 2, { kind: "answer", row: 3, col: 3, result: "hit" }));
    expect(reasonOf(play(once, 2, { kind: "answer", row: 3, col: 3, result: "miss" }))).toBe("illegal_move");
    expect(once.shots[1][0].result).toBe("hit");
  });

  it("will not take more hits than a fleet has cells", () => {
    const hits = cellsOf(FLEET_B);
    const full = awaiting({ hits, pending: [9, 9] });
    expect(hits).toHaveLength(FLEET_CELLS);
    expect(reasonOf(play(full, 2, { kind: "answer", row: 9, col: 9, result: "hit" }))).toBe("illegal_move");
    expect(reasonOf(claim(full, "Destroyer", [[9, 9], [9, 8]]))).toBe("illegal_move");
    expect(play(full, 2, { kind: "answer", row: 9, col: 9, result: "miss" }).ok).toBe(true);

    const room = awaiting({ hits: hits.slice(0, FLEET_CELLS - 1), pending: [9, 9] });
    expect(play(room, 2, { kind: "answer", row: 9, col: 9, result: "hit" }).ok).toBe(true);
  });

  it("counts a sunk cell as a hit when it applies that limit", () => {
    const shots = cellsOf(FLEET_B).map(([row, col]) => ({ row, col, result: "sunk" as const }));
    const full = awaiting({ extra: shots, pending: [9, 9] });
    expect(reasonOf(play(full, 2, { kind: "answer", row: 9, col: 9, result: "hit" }))).toBe("illegal_move");
  });
});

describe("a sunk claim is checked against the shots both players saw", () => {
  const destroyer = awaiting({ hits: [[0, 5]], pending: [1, 5] });

  it("accepts a ship whose other cells were all answered with hits", () => {
    const state = must(claim(destroyer, "Destroyer", [[0, 5], [1, 5]]));
    expect(state.sunk[1]).toEqual([{ name: "Destroyer", cells: [[0, 5], [1, 5]] }]);
    expect(state.shots[1][state.shots[1].length - 1]).toEqual({ row: 1, col: 5, result: "sunk" });
    expect(state.pending).toBeNull();
  });

  it("keeps the cells in reading order whatever order they were sent in", () => {
    const state = must(claim(destroyer, "Destroyer", [[1, 5], [0, 5]]));
    expect(state.sunk[1][0].cells).toEqual([[0, 5], [1, 5]]);
    const wide = awaiting({ hits: [[0, 5], [0, 6], [0, 7]], pending: [0, 8] });
    const sunk = must(claim(wide, "Battleship", [[0, 7], [0, 5], [0, 8], [0, 6]]));
    expect(sunk.sunk[1][0]).toEqual({ name: "Battleship", cells: [[0, 5], [0, 6], [0, 7], [0, 8]] });
  });

  it("rejects a ship that does not exist", () => {
    expect(reasonOf(claim(destroyer, "Dreadnought", [[0, 5], [1, 5]]))).toBe("illegal_move");
    expect(reasonOf(claim(destroyer, "destroyer", [[0, 5], [1, 5]]))).toBe("illegal_move");
    expect(reasonOf(claim(destroyer, "", [[0, 5], [1, 5]]))).toBe("illegal_move");
  });

  it("rejects a ship with the wrong number of cells", () => {
    const three = awaiting({ hits: [[0, 5], [1, 5]], pending: [2, 5] });
    expect(reasonOf(claim(three, "Destroyer", [[0, 5], [1, 5], [2, 5]]))).toBe("illegal_move");
    expect(reasonOf(claim(destroyer, "Cruiser", [[0, 5], [1, 5]]))).toBe("illegal_move");
    expect(reasonOf(claim(three, "Cruiser", [[1, 5], [2, 5]]))).toBe("illegal_move");
    expect(reasonOf(claim(destroyer, "Destroyer", [[1, 5]]))).toBe("illegal_move");
    expect(reasonOf(claim(destroyer, "Destroyer", []))).toBe("illegal_move");
  });

  it("rejects cells that bend, skip a cell or run on a diagonal", () => {
    const bent = awaiting({ hits: [[0, 5], [0, 6]], pending: [1, 6] });
    expect(reasonOf(claim(bent, "Cruiser", [[0, 5], [0, 6], [1, 6]]))).toBe("illegal_move");
    const gap = awaiting({ hits: [[0, 5]], pending: [0, 7] });
    expect(reasonOf(claim(gap, "Destroyer", [[0, 5], [0, 7]]))).toBe("illegal_move");
    const tall = awaiting({ hits: [[0, 5]], pending: [2, 5] });
    expect(reasonOf(claim(tall, "Destroyer", [[0, 5], [2, 5]]))).toBe("illegal_move");
    const tallCruiser = awaiting({ hits: [[0, 5], [2, 5]], pending: [3, 5] });
    expect(reasonOf(claim(tallCruiser, "Cruiser", [[0, 5], [2, 5], [3, 5]]))).toBe("illegal_move");
    const diagonal = awaiting({ hits: [[0, 5]], pending: [1, 6] });
    expect(reasonOf(claim(diagonal, "Destroyer", [[0, 5], [1, 6]]))).toBe("illegal_move");
    const doubled = awaiting({ hits: [[0, 5]], pending: [1, 5] });
    expect(reasonOf(claim(doubled, "Destroyer", [[1, 5], [1, 5]]))).toBe("illegal_move");
  });

  it("rejects a ship that does not include the shot just answered", () => {
    const state = awaiting({ hits: [[0, 5], [1, 5]], pending: [0, 6] });
    expect(reasonOf(claim(state, "Destroyer", [[0, 5], [1, 5]]))).toBe("illegal_move");
  });

  it("rejects cells off the board or not whole numbers", () => {
    const corner = awaiting({ pending: [9, 9], hits: [[9, 8]] });
    expect(reasonOf(claim(corner, "Destroyer", [[9, 9], [10, 9]]))).toBe("out_of_range");
    expect(reasonOf(claim(corner, "Destroyer", [[9, 9], [9, 10]]))).toBe("out_of_range");
    expect(reasonOf(claim(awaiting({ pending: [0, 0] }), "Destroyer", [[0, 0], [-1, 0]]))).toBe("out_of_range");
    expect(reasonOf(claim(awaiting({ pending: [0, 0] }), "Destroyer", [[0, 0], [0, -1]]))).toBe("out_of_range");
    expect(reasonOf(claim(awaiting({ pending: [0, 0] }), "Destroyer", [[0, 0], [0.5, 0]]))).toBe("out_of_range");
    expect(play(corner, 2, { kind: "answer", row: 9, col: 9, result: "sunk", ship: { name: "Destroyer", cells: [[9, 8], [9, 9]] } }).ok).toBe(true);
  });

  it("rejects a ship whose other cells were never shot at", () => {
    expect(reasonOf(claim(awaiting({ pending: [1, 5] }), "Destroyer", [[0, 5], [1, 5]]))).toBe("illegal_move");
    const partial = awaiting({ hits: [[0, 5]], pending: [2, 5] });
    expect(reasonOf(claim(partial, "Cruiser", [[0, 5], [1, 5], [2, 5]]))).toBe("illegal_move");
  });

  it("rejects a ship whose other cells were answered with a miss", () => {
    expect(reasonOf(claim(awaiting({ misses: [[0, 5]], pending: [1, 5] }), "Destroyer", [[0, 5], [1, 5]]))).toBe("illegal_move");
  });

  it("rejects a ship that already went down", () => {
    const state = awaiting({
      hits: [[8, 0], [0, 5]],
      extra: [{ row: 8, col: 1, result: "sunk" }],
      sunk: [{ name: "Destroyer", cells: [[8, 0], [8, 1]] }],
      pending: [1, 5],
    });
    expect(reasonOf(claim(state, "Destroyer", [[0, 5], [1, 5]]))).toBe("illegal_move");
  });

  it("rejects a ship that sits on cells of one that already went down", () => {
    const state = awaiting({
      hits: [[0, 5], [1, 5]],
      extra: [{ row: 2, col: 5, result: "sunk" }],
      sunk: [{ name: "Cruiser", cells: [[0, 5], [1, 5], [2, 5]] }],
      pending: [1, 6],
    });
    expect(reasonOf(claim(state, "Destroyer", [[1, 5], [1, 6]]))).toBe("illegal_move");
  });

  it("rejects a sunk claim on a miss or a hit, and a miss or a hit that carries a ship", () => {
    expect(reasonOf(play(destroyer, 2, { kind: "answer", row: 1, col: 5, result: "sunk" }))).toBe("invalid_move");
    for (const result of ["miss", "hit"]) {
      const withShip = { kind: "answer", row: 1, col: 5, result, ship: { name: "Destroyer", cells: [[0, 5], [1, 5]] } };
      expect(reasonOf(play(destroyer, 2, withShip)), result).toBe("invalid_move");
    }
  });
});

describe("winning", () => {
  it.each([
    [1, 1],
    [1, 2],
    [2, 1],
    [2, 2],
  ] as const)("seat %i wins by sinking all five ships when seat %i opens", (winner, first) => {
    const state = finishedGame(winner, first);
    const loser = otherSeat(winner);
    expect(state.outcome.kind).toBe("win");
    if (state.outcome.kind !== "win") return;
    expect(state.outcome.seat).toBe(winner);
    expect(state.outcome.line[winner]).toBe(5);
    expect(state.outcome.line[loser]).toBe(0);
    expect(state.sunk[winner].map((s) => s.name)).toEqual(FLEET.map((s) => s.name));
    expect(state.sunk[loser]).toEqual([]);
    expect(state.shots[winner].filter((s) => s.result !== "miss")).toHaveLength(FLEET_CELLS);
    expect(state.pending).toBeNull();
    expect(state.last).toMatchObject({ kind: "answer", by: winner, result: "sunk" });
  });

  it("reports each sunk ship with the cells it really covered", () => {
    const state = finishedGame(1);
    expect(state.sunk[1]).toEqual(FLEET_B.map((s) => ({ name: s.name, cells: shipCells(s) })));
  });

  it("is not over one ship short", () => {
    const targets = cellsOf(FLEET_B).slice(0, FLEET_CELLS - 1);
    let state = battle();
    targets.forEach(([row, col], i) => {
      state = shoot(state, 1, row, col, FLEET_B);
      state = shoot(state, 2, WATER[i][0], WATER[i][1], FLEET_A);
    });
    expect(state.outcome).toEqual({ kind: "playing" });
    expect(state.sunk[1]).toHaveLength(4);
  });

  it("turns away every move but a reveal once the round is over", () => {
    const state = finishedGame(1);
    expect(reasonOf(play(state, 1, { kind: "fire", row: 9, col: 9 }))).toBe("game_over");
    expect(reasonOf(play(state, 2, { kind: "fire", row: 9, col: 9 }))).toBe("game_over");
    expect(reasonOf(play(state, 2, { kind: "answer", row: 9, col: 9, result: "miss" }))).toBe("game_over");
    expect(reasonOf(play(state, 1, { kind: "ready", commit: COMMIT }))).toBe("game_over");
    // A malformed move is still not a move.
    expect(reasonOf(play(state, 1, { kind: "fire", row: "9", col: 9 }))).toBe("invalid_move");
  });
});

describe("revealing a fleet", () => {
  const plain = (fleet: readonly Placement[]) => fleet.map((s) => ({ ...s }));
  const reveal = (state: BattleshipState, seat: Seat, fleet: unknown = FLEETS[seat], salt: unknown = SALT) =>
    play(state, seat, { kind: "reveal", fleet, salt });

  it("shows both fleets after an honest game, each marked honest", () => {
    let state = finishedGame(1);
    state = must(reveal(state, 2));
    state = must(reveal(state, 1));
    expect(state.reveals[1]).toEqual({ fleet: FLEET_A, salt: SALT, honest: true });
    expect(state.reveals[2]).toEqual({ fleet: FLEET_B, salt: SALT, honest: true });
  });

  it("works in either order and for either winner", () => {
    for (const winner of [1, 2] as const) {
      let state = finishedGame(winner);
      state = must(reveal(state, winner));
      state = must(reveal(state, otherSeat(winner)));
      expect(state.reveals[1]?.honest).toBe(true);
      expect(state.reveals[2]?.honest).toBe(true);
    }
  });

  it("does not change the result or the shots", () => {
    const before = finishedGame(1);
    const after = must(reveal(before, 2));
    expect(after.outcome).toEqual(before.outcome);
    expect(after.shots).toEqual(before.shots);
    expect(after.sunk).toEqual(before.sunk);
    expect(after.last).toEqual(before.last);
  });

  it("keeps the fleets private while the round is on, in the state and on the wire", () => {
    let state = battle();
    state = shoot(state, 1, 0, 5, FLEET_B);
    state = shoot(state, 2, 0, 0, FLEET_A);
    const text = JSON.stringify(state);
    expect(text).not.toContain("orientation");
    expect(text).not.toContain("fleet");
    expect(text).not.toContain(SALT);
    expect(JSON.stringify(answerFor(FLEET_B, [], 0, 5))).not.toContain("orientation");
    const over = must(reveal(finishedGame(1), 2));
    expect(JSON.stringify(over)).toContain("orientation");
  });

  it("is turned away while the round is still on", () => {
    expect(reasonOf(reveal(battle(), 1))).toBe("illegal_move");
    expect(reasonOf(reveal(initialState(), 1))).toBe("illegal_move");
    const midGame = shoot(battle(), 1, 0, 5, FLEET_B);
    expect(reasonOf(reveal(midGame, 2))).toBe("illegal_move");
  });

  it("can be given once per player", () => {
    const once = must(reveal(finishedGame(1), 2));
    expect(reasonOf(reveal(once, 2))).toBe("illegal_move");
    expect(reasonOf(reveal(once, 2, plain(FLEET_A)))).toBe("illegal_move");
    expect(reveal(once, 1).ok).toBe(true);
  });

  it("stores the fleet in standard order, copied", () => {
    const shuffled = [FLEET_A[2], FLEET_A[4], FLEET_A[0], FLEET_A[1], FLEET_A[3]].map((s) => ({ ...s }));
    const state = must(reveal(finishedGame(2), 1, shuffled));
    expect(state.reveals[1]?.fleet).toEqual(FLEET_A);
    expect(state.reveals[1]?.fleet[0]).not.toBe(shuffled[2]);
  });

  it("rejects a fleet that is not a legal fleet", () => {
    const state = finishedGame(1);
    const overlapping = plain(FLEET_A);
    overlapping[1] = ship("Battleship", 0, 4, "vertical");
    const offBoard = plain(FLEET_A);
    offBoard[0] = ship("Carrier", 0, 7, "horizontal");
    for (const bad of [[], plain(FLEET_A).slice(1), overlapping, offBoard, null, "fleet", { ...FLEET_A }, [...plain(FLEET_A), plain(FLEET_A)[0]]]) {
      expect(reasonOf(reveal(state, 1, bad)), JSON.stringify(bad)).toBe("invalid_move");
    }
  });

  it("rejects a salt that is not 16 to 64 lower-case hex digits", () => {
    const state = finishedGame(1);
    for (const bad of ["", "b".repeat(15), "b".repeat(65), "B".repeat(32), "z".repeat(32), 12345, null, undefined, ["b".repeat(32)]]) {
      // Built by hand: the `reveal` helper turns an undefined salt into the default one.
      const result = play(state, 1, { kind: "reveal", fleet: FLEET_A, salt: bad });
      expect(reasonOf(result), String(bad)).toBe("invalid_move");
    }
    expect(reveal(state, 1, FLEET_A, "b".repeat(16)).ok).toBe(true);
    expect(reveal(state, 2, FLEET_B, "b".repeat(64)).ok).toBe(true);
  });

  it("rejects fields that are not part of a reveal", () => {
    const state = finishedGame(1);
    expect(reasonOf(play(state, 1, { kind: "reveal", fleet: FLEET_A, salt: SALT, commit: COMMIT }))).toBe("invalid_move");
    expect(reasonOf(play(state, 1, { kind: "reveal", fleet: FLEET_A }))).toBe("invalid_move");
    expect(reasonOf(play(state, 1, { kind: "reveal", salt: SALT }))).toBe("invalid_move");
  });

  describe("marks a player dishonest when an answer they gave does not match the fleet they showed", () => {
    const base = finishedGame(1);
    // Seat 1 won, so seat 2 answered seat 1's 17 hits and seat 1 answered seat 2's 16 shots into open water.
    const withShots = (seat: Seat, change: (shots: BattleshipState["shots"][1]) => BattleshipState["shots"][1]): BattleshipState => ({
      ...base,
      shots: { ...base.shots, [seat]: change(base.shots[seat]) },
    });
    const honestOf = (state: BattleshipState, seat: Seat, fleet: readonly Placement[]) =>
      (must(reveal(state, seat, fleet)).reveals[seat] as { honest: boolean }).honest;

    it("when a hit was called a miss", () => {
      const tampered = withShots(1, (shots) => shots.map((s, i) => (i === 0 ? { ...s, result: "miss" as const } : s)));
      expect(honestOf(tampered, 2, FLEET_B)).toBe(false);
    });

    it("when a miss was called a hit", () => {
      const tampered = withShots(2, (shots) => shots.map((s, i) => (i === 0 ? { ...s, result: "hit" as const } : s)));
      expect(honestOf(tampered, 1, FLEET_A)).toBe(false);
    });

    it("when a hit was called a sunk ship, or a sunk ship a hit", () => {
      const early = withShots(1, (shots) => shots.map((s, i) => (i === 0 ? { ...s, result: "sunk" as const } : s)));
      expect(honestOf(early, 2, FLEET_B)).toBe(false);
      const late = withShots(1, (shots) => shots.map((s) => (s.result === "sunk" ? { ...s, result: "hit" as const } : s)));
      expect(honestOf(late, 2, FLEET_B)).toBe(false);
    });

    it("when the ship reported sunk has another name or other cells", () => {
      const renamed: BattleshipState = { ...base, sunk: { ...base.sunk, 1: base.sunk[1].map((s, i) => (i === 0 ? { ...s, name: "Cruiser" } : s)) } };
      expect(honestOf(renamed, 2, FLEET_B)).toBe(false);
      const moved: BattleshipState = {
        ...base,
        sunk: { ...base.sunk, 1: base.sunk[1].map((s, i) => (i === 0 ? { ...s, cells: s.cells.map(([r, c]): Cell => [r + 1, c]) } : s)) },
      };
      expect(honestOf(moved, 2, FLEET_B)).toBe(false);
      const forgotten: BattleshipState = { ...base, sunk: { ...base.sunk, 1: [] } };
      expect(honestOf(forgotten, 2, FLEET_B)).toBe(false);
    });

    it("when they showed a different fleet from the one they answered for", () => {
      // The answers were given from FLEET_B. A player who shows another legal fleet is caught by the replay.
      expect(honestOf(base, 2, FLEET_A)).toBe(false);
      expect(honestOf(base, 2, FLEET_B)).toBe(true);
    });

    it("but not for what the other player claimed", () => {
      // Seat 1's own answers are about FLEET_A. A tampered record of seat 1's shots does not make seat 1 dishonest.
      const tampered = withShots(1, (shots) => shots.map((s) => ({ ...s, result: "miss" as const })));
      expect(honestOf(tampered, 1, FLEET_A)).toBe(true);
    });
  });

  it("catches a player who answered for a made-up fleet and showed another", () => {
    // Seat 2 answers every shot from FLEET_C, which they never committed to, and shows FLEET_B afterwards.
    const FLEET_C: Placement[] = [
      ship("Carrier", 9, 0, "horizontal"),
      ship("Battleship", 8, 0, "horizontal"),
      ship("Cruiser", 7, 0, "horizontal"),
      ship("Submarine", 6, 0, "horizontal"),
      ship("Destroyer", 5, 0, "horizontal"),
    ];
    const targets = cellsOf(FLEET_C);
    let state = battle();
    let n = 0;
    let waterShots = 0;
    while (state.outcome.kind === "playing") {
      const seat = state.turn;
      if (seat === 1) {
        const [row, col] = targets[n++];
        state = shoot(state, 1, row, col, FLEET_C);
      } else {
        const [row, col] = WATER[waterShots++];
        state = shoot(state, 2, row, col, FLEET_A);
      }
    }
    expect(state.outcome).toMatchObject({ kind: "win", seat: 1 });
    expect((must(reveal(state, 2, FLEET_B)).reveals[2] as { honest: boolean }).honest).toBe(false);
    expect((must(reveal(state, 2, FLEET_C)).reveals[2] as { honest: boolean }).honest).toBe(true);
  });
});

describe("a move that is not a move", () => {
  const state = battle();
  const trap = Object.defineProperty({}, "kind", {
    enumerable: true,
    get() {
      throw new Error("boom");
    },
  });

  it("is invalid whatever it is, and never throws", () => {
    for (const raw of [null, undefined, 0, 5, "fire", true, [], [1, 2], () => 1, {}, trap, new Proxy({}, { ownKeys: () => { throw new Error("boom"); } })]) {
      expect(reasonOf(applyMove(state, raw)), String(raw)).toBe("invalid_move");
    }
  });

  it("needs a seat that is 1 or 2", () => {
    for (const seat of [undefined, 0, 3, -1, "1", null, 1.5, [1], true]) {
      expect(reasonOf(applyMove(state, { kind: "fire", seat, row: 0, col: 0 })), String(seat)).toBe("invalid_move");
    }
  });

  it("needs a known kind", () => {
    for (const kind of [undefined, "", "shoot", "Fire", "fire ", 1, null, ["fire"]]) {
      expect(reasonOf(applyMove(state, { kind, seat: 1, row: 0, col: 0 })), String(kind)).toBe("invalid_move");
    }
  });

  it("needs exactly the fields of the kind, of the right type", () => {
    const fire = { kind: "fire", seat: 1, row: 0, col: 0 };
    expect(applyMove(state, fire)).toMatchObject({ ok: true });
    for (const bad of [
      { ...fire, extra: 1 },
      { ...fire, row: "0" },
      { ...fire, col: null },
      { ...fire, row: undefined },
      { kind: "fire", seat: 1, row: 0 },
      { kind: "fire", seat: 1, col: 0 },
      { kind: "fire", row: 0, col: 0 },
      { ...fire, result: "hit" },
    ]) {
      expect(reasonOf(applyMove(state, bad)), JSON.stringify(bad)).toBe("invalid_move");
    }
  });

  describe("an answer", () => {
    const waiting = must(play(battle(), 1, { kind: "fire", row: 3, col: 3 }));
    const answer = { kind: "answer", seat: 2, row: 3, col: 3, result: "miss" };

    it("is a move when it has exactly the right fields", () => {
      expect(applyMove(waiting, answer)).toMatchObject({ ok: true });
      expect(applyMove(waiting, { ...answer, result: "hit" })).toMatchObject({ ok: true });
    });

    it("is invalid with another result, a missing field or a field too many", () => {
      for (const bad of [
        { ...answer, result: "destroyed" },
        { ...answer, result: undefined },
        { ...answer, result: "Hit" },
        { ...answer, row: "3" },
        { ...answer, col: undefined },
        { ...answer, extra: true },
        { kind: "answer", seat: 2, row: 3, col: 3 },
      ]) {
        expect(reasonOf(applyMove(waiting, bad)), JSON.stringify(bad)).toBe("invalid_move");
      }
    });

    it("is invalid when the ship is not a name and a short list of cells", () => {
      const sunk = { kind: "answer", seat: 2, row: 3, col: 3, result: "sunk" };
      for (const ship of [
        undefined,
        null,
        "Destroyer",
        [],
        { name: "Destroyer" },
        { cells: [[3, 3], [3, 4]] },
        { name: 5, cells: [[3, 3], [3, 4]] },
        { name: "Destroyer", cells: "33" },
        { name: "Destroyer", cells: [[3, 3, 0], [3, 4]] },
        { name: "Destroyer", cells: [[3, 3], ["3", 4]] },
        { name: "Destroyer", cells: [[3], [3, 4]] },
        { name: "Destroyer", cells: [3, 4] },
        { name: "Destroyer", cells: [[3, 3], [3, 4], [3, 5], [3, 6], [3, 7], [3, 8]] },
        { name: "Destroyer", cells: [[3, 3], [3, 4]], hits: 2 },
      ]) {
        expect(reasonOf(applyMove(waiting, { ...sunk, ship })), JSON.stringify(ship)).toBe("invalid_move");
      }
    });

    it("is invalid when a sunk answer carries a field too many or no ship at all", () => {
      const ship = { name: "Destroyer", cells: [[3, 3], [3, 4]] };
      const sunk = { kind: "answer", seat: 2, row: 3, col: 3, result: "sunk", ship };
      for (const bad of [{ ...sunk, extra: true }, { ...sunk, commit: COMMIT }, { kind: "answer", seat: 2, row: 3, col: 3, result: "sunk" }]) {
        expect(reasonOf(applyMove(waiting, bad)), JSON.stringify(bad)).toBe("invalid_move");
      }
      // The same answer without the extra field is well formed: it gets as far as the rules (nothing was hit yet).
      expect(reasonOf(applyMove(waiting, sunk))).toBe("illegal_move");
    });
  });

  describe("a reveal", () => {
    it("is checked like any other move before the game state is looked at", () => {
      expect(reasonOf(applyMove(battle(), { kind: "reveal", seat: 1, fleet: "x", salt: SALT }))).toBe("invalid_move");
    });
  });
});

/** A small, repeatable random number generator, so a failing game can be replayed. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function randomFleet(rand: () => number): Placement[] {
  for (;;) {
    const taken = new Set<string>();
    const fleet: Placement[] = [];
    let fits = true;
    for (const spec of FLEET) {
      let placed = false;
      for (let attempt = 0; attempt < 100 && !placed; attempt++) {
        const orientation = rand() < 0.5 ? "horizontal" : "vertical";
        const row = Math.floor(rand() * (orientation === "vertical" ? GRID_SIZE - spec.size + 1 : GRID_SIZE));
        const col = Math.floor(rand() * (orientation === "horizontal" ? GRID_SIZE - spec.size + 1 : GRID_SIZE));
        const cells = lineCells(row, col, spec.size, orientation);
        if (cells.some(([r, c]) => taken.has(`${r},${c}`))) continue;
        cells.forEach(([r, c]) => taken.add(`${r},${c}`));
        fleet.push({ name: spec.name, size: spec.size, row, col, orientation });
        placed = true;
      }
      if (!placed) fits = false;
    }
    if (fits) return fleet;
  }
}

describe("random honest games", () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))("seed %i: ends with a winner, with no rejected move, and both reveals honest", (seed) => {
    const rand = seeded(seed);
    const fleets: Record<Seat, Placement[]> = { 1: randomFleet(rand), 2: randomFleet(rand) };
    expect(parseFleet(fleets[1])).toEqual(fleets[1]);
    const first: Seat = rand() < 0.5 ? 1 : 2;
    const open: Record<Seat, Cell[]> = {
      1: Array.from({ length: 100 }, (_, i): Cell => [Math.floor(i / 10), i % 10]),
      2: Array.from({ length: 100 }, (_, i): Cell => [Math.floor(i / 10), i % 10]),
    };

    let state = deepFreeze(battle(first));
    let moves = 0;
    while (state.outcome.kind === "playing") {
      if (++moves > 200) throw new Error("the game did not end");
      const seat = state.turn;
      const choices = open[seat];
      const [cell] = choices.splice(Math.floor(rand() * choices.length), 1);
      state = deepFreeze(shoot(state, seat, cell[0], cell[1], fleets[otherSeat(seat)]));
    }

    expect(state.outcome.kind).toBe("win");
    if (state.outcome.kind !== "win") return;
    const winner = state.outcome.seat;
    const loser = otherSeat(winner);
    expect(state.sunk[winner].map((s) => s.name).sort()).toEqual(FLEET.map((s) => s.name).sort());
    // What was reported sunk is exactly where the ships were.
    for (const sunk of state.sunk[winner]) {
      const real = fleets[loser].find((s) => s.name === sunk.name) as Placement;
      expect(sunk.cells).toEqual(shipCells(real));
    }
    expect(state.shots[winner].filter((s) => s.result !== "miss")).toHaveLength(FLEET_CELLS);
    // The winner never fires twice at one cell and nobody fires after the end.
    for (const seat of [1, 2] as const) {
      const cells = state.shots[seat].map((s) => `${s.row},${s.col}`);
      expect(new Set(cells).size).toBe(cells.length);
      expect(state.shots[seat].every((s) => s.result !== null)).toBe(true);
    }
    // Turns alternate, so the shot counts differ by at most one, and the opener never fires fewer.
    expect(state.shots[first].length - state.shots[otherSeat(first)].length).toBeGreaterThanOrEqual(0);
    expect(state.shots[first].length - state.shots[otherSeat(first)].length).toBeLessThanOrEqual(1);

    for (const seat of [1, 2] as const) state = must(play(state, seat, { kind: "reveal", fleet: fleets[seat], salt: SALT }));
    expect(state.reveals[1]).toMatchObject({ fleet: fleets[1], honest: true });
    expect(state.reveals[2]).toMatchObject({ fleet: fleets[2], honest: true });
  });
});
