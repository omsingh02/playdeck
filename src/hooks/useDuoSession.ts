import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isRecord, otherSeat, type DuoEngine, type DuoState, type MoveResult, type Seat } from "@/lib/engines/types";

/**
 * Where a rematch stands between the two players.
 *  - none      nobody has asked
 *  - asked     this player asked and is waiting
 *  - offered   the other player asked and this player has not answered
 *  - declined  the other player said no to this player's request
 */
export type RematchState = "none" | "asked" | "offered" | "declined";

export interface Scores {
  1: number;
  2: number;
  draws: number;
}

export interface MoveEvent<State> {
  /** The state after the move. */
  state: State;
  /** Who moved. */
  seat: Seat;
  /** This device's seat, or null when both players share the device. */
  mySeat: Seat | null;
  source: "local" | "remote";
}

export interface DuoSessionOptions<State extends DuoState<Line>, Line> {
  engine: DuoEngine<State, Line>;
  isOnline: boolean;
  /** The host of an online room is seat 1, the guest is seat 2. */
  isHost: boolean;
  sendData?: (data: unknown) => void;
  /** `usePeer().attach`: the other player's messages, replayed if they arrived early. */
  attach?: (handler: (data: unknown) => void) => () => void;
  /** After every accepted move, whoever made it. Use it for sound, not for rules. */
  onMove?: (event: MoveEvent<State>) => void;
}

export interface DuoSession<State extends DuoState<Line>, Line> {
  state: State;
  /** 0 for the first round; goes up by one for each rematch. */
  round: number;
  scores: Scores;
  rematch: RematchState;
  /** This device's seat, or null when both players share the device. */
  mySeat: Seat | null;
  /** True when this device may move right now. */
  canMove: boolean;
  /** Plays this device's move. `fields` are the game's own (`{ index }`, `{ col }`), never the seat. */
  play: (fields: Record<string, unknown>) => MoveResult<State, Line>;
  /**
   * Starts the next round. On one device that happens at once. Online it asks the
   * other player, or says yes if they already asked.
   */
  requestRematch: () => void;
  /** Answers an offer with no, or takes back this player's own request. */
  declineRematch: () => void;
  /** Clears a "declined" notice. */
  dismissRematch: () => void;
}

interface Core<State> {
  state: State;
  round: number;
  scores: Scores;
  rematch: RematchState;
}

/** Rounds alternate who goes first, so neither seat always opens. */
export const firstSeatOfRound = (round: number): Seat => (round % 2 === 0 ? 1 : 2);

const NO_SCORES: Scores = { 1: 0, 2: 0, draws: 0 };

const seatOf = (online: boolean, host: boolean): Seat | null => (online ? (host ? 1 : 2) : null);

/**
 * Everything two players share in a turn game, whatever the game: who is who, whether
 * a move is legal (the engine decides, for local and remote moves alike), the score,
 * and a rematch that needs both players to agree.
 *
 * Every message carries its round, so a move that was in flight when a rematch began
 * cannot land on the new board.
 */
export function useDuoSession<State extends DuoState<Line>, Line>(
  options: DuoSessionOptions<State, Line>,
): DuoSession<State, Line> {
  const { engine, isOnline, isHost, sendData, attach, onMove } = options;

  const [core, setCore] = useState<Core<State>>(() => ({
    state: engine.initialState(firstSeatOfRound(0)),
    round: 0,
    scores: NO_SCORES,
    rematch: "none",
  }));
  // Handlers outside React's render (a message arriving) read the newest core here.
  const coreRef = useRef(core);
  const liveRef = useRef({ engine, isOnline, isHost, sendData, onMove });

  useLayoutEffect(() => {
    liveRef.current = { engine, isOnline, isHost, sendData, onMove };
  }, [engine, isOnline, isHost, sendData, onMove]);

  const commit = useCallback((next: Core<State>) => {
    coreRef.current = next;
    setCore(next);
  }, []);

  /** Runs `fields` for `seat` through the engine and, if legal, keeps the result. */
  const apply = useCallback(
    (seat: Seat, fields: Record<string, unknown>, source: "local" | "remote"): MoveResult<State, Line> => {
      const live = liveRef.current;
      const current = coreRef.current;
      const result = live.engine.applyMove(current.state, { ...fields, seat });
      if (!result.ok) return result;
      const { outcome } = result;
      // Only the move that ends the round scores. A game may still accept moves afterwards (Battleship's
      // fleet reveal), and those must not count the same win again.
      const endsRound = current.state.outcome.kind === "playing" && outcome.kind !== "playing";
      const scores: Scores = !endsRound
        ? current.scores
        : outcome.kind === "win"
          ? { ...current.scores, [outcome.seat]: current.scores[outcome.seat] + 1 }
          : { ...current.scores, draws: current.scores.draws + 1 };
      commit({ ...current, state: result.state, scores });
      live.onMove?.({ state: result.state, seat, mySeat: seatOf(live.isOnline, live.isHost), source });
      return result;
    },
    [commit],
  );

  const nextRound = useCallback((current: Core<State>): Core<State> => {
    const round = current.round + 1;
    return {
      state: liveRef.current.engine.initialState(firstSeatOfRound(round)),
      round,
      scores: current.scores,
      rematch: "none",
    };
  }, []);

  const handleRemote = useCallback(
    (data: unknown) => {
      const live = liveRef.current;
      if (!live.isOnline || !isRecord(data)) return;
      const current = coreRef.current;
      // Anything from another round is stale: ignore it.
      if (data.round !== current.round) return;

      switch (data.type) {
        case "move": {
          const mine = seatOf(true, live.isHost) as Seat;
          if (isRecord(data.move)) apply(otherSeat(mine), data.move, "remote");
          break;
        }
        case "rematch_request":
          // Both asked at once: each side starts the next round on seeing the other's request.
          if (current.rematch === "asked") commit(nextRound(current));
          else if (current.rematch !== "offered") commit({ ...current, rematch: "offered" });
          break;
        case "rematch_accept":
          if (current.rematch === "asked") commit(nextRound(current));
          break;
        case "rematch_decline":
          // "No" to this player's request, or the other player taking their own request back.
          if (current.rematch === "asked") commit({ ...current, rematch: "declined" });
          else if (current.rematch === "offered") commit({ ...current, rematch: "none" });
          break;
        default:
          break;
      }
    },
    [apply, commit, nextRound],
  );

  useEffect(() => attach?.(handleRemote), [attach, handleRemote]);

  // A game that stops being online (the link was given up on) has no one left to ask.
  useEffect(() => {
    if (!isOnline && coreRef.current.rematch !== "none") commit({ ...coreRef.current, rematch: "none" });
  }, [isOnline, commit]);

  const play = useCallback(
    (fields: Record<string, unknown>): MoveResult<State, Line> => {
      const live = liveRef.current;
      const current = coreRef.current;
      const seat = seatOf(live.isOnline, live.isHost) ?? current.state.turn;
      const result = apply(seat, fields, "local");
      if (result.ok && live.isOnline) live.sendData?.({ type: "move", round: current.round, move: fields });
      return result;
    },
    [apply],
  );

  const requestRematch = useCallback(() => {
    const live = liveRef.current;
    const current = coreRef.current;
    if (!live.isOnline) {
      commit(nextRound(current));
      return;
    }
    if (current.rematch === "asked") return;
    if (current.rematch === "offered") {
      live.sendData?.({ type: "rematch_accept", round: current.round });
      commit(nextRound(current));
      return;
    }
    live.sendData?.({ type: "rematch_request", round: current.round });
    commit({ ...current, rematch: "asked" });
  }, [commit, nextRound]);

  const declineRematch = useCallback(() => {
    const live = liveRef.current;
    const current = coreRef.current;
    if (current.rematch !== "offered" && current.rematch !== "asked") return;
    if (live.isOnline) live.sendData?.({ type: "rematch_decline", round: current.round });
    commit({ ...current, rematch: "none" });
  }, [commit]);

  const dismissRematch = useCallback(() => {
    const current = coreRef.current;
    if (current.rematch === "declined") commit({ ...current, rematch: "none" });
  }, [commit]);

  const mySeat = seatOf(isOnline, isHost);
  const canMove = core.state.outcome.kind === "playing" && (mySeat === null || core.state.turn === mySeat);

  return {
    state: core.state,
    round: core.round,
    scores: core.scores,
    rematch: core.rematch,
    mySeat,
    canMove,
    play,
    requestRematch,
    declineRematch,
    dismissRematch,
  };
}
