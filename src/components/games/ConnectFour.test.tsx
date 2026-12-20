// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { ConnectFour } from "@/components/games/ConnectFour";
import { installFakeAudio, type FakeAudioHandle } from "@/test/fakeAudio";
import { fakeWire, type FakeWire } from "@/test/fakeWire";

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

/** Columns are 1 to 7, as on the labels a screen reader hears. */
const drop = (col: number) => fireEvent.pointerDown(screen.getByLabelText(`Drop in column ${col}`));
const discs = () => document.querySelectorAll(".c4-disc").length;
const playAgain = /Play Again|Ask for a rematch/;

const online = (wire: FakeWire, isHost: boolean) =>
  wrap(<ConnectFour onBack={noop} isOnline isHost={isHost} sendData={wire.sendData} attach={wire.attach} />);

/** Another player's disc, as it arrives over the wire. `col` is 1 to 7. */
const theirDrop = (wire: FakeWire, col: number, round = 0) =>
  wire.receive({ type: "move", round, move: { col: col - 1 } });

/** Player 1 stacks column 1 four high while player 2 stacks column 2. */
const player1WinsOnOneDevice = () => [1, 2, 1, 2, 1, 2, 1].forEach(drop);

describe("Connect Four on one device", () => {
  it("shows the result the moment the winning disc is dropped", () => {
    wrap(<ConnectFour onBack={noop} />);
    player1WinsOnOneDevice();
    // No timers have run. The old board waited 380 ms before it admitted the game was over.
    expect(screen.getByText("PLAYER 1 WINS")).toBeTruthy();
  });

  it("accepts no disc after a win", () => {
    wrap(<ConnectFour onBack={noop} />);
    player1WinsOnOneDevice();
    expect(discs()).toBe(7);
    drop(5);
    drop(1);
    expect(discs()).toBe(7);
  });

  it("does not take a disc for a full column", () => {
    wrap(<ConnectFour onBack={noop} />);
    // The players alternate, so six drops in one column never make four of a colour in a row.
    [1, 1, 1, 1, 1, 1].forEach(drop);
    expect(discs()).toBe(6);
    const column = screen.getByLabelText("Drop in column 1") as HTMLButtonElement;
    expect(column.disabled).toBe(true);
    drop(1);
    expect(discs()).toBe(6);
  });

  it("opens the next round with player 2", () => {
    wrap(<ConnectFour onBack={noop} />);
    player1WinsOnOneDevice();
    fireEvent.click(screen.getByRole("button", { name: playAgain }));
    expect(discs()).toBe(0);
    expect(screen.getByText("PLAYER 2'S TURN")).toBeTruthy();
  });

  it("holds the win jingle until the disc has landed, but not the result", () => {
    vi.useFakeTimers();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) =>
        k === "party-games-settings" ? JSON.stringify({ soundEnabled: true, hapticEnabled: false, musicEnabled: false }) : null,
      setItem: vi.fn(),
    });
    wrap(<ConnectFour onBack={noop} />);
    [1, 2, 1, 2, 1, 2].forEach(drop);
    drop(1);
    expect(screen.getByText("PLAYER 1 WINS")).toBeTruthy();

    const atWin = audio.oscillators();
    act(() => {
      vi.advanceTimersByTime(379);
    });
    expect(audio.oscillators()).toBe(atWin);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(audio.oscillators()).toBeGreaterThan(atWin);
  });
});

describe("Connect Four online", () => {
  it("sends the column and never the seat, and waits for the opponent", () => {
    const wire = fakeWire();
    online(wire, true);
    expect(screen.getByText("YOUR TURN")).toBeTruthy();

    drop(3);
    expect(wire.sent).toEqual([{ type: "move", round: 0, move: { col: 2 } }]);
    expect(screen.getByText(/OPPONENT/)).toBeTruthy();

    drop(4);
    expect(wire.sent).toHaveLength(1);
    expect(discs()).toBe(1);

    theirDrop(wire, 4);
    expect(discs()).toBe(2);
    expect(screen.getByText("YOUR TURN")).toBeTruthy();
  });

  it("lets the host open and makes the guest wait", () => {
    const wire = fakeWire();
    online(wire, false);
    drop(1);
    expect(wire.sent).toEqual([]);
    expect(discs()).toBe(0);

    theirDrop(wire, 1);
    expect(discs()).toBe(1);
    expect(screen.getByText("YOUR TURN")).toBeTruthy();
  });

  it("refuses discs that break the rules", () => {
    const wire = fakeWire();
    online(wire, true);
    drop(1);

    theirDrop(wire, 0); // off the left edge
    theirDrop(wire, 8); // off the right edge
    theirDrop(wire, 2, 9); // a round that is not this one
    wire.receive({ type: "move", round: 0, move: { col: 1.5 } });
    wire.receive({ type: "move", round: 0, move: { col: "2" } });
    wire.receive({ type: "move", round: 0, move: { col: NaN } });
    wire.receive({ type: "move", round: 0 });
    wire.receive({ type: "move", col: 2, row: 5, player: 2 }); // the old message shape
    wire.receive("move");
    wire.receive(undefined);

    expect(discs()).toBe(1);
    expect(screen.getByText(/OPPONENT/)).toBeTruthy();
  });

  it("does not let the opponent drop twice in a row", () => {
    const wire = fakeWire();
    online(wire, true);
    drop(1);
    theirDrop(wire, 2);
    theirDrop(wire, 3);
    expect(discs()).toBe(2);
  });

  it("cannot be made to move for the other seat by a forged seat in the message", () => {
    const wire = fakeWire();
    online(wire, true);
    wire.receive({ type: "move", round: 0, move: { col: 0, seat: 1 } });
    expect(discs()).toBe(0);
    expect(screen.getByText("YOUR TURN")).toBeTruthy();
  });

  it("does not let the opponent wipe the board with a reset", () => {
    const wire = fakeWire();
    online(wire, true);
    drop(1);
    wire.receive({ type: "reset" });
    expect(discs()).toBe(1);
  });

  it("shows a loss at once and ignores a disc that arrives after it", () => {
    const wire = fakeWire();
    online(wire, true);
    // The guest stacks column 2; the host scatters.
    drop(1);
    theirDrop(wire, 2);
    drop(3);
    theirDrop(wire, 2);
    drop(4);
    theirDrop(wire, 2);
    drop(6);
    theirDrop(wire, 2);
    expect(screen.getByText("YOU LOSE")).toBeTruthy();

    const before = discs();
    theirDrop(wire, 5);
    drop(5);
    expect(discs()).toBe(before);
  });
});

describe("Connect Four rematch", () => {
  /** The host has lost; the guest's column 2 is four high. */
  const hostLoses = (wire: FakeWire) => {
    online(wire, true);
    drop(1);
    theirDrop(wire, 2);
    drop(3);
    theirDrop(wire, 2);
    drop(4);
    theirDrop(wire, 2);
    drop(6);
    theirDrop(wire, 2);
    wire.sent.length = 0;
  };

  it("needs the other player to say yes, then the guest opens", () => {
    const wire = fakeWire();
    hostLoses(wire);

    fireEvent.click(screen.getByRole("button", { name: playAgain }));
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(screen.getByText("Waiting for your opponent to say yes…")).toBeTruthy();
    expect(discs()).toBe(8);

    wire.receive({ type: "rematch_accept", round: 0 });
    expect(discs()).toBe(0);
    expect(screen.getByText(/OPPONENT/)).toBeTruthy();
    drop(1);
    expect(discs()).toBe(0);
    theirDrop(wire, 4, 1);
    expect(discs()).toBe(1);
  });

  it("says yes to an offer and starts at once", () => {
    const wire = fakeWire();
    hostLoses(wire);

    wire.receive({ type: "rematch_request", round: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(wire.sent).toEqual([{ type: "rematch_accept", round: 0 }]);
    expect(discs()).toBe(0);
  });

  it("tells the player when the opponent says no", () => {
    const wire = fakeWire();
    hostLoses(wire);

    fireEvent.click(screen.getByRole("button", { name: playAgain }));
    wire.receive({ type: "rematch_decline", round: 0 });
    expect(screen.getByText("Your opponent passed on a rematch.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText("Your opponent passed on a rematch.")).toBeNull();
    expect(discs()).toBe(8);
  });

  it("asks for consent when the header button is used mid-game, and keeps the board", () => {
    const wire = fakeWire();
    online(wire, true);
    drop(4);
    wire.sent.length = 0;

    fireEvent.click(screen.getByLabelText("Reset"));
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(discs()).toBe(1);
  });
});
