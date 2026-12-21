import {
  isRecord,
  isSeat,
  otherSeat,
  type DuoEngine,
  type DuoState,
  type MoveResult,
  type Outcome,
  type Rejection,
  type Seat,
} from "./types";

/**
 * Battleship, with the fleets kept out of the shared state.
 *
 * Nobody can check a hit or a miss for the other player: the fleet is on their device only. So the engine
 * never sees a fleet while a round is on. It keeps what both players may know (the shots, the answers, the
 * ships reported sunk) and checks that the answers agree with each other. Each player commits to a fleet
 * with a hash before the first shot (`ready`), answers the other player's shots from their own device
 * (`answer`), and shows the fleet when the round is over (`reveal`). A reveal replays every shot against the
 * fleet, so an answer that was not true is caught afterwards.
 *
 * A turn is two moves. The shooter fires, which hands the turn to the other player; that player's device
 * answers, and since the turn is theirs already, they fire next.
 */

export const GRID_SIZE = 10;

/** The standard fleet. A fleet is these five ships and no others. */
export const FLEET = [
  { name: "Carrier", size: 5 },
  { name: "Battleship", size: 4 },
  { name: "Cruiser", size: 3 },
  { name: "Submarine", size: 3 },
  { name: "Destroyer", size: 2 },
] as const;

/** Cells a whole fleet covers. */
export const FLEET_CELLS = FLEET.reduce((sum, ship) => sum + ship.size, 0);

export type Orientation = "horizontal" | "vertical";

/** `[row, col]`, row 0 at the top. */
export type Cell = [number, number];

/** A ship on the board: `size` cells from (row, col), going right or down. */
export interface Placement {
  name: string;
  size: number;
  row: number;
  col: number;
  orientation: Orientation;
}

export type ShotResult = "miss" | "hit" | "sunk";

/** A shot and, once the other player has answered, what it did. */
export interface Shot {
  row: number;
  col: number;
  result: ShotResult | null;
}

/** A ship the defender reported sunk. `cells` are in reading order. */
export interface SunkShip {
  name: string;
  cells: Cell[];
}

export interface Reveal {
  fleet: Placement[];
  salt: string;
  /** False when some answer the player gave does not match the fleet they showed. */
  honest: boolean;
}

/** Ships each seat has sunk. */
export interface BattleshipTally {
  1: number;
  2: number;
}

/** The newest shot or answer, for sound and for ringing the cell. `by` is the shooter in both. */
export type LastEvent =
  | { kind: "fire"; by: Seat; row: number; col: number }
  | { kind: "answer"; by: Seat; row: number; col: number; result: ShotResult; ship: SunkShip | null };

export interface BattleshipState extends DuoState<BattleshipTally> {
  /** Fleets are being committed (online only), or shots are being fired. */
  phase: "setup" | "battle";
  /** Each seat's fleet commitment, null until that seat is ready. */
  commits: { 1: string | null; 2: string | null };
  /** `shots[seat]` are the shots that seat fired, in order. */
  shots: { 1: readonly Shot[]; 2: readonly Shot[] };
  /** `sunk[seat]` are the ships that seat has sunk. */
  sunk: { 1: readonly SunkShip[]; 2: readonly SunkShip[] };
  /** A shot that has no answer yet. */
  pending: { by: Seat; row: number; col: number } | null;
  last: LastEvent | null;
  /** Fleets shown once the round is over. */
  reveals: { 1: Reveal | null; 2: Reveal | null };
}

const inside = (row: number, col: number) =>
  Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE;

const key = (row: number, col: number) => `${row},${col}`;

/** The cells a ship of `size` covers, going right (horizontal) or down (vertical). */
export function lineCells(row: number, col: number, size: number, orientation: Orientation): Cell[] {
  return Array.from({ length: size }, (_, i): Cell => (orientation === "vertical" ? [row + i, col] : [row, col + i]));
}

export const shipCells = (ship: Placement): Cell[] => lineCells(ship.row, ship.col, ship.size, ship.orientation);

/** Whether the keys of `raw` are exactly `keys`: no more, no fewer. */
function hasExactKeys(raw: Record<string, unknown>, keys: readonly string[]): boolean {
  const present = Object.keys(raw);
  return present.length === keys.length && keys.every((k) => present.includes(k));
}

const PLACEMENT_KEYS = ["name", "size", "row", "col", "orientation"];

/**
 * A fleet checked down to the last field: the five standard ships, each once, with its real size, on the
 * board and not sharing a cell with another ship (ships may sit side by side). Returns it in standard
 * order with fresh objects, so the same fleet always has the same JSON. Anything else is null.
 */
export function parseFleet(raw: unknown): Placement[] | null {
  try {
    if (!Array.isArray(raw) || raw.length !== FLEET.length) return null;
    const taken = new Set<string>();
    const byName = new Map<string, Placement>();
    for (const item of raw) {
      if (!isRecord(item) || !hasExactKeys(item, PLACEMENT_KEYS)) return null;
      const { name, size, row, col, orientation } = item;
      const spec = FLEET.find((s) => s.name === name);
      if (!spec || byName.has(spec.name) || size !== spec.size) return null;
      if (orientation !== "horizontal" && orientation !== "vertical") return null;
      if (typeof row !== "number" || typeof col !== "number") return null;
      for (const [r, c] of lineCells(row, col, spec.size, orientation)) {
        if (!inside(r, c) || taken.has(key(r, c))) return null;
        taken.add(key(r, c));
      }
      byName.set(spec.name, { name: spec.name, size: spec.size, row, col, orientation });
    }
    return FLEET.map((s) => byName.get(s.name) as Placement);
  } catch {
    // A getter or proxy that throws is not a fleet either.
    return null;
  }
}

/** What a shot at (row, col) does to `fleet`, given the cells already shot at. Only the ship under the shot counts. */
export function expectedAnswer(
  fleet: readonly Placement[],
  earlier: readonly (readonly [number, number])[],
  row: number,
  col: number,
): { result: ShotResult; ship: SunkShip | null } {
  const ship = fleet.find((s) => shipCells(s).some(([r, c]) => r === row && c === col));
  if (!ship) return { result: "miss", ship: null };
  const shot = new Set(earlier.map(([r, c]) => key(r, c)));
  shot.add(key(row, col));
  const cells = shipCells(ship);
  if (!cells.every(([r, c]) => shot.has(key(r, c)))) return { result: "hit", ship: null };
  return { result: "sunk", ship: { name: ship.name, cells } };
}

/** The `answer` move for a shot, as the defender's device plays it. `shots` are the cells the shooter already fired at. */
export function answerFor(
  fleet: readonly Placement[],
  shots: readonly { row: number; col: number }[],
  row: number,
  col: number,
): { kind: "answer"; row: number; col: number; result: ShotResult; ship?: SunkShip } {
  const { result, ship } = expectedAnswer(
    fleet,
    shots.map((s): Cell => [s.row, s.col]),
    row,
    col,
  );
  return ship ? { kind: "answer", row, col, result, ship } : { kind: "answer", row, col, result };
}

// ---- Moves ----------------------------------------------------------------------------------------------

interface SunkClaim {
  name: string;
  cells: Cell[];
}

type Move =
  | { kind: "ready"; seat: Seat; commit: string }
  | { kind: "fire"; seat: Seat; row: number; col: number }
  | { kind: "answer"; seat: Seat; row: number; col: number; result: ShotResult; ship: SunkClaim | null }
  | { kind: "reveal"; seat: Seat; fleet: Placement[]; salt: string };

export const COMMIT_PATTERN = /^[0-9a-f]{64}$/;
export const SALT_PATTERN = /^[0-9a-f]{16,64}$/;

function parseCells(raw: unknown): Cell[] | null {
  if (!Array.isArray(raw) || raw.length > Math.max(...FLEET.map((s) => s.size))) return null;
  const cells: Cell[] = [];
  for (const pair of raw) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "number" || typeof pair[1] !== "number") return null;
    cells.push([pair[0], pair[1]]);
  }
  return cells;
}

/** Accepts exactly the fields of one of the four moves. Anything else is not a move. */
function parseMove(raw: unknown): Move | null {
  try {
    if (!isRecord(raw)) return null;
    const { kind, seat } = raw;
    if (!isSeat(seat)) return null;

    if (kind === "ready") {
      if (!hasExactKeys(raw, ["kind", "seat", "commit"])) return null;
      const { commit } = raw;
      return typeof commit === "string" && COMMIT_PATTERN.test(commit) ? { kind, seat, commit } : null;
    }
    if (kind === "fire") {
      if (!hasExactKeys(raw, ["kind", "seat", "row", "col"])) return null;
      const { row, col } = raw;
      return typeof row === "number" && typeof col === "number" ? { kind, seat, row, col } : null;
    }
    if (kind === "answer") {
      const { row, col, result } = raw;
      if (typeof row !== "number" || typeof col !== "number") return null;
      if (result === "miss" || result === "hit") {
        return hasExactKeys(raw, ["kind", "seat", "row", "col", "result"]) ? { kind, seat, row, col, result, ship: null } : null;
      }
      if (result !== "sunk" || !hasExactKeys(raw, ["kind", "seat", "row", "col", "result", "ship"])) return null;
      const { ship } = raw;
      if (!isRecord(ship) || !hasExactKeys(ship, ["name", "cells"]) || typeof ship.name !== "string") return null;
      const cells = parseCells(ship.cells);
      return cells ? { kind, seat, row, col, result, ship: { name: ship.name, cells } } : null;
    }
    if (kind === "reveal") {
      if (!hasExactKeys(raw, ["kind", "seat", "fleet", "salt"])) return null;
      const fleet = parseFleet(raw.fleet);
      const { salt } = raw;
      return fleet && typeof salt === "string" && SALT_PATTERN.test(salt) ? { kind, seat, fleet, salt } : null;
    }
    return null;
  } catch {
    return null;
  }
}

const reject = (reason: Rejection): { ok: false; reason: Rejection } => ({ ok: false, reason });

const sortCells = (cells: readonly Cell[]): Cell[] => [...cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/** True for cells that sit in one row or one column with no gaps. */
function isStraightLine(cells: readonly Cell[]): boolean {
  const sorted = sortCells(cells);
  const sameRow = sorted.every(([r]) => r === sorted[0][0]);
  const sameCol = sorted.every(([, c]) => c === sorted[0][1]);
  if (sameRow) return sorted.every(([, c], i) => c === sorted[0][1] + i);
  if (sameCol) return sorted.every(([r], i) => r === sorted[0][0] + i);
  return false;
}

const sameCells = (a: readonly Cell[], b: readonly Cell[]) =>
  a.length === b.length && a.every(([r, c], i) => r === b[i][0] && c === b[i][1]);

/**
 * Whether every answer the player gave about this fleet is what the fleet says: replay the shots one by one.
 * `sunk` are the ships the shooter has been told are sunk. A round only ends on an answer, so by the time a
 * fleet is shown every shot has one.
 */
function answersMatch(fleet: readonly Placement[], shots: readonly Shot[], sunk: readonly SunkShip[]): boolean {
  const earlier: Cell[] = [];
  for (const shot of shots) {
    const want = expectedAnswer(fleet, earlier, shot.row, shot.col);
    if (want.result !== shot.result) return false;
    if (want.ship) {
      const told = sunk.find((s) => s.cells.some(([r, c]) => r === shot.row && c === shot.col));
      if (!told || told.name !== want.ship.name || !sameCells(told.cells, want.ship.cells)) return false;
    }
    earlier.push([shot.row, shot.col]);
  }
  return true;
}

export function initialState(first: Seat = 1, local = false): BattleshipState {
  return {
    phase: local ? "battle" : "setup",
    turn: first,
    outcome: { kind: "playing" },
    commits: { 1: null, 2: null },
    shots: { 1: [], 2: [] },
    sunk: { 1: [], 2: [] },
    pending: null,
    last: null,
    reveals: { 1: null, 2: null },
  };
}

const ok = (state: BattleshipState): MoveResult<BattleshipState, BattleshipTally> => ({
  ok: true,
  state,
  outcome: state.outcome,
});

export function applyMove(state: BattleshipState, raw: unknown): MoveResult<BattleshipState, BattleshipTally> {
  const move = parseMove(raw);
  if (!move) return reject("invalid_move");
  const { seat } = move;

  // Once the round has a result the only move left is showing the fleet.
  if (move.kind === "reveal") {
    if (state.outcome.kind === "playing" || state.reveals[seat] !== null) return reject("illegal_move");
    const honest = answersMatch(move.fleet, state.shots[otherSeat(seat)], state.sunk[otherSeat(seat)]);
    return ok({ ...state, reveals: { ...state.reveals, [seat]: { fleet: move.fleet, salt: move.salt, honest } } });
  }
  if (state.outcome.kind !== "playing") return reject("game_over");

  if (move.kind === "ready") {
    if (state.phase !== "setup" || state.commits[seat] !== null) return reject("illegal_move");
    const commits = { ...state.commits, [seat]: move.commit };
    const bothReady = commits[1] !== null && commits[2] !== null;
    return ok({ ...state, commits, phase: bothReady ? "battle" : "setup" });
  }

  if (state.phase !== "battle") return reject("illegal_move");

  if (move.kind === "fire") {
    if (seat !== state.turn) return reject("not_your_turn");
    // The turn is with the player who has to answer, so this is the answerer jumping ahead.
    if (state.pending !== null) return reject("illegal_move");
    const { row, col } = move;
    if (!inside(row, col)) return reject("out_of_range");
    if (state.shots[seat].some((s) => s.row === row && s.col === col)) return reject("occupied");
    return ok({
      ...state,
      turn: otherSeat(seat),
      shots: { ...state.shots, [seat]: [...state.shots[seat], { row, col, result: null }] },
      pending: { by: seat, row, col },
      last: { kind: "fire", by: seat, row, col },
    });
  }

  // An answer. It comes from the player who was shot at, about the shot waiting for one.
  const { pending } = state;
  if (pending === null) return reject("illegal_move");
  if (seat !== otherSeat(pending.by)) return reject("not_your_turn");
  const { row, col, result, ship } = move;
  if (!inside(row, col)) return reject("out_of_range");
  if (row !== pending.row || col !== pending.col) return reject("illegal_move");

  const shooter = pending.by;
  const fired = state.shots[shooter];
  const landed = fired.filter((s) => s.result === "hit" || s.result === "sunk").length;
  // A fleet has only so many cells to hit.
  if (result !== "miss" && landed >= FLEET_CELLS) return reject("illegal_move");

  let sunkShip: SunkShip | null = null;
  if (result === "sunk" && ship) {
    const spec = FLEET.find((s) => s.name === ship.name);
    if (!spec || ship.cells.length !== spec.size) return reject("illegal_move");
    if (ship.cells.some(([r, c]) => !inside(r, c))) return reject("out_of_range");
    if (!isStraightLine(ship.cells)) return reject("illegal_move");
    const cells = sortCells(ship.cells);
    if (!cells.some(([r, c]) => r === row && c === col)) return reject("illegal_move");
    // A ship goes down once, and cells of a ship that already went down belong to it alone.
    if (state.sunk[shooter].some((s) => s.name === spec.name)) return reject("illegal_move");
    const gone = new Set(state.sunk[shooter].flatMap((s) => s.cells.map(([r, c]) => key(r, c))));
    if (cells.some(([r, c]) => gone.has(key(r, c)))) return reject("illegal_move");
    // Every other cell of the ship must already have been shot at and answered with a hit.
    const answeredHit = new Set(fired.filter((s) => s.result === "hit").map((s) => key(s.row, s.col)));
    if (cells.some(([r, c]) => !(r === row && c === col) && !answeredHit.has(key(r, c)))) return reject("illegal_move");
    sunkShip = { name: spec.name, cells };
  }

  const shots = fired.map((s) => (s.row === row && s.col === col ? { ...s, result } : s));
  const sunk = sunkShip ? [...state.sunk[shooter], sunkShip] : state.sunk[shooter];
  const next: BattleshipState = {
    ...state,
    shots: { ...state.shots, [shooter]: shots },
    sunk: { ...state.sunk, [shooter]: sunk },
    pending: null,
    last: { kind: "answer", by: shooter, row, col, result, ship: sunkShip },
  };
  if (sunk.length === FLEET.length) {
    const outcome: Outcome<BattleshipTally> = {
      kind: "win",
      seat: shooter,
      line: { 1: next.sunk[1].length, 2: next.sunk[2].length },
    };
    return ok({ ...next, outcome });
  }
  return ok(next);
}

export interface BattleshipOptions {
  /**
   * Two players on one device. Both fleets stay in the component, so there is nothing to commit and the round
   * starts in battle.
   */
  local?: boolean;
}

export function createBattleshipEngine({ local = false }: BattleshipOptions = {}): DuoEngine<BattleshipState, BattleshipTally> {
  return { initialState: (first: Seat = 1) => initialState(first, local), applyMove };
}

/** Two players online, each with a committed fleet. */
export const battleship = createBattleshipEngine();
/** Two players on one device. */
export const battleshipLocal = createBattleshipEngine({ local: true });
