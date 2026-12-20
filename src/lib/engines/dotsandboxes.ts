import {
  isRecord,
  isSeat,
  otherSeat,
  type DuoEngine,
  type DuoState,
  type MoveResult,
  type Outcome,
  type Seat,
} from "./types";

/** Dots along one side. Five dots make a four by four field of boxes. */
export const GRID = 5;
export const BOXES_PER_SIDE = GRID - 1;
export const TOTAL_BOXES = BOXES_PER_SIDE * BOXES_PER_SIDE;

/** "h" joins two dots side by side, "v" joins two dots one above the other. */
export type LineType = "h" | "v";

/**
 * A line is named by the dot it starts from, the top or left end. A horizontal line has
 * `row` 0 to 4 and `col` 0 to 3. A vertical line has `row` 0 to 3 and `col` 0 to 4.
 */
export interface DotsLine {
  type: LineType;
  row: number;
  col: number;
}

/** Boxes taken by each seat. A finished round carries the final count. */
export interface DotsTally {
  1: number;
  2: number;
}

export interface DotsState extends DuoState<DotsTally> {
  /** Every line drawn so far, by `lineKey`, with the seat that drew it. */
  lines: Readonly<Record<string, Seat>>;
  /** Every box taken so far, by `boxKey`, with its owner. */
  boxes: Readonly<Record<string, Seat>>;
  scores: DotsTally;
  /** The line drawn last. */
  lastMove: DotsLine | null;
  /** The boxes the newest line closed, as `boxKey`s. Empty when it closed none. */
  completed: readonly string[];
}

export interface DotsMove extends DotsLine {
  seat: Seat;
}

export const lineKey = ({ type, row, col }: DotsLine) => `${type}-${row}-${col}`;
export const boxKey = (row: number, col: number) => `${row}-${col}`;

export function initialState(first: Seat = 1): DotsState {
  return {
    lines: {},
    boxes: {},
    scores: { 1: 0, 2: 0 },
    turn: first,
    outcome: { kind: "playing" },
    lastMove: null,
    completed: [],
  };
}

const isWhole = (n: number) => Number.isInteger(n);

function lineExists({ type, row, col }: DotsLine): boolean {
  if (!isWhole(row) || !isWhole(col)) return false;
  return type === "h"
    ? row >= 0 && row < GRID && col >= 0 && col < BOXES_PER_SIDE
    : row >= 0 && row < BOXES_PER_SIDE && col >= 0 && col < GRID;
}

/** The one or two boxes a line forms a side of. A line on the edge borders just one. */
function boxesBeside({ type, row, col }: DotsLine): [number, number][] {
  const beside: [number, number][] = type === "h" ? [[row - 1, col], [row, col]] : [[row, col - 1], [row, col]];
  return beside.filter(([r, c]) => r >= 0 && r < BOXES_PER_SIDE && c >= 0 && c < BOXES_PER_SIDE);
}

function isClosed(lines: Readonly<Record<string, Seat>>, row: number, col: number): boolean {
  return (
    lineKey({ type: "h", row, col }) in lines &&
    lineKey({ type: "h", row: row + 1, col }) in lines &&
    lineKey({ type: "v", row, col }) in lines &&
    lineKey({ type: "v", row, col: col + 1 }) in lines
  );
}

/** Accepts exactly `{ seat, type, row, col }`. Anything else is not a move. */
function parseMove(raw: unknown): DotsMove | null {
  try {
    if (!isRecord(raw)) return null;
    const keys = Object.keys(raw);
    if (keys.length !== 4) return null;
    for (const key of ["seat", "type", "row", "col"]) if (!keys.includes(key)) return null;
    const { seat, type, row, col } = raw;
    if (!isSeat(seat) || (type !== "h" && type !== "v")) return null;
    if (typeof row !== "number" || typeof col !== "number") return null;
    return { seat, type, row, col };
  } catch {
    // A getter or proxy that throws is not a move either.
    return null;
  }
}

function finalOutcome(scores: DotsTally): Outcome<DotsTally> {
  if (scores[1] === scores[2]) return { kind: "draw" };
  return { kind: "win", seat: scores[1] > scores[2] ? 1 : 2, line: { ...scores } };
}

export function applyMove(state: DotsState, raw: unknown): MoveResult<DotsState, DotsTally> {
  const move = parseMove(raw);
  if (!move) return { ok: false, reason: "invalid_move" };
  if (state.outcome.kind !== "playing") return { ok: false, reason: "game_over" };
  if (move.seat !== state.turn) return { ok: false, reason: "not_your_turn" };
  if (!lineExists(move)) return { ok: false, reason: "out_of_range" };
  const key = lineKey(move);
  if (key in state.lines) return { ok: false, reason: "occupied" };

  const lines = { ...state.lines, [key]: move.seat };
  // A box can only have been closed by this line, because it was the last side missing.
  const completed = boxesBeside(move)
    .filter(([row, col]) => isClosed(lines, row, col))
    .map(([row, col]) => boxKey(row, col));
  const boxes = { ...state.boxes };
  for (const owned of completed) boxes[owned] = move.seat;

  const scores: DotsTally = { ...state.scores, [move.seat]: state.scores[move.seat] + completed.length };
  const outcome: Outcome<DotsTally> =
    scores[1] + scores[2] === TOTAL_BOXES ? finalOutcome(scores) : { kind: "playing" };

  return {
    ok: true,
    state: {
      lines,
      boxes,
      scores,
      // Closing a box earns another line. Closing none hands the turn over.
      turn: completed.length > 0 ? move.seat : otherSeat(move.seat),
      outcome,
      lastMove: { type: move.type, row: move.row, col: move.col },
      completed,
    },
    outcome,
  };
}

export const dotsAndBoxes: DuoEngine<DotsState, DotsTally> = { initialState, applyMove };
