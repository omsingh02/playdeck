// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { Checkers } from "@/components/games/Checkers";
import { installFakeAudio, type FakeAudioHandle } from "@/test/fakeAudio";
import { fakeWire, type FakeWire } from "@/test/fakeWire";
import { NO_PROGRESS_LIMIT, checkers, legalMoves, type CheckersState, type Square } from "@/lib/engines/checkers";
import type { Seat } from "@/lib/engines/types";

let audio: FakeAudioHandle;

beforeEach(() => {
  audio = installFakeAudio();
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
  wrap(<Checkers onBack={noop} isOnline isHost={isHost} sendData={wire.sendData} attach={wire.attach} />);

// --- Reading the board the way a player sees it ---

const squares = () => Array.from((document.querySelector(".grid-cols-8") as HTMLElement).children) as HTMLElement[];
const squareAt = (row: number, col: number) => squares()[row * 8 + col];
const labelAt = (row: number, col: number) => squareAt(row, col).getAttribute("aria-label") ?? "";
interface Shown {
  seat: Seat;
  king: boolean;
}
const pieceAt = (row: number, col: number): Shown | null => {
  const piece = squareAt(row, col).querySelector("div[class*='w-[75%]']");
  if (!piece) return null;
  return { seat: piece.className.includes("bg-destructive") ? 1 : 2, king: piece.querySelector("svg") !== null };
};
const shownBoard = () => Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => pieceAt(r, c)));
const shownPieces = () => shownBoard().flat().filter((cell) => cell !== null).length;
const click = (row: number, col: number) => fireEvent.click(squareAt(row, col));
const headerRestart = () => screen.getByRole("button", { name: "Restart" });
const status = () => screen.getByRole("status").textContent ?? "";

const engineBoard = (state: CheckersState) =>
  state.board.map((row) => row.map((cell) => (cell ? { seat: cell.seat, king: cell.king } : null)));
const fields = (from: Square, to: Square) => ({ fromRow: from.row, fromCol: from.col, toRow: to.row, toCol: to.col });
const sq = (row: number, col: number): Square => ({ row, col });

// --- Games to replay, found with the engine so the test needs no hand-written move lists ---

interface Step {
  seat: Seat;
  from: Square;
  to: Square;
  /** True when the same piece has to jump again after this hop. */
  chain: boolean;
  /** `noProgressMoves` after this hop. */
  quiet: number;
  /** True when this hop crowned a man. */
  crowned: boolean;
}
interface Game {
  steps: Step[];
  final: CheckersState;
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

function randomGame(seed: number): Game {
  const rand = seeded(seed);
  let state = checkers.initialState(1);
  const steps: Step[] = [];
  while (state.outcome.kind === "playing") {
    if (steps.length > 2000) throw new Error(`game ${seed} did not end`);
    const hops = legalMoves(state);
    const hop = hops[Math.floor(rand() * hops.length)];
    const seat = state.turn;
    const result = checkers.applyMove(state, { seat, ...fields(hop.from, hop.to) });
    if ("reason" in result) throw new Error(result.reason);
    state = result.state;
    steps.push({
      seat,
      from: hop.from,
      to: hop.to,
      chain: state.mustContinueFrom !== null,
      quiet: state.noProgressMoves,
      crowned: state.lastMove?.crowned === true,
    });
  }
  return { steps, final: state };
}

const gameCache: Game[] = [];
function findGame(wanted: (game: Game) => boolean): Game {
  for (let i = 0; i < 4000; i++) {
    gameCache[i] ??= randomGame(i + 1);
    if (wanted(gameCache[i])) return gameCache[i];
  }
  throw new Error("no game like that in 4000 seeds");
}

const winnerOf = (game: Game) => (game.final.outcome.kind === "win" ? game.final.outcome.seat : null);
const isDraw = (game: Game) => game.final.outcome.kind === "draw";
const hasChain = (game: Game) => game.steps.some((s) => s.chain);
/** Index of the first hop that leaves the same piece with another jump to make. */
const firstChain = (game: Game) => game.steps.findIndex((s) => s.chain);

/** Plays hops on one device by clicking: pick the piece up unless it is already mid-jump, then its square. */
function clickThrough(steps: Step[], previousChained = false) {
  let chaining = previousChained;
  for (const step of steps) {
    if (!chaining) click(step.from.row, step.from.col);
    click(step.to.row, step.to.col);
    chaining = step.chain;
  }
}

/** This device holds `mine`; the other player's hops arrive over the wire. */
function playOnline(wire: FakeWire, steps: Step[], mine: Seat, round = 0) {
  let chaining = false;
  for (const step of steps) {
    if (step.seat === mine) {
      if (!chaining) click(step.from.row, step.from.col);
      click(step.to.row, step.to.col);
    } else {
      wire.receive({ type: "move", round, move: fields(step.from, step.to) });
    }
    chaining = step.chain;
  }
}

describe("Checkers on one device", () => {
  it("opens with twelve pieces each, red to move, on the dark squares only", () => {
    wrap(<Checkers onBack={noop} />);
    expect(shownPieces()).toBe(24);
    expect(screen.getAllByText("12 pcs")).toHaveLength(2);
    expect(document.querySelectorAll(".grid-cols-8 > button")).toHaveLength(32);
    expect(document.querySelectorAll(".grid-cols-8 > div[aria-hidden='true']")).toHaveLength(32);
    expect(status()).toContain("Red's turn");
    expect(pieceAt(5, 0)).toEqual({ seat: 1, king: false });
    expect(pieceAt(2, 1)).toEqual({ seat: 2, king: false });
  });

  it("offers a picked piece's moves, plays one and hands over the turn", () => {
    wrap(<Checkers onBack={noop} />);
    click(5, 2);
    expect(labelAt(5, 2)).toContain("selected");
    expect(labelAt(4, 1)).toContain("move here");
    expect(labelAt(4, 3)).toContain("move here");
    expect(labelAt(4, 5)).not.toContain("move here");

    click(4, 3);
    expect(pieceAt(4, 3)).toEqual({ seat: 1, king: false });
    expect(pieceAt(5, 2)).toBeNull();
    expect(status()).toContain("White's turn");
    expect(labelAt(4, 3)).not.toContain("selected");
  });

  it("puts a picked piece down again when it is tapped twice, and ignores squares that are not moves", () => {
    wrap(<Checkers onBack={noop} />);
    click(5, 2);
    click(5, 2);
    expect(labelAt(5, 2)).not.toContain("selected");

    click(5, 2);
    click(3, 2); // a dark square, but not a move for that piece
    expect(labelAt(5, 2)).not.toContain("selected");
    expect(pieceAt(3, 2)).toBeNull();
    click(2, 1); // the other player's piece
    click(0, 0); // a light square
    expect(shownPieces()).toBe(24);
    expect(status()).toContain("Red's turn");
  });

  it("makes a jump compulsory and says so", () => {
    wrap(<Checkers onBack={noop} />);
    click(5, 2);
    click(4, 3);
    click(2, 5);
    click(3, 4);
    // Red's man on (4,3) now faces white's on (3,4), with (2,5) empty behind it.
    expect(screen.getByText("A jump is available, so you have to take it.")).toBeTruthy();

    // A piece that cannot jump cannot be picked up, and neither can it step.
    click(5, 0);
    expect(labelAt(5, 0)).not.toContain("selected");
    click(4, 1);
    expect(pieceAt(4, 1)).toBeNull();

    click(4, 3);
    expect(labelAt(2, 5)).toContain("jump here");
    click(2, 5);
    expect(pieceAt(3, 4)).toBeNull();
    expect(pieceAt(2, 5)).toEqual({ seat: 1, king: false });
    expect(screen.getByText("11 pcs")).toBeTruthy();
  });

  it("rings the piece that can jump while a jump is compulsory, and nothing otherwise", () => {
    const ringed = () => squares().filter((square) => square.querySelector("div[class*='ring-2']") !== null);
    wrap(<Checkers onBack={noop} />);
    expect(ringed()).toEqual([]);

    click(5, 2);
    click(4, 3);
    click(2, 5);
    click(3, 4);
    // Only Red's man on (4,3) can take white's on (3,4); the rest of Red's pieces get no ring.
    expect(ringed()).toEqual([squareAt(4, 3)]);

    // Picking it up swaps the ring for the selection mark. Tapping a piece that cannot move puts it down again.
    click(4, 3);
    expect(ringed()).toEqual([]);
    expect(labelAt(4, 3)).toContain("selected");
    click(5, 0);
    expect(ringed()).toEqual([squareAt(4, 3)]);

    // Red's jump lands on (2,5), where White's men on (1,4) and (1,6) can each take it: the rings move to them.
    click(4, 3);
    click(2, 5);
    expect(status()).toContain("White's turn");
    expect(ringed()).toEqual([squareAt(1, 4), squareAt(1, 6)]);
  });

  it("shows the same board as the engine after a whole game, and the result", () => {
    const game = findGame((g) => winnerOf(g) !== null);
    wrap(<Checkers onBack={noop} />);
    clickThrough(game.steps);
    expect(shownBoard()).toEqual(engineBoard(game.final));
    expect(status()).toContain(`${winnerOf(game) === 1 ? "Red" : "White"} wins!`);
    expect(screen.getByRole("button", { name: "Play Again" })).toBeTruthy();
    expect(screen.getByLabelText(winnerOf(game) === 1 ? "Red wins" : "White wins").textContent).toBe("1");
  });

  it("accepts no move after the game is over", () => {
    const game = findGame((g) => winnerOf(g) !== null);
    wrap(<Checkers onBack={noop} />);
    clickThrough(game.steps);
    const before = shownBoard();
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) click(row, col);
    expect(shownBoard()).toEqual(before);
  });

  it("keeps the same piece jumping, and lets no other piece move, until its jump is over", () => {
    const game = findGame(hasChain);
    const at = firstChain(game);
    wrap(<Checkers onBack={noop} />);
    clickThrough(game.steps.slice(0, at + 1));

    const hop = game.steps[at];
    expect(status()).toContain(`${hop.seat === 1 ? "Red" : "White"} keeps jumping`);
    // One message at a time: the chain's own status, not the general "a jump is available" hint.
    expect(screen.queryByText("A jump is available, so you have to take it.")).toBeNull();
    expect(labelAt(hop.to.row, hop.to.col)).toContain("selected");

    const board = shownBoard();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        if (row === hop.to.row && col === hop.to.col) continue;
        if (labelAt(row, col).includes("jump here")) continue; // where the jump may go on
        click(row, col); // every other square, including this player's other pieces, does nothing
      }
    }
    expect(shownBoard()).toEqual(board);
    expect(labelAt(hop.to.row, hop.to.col)).toContain("selected");

    // The jump goes on with the next hop of the game.
    const next = game.steps[at + 1];
    expect(next.seat).toBe(hop.seat);
    click(next.to.row, next.to.col);
    expect(pieceAt(next.to.row, next.to.col)).not.toBeNull();
  });

  it("crowns a man that reaches the far row, and the turn passes", () => {
    const game = findGame((g) => g.steps.some((s) => s.crowned));
    const at = game.steps.findIndex((s) => s.crowned);
    wrap(<Checkers onBack={noop} />);
    clickThrough(game.steps.slice(0, at));
    const { from, to, seat } = game.steps[at];
    expect(pieceAt(from.row, from.col)).toEqual({ seat, king: false });

    clickThrough([game.steps[at]], game.steps[at - 1]?.chain ?? false);
    expect(pieceAt(to.row, to.col)).toEqual({ seat, king: true });
    expect(labelAt(to.row, to.col)).toContain(`${seat === 1 ? "Red" : "White"} king`);
    expect(status()).toContain(`${seat === 1 ? "White" : "Red"}'s turn`);
  });

  it("draws after the quiet moves run out, warning before it comes", () => {
    const game = findGame(isDraw);
    wrap(<Checkers onBack={noop} />);

    const warn = game.steps.findIndex((s) => s.quiet === NO_PROGRESS_LIMIT - 10);
    clickThrough(game.steps.slice(0, warn));
    expect(screen.queryByText(/Draw if nobody captures/)).toBeNull();
    clickThrough([game.steps[warn]]);
    expect(screen.getByText("Draw if nobody captures or moves a man in 10 more moves.")).toBeTruthy();

    const last = game.steps.findIndex((s) => s.quiet === NO_PROGRESS_LIMIT - 1);
    clickThrough(game.steps.slice(warn + 1, last + 1));
    expect(screen.getByText("Draw if nobody captures or moves a man in 1 more move.")).toBeTruthy();

    clickThrough(game.steps.slice(last + 1));
    expect(status()).toContain("It's a draw!");
    expect(status()).toContain(`${NO_PROGRESS_LIMIT} moves went by with no capture and no man moved.`);
    expect(screen.getByText("Draws 1")).toBeTruthy();
    expect(shownBoard()).toEqual(engineBoard(game.final));
  });

  it("starts the next round at once, with white opening and the score kept", () => {
    const game = findGame((g) => winnerOf(g) === 1);
    wrap(<Checkers onBack={noop} />);
    clickThrough(game.steps);
    fireEvent.click(screen.getByRole("button", { name: "Play Again" }));
    expect(shownPieces()).toBe(24);
    expect(status()).toContain("White's turn");
    expect(screen.getByLabelText("Red wins").textContent).toBe("1");
    expect(screen.queryByRole("button", { name: playAgain })).toBeNull();
  });

  it("restarts at once from the header, even mid-game", () => {
    wrap(<Checkers onBack={noop} />);
    click(5, 2);
    click(4, 3);
    fireEvent.click(headerRestart());
    expect(shownPieces()).toBe(24);
    expect(pieceAt(4, 3)).toBeNull();
    expect(status()).toContain("White's turn");
  });

  it("does not leave a piece picked up across a rematch the opponent agreed to", () => {
    const wire = fakeWire();
    online(wire, true);
    click(5, 2);
    expect(labelAt(5, 2)).toContain("selected");

    // The opponent asks for a rematch while a piece is held; accepting starts a fresh board with white to open.
    wire.receive({ type: "rematch_request", round: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    wire.receive({ type: "move", round: 1, move: { fromRow: 2, fromCol: 1, toRow: 3, toCol: 0 } });

    // A piece stands on (5,2) again and it is this player's turn, but nobody has picked it up.
    expect(screen.getByText("Your turn")).toBeTruthy();
    expect(labelAt(5, 2)).toBe("Row 6, column 3, Red man, can move");
  });
});

describe("Checkers online", () => {
  it("sends the squares and never the seat, and waits for the opponent", () => {
    const wire = fakeWire();
    online(wire, true);
    expect(screen.getByText("Your turn")).toBeTruthy();
    expect(screen.getByText("You are Player 1 (Red)")).toBeTruthy();

    click(5, 2);
    click(4, 3);
    expect(wire.sent).toEqual([{ type: "move", round: 0, move: { fromRow: 5, fromCol: 2, toRow: 4, toCol: 3 } }]);
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();

    // White's piece is not the host's to move.
    click(2, 1);
    click(3, 0);
    expect(wire.sent).toHaveLength(1);
    expect(pieceAt(3, 0)).toBeNull();
    // Nothing is offered while the opponent thinks.
    expect(document.querySelectorAll("[aria-label*='can move'], [aria-label*='selected'], [aria-label*='move here']")).toHaveLength(0);
  });

  it("lets the host open and makes the guest wait", () => {
    const wire = fakeWire();
    online(wire, false);
    expect(screen.getByText("You are Player 2 (White)")).toBeTruthy();
    click(5, 2);
    click(4, 3);
    expect(wire.sent).toEqual([]);
    expect(pieceAt(4, 3)).toBeNull();

    wire.receive({ type: "move", round: 0, move: { fromRow: 5, fromCol: 2, toRow: 4, toCol: 3 } });
    expect(pieceAt(4, 3)).toEqual({ seat: 1, king: false });
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("plays a whole game to the same board on both devices", () => {
    const game = findGame((g) => winnerOf(g) !== null);
    const hostWire = fakeWire();
    online(hostWire, true);
    playOnline(hostWire, game.steps, 1);
    expect(shownBoard()).toEqual(engineBoard(game.final));
    cleanup();

    const guestWire = fakeWire();
    online(guestWire, false);
    playOnline(guestWire, game.steps, 2);
    expect(shownBoard()).toEqual(engineBoard(game.final));
  });

  it("sends a multi-jump one hop at a time and keeps the turn until it ends", () => {
    const game = findGame((g) => g.steps.some((s, i) => s.chain && g.steps[i - 1]?.seat !== s.seat));
    const at = game.steps.findIndex((s, i) => s.chain && game.steps[i - 1]?.seat !== s.seat);
    const mover = game.steps[at].seat;
    const wire = fakeWire();
    online(wire, mover === 1);
    playOnline(wire, game.steps.slice(0, at), mover);
    wire.sent.length = 0;

    click(game.steps[at].from.row, game.steps[at].from.col);
    click(game.steps[at].to.row, game.steps[at].to.col);
    expect(wire.sent).toEqual([{ type: "move", round: 0, move: fields(game.steps[at].from, game.steps[at].to) }]);
    expect(screen.getByText("Keep jumping!")).toBeTruthy();

    click(game.steps[at + 1].to.row, game.steps[at + 1].to.col);
    expect(wire.sent).toHaveLength(2);
  });

  it("holds the turn through the opponent's multi-jump and refuses any other piece moving in it", () => {
    const game = findGame((g) => g.steps.some((s, i) => s.chain && g.steps[i - 1]?.seat !== s.seat));
    const at = game.steps.findIndex((s, i) => s.chain && game.steps[i - 1]?.seat !== s.seat);
    const jumper = game.steps[at].seat;
    const mine: Seat = jumper === 1 ? 2 : 1;
    const wire = fakeWire();
    online(wire, mine === 1);
    playOnline(wire, game.steps.slice(0, at), mine);

    const first = game.steps[at];
    wire.receive({ type: "move", round: 0, move: fields(first.from, first.to) });
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();

    // Any plain step by the jumper's other pieces: refused, because the jump has not ended.
    const before = shownBoard();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        if (pieceAt(row, col)?.seat !== jumper || (row === first.to.row && col === first.to.col)) continue;
        for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
          wire.receive({ type: "move", round: 0, move: fields(sq(row, col), sq(row + dr, col + dc)) });
        }
      }
    }
    expect(shownBoard()).toEqual(before);
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();

    // The jump itself carries on.
    const next = game.steps[at + 1];
    wire.receive({ type: "move", round: 0, move: fields(next.from, next.to) });
    expect(pieceAt(next.to.row, next.to.col)).not.toBeNull();
  });

  it("says who won from each side", () => {
    const game = findGame((g) => winnerOf(g) === 2);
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

  it("shows a draw to both players", () => {
    const game = findGame(isDraw);
    const wire = fakeWire();
    online(wire, true);
    playOnline(wire, game.steps, 1);
    expect(screen.getByText("It's a draw!")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask for a rematch" })).toBeTruthy();
  });

  it("refuses moves that break the rules", () => {
    const wire = fakeWire();
    online(wire, true);
    click(5, 2);
    click(4, 3);
    const before = shownBoard();

    const send = (move: unknown, round: unknown = 0) => wire.receive({ type: "move", round, move });
    send({ fromRow: 2, fromCol: 1, toRow: 3, toCol: 1 }); // straight down: a light square
    send({ fromRow: 2, fromCol: 1, toRow: 4, toCol: 3 }); // two squares onto the host's piece, with nothing to jump
    send({ fromRow: 2, fromCol: 1, toRow: 4, toCol: 1 }); // two squares with nothing to jump
    send({ fromRow: 5, fromCol: 4, toRow: 4, toCol: 5 }); // the host's own piece
    send({ fromRow: 4, fromCol: 3, toRow: 5, toCol: 2 }); // the host's piece, backwards
    send({ fromRow: 1, fromCol: 0, toRow: 2, toCol: 1 }); // onto a friend
    send({ fromRow: 3, fromCol: 2, toRow: 4, toCol: 1 }); // from an empty square
    send({ fromRow: 2, fromCol: 1, toRow: -1, toCol: 0 });
    send({ fromRow: 2, fromCol: 1, toRow: 3, toCol: 8 });
    send({ fromRow: 8, fromCol: 1, toRow: 3, toCol: 2 });
    send({ fromRow: 2.5, fromCol: 1, toRow: 3, toCol: 2 });
    send({ fromRow: "2", fromCol: 1, toRow: 3, toCol: 2 });
    send({ fromRow: NaN, fromCol: 1, toRow: 3, toCol: 2 });
    send({ fromRow: 2, fromCol: 1, toRow: 3, toCol: 2, extra: true });
    send({ fromRow: 2, fromCol: 1, toRow: 3 });
    send({ from: [2, 1], to: [3, 2] }); // the old message shape
    send(null);
    send("2,1>3,2");
    send({ fromRow: 2, fromCol: 1, toRow: 3, toCol: 2 }, 9); // a round that is not this one
    wire.receive({ type: "move", round: 0 });
    wire.receive({ type: "move", from: [2, 1], to: [3, 2] });
    wire.receive("move");
    wire.receive(undefined);

    expect(shownBoard()).toEqual(before);
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();

    // The honest version of a move is still welcome after all that.
    send({ fromRow: 2, fromCol: 3, toRow: 3, toCol: 2 });
    expect(pieceAt(3, 2)).toEqual({ seat: 2, king: false });
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("cannot be made to move for the other seat by a forged seat in the message", () => {
    const wire = fakeWire();
    online(wire, true);
    // It is the host's turn. The guest's message is played as the guest, whatever seat it names.
    wire.receive({ type: "move", round: 0, move: { fromRow: 5, fromCol: 2, toRow: 4, toCol: 3, seat: 1 } });
    wire.receive({ type: "move", round: 0, move: { fromRow: 2, fromCol: 1, toRow: 3, toCol: 0, seat: 2 } });
    expect(shownPieces()).toBe(24);
    expect(pieceAt(3, 0)).toBeNull();
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("does not let the opponent play twice in a row", () => {
    const wire = fakeWire();
    online(wire, true);
    click(5, 2);
    click(4, 3);
    wire.receive({ type: "move", round: 0, move: { fromRow: 2, fromCol: 1, toRow: 3, toCol: 0 } });
    wire.receive({ type: "move", round: 0, move: { fromRow: 2, fromCol: 3, toRow: 3, toCol: 2 } });
    expect(pieceAt(3, 2)).toBeNull();
    expect(pieceAt(2, 3)).toEqual({ seat: 2, king: false });
  });

  it("does not let the opponent wipe the board with a reset", () => {
    const wire = fakeWire();
    online(wire, true);
    click(5, 2);
    click(4, 3);
    wire.receive({ type: "reset" });
    wire.receive({ type: "start" });
    expect(pieceAt(4, 3)).toEqual({ seat: 1, king: false });
  });

  it("shows a loss at once and ignores a move that arrives after it", () => {
    const game = findGame((g) => winnerOf(g) === 2);
    const wire = fakeWire();
    online(wire, true);
    playOnline(wire, game.steps, 1);
    expect(screen.getByText("You lose!")).toBeTruthy();

    const before = shownBoard();
    wire.receive({ type: "move", round: 0, move: { fromRow: 2, fromCol: 1, toRow: 3, toCol: 0 } });
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) click(row, col);
    expect(shownBoard()).toEqual(before);
  });
});

describe("Checkers rematch", () => {
  /** The host has lost. The wire log is cleared so a test sees only what comes next. */
  const hostLoses = (wire: FakeWire) => {
    const game = findGame((g) => winnerOf(g) === 2);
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
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(shownPieces()).toBeLessThan(24);

    wire.receive({ type: "rematch_accept", round: 0 });
    expect(shownPieces()).toBe(24);
    expect(screen.getByText("Opponent's turn...")).toBeTruthy();

    click(5, 2);
    click(4, 3);
    expect(pieceAt(4, 3)).toBeNull();
    wire.receive({ type: "move", round: 1, move: { fromRow: 2, fromCol: 1, toRow: 3, toCol: 0 } });
    expect(pieceAt(3, 0)).toEqual({ seat: 2, king: false });
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("says yes to an offer and starts at once", () => {
    const wire = fakeWire();
    hostLoses(wire);

    wire.receive({ type: "rematch_request", round: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(wire.sent).toEqual([{ type: "rematch_accept", round: 0 }]);
    expect(shownPieces()).toBe(24);
  });

  it("tells the player when the opponent says no", () => {
    const wire = fakeWire();
    hostLoses(wire);

    fireEvent.click(screen.getByRole("button", { name: "Ask for a rematch" }));
    wire.receive({ type: "rematch_decline", round: 0 });
    expect(screen.getByText("Your opponent passed on a rematch.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText("Your opponent passed on a rematch.")).toBeNull();
    expect(shownPieces()).toBeLessThan(24);
  });

  it("treats the header restart as a request the opponent has to accept, even mid-game", () => {
    const wire = fakeWire();
    online(wire, true);
    click(5, 2);
    click(4, 3);
    wire.sent.length = 0;

    fireEvent.click(headerRestart());
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(pieceAt(4, 3)).toEqual({ seat: 1, king: false });
    expect(screen.getByText("Waiting for your opponent to say yes…")).toBeTruthy();
  });

  it("drops a move that was in flight when the new round began", () => {
    const wire = fakeWire();
    hostLoses(wire);
    fireEvent.click(screen.getByRole("button", { name: "Ask for a rematch" }));
    wire.receive({ type: "rematch_accept", round: 0 });

    wire.receive({ type: "move", round: 0, move: { fromRow: 2, fromCol: 1, toRow: 3, toCol: 0 } });
    expect(pieceAt(3, 0)).toBeNull();
    expect(pieceAt(2, 1)).toEqual({ seat: 2, king: false });
  });
});

describe("Checkers on a screen reader", () => {
  it("names every playable square by place, piece and what it can do", () => {
    wrap(<Checkers onBack={noop} />);
    expect(labelAt(5, 0)).toBe("Row 6, column 1, Red man, can move");
    expect(labelAt(5, 2)).toBe("Row 6, column 3, Red man, can move");
    expect(labelAt(2, 1)).toBe("Row 3, column 2, White man");
    expect(labelAt(4, 1)).toBe("Row 5, column 2, empty");
    for (const button of document.querySelectorAll(".grid-cols-8 > button")) {
      expect(button.getAttribute("aria-label")).toMatch(/^Row \d, column \d, /);
    }
  });

  it("labels the header buttons", () => {
    wrap(<Checkers onBack={noop} />);
    expect(screen.getByRole("button", { name: "Back to games" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restart" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Checkers");
  });
});
