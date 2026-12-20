// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { TicTacToe } from "@/components/games/TicTacToe";
import { installFakeAudio, type FakeAudioHandle } from "@/test/fakeAudio";
import { fakeWire, type FakeWire } from "@/test/fakeWire";

let audio: FakeAudioHandle;

beforeEach(() => {
  audio = installFakeAudio();
});

afterEach(() => {
  cleanup();
  audio.dispose();
});

const wrap = (node: ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);
const noop = () => {};

/** Cell numbers are 1 to 9, as on the labels a screen reader hears. */
const tap = (n: number) => fireEvent.click(screen.getByLabelText(new RegExp(`^Cell ${n},`)));
const label = (n: number) => screen.getByLabelText(new RegExp(`^Cell ${n},`)).getAttribute("aria-label");
const emptyCells = () => screen.queryAllByLabelText(/, empty$/).length;
const playAgain = /Play again|Ask for a rematch/;

const online = (wire: FakeWire, isHost: boolean) =>
  wrap(<TicTacToe onBack={noop} isOnline isHost={isHost} sendData={wire.sendData} attach={wire.attach} />);

/** Another player's move, as it arrives over the wire. */
const theirMove = (wire: FakeWire, cell: number, round = 0) =>
  wire.receive({ type: "move", round, move: { index: cell - 1 } });

describe("Tic Tac Toe on one device", () => {
  it("alternates X and O and ignores a tap on a taken cell", () => {
    wrap(<TicTacToe onBack={noop} />);
    tap(1);
    expect(label(1)).toBe("Cell 1, X");
    expect(screen.getByText("O's turn")).toBeTruthy();

    tap(1);
    expect(label(1)).toBe("Cell 1, X");
    expect(screen.getByText("O's turn")).toBeTruthy();

    tap(2);
    expect(label(2)).toBe("Cell 2, O");
    expect(screen.getByText("X's turn")).toBeTruthy();
  });

  it("stops at a win, and the next round opens with O", () => {
    wrap(<TicTacToe onBack={noop} />);
    [1, 4, 2, 5, 3].forEach(tap);
    expect(screen.getByText("X wins the round")).toBeTruthy();

    tap(7);
    expect(label(7)).toBe("Cell 7, empty");

    fireEvent.click(screen.getByRole("button", { name: playAgain }));
    expect(emptyCells()).toBe(9);
    expect(screen.getByText("O's turn")).toBeTruthy();
  });

  it("calls a full board with no line a draw", () => {
    wrap(<TicTacToe onBack={noop} />);
    // X O X
    // O O X
    // X X O
    [1, 2, 3, 4, 6, 5, 7, 9, 8].forEach(tap);
    expect(screen.getByText("Cat's game")).toBeTruthy();
    expect(emptyCells()).toBe(0);
  });

  it("starts a new round from the header button even mid-game", () => {
    wrap(<TicTacToe onBack={noop} />);
    tap(5);
    fireEvent.click(screen.getByLabelText("New round"));
    expect(emptyCells()).toBe(9);
  });
});

describe("Tic Tac Toe online", () => {
  it("sends the cell and never the seat, and waits for the opponent", () => {
    const wire = fakeWire();
    online(wire, true);
    expect(screen.getByText("Your turn")).toBeTruthy();
    expect(screen.getByText("You're X")).toBeTruthy();

    tap(1);
    expect(wire.sent).toEqual([{ type: "move", round: 0, move: { index: 0 } }]);
    expect(screen.getByText(/Opponent's turn/)).toBeTruthy();

    tap(2);
    expect(wire.sent).toHaveLength(1);
    expect(label(2)).toBe("Cell 2, empty");

    theirMove(wire, 5);
    expect(label(5)).toBe("Cell 5, O");
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("lets the host open and makes the guest wait, as O", () => {
    const wire = fakeWire();
    online(wire, false);
    expect(screen.getByText("You're O")).toBeTruthy();
    expect(screen.getByText(/Opponent's turn/)).toBeTruthy();

    tap(1);
    expect(wire.sent).toEqual([]);
    expect(label(1)).toBe("Cell 1, empty");

    theirMove(wire, 1);
    expect(label(1)).toBe("Cell 1, X");
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("refuses moves that break the rules", () => {
    const wire = fakeWire();
    online(wire, true);
    tap(1);

    theirMove(wire, 1); // a cell that is taken
    theirMove(wire, 5, 7); // a round that is not this one
    wire.receive({ type: "move", round: 0, move: { index: 9 } }); // off the board
    wire.receive({ type: "move", round: 0, move: { index: "4" } }); // wrong type
    wire.receive({ type: "move", round: 0 }); // no move at all
    wire.receive("move");
    wire.receive(null);

    expect(emptyCells()).toBe(8);
    expect(screen.getByText(/Opponent's turn/)).toBeTruthy();
  });

  it("cannot be made to move for the other seat by a forged seat in the message", () => {
    const wire = fakeWire();
    online(wire, true); // the host's turn: the opponent has no move yet
    wire.receive({ type: "move", round: 0, move: { index: 0, seat: 1 } });
    expect(emptyCells()).toBe(9);
    expect(screen.getByText("Your turn")).toBeTruthy();
  });

  it("does not let the opponent move twice in a row", () => {
    const wire = fakeWire();
    online(wire, true);
    tap(1);
    theirMove(wire, 2);
    theirMove(wire, 3);
    expect(label(2)).toBe("Cell 2, O");
    expect(label(3)).toBe("Cell 3, empty");
  });

  it("does not let the opponent wipe the board with a reset", () => {
    const wire = fakeWire();
    online(wire, true);
    tap(1);
    wire.receive({ type: "reset" });
    expect(label(1)).toBe("Cell 1, X");
  });

  it("ignores a move that arrives after the game is won", () => {
    const wire = fakeWire();
    online(wire, true);
    tap(1);
    theirMove(wire, 4);
    tap(2);
    theirMove(wire, 5);
    tap(3);
    expect(screen.getByText("You win!")).toBeTruthy();

    theirMove(wire, 7);
    expect(label(7)).toBe("Cell 7, empty");
  });

  it("shows a loss when the opponent completes a line", () => {
    const wire = fakeWire();
    online(wire, false);
    theirMove(wire, 1);
    tap(4);
    theirMove(wire, 2);
    tap(5);
    theirMove(wire, 3);
    expect(screen.getByText("You lose")).toBeTruthy();
  });
});

describe("Tic Tac Toe rematch", () => {
  /** The host has won with the top row. */
  const hostWins = (wire: FakeWire) => {
    online(wire, true);
    tap(1);
    theirMove(wire, 4);
    tap(2);
    theirMove(wire, 5);
    tap(3);
    wire.sent.length = 0;
  };

  it("needs the other player to say yes, then the guest opens", () => {
    const wire = fakeWire();
    hostWins(wire);

    fireEvent.click(screen.getByRole("button", { name: playAgain }));
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(screen.getByText("Waiting for your opponent to say yes…")).toBeTruthy();
    expect(emptyCells()).toBe(4); // the finished board stays until they agree

    wire.receive({ type: "rematch_accept", round: 0 });
    expect(emptyCells()).toBe(9);
    expect(screen.getByText(/Opponent's turn/)).toBeTruthy();
    // The new round's first move belongs to the guest, and only the guest.
    tap(1);
    expect(emptyCells()).toBe(9);
    theirMove(wire, 5, 1);
    expect(label(5)).toBe("Cell 5, O");
  });

  it("says yes to an offer and starts at once", () => {
    const wire = fakeWire();
    hostWins(wire);

    wire.receive({ type: "rematch_request", round: 0 });
    expect(screen.getByText("Your opponent wants a rematch.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(wire.sent).toEqual([{ type: "rematch_accept", round: 0 }]);
    expect(emptyCells()).toBe(9);
  });

  it("can say no to an offer", () => {
    const wire = fakeWire();
    hostWins(wire);

    wire.receive({ type: "rematch_request", round: 0 });
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect(wire.sent).toEqual([{ type: "rematch_decline", round: 0 }]);
    expect(emptyCells()).toBe(4);
    expect(screen.queryByText("Your opponent wants a rematch.")).toBeNull();
    expect(screen.getByRole("button", { name: playAgain })).toBeTruthy();
  });

  it("tells the player when the opponent says no", () => {
    const wire = fakeWire();
    hostWins(wire);

    fireEvent.click(screen.getByRole("button", { name: playAgain }));
    wire.receive({ type: "rematch_decline", round: 0 });
    expect(screen.getByText("Your opponent passed on a rematch.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText("Your opponent passed on a rematch.")).toBeNull();
    expect(emptyCells()).toBe(4);
  });

  it("asks for consent when the header button is used mid-game, and keeps the board", () => {
    const wire = fakeWire();
    online(wire, true);
    tap(5);
    wire.sent.length = 0;

    fireEvent.click(screen.getByLabelText("New round"));
    expect(wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(label(5)).toBe("Cell 5, X");
  });
});
