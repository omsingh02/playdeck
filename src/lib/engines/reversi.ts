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

export const SIZE = 8;

export type ReversiCell = Seat | null;
/** `board[row][col]`, row 0 at the top. */
export type ReversiBoard = readonly (readonly ReversiCell[])[];
/** Discs on the board for each seat. A finished round carries the final count. */
export interface ReversiTally {
  1: number;
  2: number;
}

export interface ReversiState extends DuoState<ReversiTally> {
  board: ReversiBoard;
  discs: ReversiTally;
  /** The discs the newest move turned over, as "row,col". The new disc itself is not in here. */
  flipped: readonly string[];
  /** Where the newest disc went. */
  lastMove: { row: number; col: number } | null;
  /** The seat that had no move after the newest one and so lost its turn. */
  passed: Seat | null;
}

export interface ReversiMove {
  seat: Seat;
  row: number;
  col: number;
}

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];

const inside = (row: number, col: number) => row >= 0 && row < SIZE && col >= 0 && col < SIZE;

export function initialState(first: Seat = 1): ReversiState {
  const grid = Array.from({ length: SIZE }, () => Array<ReversiCell>(SIZE).fill(null));
  grid[3][3] = 2;
  grid[3][4] = 1;
  grid[4][3] = 1;
  grid[4][4] = 2;
  return {
    board: grid,
    discs: { 1: 2, 2: 2 },
    turn: first,
    outcome: { kind: "playing" },
    flipped: [],
    lastMove: null,
    passed: null,
  };
}

/** Every disc `seat` would turn over by playing at (row, col). Empty when the move is not allowed. */
export function discsFlippedBy(board: ReversiBoard, row: number, col: number, seat: Seat): [number, number][] {
  if (!inside(row, col) || board[row][col] !== null) return [];
  const opponent = otherSeat(seat);
  const turned: [number, number][] = [];
  for (const [dr, dc] of DIRECTIONS) {
    const run: [number, number][] = [];
    let r = row + dr;
    let c = col + dc;
    while (inside(r, c) && board[r][c] === opponent) {
      run.push([r, c]);
      r += dr;
      c += dc;
    }
    // A run only turns over when one of the player's own discs closes it off.
    if (run.length > 0 && inside(r, c) && board[r][c] === seat) turned.push(...run);
  }
  return turned;
}

/** Every cell where `seat` could play, in reading order. */
export function legalMoves(board: ReversiBoard, seat: Seat): [number, number][] {
  const moves: [number, number][] = [];
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (discsFlippedBy(board, row, col, seat).length > 0) moves.push([row, col]);
    }
  }
  return moves;
}

export function countDiscs(board: ReversiBoard): ReversiTally {
  const count: ReversiTally = { 1: 0, 2: 0 };
  for (const row of board) {
    for (const cell of row) {
      if (cell !== null) count[cell] += 1;
    }
  }
  return count;
}

/** Accepts exactly `{ seat, row, col }`. Anything else is not a move. */
function parseMove(raw: unknown): ReversiMove | null {
  try {
    if (!isRecord(raw)) return null;
    const keys = Object.keys(raw);
    if (keys.length !== 3 || !keys.includes("seat") || !keys.includes("row") || !keys.includes("col")) return null;
    const { seat, row, col } = raw;
    if (!isSeat(seat) || typeof row !== "number" || typeof col !== "number") return null;
    return { seat, row, col };
  } catch {
    // A getter or proxy that throws is not a move either.
    return null;
  }
}

function finalOutcome(discs: ReversiTally): Outcome<ReversiTally> {
  if (discs[1] === discs[2]) return { kind: "draw" };
  return { kind: "win", seat: discs[1] > discs[2] ? 1 : 2, line: { ...discs } };
}

export function applyMove(state: ReversiState, raw: unknown): MoveResult<ReversiState, ReversiTally> {
  const move = parseMove(raw);
  if (!move) return { ok: false, reason: "invalid_move" };
  if (state.outcome.kind !== "playing") return { ok: false, reason: "game_over" };
  if (move.seat !== state.turn) return { ok: false, reason: "not_your_turn" };
  const { seat, row, col } = move;
  if (!Number.isInteger(row) || !Number.isInteger(col) || !inside(row, col)) {
    return { ok: false, reason: "out_of_range" };
  }
  if (state.board[row][col] !== null) return { ok: false, reason: "occupied" };
  const turned = discsFlippedBy(state.board, row, col, seat);
  if (turned.length === 0) return { ok: false, reason: "illegal_move" };

  const grid = state.board.map((r) => r.slice()) as ReversiCell[][];
  grid[row][col] = seat;
  for (const [r, c] of turned) grid[r][c] = seat;
  const discs = countDiscs(grid);

  // The opponent moves next. With no move they pass, and the same seat plays again.
  // With no move for either seat the round is over, even if the board is not full.
  const opponent = otherSeat(seat);
  let turn: Seat = opponent;
  let passed: Seat | null = null;
  let outcome: Outcome<ReversiTally> = { kind: "playing" };
  if (legalMoves(grid, opponent).length === 0) {
    if (legalMoves(grid, seat).length > 0) {
      turn = seat;
      passed = opponent;
    } else {
      outcome = finalOutcome(discs);
    }
  }

  return {
    ok: true,
    state: {
      board: grid,
      discs,
      turn,
      outcome,
      flipped: turned.map(([r, c]) => `${r},${c}`),
      lastMove: { row, col },
      passed,
    },
    outcome,
  };
}

export const reversi: DuoEngine<ReversiState, ReversiTally> = { initialState, applyMove };
