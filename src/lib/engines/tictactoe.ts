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

export type TttCell = Seat | null;
/** Three cell indexes, ascending. */
export type TttLine = readonly number[];

export interface TttState extends DuoState<TttLine> {
  /** Row-major, index 0 is the top-left cell. */
  board: readonly TttCell[];
  /** The cell the newest mark went into, for the chalk-dust effect. */
  lastIndex: number | null;
}

export interface TttMove {
  seat: Seat;
  index: number;
}

const CELLS = 9;

export const TTT_LINES: readonly TttLine[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export function initialState(first: Seat = 1): TttState {
  return { board: Array<TttCell>(CELLS).fill(null), turn: first, outcome: { kind: "playing" }, lastIndex: null };
}

/** Accepts exactly `{ seat, index }`. Anything else is not a move. */
function parseMove(raw: unknown): TttMove | null {
  try {
    if (!isRecord(raw)) return null;
    const keys = Object.keys(raw);
    if (keys.length !== 2 || !keys.includes("seat") || !keys.includes("index")) return null;
    const { seat, index } = raw;
    if (!isSeat(seat) || typeof index !== "number") return null;
    return { seat, index };
  } catch {
    // A getter or proxy that throws is not a move either.
    return null;
  }
}

function judge(board: readonly TttCell[], seat: Seat): Outcome<TttLine> {
  for (const line of TTT_LINES) {
    if (line.every((i) => board[i] === seat)) return { kind: "win", seat, line: [...line] };
  }
  // A win on the last cell was caught above, so a full board here is a draw.
  return board.every((cell) => cell !== null) ? { kind: "draw" } : { kind: "playing" };
}

export function applyMove(state: TttState, raw: unknown): MoveResult<TttState, TttLine> {
  const move = parseMove(raw);
  if (!move) return { ok: false, reason: "invalid_move" };
  if (state.outcome.kind !== "playing") return { ok: false, reason: "game_over" };
  if (move.seat !== state.turn) return { ok: false, reason: "not_your_turn" };
  if (!Number.isInteger(move.index) || move.index < 0 || move.index >= CELLS) {
    return { ok: false, reason: "out_of_range" };
  }
  if (state.board[move.index] !== null) return { ok: false, reason: "occupied" };

  const board = state.board.slice();
  board[move.index] = move.seat;
  const outcome = judge(board, move.seat);
  return { ok: true, state: { board, turn: otherSeat(move.seat), outcome, lastIndex: move.index }, outcome };
}

export const ticTacToe: DuoEngine<TttState, TttLine> = { initialState, applyMove };
