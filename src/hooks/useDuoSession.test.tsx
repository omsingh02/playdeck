// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ticTacToe, type TttState } from "@/lib/engines/tictactoe";
import { dotsAndBoxes, lineKey, type DotsLine, type DotsState, type DotsTally } from "@/lib/engines/dotsandboxes";
import { isRecord, type DuoEngine, type DuoState, type Seat } from "@/lib/engines/types";
import { firstSeatOfRound, useDuoSession, type MoveEvent } from "./useDuoSession";

type Who = "host" | "guest";
type Handler = (data: unknown) => void;

/** Two players joined by an in-memory wire that copies messages like JSON would. */
function makePair(opts: { backlog?: Partial<Record<Who, unknown[]>>; onMove?: Partial<Record<Who, (e: MoveEvent<TttState>) => void>> } = {}) {
  const handlers: Partial<Record<Who, Handler>> = {};
  const sent: Record<Who, unknown[]> = { host: [], guest: [] };
  let held: Array<() => void> | null = null;

  const deliver = (to: Who, data: unknown) => {
    const clone = JSON.parse(JSON.stringify(data));
    const run = () => handlers[to]?.(clone);
    if (held) held.push(run);
    else run();
  };

  const player = (who: Who) => {
    const other: Who = who === "host" ? "guest" : "host";
    // Created once, like the functions usePeer hands out, so the hook does not resubscribe each render.
    const sendData = (data: unknown) => {
      sent[who].push(data);
      deliver(other, data);
    };
    const attach = (handler: Handler) => {
      handlers[who] = handler;
      opts.backlog?.[who]?.forEach(handler);
      return () => {
        if (handlers[who] === handler) delete handlers[who];
      };
    };
    const onMove = opts.onMove?.[who];
    return renderHook(
      (props: { isOnline: boolean }) =>
        useDuoSession<TttState, readonly number[]>({
          engine: ticTacToe,
          isOnline: props.isOnline,
          isHost: who === "host",
          sendData,
          attach,
          onMove,
        }),
      { initialProps: { isOnline: true } },
    );
  };

  const host = player("host");
  const guest = player("guest");
  return {
    host,
    guest,
    sent,
    /** Messages sent from now until `release` are delayed, as if still on the wire. */
    hold: () => {
      held = [];
    },
    release: () => {
      const queue = held ?? [];
      held = null;
      act(() => queue.forEach((run) => run()));
    },
    /** Hand a raw message to one player, as if the other player's browser sent it. */
    inject: (to: Who, data: unknown) => act(() => handlers[to]?.(data)),
  };
}

type Pair = ReturnType<typeof makePair>;
const move = (hook: Pair["host"], index: number) => {
  let result: ReturnType<typeof hook.result.current.play> | undefined;
  act(() => {
    result = hook.result.current.play({ index });
  });
  return result as NonNullable<typeof result>;
};

/** Host takes the top row; the round ends 1-0 to seat 1. */
function hostWinsRound(pair: Pair) {
  move(pair.host, 0);
  move(pair.guest, 3);
  move(pair.host, 1);
  move(pair.guest, 4);
  move(pair.host, 2);
}

const board = (hook: Pair["host"]) => hook.result.current.state.board;

describe("useDuoSession: seats and turns", () => {
  it("makes the host seat 1 and the guest seat 2", () => {
    const { host, guest } = makePair();
    expect(host.result.current.mySeat).toBe(1);
    expect(guest.result.current.mySeat).toBe(2);
  });

  it("lets only the seat on turn move, and keeps both boards in step", () => {
    const pair = makePair();
    expect(pair.host.result.current.canMove).toBe(true);
    expect(pair.guest.result.current.canMove).toBe(false);

    const blocked = move(pair.guest, 4);
    expect(blocked).toEqual({ ok: false, reason: "not_your_turn" });
    expect(pair.sent.guest).toEqual([]);

    expect(move(pair.host, 4).ok).toBe(true);
    expect(board(pair.host)[4]).toBe(1);
    expect(board(pair.guest)[4]).toBe(1);
    expect(pair.host.result.current.canMove).toBe(false);
    expect(pair.guest.result.current.canMove).toBe(true);
  });

  it("sends the round and the move fields, and never the seat", () => {
    const pair = makePair();
    move(pair.host, 4);
    expect(pair.sent.host).toEqual([{ type: "move", round: 0, move: { index: 4 } }]);
  });

  it("does not send a move the engine refused", () => {
    const pair = makePair();
    move(pair.host, 4);
    move(pair.guest, 4);
    expect(pair.sent.guest).toEqual([]);
    expect(move(pair.guest, 99)).toEqual({ ok: false, reason: "out_of_range" });
    expect(pair.sent.guest).toEqual([]);
  });

  it("plays both seats on one device when not online", () => {
    const { result } = renderHook(() => useDuoSession({ engine: ticTacToe, isOnline: false, isHost: true }));
    expect(result.current.mySeat).toBeNull();
    act(() => void result.current.play({ index: 0 }));
    expect(result.current.state.board[0]).toBe(1);
    expect(result.current.canMove).toBe(true);
    act(() => void result.current.play({ index: 1 }));
    expect(result.current.state.board[1]).toBe(2);
  });
});

describe("useDuoSession: what a remote peer may do", () => {
  it("ignores a move from the seat that is not on turn", () => {
    const pair = makePair();
    // Host is on turn, so the guest has no business moving.
    pair.inject("host", { type: "move", round: 0, move: { index: 0 } });
    expect(board(pair.host).every((c) => c === null)).toBe(true);
    expect(pair.host.result.current.state.turn).toBe(1);
  });

  it("applies a seat claimed on the wire as the opponent's, never as the receiver's", () => {
    const pair = makePair();
    move(pair.host, 4);
    // The guest's browser claims seat 1. The host's engine plays it as seat 2 anyway.
    pair.inject("host", { type: "move", round: 0, move: { index: 0, seat: 1 } });
    expect(board(pair.host)[0]).toBe(2);
    expect(board(pair.host)[4]).toBe(1);
  });

  it("ignores moves for an occupied cell, an impossible cell and extra fields", () => {
    const pair = makePair();
    move(pair.host, 4);
    const before = JSON.stringify(pair.host.result.current.state);
    for (const bad of [
      { index: 4 },
      { index: 9 },
      { index: -1 },
      { index: 1.5 },
      { index: "0" },
      { index: 0, extra: true },
      {},
      null,
      "0",
      [0],
    ]) {
      pair.inject("host", { type: "move", round: 0, move: bad });
    }
    expect(JSON.stringify(pair.host.result.current.state)).toBe(before);
  });

  it("ignores moves from another round, and messages with no round", () => {
    const pair = makePair();
    move(pair.host, 4);
    for (const round of [1, -1, 0.5, "0", null, undefined]) {
      pair.inject("host", { type: "move", round, move: { index: 0 } });
    }
    expect(board(pair.host)[0]).toBeNull();
    pair.inject("host", { type: "move", move: { index: 0 } });
    expect(board(pair.host)[0]).toBeNull();
  });

  it("ignores messages that are not objects, or have an unknown type", () => {
    const pair = makePair();
    const before = JSON.stringify(pair.host.result.current.state);
    for (const junk of [null, undefined, 3, "move", [], { type: "explode", round: 0 }, { type: 7, round: 0 }, { round: 0 }]) {
      pair.inject("host", junk);
    }
    expect(JSON.stringify(pair.host.result.current.state)).toBe(before);
    expect(pair.host.result.current.rematch).toBe("none");
  });

  it("applies a move that arrived before the board mounted", () => {
    const pair = makePair({
      backlog: { guest: [{ type: "start" }, { type: "move", round: 0, move: { index: 4 } }] },
    });
    expect(board(pair.guest)[4]).toBe(1);
    expect(pair.guest.result.current.canMove).toBe(true);
  });

  it("replays what arrived early and refuses what breaks the rules", () => {
    const pair = makePair({
      backlog: {
        guest: [
          { type: "move", round: 0, move: { index: 0 } },
          { type: "move", round: 0, move: { index: 1 } },
          { type: "move", round: 0, move: { index: 2 } },
        ],
      },
    });
    // Only the first is the host's turn; the second is the guest's own seat, so it is refused.
    expect(board(pair.guest)[0]).toBe(1);
    expect(board(pair.guest)[1]).toBeNull();
    expect(board(pair.guest)[2]).toBeNull();
  });

  it("ignores every message once the game is no longer online", () => {
    const pair = makePair();
    move(pair.host, 4); // now it is seat 2's turn, so the next remote move would be legal
    pair.host.rerender({ isOnline: false });
    pair.inject("host", { type: "move", round: 0, move: { index: 0 } });
    expect(board(pair.host)[0]).toBeNull();
    pair.inject("host", { type: "rematch_request", round: 0 });
    expect(pair.host.result.current.rematch).toBe("none");
    // Back online, the same move is accepted, so the refusal above was the offline rule.
    pair.host.rerender({ isOnline: true });
    pair.inject("host", { type: "move", round: 0, move: { index: 0 } });
    expect(board(pair.host)[0]).toBe(2);
  });
});

describe("useDuoSession: scores", () => {
  it("counts a win for the seat that made the line", () => {
    const pair = makePair();
    hostWinsRound(pair);
    expect(pair.host.result.current.scores).toEqual({ 1: 1, 2: 0, draws: 0 });
    expect(pair.guest.result.current.scores).toEqual({ 1: 1, 2: 0, draws: 0 });
    expect(pair.host.result.current.state.outcome).toMatchObject({ kind: "win", seat: 1 });
  });

  it("counts a draw once", () => {
    const { result } = renderHook(() => useDuoSession({ engine: ticTacToe, isOnline: false, isHost: true }));
    for (const index of [0, 1, 2, 4, 3, 5, 7, 6, 8]) act(() => void result.current.play({ index }));
    expect(result.current.state.outcome).toEqual({ kind: "draw" });
    expect(result.current.scores).toEqual({ 1: 0, 2: 0, draws: 1 });
    expect(result.current.canMove).toBe(false);
  });

  it("counts a result only once however often the screen re-renders", () => {
    const pair = makePair();
    hostWinsRound(pair);
    pair.host.rerender({ isOnline: true });
    pair.host.rerender({ isOnline: true });
    expect(pair.host.result.current.scores[1]).toBe(1);
  });

  it("keeps the score across rematches", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    act(() => pair.guest.result.current.requestRematch());
    expect(pair.host.result.current.scores[1]).toBe(1);
    expect(pair.host.result.current.round).toBe(1);
  });
});

describe("useDuoSession: rematch needs both players", () => {
  it("asks first, and the other player sees the offer", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    expect(pair.host.result.current.rematch).toBe("asked");
    expect(pair.guest.result.current.rematch).toBe("offered");
    // Nothing has been reset yet on either side.
    expect(pair.host.result.current.round).toBe(0);
    expect(pair.guest.result.current.round).toBe(0);
    expect(board(pair.host)[0]).toBe(1);
  });

  it("starts the next round on both screens when the offer is accepted, with the other seat going first", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    act(() => pair.guest.result.current.requestRematch());
    for (const p of [pair.host, pair.guest]) {
      expect(p.result.current.round).toBe(1);
      expect(p.result.current.rematch).toBe("none");
      expect(p.result.current.state.board.every((c) => c === null)).toBe(true);
      expect(p.result.current.state.turn).toBe(2);
    }
    expect(pair.guest.result.current.canMove).toBe(true);
    expect(pair.host.result.current.canMove).toBe(false);
    expect(move(pair.guest, 4).ok).toBe(true);
    expect(board(pair.host)[4]).toBe(2);
  });

  it("alternates the opener each round", () => {
    expect([0, 1, 2, 3, 4].map(firstSeatOfRound)).toEqual([1, 2, 1, 2, 1]);
  });

  it("starts the next round when both ask at once", () => {
    const pair = makePair();
    hostWinsRound(pair);
    pair.hold();
    act(() => {
      pair.host.result.current.requestRematch();
      pair.guest.result.current.requestRematch();
    });
    expect(pair.host.result.current.rematch).toBe("asked");
    expect(pair.guest.result.current.rematch).toBe("asked");
    pair.release();
    for (const p of [pair.host, pair.guest]) {
      expect(p.result.current.round).toBe(1);
      expect(p.result.current.rematch).toBe("none");
    }
  });

  it("ignores an accept it never asked for", () => {
    const pair = makePair();
    hostWinsRound(pair);
    pair.inject("host", { type: "rematch_request", round: 0 }); // host now "offered"
    pair.inject("host", { type: "rematch_accept", round: 0 }); // stray accept: host never asked
    expect(pair.host.result.current.round).toBe(0);
    expect(pair.host.result.current.rematch).toBe("offered");
  });

  it("lets the other player say no, and clears when dismissed", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    act(() => pair.guest.result.current.declineRematch());
    expect(pair.guest.result.current.rematch).toBe("none");
    expect(pair.host.result.current.rematch).toBe("declined");
    expect(pair.host.result.current.round).toBe(0);
    act(() => pair.host.result.current.dismissRematch());
    expect(pair.host.result.current.rematch).toBe("none");
  });

  it("lets a player take their own request back", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    act(() => pair.host.result.current.declineRematch());
    expect(pair.host.result.current.rematch).toBe("none");
    expect(pair.guest.result.current.rematch).toBe("none");
  });

  it("can ask again after a no", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    act(() => pair.guest.result.current.declineRematch());
    act(() => pair.host.result.current.requestRematch());
    expect(pair.host.result.current.rematch).toBe("asked");
    expect(pair.guest.result.current.rematch).toBe("offered");
  });

  it("sends one request however often the button is pressed", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    act(() => pair.host.result.current.requestRematch());
    expect(pair.sent.host.filter((m) => (m as { type: string }).type === "rematch_request")).toHaveLength(1);
  });

  it("ignores a rematch message about another round", () => {
    const pair = makePair();
    hostWinsRound(pair);
    for (const type of ["rematch_request", "rematch_accept", "rematch_decline"]) {
      pair.inject("host", { type, round: 5 });
      pair.inject("host", { type });
    }
    expect(pair.host.result.current.rematch).toBe("none");
    expect(pair.host.result.current.round).toBe(0);
  });

  it("drops a move from the old round that is still on the wire when a rematch starts", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    act(() => pair.guest.result.current.requestRematch());
    // Round 1: seat 2 opens. A late round-0 move from the guest must not land.
    pair.inject("host", { type: "move", round: 0, move: { index: 8 } });
    expect(board(pair.host)[8]).toBeNull();
  });

  it("starts at once on one device, and alternates the opener", () => {
    const { result } = renderHook(() => useDuoSession({ engine: ticTacToe, isOnline: false, isHost: true }));
    act(() => void result.current.play({ index: 0 }));
    act(() => result.current.requestRematch());
    expect(result.current.round).toBe(1);
    expect(result.current.state.turn).toBe(2);
    expect(result.current.state.board.every((c) => c === null)).toBe(true);
    act(() => result.current.requestRematch());
    expect(result.current.round).toBe(2);
    expect(result.current.state.turn).toBe(1);
  });

  it("forgets a pending offer when the game stops being online", () => {
    const pair = makePair();
    hostWinsRound(pair);
    act(() => pair.host.result.current.requestRematch());
    pair.guest.rerender({ isOnline: false });
    expect(pair.guest.result.current.rematch).toBe("none");
    expect(pair.guest.result.current.mySeat).toBeNull();
    // Now a hot-seat game: the next press just starts a round.
    act(() => pair.guest.result.current.requestRematch());
    expect(pair.guest.result.current.round).toBe(1);
  });
});

describe("useDuoSession: onMove", () => {
  it("reports each accepted move once, with its source, and none that were refused", () => {
    const hostEvents = vi.fn();
    const guestEvents = vi.fn();
    const pair = makePair({ onMove: { host: hostEvents, guest: guestEvents } });
    move(pair.host, 4);
    move(pair.host, 0); // not the host's turn any more
    expect(hostEvents).toHaveBeenCalledTimes(1);
    expect(hostEvents.mock.calls[0][0]).toMatchObject({ seat: 1, mySeat: 1, source: "local" });
    expect(guestEvents).toHaveBeenCalledTimes(1);
    expect(guestEvents.mock.calls[0][0]).toMatchObject({ seat: 1, mySeat: 2, source: "remote" });
    expect(guestEvents.mock.calls[0][0].state.board[4]).toBe(1);
  });

  it("reports the finishing move with its outcome", () => {
    const events: MoveEvent<TttState>[] = [];
    const pair = makePair({ onMove: { host: (e) => events.push(e) } });
    hostWinsRound(pair);
    expect(events.at(-1)?.state.outcome).toMatchObject({ kind: "win", seat: 1, line: [0, 1, 2] });
  });
});

// A backlog can land in one go: a reconnect replays the outbox, and the browser may hand several
// data-channel messages to the page before React renders. Each message has to see the board the
// one before it left behind, exactly as if they had come one at a time.
describe("useDuoSession: a burst of messages in one render", () => {
  /**
   * Dots & Boxes is the engine here because a player who closes a box keeps the turn, so one seat
   * can have a long run of legal lines. Tic Tac Toe cannot give a run longer than one.
   */
  const ALL_LINES: DotsLine[] = [
    ...Array.from({ length: 5 }, (_, row) => Array.from({ length: 4 }, (_, col): DotsLine => ({ type: "h", row, col }))).flat(),
    ...Array.from({ length: 4 }, (_, row) => Array.from({ length: 5 }, (_, col): DotsLine => ({ type: "v", row, col }))).flat(),
  ];

  interface Step extends DotsLine {
    seat: Seat;
  }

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

  function randomGame(seed: number): { steps: Step[]; final: DotsState } {
    const rand = seeded(seed);
    let state = dotsAndBoxes.initialState(1);
    const steps: Step[] = [];
    while (state.outcome.kind === "playing") {
      const open = ALL_LINES.filter((line) => !(lineKey(line) in state.lines));
      const line = open[Math.floor(rand() * open.length)];
      const seat = state.turn;
      const result = dotsAndBoxes.applyMove(state, { seat, ...line });
      if ("reason" in result) throw new Error(`engine refused its own line ${lineKey(line)}: ${result.reason}`);
      steps.push({ seat, ...line });
      state = result.state;
    }
    return { steps, final: state };
  }

  interface Run {
    seat: Seat;
    steps: Step[];
  }

  /** The game as stretches of one seat in a row: more than one line only after a box was closed. */
  const runsOf = (steps: Step[]): Run[] =>
    steps.reduce<Run[]>((runs, step) => {
      const last = runs[runs.length - 1];
      if (last && last.seat === step.seat) last.steps.push(step);
      else runs.push({ seat: step.seat, steps: [step] });
      return runs;
    }, []);

  const longestGuestRun = (steps: Step[]) =>
    Math.max(0, ...runsOf(steps).filter((run) => run.seat === 2).map((run) => run.steps.length));

  function gameWithGuestRun(atLeast: number) {
    for (let seed = 1; seed < 4000; seed++) {
      const game = randomGame(seed);
      if (longestGuestRun(game.steps) >= atLeast) return game;
    }
    throw new Error(`no game has a run of ${atLeast}`);
  }

  const fields = ({ type, row, col }: DotsLine) => ({ type, row, col });
  const message = (line: DotsLine, round = 0) => ({ type: "move", round, move: fields(line) });

  /** The host's board. The guest's messages are handed over by the test, one or many per render. */
  function hostBoard() {
    let handler: Handler | undefined;
    const sent: unknown[] = [];
    const onMove = vi.fn();
    // Created once, like the functions usePeer hands out.
    const sendData = (data: unknown) => {
      sent.push(data);
    };
    const attach = (next: Handler) => {
      handler = next;
      return () => {
        if (handler === next) handler = undefined;
      };
    };
    const hook = renderHook(() =>
      useDuoSession<DotsState, DotsTally>({ engine: dotsAndBoxes, isOnline: true, isHost: true, sendData, attach, onMove }),
    );
    return {
      hook,
      sent,
      onMove,
      play: (line: DotsLine) => act(() => void hook.result.current.play(fields(line))),
      /** One message per render. */
      one: (data: unknown) => act(() => handler?.(data)),
      /** Many messages inside one render, so no state update has been flushed between them. */
      burst: (messages: unknown[]) =>
        act(() => {
          messages.forEach((data) => handler?.(data));
        }),
    };
  }

  /** Plays a whole game as the host, delivering each of the guest's runs the way `deliver` says. */
  function replay(steps: Step[], deliver: (board: ReturnType<typeof hostBoard>, run: Run) => void) {
    const board = hostBoard();
    for (const run of runsOf(steps)) {
      if (run.seat === 1) run.steps.forEach((step) => board.play(step));
      else deliver(board, run);
    }
    return board;
  }

  it("lets one line through when twenty arrive from a player who had one turn", () => {
    const { hook, burst, onMove } = hostBoard();
    act(() => void hook.result.current.play({ type: "h", row: 0, col: 0 }));
    onMove.mockClear();

    // None of these closes a box, so the guest's turn ends with the first.
    const lines = ALL_LINES.filter((line) => lineKey(line) !== "h-0-0").slice(0, 20);
    expect(lines).toHaveLength(20);
    burst(lines.map((line) => message(line)));

    const { state } = hook.result.current;
    expect(Object.keys(state.lines).sort()).toEqual(["h-0-0", lineKey(lines[0])].sort());
    expect(state.turn).toBe(1);
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("applies a run of box-closing lines delivered in one render, like one at a time", () => {
    const game = gameWithGuestRun(3);

    const together = replay(game.steps, (board, run) => board.burst(run.steps.map((step) => message(step))));
    const apart = replay(game.steps, (board, run) => run.steps.forEach((step) => board.one(message(step))));

    expect(together.hook.result.current.state).toEqual(game.final);
    expect(apart.hook.result.current.state).toEqual(game.final);
    expect(together.hook.result.current.scores).toEqual(apart.hook.result.current.scores);
    expect(together.onMove).toHaveBeenCalledTimes(game.steps.length);
    expect(apart.onMove).toHaveBeenCalledTimes(game.steps.length);
  });

  it("ends up in the same place when every line in the burst arrives twice", () => {
    const game = gameWithGuestRun(3);
    const board = replay(game.steps, (b, run) => b.burst(run.steps.flatMap((step) => [message(step), message(step)])));

    expect(board.hook.result.current.state).toEqual(game.final);
    expect(board.onMove).toHaveBeenCalledTimes(game.steps.length);
  });

  it("ignores what follows the last line of the game, even in the same burst", () => {
    // Find a game the guest finishes, so the closing run is a burst we can pad.
    let game: { steps: Step[]; final: DotsState } | undefined;
    for (let seed = 1; seed < 4000 && !game; seed++) {
      const candidate = randomGame(seed);
      if (candidate.steps[candidate.steps.length - 1].seat === 2) game = candidate;
    }
    if (!game) throw new Error("no game ends on a guest line");
    const done = game;

    const board = replay(done.steps, (b, run) => {
      const isLast = run.steps[run.steps.length - 1] === done.steps[done.steps.length - 1];
      const extra = isLast ? [message(done.steps[0]), message({ type: "h", row: 0, col: 1 }), { type: "move", round: 0 }] : [];
      b.burst([...run.steps.map((step) => message(step)), ...extra]);
    });

    expect(board.hook.result.current.state).toEqual(done.final);
    expect(board.onMove).toHaveBeenCalledTimes(done.steps.length);
    expect(board.hook.result.current.scores[done.final.outcome.kind === "win" ? done.final.outcome.seat : "draws"]).toBe(1);
  });

  it("drops a whole burst that is addressed to another round", () => {
    const { hook, burst, onMove } = hostBoard();
    act(() => void hook.result.current.play({ type: "h", row: 0, col: 0 }));
    onMove.mockClear();

    burst([message({ type: "h", row: 0, col: 1 }, 5), message({ type: "h", row: 0, col: 2 }, 5), message({ type: "h", row: 0, col: 3 }, -1)]);

    expect(Object.keys(hook.result.current.state.lines)).toEqual(["h-0-0"]);
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe("scoring", () => {
  // A game that, like Battleship's fleet reveal, still takes a move once the round has a result.
  interface NoteState extends DuoState<null> {
    notes: number;
  }
  const noteEngine: DuoEngine<NoteState, null> = {
    initialState: (first: Seat = 1) => ({ turn: first, outcome: { kind: "playing" }, notes: 0 }),
    applyMove(state, raw) {
      if (!isRecord(raw)) return { ok: false, reason: "invalid_move" };
      if (raw.kind === "note") {
        if (state.outcome.kind === "playing") return { ok: false, reason: "illegal_move" };
        const next = { ...state, notes: state.notes + 1 };
        return { ok: true, state: next, outcome: next.outcome };
      }
      if (state.outcome.kind !== "playing") return { ok: false, reason: "game_over" };
      const outcome: NoteState["outcome"] = raw.kind === "draw" ? { kind: "draw" } : { kind: "win", seat: raw.seat as Seat, line: null };
      return { ok: true, state: { ...state, outcome }, outcome };
    },
  };
  const local = () => renderHook(() => useDuoSession<NoteState, null>({ engine: noteEngine, isOnline: false, isHost: true }));
  const play = (hook: ReturnType<typeof local>, fields: Record<string, unknown>) => {
    let result: ReturnType<typeof hook.result.current.play> | undefined;
    act(() => {
      result = hook.result.current.play(fields);
    });
    return result as NonNullable<typeof result>;
  };

  it("counts a win once, even when the game takes more moves after it", () => {
    const hook = local();
    // The mover wins; the hook puts the mover's seat on every move.
    expect(play(hook, { kind: "win" }).ok).toBe(true);
    expect(hook.result.current.scores).toEqual({ 1: 1, 2: 0, draws: 0 });

    expect(play(hook, { kind: "note" }).ok).toBe(true);
    expect(play(hook, { kind: "note" }).ok).toBe(true);

    expect(hook.result.current.state.notes).toBe(2);
    expect(hook.result.current.scores).toEqual({ 1: 1, 2: 0, draws: 0 });
  });

  it("counts a draw once, even when the game takes more moves after it", () => {
    const hook = local();
    play(hook, { kind: "draw" });
    play(hook, { kind: "note" });
    expect(hook.result.current.scores).toEqual({ 1: 0, 2: 0, draws: 1 });
  });

  it("does not score a move the engine refused, and still scores the next round's result", () => {
    const hook = local();
    expect(play(hook, { kind: "note" })).toEqual({ ok: false, reason: "illegal_move" });
    expect(hook.result.current.scores).toEqual({ 1: 0, 2: 0, draws: 0 });

    play(hook, { kind: "win" });
    play(hook, { kind: "note" });
    // Rounds alternate who opens, so seat 2 moves first, and wins, in the second round.
    act(() => hook.result.current.requestRematch());
    play(hook, { kind: "win" });
    play(hook, { kind: "note" });

    expect(hook.result.current.scores).toEqual({ 1: 1, 2: 1, draws: 0 });
  });
});
