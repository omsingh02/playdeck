/**
 * Shared vocabulary for two-player turn games.
 *
 * An engine is a pair of pure functions. `initialState` builds a fresh board and
 * `applyMove` returns the next state or says why it refused. Nothing here touches
 * React, timers or the network, so the same rules run for a local tap and for a
 * move that arrived from the other player.
 */

/** The two players. The host of an online room is seat 1, the guest seat 2. */
export type Seat = 1 | 2;

export const isSeat = (value: unknown): value is Seat => value === 1 || value === 2;

export const otherSeat = (seat: Seat): Seat => (seat === 1 ? 2 : 1);

export type Outcome<Line> =
  | { kind: "playing" }
  | { kind: "win"; seat: Seat; line: Line }
  | { kind: "draw" };

export type Rejection =
  /** The payload is not shaped like a move for this game. */
  | "invalid_move"
  /** The round already has a result. */
  | "game_over"
  /** The move names a seat that is not on turn. */
  | "not_your_turn"
  /** The cell or column does not exist. */
  | "out_of_range"
  /** The cell already holds a mark, or the line is already drawn. */
  | "occupied"
  /** The column has no room left. */
  | "column_full"
  /** The cell is free and on the board, but the rules do not allow the move (a Reversi move that flips nothing). */
  | "illegal_move";

export type MoveResult<State, Line> =
  | { ok: true; state: State; outcome: Outcome<Line> }
  | { ok: false; reason: Rejection };

/** What `useDuoSession` needs from a game's state. */
export interface DuoState<Line> {
  /** Whose move it is. Meaningless once `outcome` is not "playing". */
  turn: Seat;
  outcome: Outcome<Line>;
}

export interface DuoEngine<State extends DuoState<Line>, Line> {
  /** A fresh round. `first` is the seat that moves first. */
  initialState(first?: Seat): State;
  /**
   * Applies one move. `move` is deliberately `unknown`: it may have come off the
   * wire, so the engine checks every field and never throws or mutates `state`.
   */
  applyMove(state: State, move: unknown): MoveResult<State, Line>;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
