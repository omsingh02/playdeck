// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { Reversi } from "@/components/games/Reversi";
import { installFakeAudio, type FakeAudioHandle } from "@/test/fakeAudio";
import { fakeWire, type FakeWire } from "@/test/fakeWire";
import { legalMoves, reversi, type ReversiBoard, type ReversiState } from "@/lib/engines/reversi";
import type { Seat } from "@/lib/engines/types";

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ toast }));

let audio: FakeAudioHandle;

beforeEach(() => {
  audio = installFakeAudio();
  toast.mockClear();
});

afterEach(() => {
  cleanup();
  audio.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wrap = (node: ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);
const noop = () => {};
const playAgain = /Play Again|Ask for a rematch/;

const online = (wire: FakeWire, isHost: boolean) =>
  wrap(<Reversi onBack={noop} isOnline isHost={isHost} sendData={wire.sendData} attach={wire.attach} />);

// --- Reading the board the way a player sees it ---

const cellButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>(".grid-cols-8 > button"));
const cellAt = (row: number, col: number) => cellButtons()[row * 8 + col];
/** The disc in a cell: the big round piece, not the small dot that marks a legal move. */
const discAt = (row: number, col: number): Seat | null => {
  const disc = cellAt(row, col).querySelector("div[class*='w-7']");
  if (!disc) return null;
  return disc.className.includes("bg-primary") ? 1 : 2;
};
const shownBoard = () => Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => discAt(r, c)));
const shownDiscs = () => shownBoard().flat().filter((cell) => cell !== null).length;
const click = (row: number, col: number) => fireEvent.click(cellAt(row, col));
const headerReset = () => document.querySelector<HTMLButtonElement>("header button:last-child") as HTMLButtonElement;

// --- Games to replay, found with the engine so the test needs no hand-written move lists ---

interface Step {
  seat: Seat;
  row: number;
  col: number;
  /** The seat that had to pass after this move, if any. */
  passed: Seat | null;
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

function randomGame(seed: number): { steps: Step[]; final: ReversiState } {
  const rand = seeded(seed);
  let state = reversi.initialState(1);
  const steps: Step[] = [];
  while (state.outcome.kind === "playing") {
    const moves = legalMoves(state.board, state.turn);
    const [row, col] = moves[Math.floor(rand() * moves.length)];
    const seat = state.turn;
    const result = reversi.applyMove(state, { seat, row, col });
    if ("reason" in result) throw new Error(result.reason);
    state = result.state;
    steps.push({ seat, row, col, passed: state.passed });
  }
  return { steps, final: state };
}

function findGame(wanted: (game: { steps: Step[]; final: ReversiState }) => boolean) {
  for (let seed = 1; seed < 2000; seed++) {
    const game = randomGame(seed);
    if (wanted(game)) return game;
  }
  throw new Error("no game like that in 2000 seeds");
}

const winnerOf = (state: ReversiState) => (state.outcome.kind === "win" ? state.outcome.seat : null);
const boardOf = (board: ReversiBoard) => board.map((row) => [...row]);

/** Plays a whole game on one device by clicking each move in turn. */
const clickThrough = (steps: Step[]) => steps.forEach(({ row, col }) => click(row, col));

/** This device holds `mine`; the other player's moves arrive over the wire. */
function playOnline(wire: FakeWire, steps: Step[], mine: Seat, round = 0) {
  for (const { seat, row, col } of steps) {
    if (seat === mine) click(row, col);
    else wire.receive({ type: "move", round, move: { row, col } });
  }
}

describe("Reversi on one device", () => {
  it("opens with the four centre discs and player 1 to move", () => {
    wrap(<Reversi onBack={noop} />);
    expect(shownDiscs()).toBe(4);
    expect(discAt(3, 3)).toBe(2);
    expect(discAt(3, 4)).toBe(1);
    expect(discAt(4, 3)).toBe(1);
    expect(discAt(4, 4)).toBe(2);
    expect(screen.getByText("Player 1")).toBeTruthy();
  });

  it("turns the discs a move flanks and hands over the turn", () => {
    wrap(<Reversi onBack={noop} />);
    click(2, 3);
    expect(discAt(2, 3)).toBe(1);
    expect(discAt(3, 3)).toBe(1); // flipped
    expect(screen.getByText("Player 2")).toBeTruthy();
  });

  it("ignores a cell that would flip nothing, an occupied cell and a click out of turn", () => {
    wrap(<Reversi onBack={noop} />);
    click(0, 0);
    click(3, 3);
    expect(shownDiscs()).toBe(4);
    expect(screen.getByText("Player 1")).toBeTruthy();
  });

  it("shows the same board as the engine after a whole game, and the result", () => {
    const game = findGame((g) => winnerOf(g.final) !== null);
    wrap(<Reversi onBack={noop} />);
    clickThrough(game.steps);
    expect(shownBoard()).toEqual(boardOf(game.final.board));
    expect(screen.getByText(`Player ${winnerOf(game.final)} wins!`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Play Again" })).toBeTruthy();
  });

  it("accepts no move after the game is over", () => {
    const game = findGame((g) => winnerOf(g.final) !== null);
    wrap(<Reversi onBack={noop} />);
    clickThrough(game.steps);
    const before = shownBoard();
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) click(row, col);
    expect(shownBoard()).toEqual(before);
  });

  it("tells the players when someone has to pass, and lets the other keep playing", () => {
    const game = findGame((g) => g.steps.some((s) => s.passed !== null));
    wrap(<Reversi onBack={noop} />);
    const at = game.steps.findIndex((s) => s.passed !== null);
    clickThrough(game.steps.slice(0, at + 1));

    const passed = game.steps[at].passed as Seat;
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: `Player ${passed} has no moves — skipped!` }));
    // The seat that moved is still on turn.
    expect(screen.getByText(`Player ${game.steps[at].seat}`)).toBeTruthy();
    expect(game.steps[at + 1].seat).toBe(game.steps[at].seat);
  });

  it("does not announce a pass on an ordinary move", () => {
    wrap(<Reversi onBack={noop} />);
    click(2, 3);
    expect(toast).not.toHaveBeenCalled();
  });

  it("starts the next round at once, with player 2 opening", () => {
    const game = findGame((g) => winnerOf(g.final) === 1);
    wrap(<Reversi onBack={noop} />);
    clickThrough(game.steps);
    fireEvent.click(screen.getByRole("button", { name: "Play Again" }));
    expect(shownDiscs()).toBe(4);
    // The second round opens with player 2.
    expect(screen.getByText("Player 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: playAgain })).toBeNull();
  });
});

describe("Reversi online", () => {
  it("sends the row and column and never the seat, and waits for the opponent", () => {
    const wire = fakeWire();
    online(wire, true);
    expect(screen.getByText("Your turn")).toBeTruthy();

    click(2, 3);
    expect(wire.sent).toEqual([{ type: "move", round: 0, move: { row: 2, col: 3 } }]);
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();

    // Seat 2's own legal move is not the host's to play.
    click(2, 4);
    expect(wire.sent).toHaveLength(1);
  });

  it("lets the host open and makes the guest wait", () => {
    const wire = fakeWire();
    online(wire, false);
    click(2, 3);
    expect(wire.sent).toEqual([]);
    expect(shownDiscs()).toBe(4);

    wire.receive({ type: "move", round: 0, move: { row: 2, col: 3 } });
    expect(discAt(2, 3)).toBe(1);
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("plays a whole game to the same board on both devices", () => {
    const game = findGame((g) => winnerOf(g.final) !== null);
    const hostWire = fakeWire();
    online(hostWire, true);
    playOnline(hostWire, game.steps, 1);
    expect(shownBoard()).toEqual(boardOf(game.final.board));
    cleanup();

    const guestWire = fakeWire();
    online(guestWire, false);
    playOnline(guestWire, game.steps, 2);
    expect(shownBoard()).toEqual(boardOf(game.final.board));
  });

  it("says who won from each side", () => {
    const game = findGame((g) => winnerOf(g.final) === 2);
    const hostWire = fakeWire();
    online(hostWire, true);
    playOnline(hostWire, game.steps, 1);
    expect(screen.getByText("You lose!")).toBeTruthy();
    cleanup();

    const guestWire = fakeWire();
    online(guestWire, false);
    playOnline(guestWire, game.steps, 2);
    expect(screen.getByText("You win! 🎉")).toBeTruthy();
  });

  it("refuses moves that break the rules", () => {
    const wire = fakeWire();
    online(wire, true);
    click(2, 3);
    const total = shownDiscs();

    const send = (move: unknown, round: unknown = 0) => wire.receive({ type: "move", round, move });
    send({ row: 3, col: 3 }); // occupied
    send({ row: 0, col: 0 }); // flips nothing
    send({ row: -1, col: 0 });
    send({ row: 8, col: 0 });
    send({ row: 0, col: 8 });
    send({ row: 2.5, col: 4 });
    send({ row: "2", col: 4 });
    send({ row: NaN, col: 4 });
    send({ row: 2, col: 4, extra: true });
    send({ row: 2 });
    send(null);
    send("2,4");
    send({ row: 2, col: 4 }, 9); // a round that is not this one
    wire.receive({ type: "move", round: 0 });
    wire.receive({ type: "move", row: 2, col: 4, player: 2 }); // the old message shape
    wire.receive("move");
    wire.receive(undefined);

    expect(shownDiscs()).toBe(total);
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();
  });

  it("cannot be made to move for the other seat by a forged seat in the message", () => {
    const wire = fakeWire();
    online(wire, true);
    // It is the host's turn. The guest's message is played as the guest, whatever seat it names.
    wire.receive({ type: "move", round: 0, move: { row: 2, col: 3, seat: 1 } });
    expect(shownDiscs()).toBe(4);
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("does not let the opponent play twice in a row", () => {
    const wire = fakeWire();
    online(wire, true);
    click(2, 3);
    wire.receive({ type: "move", round: 0, move: { row: 2, col: 4 } });
    const total = shownDiscs();
    wire.receive({ type: "move", round: 0, move: { row: 4, col: 2 } });
    expect(shownDiscs()).toBe(total);
  });

  it("does not let the opponent wipe the board with a reset", () => {
    const wire = fakeWire();
    online(wire, true);
    click(2, 3);
    wire.receive({ type: "reset" });
    expect(shownDiscs()).toBe(5);
  });

  it("shows a loss at once and ignores a move that arrives after it", () => {
    const game = findGame((g) => winnerOf(g.final) === 2);
    const wire = fakeWire();
    online(wire, true);
    playOnline(wire, game.steps, 1);
    expect(screen.getByText("You lose!")).toBeTruthy();

    const before = shownBoard();
    wire.receive({ type: "move", round: 0, move: { row: 0, col: 0 } });
    click(0, 0);
    expect(shownBoard()).toEqual(before);
  });
});

describe("Reversi rematch", () => {
  /** The host has lost. The wire log is cleared so a test sees only what comes next. */
  const hostLoses = (wire: FakeWire) => {
    const game = findGame((g) => winnerOf(g.final) === 2);
    online(wire, true);
    playOnline(wire, game.steps, 1);
    wire.sent.length = 0;
  };

  it("needs the other player to say yes, then the guest opens", () => {
    const wire = fakeWire();
    hostLoses(wire);

    fireEvent.click(screen.getByRole("button", { name: "Ask for a rematch" }));
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(screen.getByText("Waiting for your opponent to say yes…")).toBeTruthy();
    // One request at a time: the ask button gives way to "Cancel".
    expect(screen.queryByRole("button", { name: "Ask for a rematch" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(shownDiscs()).toBeGreaterThan(4);

    wire.receive({ type: "rematch_accept", round: 0 });
    expect(shownDiscs()).toBe(4);
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();

    click(2, 3);
    expect(shownDiscs()).toBe(4);
    const [row, col] = legalMoves(reversi.initialState(2).board, 2)[0];
    wire.receive({ type: "move", round: 1, move: { row, col } });
    expect(shownDiscs()).toBe(5);
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("says yes to an offer and starts at once", () => {
    const wire = fakeWire();
    hostLoses(wire);

    wire.receive({ type: "rematch_request", round: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(wire.sent).toEqual([{ type: "rematch_accept", round: 0 }]);
    expect(shownDiscs()).toBe(4);
  });

  it("tells the player when the opponent says no", () => {
    const wire = fakeWire();
    hostLoses(wire);

    fireEvent.click(screen.getByRole("button", { name: "Ask for a rematch" }));
    wire.receive({ type: "rematch_decline", round: 0 });
    expect(screen.getByText("Your opponent passed on a rematch.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText("Your opponent passed on a rematch.")).toBeNull();
    expect(shownDiscs()).toBeGreaterThan(4);
  });

  it("treats the header reset as a request the opponent has to accept, even mid-game", () => {
    const wire = fakeWire();
    online(wire, true);
    click(2, 3);
    wire.sent.length = 0;

    fireEvent.click(headerReset());
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(shownDiscs()).toBe(5);
    expect(screen.getByText("Waiting for your opponent to say yes…")).toBeTruthy();
  });

  it("drops a move that was in flight when the new round began", () => {
    const wire = fakeWire();
    hostLoses(wire);
    fireEvent.click(screen.getByRole("button", { name: "Ask for a rematch" }));
    wire.receive({ type: "rematch_accept", round: 0 });

    const [row, col] = legalMoves(reversi.initialState(2).board, 2)[0];
    wire.receive({ type: "move", round: 0, move: { row, col } });
    expect(shownDiscs()).toBe(4);
  });
});
