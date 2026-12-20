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

/**
 * Moves by one player, with no capture and no man moved, after which the round is a draw.
 * Counted per player's move, so 40 means 20 each. Change it here only.
 */
export const NO_PROGRESS_LIMIT = 40;

/** Seat 1 starts at the bottom and moves up (towards row 0); seat 2 starts at the top and moves down. */
export interface CheckersPiece {
  seat: Seat;
  king: boolean;
}
export type CheckersCell = CheckersPiece | null;
/** `board[row][col]`, row 0 at the top. Pieces sit on the dark squares, where (row + col) is odd. */
export type CheckersBoard = readonly (readonly CheckersCell[])[];
/** Pieces left for each seat. A finished round carries the final count. */
export interface CheckersTally {
  1: number;
  2: number;
}
export interface Square {
  row: number;
  col: number;
}

export interface CheckersState extends DuoState<CheckersTally> {
  board: CheckersBoard;
  /** Pieces in play. */
  pieces: CheckersTally;
  /**
   * Set while the mover is in the middle of a multi-jump: only this piece may move, and only by jumping.
   * The turn stays with the same seat until the chain ends.
   *
   * Jumped pieces leave the board at once. Rulebooks say "at the end of the turn", but with one-step kings
   * that cannot change what is legal: a piece only ever lands two squares along a diagonal, so every square it
   * lands on has the same row and column parity as where it started, while every piece it jumps stands one
   * step off that, on the other parity. A jumped piece can therefore never be landed on and, being gone or
   * not, can never be jumped twice. (Perft totals from the start position match the published ones.)
   */
  mustContinueFrom: Square | null;
  /** Moves since the last capture or man move. At `NO_PROGRESS_LIMIT` the round is drawn. */
  noProgressMoves: number;
  /** The newest hop, for animation and sound. */
  lastMove: { from: Square; to: Square; captured: Square | null; crowned: boolean } | null;
}

export interface CheckersMove {
  seat: Seat;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
}

/** One legal hop. A multi-jump is several of these, one after the other. */
export interface LegalMove {
  from: Square;
  to: Square;
  /** The piece this hop jumps over, or null for a plain step. */
  capture: Square | null;
}

const inside = (row: number, col: number) => row >= 0 && row < SIZE && col >= 0 && col < SIZE;
const kingRow = (seat: Seat) => (seat === 1 ? 0 : SIZE - 1);

export function initialState(first: Seat = 1): CheckersState {
  const grid = Array.from({ length: SIZE }, () => Array<CheckersCell>(SIZE).fill(null));
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if ((row + col) % 2 === 0) continue;
      if (row < 3) grid[row][col] = { seat: 2, king: false };
      else if (row > 4) grid[row][col] = { seat: 1, king: false };
    }
  }
  return {
    board: grid,
    pieces: { 1: 12, 2: 12 },
    turn: first,
    outcome: { kind: "playing" },
    mustContinueFrom: null,
    noProgressMoves: 0,
    lastMove: null,
  };
}

/** The row steps a piece may take: both ways for a king, only forward for a man. */
function rowSteps(piece: CheckersPiece): number[] {
  if (piece.king) return [-1, 1];
  return [piece.seat === 1 ? -1 : 1];
}

function hopsFrom(board: CheckersBoard, row: number, col: number, jumpsOnly: boolean): LegalMove[] {
  const piece = board[row][col];
  if (!piece) return [];
  const from = { row, col };
  const jumps: LegalMove[] = [];
  const steps: LegalMove[] = [];
  for (const dr of rowSteps(piece)) {
    for (const dc of [-1, 1]) {
      const nr = row + dr;
      const nc = col + dc;
      if (!inside(nr, nc)) continue;
      const next = board[nr][nc];
      if (next === null) {
        steps.push({ from, to: { row: nr, col: nc }, capture: null });
        continue;
      }
      const lr = row + 2 * dr;
      const lc = col + 2 * dc;
      if (next.seat !== piece.seat && inside(lr, lc) && board[lr][lc] === null) {
        jumps.push({ from, to: { row: lr, col: lc }, capture: { row: nr, col: nc } });
      }
    }
  }
  return jumpsOnly ? jumps : [...jumps, ...steps];
}

function movesFor(board: CheckersBoard, seat: Seat, mustContinueFrom: Square | null): LegalMove[] {
  if (mustContinueFrom) return hopsFrom(board, mustContinueFrom.row, mustContinueFrom.col, true);
  const jumps: LegalMove[] = [];
  const steps: LegalMove[] = [];
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (board[row][col]?.seat !== seat) continue;
      for (const hop of hopsFrom(board, row, col, false)) {
        (hop.capture ? jumps : steps).push(hop);
      }
    }
  }
  // A capture has to be taken: plain steps only count when no piece can jump.
  return jumps.length > 0 ? jumps : steps;
}

/** Every hop the seat on turn may play now, in reading order of the piece. Empty once the round is over. */
export function legalMoves(state: CheckersState): LegalMove[] {
  if (state.outcome.kind !== "playing") return [];
  return movesFor(state.board, state.turn, state.mustContinueFrom);
}

/** The hops the piece on (row, col) may play now: where the board should offer to put it. */
export function movesFrom(state: CheckersState, row: number, col: number): LegalMove[] {
  return legalMoves(state).filter((m) => m.from.row === row && m.from.col === col);
}

export function countPieces(board: CheckersBoard): CheckersTally {
  const count: CheckersTally = { 1: 0, 2: 0 };
  for (const cells of board) {
    for (const cell of cells) {
      if (cell !== null) count[cell.seat] += 1;
    }
  }
  return count;
}

const MOVE_KEYS = ["seat", "fromRow", "fromCol", "toRow", "toCol"];

/** Accepts exactly `{ seat, fromRow, fromCol, toRow, toCol }`. Anything else is not a move. */
function parseMove(raw: unknown): CheckersMove | null {
  try {
    if (!isRecord(raw)) return null;
    const keys = Object.keys(raw);
    if (keys.length !== MOVE_KEYS.length || !MOVE_KEYS.every((key) => keys.includes(key))) return null;
    const { seat, fromRow, fromCol, toRow, toCol } = raw;
    if (!isSeat(seat)) return null;
    for (const n of [fromRow, fromCol, toRow, toCol]) if (typeof n !== "number") return null;
    return { seat, fromRow, fromCol, toRow, toCol } as CheckersMove;
  } catch {
    // A getter or proxy that throws is not a move either.
    return null;
  }
}

export function applyMove(state: CheckersState, raw: unknown): MoveResult<CheckersState, CheckersTally> {
  const move = parseMove(raw);
  if (!move) return { ok: false, reason: "invalid_move" };
  if (state.outcome.kind !== "playing") return { ok: false, reason: "game_over" };
  if (move.seat !== state.turn) return { ok: false, reason: "not_your_turn" };
  const { seat, fromRow, fromCol, toRow, toCol } = move;
  if ([fromRow, fromCol, toRow, toCol].some((n) => !Number.isInteger(n) || n < 0 || n >= SIZE)) {
    return { ok: false, reason: "out_of_range" };
  }
  if (state.board[toRow][toCol] !== null) return { ok: false, reason: "occupied" };
  // The legal hops belong to the seat on turn, so an empty square, the other player's piece, a light square,
  // a step that goes the wrong way and a piece that is not the one mid-jump are all turned away here.
  const hop = legalMoves(state).find(
    (m) => m.from.row === fromRow && m.from.col === fromCol && m.to.row === toRow && m.to.col === toCol,
  );
  if (!hop) return { ok: false, reason: "illegal_move" };
  const piece = state.board[fromRow][fromCol] as CheckersPiece;

  const grid = state.board.map((cells) => cells.map((cell) => (cell ? { ...cell } : null)));
  const moved = grid[fromRow][fromCol] as CheckersPiece;
  grid[fromRow][fromCol] = null;
  if (hop.capture) grid[hop.capture.row][hop.capture.col] = null;
  // A man that reaches the far row is crowned there and its turn is over, even if a king could jump on.
  const crowned = !moved.king && toRow === kingRow(seat);
  if (crowned) moved.king = true;
  grid[toRow][toCol] = moved;
  const lastMove = { from: hop.from, to: hop.to, captured: hop.capture, crowned };

  const noProgressMoves = hop.capture !== null || !piece.king ? 0 : state.noProgressMoves + 1;
  const pieces = countPieces(grid);

  if (hop.capture && !crowned && hopsFrom(grid, toRow, toCol, true).length > 0) {
    // The jump is not over: the same piece has to keep going, and the same seat keeps the turn.
    const next: CheckersState = {
      board: grid,
      pieces,
      turn: seat,
      outcome: { kind: "playing" },
      mustContinueFrom: { row: toRow, col: toCol },
      noProgressMoves,
      lastMove,
    };
    return { ok: true, state: next, outcome: next.outcome };
  }

  const opponent = otherSeat(seat);
  let outcome: Outcome<CheckersTally> = { kind: "playing" };
  if (movesFor(grid, opponent, null).length === 0) outcome = { kind: "win", seat, line: { ...pieces } };
  else if (noProgressMoves >= NO_PROGRESS_LIMIT) outcome = { kind: "draw" };

  const next: CheckersState = {
    board: grid,
    pieces,
    turn: opponent,
    outcome,
    mustContinueFrom: null,
    noProgressMoves,
    lastMove,
  };
  return { ok: true, state: next, outcome };
}

export const checkers: DuoEngine<CheckersState, CheckersTally> = { initialState, applyMove };
