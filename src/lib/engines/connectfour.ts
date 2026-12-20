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

export const ROWS = 6;
export const COLS = 7;

export type C4Cell = Seat | null;
/** `board[row][col]`, row 0 is the top and row 5 the bottom, where discs land first. */
export type C4Board = readonly (readonly C4Cell[])[];
/** The cells of a winning run, in reading order. Usually four; more if one drop joins two groups. */
export type C4Line = readonly (readonly [row: number, col: number])[];

export interface C4State extends DuoState<C4Line> {
  board: C4Board;
  /** Where the newest disc landed, for the drop animation and sound. */
  lastMove: { row: number; col: number } | null;
}

export interface C4Move {
  seat: Seat;
  col: number;
}

export function initialState(first: Seat = 1): C4State {
  return {
    board: Array.from({ length: ROWS }, () => Array<C4Cell>(COLS).fill(null)),
    turn: first,
    outcome: { kind: "playing" },
    lastMove: null,
  };
}

/** The row a disc dropped in `col` would land in, or -1 when the column is full. */
export function lowestOpenRow(board: C4Board, col: number): number {
  for (let row = ROWS - 1; row >= 0; row--) {
    if (board[row][col] === null) return row;
  }
  return -1;
}

/** Accepts exactly `{ seat, col }`. Anything else is not a move. */
function parseMove(raw: unknown): C4Move | null {
  try {
    if (!isRecord(raw)) return null;
    const keys = Object.keys(raw);
    if (keys.length !== 2 || !keys.includes("seat") || !keys.includes("col")) return null;
    const { seat, col } = raw;
    if (!isSeat(seat) || typeof col !== "number") return null;
    return { seat, col };
  } catch {
    // A getter or proxy that throws is not a move either.
    return null;
  }
}

const DIRECTIONS = [
  [0, 1], // across
  [1, 0], // down
  [1, 1], // down-right
  [1, -1], // down-left
] as const;

/** The run of four or more through (row, col) that the new disc completes, if any. */
function findWin(board: C4Board, row: number, col: number, seat: Seat): C4Line | null {
  const owns = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === seat;
  for (const [dr, dc] of DIRECTIONS) {
    const cells: [number, number][] = [[row, col]];
    for (let i = 1; owns(row + dr * i, col + dc * i); i++) cells.push([row + dr * i, col + dc * i]);
    for (let i = 1; owns(row - dr * i, col - dc * i); i++) cells.push([row - dr * i, col - dc * i]);
    if (cells.length >= 4) return cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  return null;
}

export function applyMove(state: C4State, raw: unknown): MoveResult<C4State, C4Line> {
  const move = parseMove(raw);
  if (!move) return { ok: false, reason: "invalid_move" };
  if (state.outcome.kind !== "playing") return { ok: false, reason: "game_over" };
  if (move.seat !== state.turn) return { ok: false, reason: "not_your_turn" };
  if (!Number.isInteger(move.col) || move.col < 0 || move.col >= COLS) {
    return { ok: false, reason: "out_of_range" };
  }
  const row = lowestOpenRow(state.board, move.col);
  if (row === -1) return { ok: false, reason: "column_full" };

  const board = state.board.map((cells, r) =>
    r === row ? cells.map((cell, c) => (c === move.col ? move.seat : cell)) : cells,
  );
  const line = findWin(board, row, move.col, move.seat);
  // Checked before the full-board draw, so a winning last disc still wins.
  const outcome: Outcome<C4Line> = line
    ? { kind: "win", seat: move.seat, line }
    : board[0].every((cell) => cell !== null)
      ? { kind: "draw" }
      : { kind: "playing" };

  return {
    ok: true,
    state: { board, turn: otherSeat(move.seat), outcome, lastMove: { row, col: move.col } },
    outcome,
  };
}

export const connectFour: DuoEngine<C4State, C4Line> = { initialState, applyMove };
