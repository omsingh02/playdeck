// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { DotsAndBoxes } from "@/components/games/DotsAndBoxes";
import { installFakeAudio, stubVibrate, type FakeAudioHandle } from "@/test/fakeAudio";
import { fakeWire, type FakeWire } from "@/test/fakeWire";
import { dotsAndBoxes, lineKey, type DotsLine, type DotsState } from "@/lib/engines/dotsandboxes";
import type { Seat } from "@/lib/engines/types";

let audio: FakeAudioHandle;
let vib: ReturnType<typeof stubVibrate>;

beforeEach(() => {
  audio = installFakeAudio();
  vib = stubVibrate();
});

afterEach(() => {
  cleanup();
  audio.dispose();
  vib.restore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wrap = (node: ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);
const noop = () => {};

const asHost = (wire: FakeWire) =>
  wrap(<DotsAndBoxes onBack={noop} isOnline isHost sendData={wire.sendData} attach={wire.attach} />);
const asGuest = (wire: FakeWire) =>
  wrap(<DotsAndBoxes onBack={noop} isOnline isHost={false} sendData={wire.sendData} attach={wire.attach} />);

// --- Reading the page the way a player sees it ---
// The board is an SVG. Geometry mirrors the component: dot (row, col) sits at PAD + n * CELL.

const CELL = 56;
const PAD = 18;
const INK = "#0f172a";

const edgeAt = (root: ParentNode, { type, row, col }: DotsLine) => {
  const x1 = PAD + col * CELL;
  const y1 = PAD + row * CELL;
  const x2 = type === "h" ? x1 + CELL : x1;
  const y2 = type === "v" ? y1 + CELL : y1;
  const drawn = root.querySelector(`line[x1="${x1}"][y1="${y1}"][x2="${x2}"][y2="${y2}"]`);
  if (drawn) return drawn;
  const hitbox = root.querySelector(`[data-line="${type}-${row}-${col}"]`);
  if (!hitbox) throw new Error(`no ${type} edge at ${row},${col}`);
  return hitbox;
};
const h = (row: number, col: number): DotsLine => ({ type: "h", row, col });
const v = (row: number, col: number): DotsLine => ({ type: "v", row, col });

const draw = (line: DotsLine, root: ParentNode = document) => fireEvent.click(edgeAt(root, line));
const isDrawn = (line: DotsLine, root: ParentNode = document) => edgeAt(root, line).getAttribute("stroke") === INK;
const drawnCount = (root: ParentNode = document) => root.querySelectorAll(`line[stroke="${INK}"]`).length;
/** The initials written in each box a player has taken. */
const claims = (root: ParentNode = document) =>
  Array.from(root.querySelectorAll(".db-claim text")).map((node) => node.textContent);
const headerReset = () => document.querySelector<HTMLButtonElement>("header button:last-child") as HTMLButtonElement;

const YOUR_TURN = "Your turn — connect two dots";
const WAITING = "Opponent thinking…";

// --- Games to replay, played out with the engine so no move list is written by hand ---

const ALL_LINES: DotsLine[] = [
  ...Array.from({ length: 5 }, (_, row) => Array.from({ length: 4 }, (_, col) => h(row, col))).flat(),
  ...Array.from({ length: 4 }, (_, row) => Array.from({ length: 5 }, (_, col) => v(row, col))).flat(),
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

function randomGame(seed: number, first: Seat = 1): { steps: Step[]; final: DotsState } {
  const rand = seeded(seed);
  let state = dotsAndBoxes.initialState(first);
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

function findGame(wanted: (game: { steps: Step[]; final: DotsState }) => boolean, first: Seat = 1) {
  for (let seed = 1; seed < 4000; seed++) {
    const game = randomGame(seed, first);
    if (wanted(game)) return game;
  }
  throw new Error("no game found for this case");
}

const winnerOf = (state: DotsState) => (state.outcome.kind === "win" ? state.outcome.seat : null);
const isTie = (state: DotsState) => state.outcome.kind === "draw";
const toMove = ({ type, row, col }: Step) => ({ type, row, col });

const clickThrough = (steps: Step[]) => steps.forEach((step) => draw(step));

/** The final score of a finished game, highest first, as the status line shows it. */
const scoreLine = (state: DotsState) => {
  const winner = winnerOf(state);
  return winner === null ? "" : `${state.scores[winner]}–${state.scores[winner === 1 ? 2 : 1]}`;
};

/** This device holds `mine`; the other player's lines arrive over the wire. */
function playOnline(wire: FakeWire, steps: Step[], mine: Seat, round = 0) {
  for (const step of steps) {
    if (step.seat === mine) draw(step);
    else wire.receive({ type: "move", round, move: toMove(step) });
  }
}

describe("Dots & Boxes on one device", () => {
  it("opens on an empty board", () => {
    wrap(<DotsAndBoxes onBack={noop} />);
    expect(drawnCount()).toBe(0);
    expect(claims()).toEqual([]);
    expect(screen.getByText(YOUR_TURN)).toBeTruthy();
  });

  it("draws the line that is tapped", () => {
    wrap(<DotsAndBoxes onBack={noop} />);
    draw(h(2, 1));
    expect(isDrawn(h(2, 1))).toBe(true);
    expect(drawnCount()).toBe(1);
  });

  it("does nothing when a drawn line is tapped again", () => {
    wrap(<DotsAndBoxes onBack={noop} />);
    draw(h(0, 0));
    const tones = audio.oscillators();
    draw(h(0, 0));
    expect(drawnCount()).toBe(1);
    expect(audio.oscillators()).toBe(tones);
  });

  it("hands over the turn after a line that closes nothing, and keeps it after one that closes a box", () => {
    wrap(<DotsAndBoxes onBack={noop} />);
    // Player 1 and 2 take turns round box (0,0). Player 2 draws the fourth side.
    draw(h(0, 0)); // P1
    draw(h(1, 0)); // P2
    draw(v(0, 0)); // P1
    draw(v(0, 1)); // P2 closes the box
    expect(claims()).toEqual(["P2"]);
    // P2 goes again. If the turn had passed, P1 would draw this one and P2 the next.
    draw(h(0, 1)); // P2, closes nothing: turn passes
    draw(h(1, 1)); // P1, makes the third side of box (0,1)
    draw(v(0, 2)); // P2 closes it
    expect(claims()).toEqual(["P2", "P2"]);
  });

  it("buzzes a little for a line and longer for a box", () => {
    wrap(<DotsAndBoxes onBack={noop} />);
    draw(h(0, 0));
    expect(vib.spy).toHaveBeenLastCalledWith(8);
    draw(h(1, 0));
    draw(v(0, 0));
    draw(v(0, 1)); // closes box (0,0)
    expect(vib.spy).toHaveBeenLastCalledWith(20);
    expect(vib.spy).toHaveBeenCalledTimes(4);
  });

  it("shows the engine's result after a whole game, whoever wins", () => {
    for (const seat of [1, 2] as const) {
      const game = findGame((g) => winnerOf(g.final) === seat);
      wrap(<DotsAndBoxes onBack={noop} />);
      clickThrough(game.steps);
      expect(screen.getByText(`P${seat} wins ${scoreLine(game.final)}!`)).toBeTruthy();
      expect(claims()).toHaveLength(16);
      expect(screen.getByRole("button", { name: "New Round" })).toBeTruthy();
      cleanup();
    }
  });

  it("calls an even game a tie", () => {
    const game = findGame((g) => isTie(g.final));
    wrap(<DotsAndBoxes onBack={noop} />);
    clickThrough(game.steps);
    expect(screen.getByText("Tie game!")).toBeTruthy();
  });

  it("starts the next round at once, with player 2 opening", () => {
    const game = findGame((g) => winnerOf(g.final) === 1);
    wrap(<DotsAndBoxes onBack={noop} />);
    clickThrough(game.steps);
    fireEvent.click(screen.getByRole("button", { name: "New Round" }));
    expect(drawnCount()).toBe(0);
    expect(claims()).toEqual([]);

    // Player 2 opens, so player 1 is the one who closes the box.
    draw(h(0, 0)); // P2
    draw(h(1, 0)); // P1
    draw(v(0, 0)); // P2
    draw(v(0, 1)); // P1 closes
    expect(claims()).toEqual(["P1"]);
  });

  it("starts over at once from the header button, mid-game", () => {
    wrap(<DotsAndBoxes onBack={noop} />);
    draw(h(0, 0));
    draw(v(0, 0));
    fireEvent.click(headerReset());
    expect(drawnCount()).toBe(0);
  });

  it("plays the second finish note a moment after the first, while the player stays", () => {
    vi.useFakeTimers();
    const game = findGame((g) => winnerOf(g.final) !== null);
    wrap(<DotsAndBoxes onBack={noop} />);
    clickThrough(game.steps);
    const tones = audio.oscillators();
    vi.advanceTimersByTime(149);
    expect(audio.oscillators()).toBe(tones);
    vi.advanceTimersByTime(1);
    expect(audio.oscillators()).toBe(tones + 1);
  });

  it("does not play the second finish note after the player has left the game", () => {
    vi.useFakeTimers();
    const game = findGame((g) => winnerOf(g.final) !== null);
    const { unmount } = wrap(<DotsAndBoxes onBack={noop} />);
    clickThrough(game.steps);
    const tones = audio.oscillators();
    unmount();
    vi.runAllTimers();
    expect(audio.oscillators()).toBe(tones);
  });
});

describe("Dots & Boxes online", () => {
  it("sends the line and never the seat, and waits for the opponent", () => {
    const wire = fakeWire();
    asHost(wire);
    expect(screen.getByText(YOUR_TURN)).toBeTruthy();

    draw(h(0, 0));
    expect(wire.sent).toEqual([{ type: "move", round: 0, move: { type: "h", row: 0, col: 0 } }]);
    expect(screen.getByText(WAITING)).toBeTruthy();

    // The guest's turn: the host cannot draw again.
    draw(h(0, 1));
    expect(wire.sent).toHaveLength(1);
    expect(isDrawn(h(0, 1))).toBe(false);
  });

  it("lets the host open and makes the guest wait", () => {
    const wire = fakeWire();
    asGuest(wire);
    draw(h(0, 0));
    expect(wire.sent).toEqual([]);
    expect(drawnCount()).toBe(0);

    wire.receive({ type: "move", round: 0, move: { type: "h", row: 0, col: 0 } });
    expect(isDrawn(h(0, 0))).toBe(true);
    expect(screen.getByText(YOUR_TURN)).toBeTruthy();
  });

  it("gives the turn back to the player who closes a box", () => {
    const wire = fakeWire();
    asHost(wire);
    draw(h(0, 0)); // host
    wire.receive({ type: "move", round: 0, move: toMove({ seat: 2, ...h(1, 0) }) });
    draw(v(0, 0)); // host
    wire.receive({ type: "move", round: 0, move: toMove({ seat: 2, ...v(0, 1) }) }); // guest closes the box
    expect(claims()).toEqual(["OP"]);
    expect(screen.getByText(WAITING)).toBeTruthy();

    // The guest is still on turn, so a second line from them lands and then it is the host's turn.
    wire.receive({ type: "move", round: 0, move: toMove({ seat: 2, ...h(0, 1) }) });
    expect(drawnCount()).toBe(5);
    expect(screen.getByText(YOUR_TURN)).toBeTruthy();
    wire.sent.length = 0;
    draw(h(1, 1));
    expect(wire.sent).toHaveLength(1);
  });

  it("buzzes for this player's lines and never for the opponent's, even one that closes a box", () => {
    const wire = fakeWire();
    asHost(wire);
    draw(h(0, 0));
    wire.receive({ type: "move", round: 0, move: { type: "h", row: 1, col: 0 } });
    draw(v(0, 0));
    expect(vib.spy).toHaveBeenCalledTimes(2);
    wire.receive({ type: "move", round: 0, move: { type: "v", row: 0, col: 1 } }); // the guest closes the box
    wire.receive({ type: "move", round: 0, move: { type: "h", row: 0, col: 1 } });
    expect(claims()).toEqual(["OP"]);
    expect(drawnCount()).toBe(5);
    expect(vib.spy).toHaveBeenCalledTimes(2);
  });

  it("plays a whole game to the same board on both devices", () => {
    const game = findGame((g) => winnerOf(g.final) !== null);
    const hostWire = fakeWire();
    const guestWire = fakeWire();
    const host = asHost(hostWire);
    const guest = asGuest(guestWire);

    for (const step of game.steps) {
      const [mover, from, to] = (step.seat === 1 ? [host, hostWire, guestWire] : [guest, guestWire, hostWire]) as readonly [
        typeof host,
        FakeWire,
        FakeWire,
      ];
      const sentBefore = from.sent.length;
      draw(step, mover.container);
      const sent = from.sent.slice(sentBefore);
      expect(sent).toHaveLength(1);
      to.receive(sent[0]);
    }

    for (const line of ALL_LINES) {
      expect(isDrawn(line, host.container)).toBe(true);
      expect(isDrawn(line, guest.container)).toBe(true);
    }
    expect(claims(host.container)).toHaveLength(16);
    expect(claims(guest.container)).toHaveLength(16);

    // Each side is told the result from its own seat.
    const winner = winnerOf(game.final) as Seat;
    const score = scoreLine(game.final);
    expect(within(host.container).getByText(winner === 1 ? `You win ${score}!` : `Opponent wins ${score}!`)).toBeTruthy();
    expect(within(guest.container).getByText(winner === 2 ? `You win ${score}!` : `Opponent wins ${score}!`)).toBeTruthy();
  });

  it("calls an even game a tie on both sides", () => {
    const game = findGame((g) => isTie(g.final));
    const wire = fakeWire();
    asHost(wire);
    playOnline(wire, game.steps, 1);
    expect(screen.getByText("Tie game!")).toBeTruthy();
  });

  it("refuses lines that break the rules", () => {
    const wire = fakeWire();
    asHost(wire);
    draw(h(0, 0));
    const tones = audio.oscillators();

    const send = (move: unknown, round: unknown = 0) => wire.receive({ type: "move", round, move });
    send({ type: "h", row: 0, col: 0 }); // already drawn
    send({ type: "h", row: 5, col: 0 }); // no such row of horizontal lines
    send({ type: "h", row: 0, col: 4 }); // no fifth horizontal line in a row
    send({ type: "v", row: 4, col: 0 });
    send({ type: "v", row: 0, col: 5 });
    send({ type: "h", row: -1, col: 0 });
    send({ type: "x", row: 0, col: 1 }); // neither h nor v
    send({ type: "h", row: 0.5, col: 1 });
    send({ type: "h", row: "0", col: 1 });
    send({ type: "h", row: Number.NaN, col: 1 });
    send({ type: "h", row: 0, col: 1, extra: true });
    send({ type: "h", row: 0 });
    send(null);
    send("h-0-1");
    send({ type: "h", row: 0, col: 1 }, 9); // a round that is not this one
    wire.receive({ type: "move", round: 0 });
    wire.receive({ type: "move", line: { type: "h", row: 0, col: 1 } }); // the old message shape
    wire.receive("move");
    wire.receive(undefined);

    expect(drawnCount()).toBe(1);
    expect(audio.oscillators()).toBe(tones);
    expect(screen.getByText(WAITING)).toBeTruthy();
  });

  it("cannot be made to draw for the other seat by a forged seat in the message", () => {
    const wire = fakeWire();
    asHost(wire);
    // It is the host's turn. The guest's message is played as the guest, whatever seat it names.
    wire.receive({ type: "move", round: 0, move: { type: "h", row: 0, col: 0, seat: 1 } });
    expect(drawnCount()).toBe(0);
    expect(screen.getByText(YOUR_TURN)).toBeTruthy();
  });

  it("does not let the opponent draw twice in a row", () => {
    const wire = fakeWire();
    asHost(wire);
    draw(h(0, 0));
    wire.receive({ type: "move", round: 0, move: { type: "h", row: 0, col: 1 } }); // closes no box
    expect(drawnCount()).toBe(2);
    wire.receive({ type: "move", round: 0, move: { type: "h", row: 0, col: 2 } });
    expect(drawnCount()).toBe(2);
  });

  it("does not let the opponent wipe the board with a reset", () => {
    const wire = fakeWire();
    asHost(wire);
    draw(h(0, 0));
    wire.receive({ type: "reset" });
    expect(drawnCount()).toBe(1);
  });

  it("ignores a line that arrives after the game is over", () => {
    const game = findGame((g) => winnerOf(g.final) !== null);
    const wire = fakeWire();
    asHost(wire);
    playOnline(wire, game.steps, 1);
    const tones = audio.oscillators();
    wire.receive({ type: "move", round: 0, move: { type: "h", row: 0, col: 0 } });
    expect(audio.oscillators()).toBe(tones);
    expect(drawnCount()).toBe(ALL_LINES.length);
  });
});

describe("Dots & Boxes rematch", () => {
  /** The host has played a whole game and lost. The wire log is cleared so a test sees only what comes next. */
  const hostLoses = (wire: FakeWire) => {
    const game = findGame((g) => winnerOf(g.final) === 2);
    asHost(wire);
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
    expect(drawnCount()).toBe(ALL_LINES.length);

    wire.receive({ type: "rematch_accept", round: 0 });
    expect(drawnCount()).toBe(0);
    expect(screen.getByText(WAITING)).toBeTruthy();

    draw(h(0, 0));
    expect(drawnCount()).toBe(0);
    wire.receive({ type: "move", round: 1, move: { type: "h", row: 0, col: 0 } });
    expect(drawnCount()).toBe(1);
    expect(screen.getByText(YOUR_TURN)).toBeTruthy();
  });

  it("says yes to an offer and starts at once", () => {
    const wire = fakeWire();
    hostLoses(wire);

    wire.receive({ type: "rematch_request", round: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(wire.sent).toEqual([{ type: "rematch_accept", round: 0 }]);
    expect(drawnCount()).toBe(0);
  });

  it("tells the player when the opponent says no", () => {
    const wire = fakeWire();
    hostLoses(wire);

    fireEvent.click(screen.getByRole("button", { name: "Ask for a rematch" }));
    wire.receive({ type: "rematch_decline", round: 0 });
    expect(screen.getByText("Your opponent passed on a rematch.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText("Your opponent passed on a rematch.")).toBeNull();
    expect(drawnCount()).toBe(ALL_LINES.length);
  });

  it("treats the header reset as a request the opponent has to accept, even mid-game", () => {
    const wire = fakeWire();
    asHost(wire);
    draw(h(0, 0));
    wire.sent.length = 0;

    fireEvent.click(headerReset());
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(drawnCount()).toBe(1);
    expect(screen.getByText("Waiting for your opponent to say yes…")).toBeTruthy();
  });

  it("drops a line that was in flight when the new round began", () => {
    const wire = fakeWire();
    hostLoses(wire);
    fireEvent.click(screen.getByRole("button", { name: "Ask for a rematch" }));
    wire.receive({ type: "rematch_accept", round: 0 });

    wire.receive({ type: "move", round: 0, move: { type: "h", row: 0, col: 0 } });
    expect(drawnCount()).toBe(0);
  });
});
