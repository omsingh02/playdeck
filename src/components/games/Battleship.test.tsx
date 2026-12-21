// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, type RenderResult } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { Battleship } from "@/components/games/Battleship";
import { installFakeAudio, type FakeAudioHandle } from "@/test/fakeAudio";
import { fakeWire, type FakeWire } from "@/test/fakeWire";
import { FLEET, answerFor, shipCells, type Orientation, type Placement } from "@/lib/engines/battleship";
import { commitFleet, newSalt } from "@/lib/engines/commit";

let audio: FakeAudioHandle;

beforeEach(() => {
  audio = installFakeAudio();
});

afterEach(() => {
  cleanup();
  audio.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const wrap = (node: ReactNode) => render(<SettingsProvider>{node}</SettingsProvider>);
const noop = () => {};
/** A whole round, click by click, takes a while under coverage. */
const GAME = 30_000;

// --- Two fleets that share no cell, so a mix-up between them shows ---

const layout = (orientation: Orientation, at: (i: number) => [number, number]): Placement[] =>
  FLEET.map((ship, i) => ({ name: ship.name, size: ship.size, row: at(i)[0], col: at(i)[1], orientation }));
/** One ship per row, rows A to E, all pointing right from column 1. */
const MINE = layout("horizontal", (i) => [i, 0]);
/** One ship per second column, all pointing down from row A. */
const THEIRS = layout("vertical", (i) => [0, i * 2]);
const MY_CELLS = MINE.flatMap(shipCells);
const THEIR_CELLS = THEIRS.flatMap(shipCells);
/** The i-th cell of open water: rows F and G hold no ship of either fleet. */
const water = (i: number): [number, number] => [5 + Math.floor(i / 10), i % 10];

// --- Reading the boards the way a player sees them ---

const boards = (label: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="grid"]')).filter((g) => g.getAttribute("aria-label") === label);
const cellIn = (label: string, row: number, col: number): HTMLElement => {
  const board = boards(label)[0];
  if (!board) throw new Error(`no board called "${label}"`);
  const cell = board.querySelector<HTMLElement>(`[data-r="${row}"][data-c="${col}"]`);
  if (!cell) throw new Error(`no cell ${row},${col} on "${label}"`);
  return cell;
};
const stateAt = (label: string, row: number, col: number) => cellIn(label, row, col).dataset.state;
const shipCellsOn = (label: string) => boards(label)[0].querySelectorAll('[data-state="ship"]').length;
const allBoards = () => document.querySelectorAll('[role="grid"]');
const score = () => screen.getByLabelText("Score").textContent;
const stat = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** The big result line on the card. */
const resultTitle = (name: string) => screen.getByRole("heading", { name });
/** What a screen reader is told: the text of the live status lines. */
const announced = () => screen.getAllByRole("status").map((el) => el.textContent);

/** Ships go down in the standard order, each from its first cell, in the layout's direction. */
function placeFleet(label: string, fleet: Placement[]) {
  if (fleet[0].orientation === "vertical") fireEvent.keyDown(window, { key: "r" });
  for (const ship of fleet) fireEvent.click(cellIn(label, ship.row, ship.col));
}

// --- One device ---

const local = () => wrap(<Battleship onBack={noop} />);
const ready = () => fireEvent.click(button("I'm ready"));

/** Player 1 places MINE, Player 2 places THEIRS, and the first shooter has the device. */
function setUpLocal() {
  local();
  placeFleet("Player 1's fleet", MINE);
  fireEvent.click(button("Done"));
  ready();
  placeFleet("Player 2's fleet", THEIRS);
  fireEvent.click(button("Done"));
  ready();
}

const fireLocal = (seat: 1 | 2, row: number, col: number) => fireEvent.click(cellIn(`Player ${seat}'s shots`, row, col));

describe("Battleship on one device: placing fleets", () => {
  it("starts with Player 1 placing, nothing placed yet", () => {
    local();
    expect(screen.getByText("Player 1 — place your fleet")).toBeTruthy();
    expect(screen.getByText("0/5 placed")).toBeTruthy();
    expect(screen.getByText("Place your Carrier (5)")).toBeTruthy();
    expect(shipCellsOn("Player 1's fleet")).toBe(0);
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("places the ships in order and offers Done only when all five are down", () => {
    local();
    for (const ship of MINE.slice(0, 4)) fireEvent.click(cellIn("Player 1's fleet", ship.row, ship.col));
    expect(screen.getByText("4/5 placed")).toBeTruthy();
    expect(screen.getByText("Place your Destroyer (2)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();

    fireEvent.click(cellIn("Player 1's fleet", 4, 0));
    expect(screen.getByText("5/5 placed")).toBeTruthy();
    expect(screen.getByText("Fleet placed")).toBeTruthy();
    expect(shipCellsOn("Player 1's fleet")).toBe(17);
    expect(button("Done")).toBeTruthy();
  });

  it("refuses a ship that would hang off the board", () => {
    local();
    fireEvent.click(cellIn("Player 1's fleet", 0, 6)); // a Carrier needs columns 7 to 11
    expect(screen.getByText("0/5 placed")).toBeTruthy();
    expect(shipCellsOn("Player 1's fleet")).toBe(0);
    fireEvent.click(cellIn("Player 1's fleet", 0, 5)); // columns 6 to 10 fit exactly
    expect(screen.getByText("1/5 placed")).toBeTruthy();
  });

  it("refuses a ship on top of another but allows one right beside it", () => {
    local();
    fireEvent.click(cellIn("Player 1's fleet", 0, 0)); // Carrier, A1 to A5
    fireEvent.click(cellIn("Player 1's fleet", 0, 4)); // Battleship would start on the Carrier's last cell
    expect(screen.getByText("1/5 placed")).toBeTruthy();
    fireEvent.click(cellIn("Player 1's fleet", 1, 0)); // directly below: allowed
    expect(screen.getByText("2/5 placed")).toBeTruthy();
  });

  it("turns ships with the R key or the button, and ignores R with a modifier", () => {
    local();
    expect(button(/^Horizontal/)).toBeTruthy();
    fireEvent.keyDown(window, { key: "R" });
    expect(button(/^Vertical/)).toBeTruthy();
    fireEvent.keyDown(window, { key: "r", ctrlKey: true });
    fireEvent.keyDown(window, { key: "r", metaKey: true });
    fireEvent.keyDown(window, { key: "r", altKey: true });
    expect(button(/^Vertical/)).toBeTruthy();
    fireEvent.click(button(/^Vertical/));
    expect(button(/^Horizontal/)).toBeTruthy();

    fireEvent.keyDown(window, { key: "r" });
    fireEvent.click(cellIn("Player 1's fleet", 2, 3));
    expect(stateAt("Player 1's fleet", 2, 3)).toBe("ship");
    expect(stateAt("Player 1's fleet", 6, 3)).toBe("ship"); // the Carrier stands on C4 to G4
    expect(stateAt("Player 1's fleet", 2, 4)).toBe("empty");
  });

  it("previews where the ship would go, in red when it does not fit", () => {
    local();
    const board = "Player 1's fleet";
    const previewed = (row: number, col: number) => cellIn(board, row, col).className.includes("border-[hsl(180_100%_60%)]");
    const blocked = (row: number, col: number) => cellIn(board, row, col).className.includes("border-[hsl(0_80%_60%)]");

    fireEvent.pointerMove(cellIn(board, 0, 5)); // a Carrier fits on columns 6 to 10
    for (let col = 5; col <= 9; col += 1) expect(previewed(0, col)).toBe(true);
    expect(previewed(0, 4)).toBe(false);
    expect(blocked(0, 9)).toBe(false);

    fireEvent.pointerMove(cellIn(board, 0, 7)); // it hangs off the board from here
    for (let col = 7; col <= 9; col += 1) expect(blocked(0, col)).toBe(true);
    expect(previewed(0, 7)).toBe(false);
    expect(previewed(0, 5)).toBe(false);

    fireEvent.pointerLeave(boards(board)[0]);
    expect(blocked(0, 8)).toBe(false);
    expect(previewed(0, 5)).toBe(false);
  });

  it("clears the preview once the ship is down", () => {
    local();
    const board = "Player 1's fleet";
    fireEvent.pointerMove(cellIn(board, 2, 0));
    fireEvent.click(cellIn(board, 2, 0));
    expect(stateAt(board, 2, 4)).toBe("ship");
    expect(cellIn(board, 2, 4).className).not.toContain("border-[hsl(180_100%_60%)]");
    expect(cellIn(board, 3, 4).className).not.toContain("border-[hsl(180_100%_60%)]");
  });

  it("takes back the last ship with Undo", () => {
    local();
    expect((button("Undo") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(cellIn("Player 1's fleet", 0, 0));
    fireEvent.click(cellIn("Player 1's fleet", 1, 0));
    fireEvent.click(button("Undo"));
    expect(screen.getByText("1/5 placed")).toBeTruthy();
    expect(stateAt("Player 1's fleet", 1, 0)).toBe("empty");
    expect(stateAt("Player 1's fleet", 0, 0)).toBe("ship");
  });

  it("places a whole legal fleet at random", () => {
    local();
    fireEvent.click(button("Random"));
    expect(screen.getByText("5/5 placed")).toBeTruthy();
    expect(shipCellsOn("Player 1's fleet")).toBe(17);
    expect(button("Done")).toBeTruthy();
  });

  it("clears the screen for the next player when a fleet is done", () => {
    local();
    placeFleet("Player 1's fleet", MINE);
    fireEvent.click(button("Done"));
    expect(screen.getByText("Pass the device to Player 2")).toBeTruthy();
    expect(allBoards()).toHaveLength(0);
    expect(document.querySelector('[data-state="ship"]')).toBeNull();

    ready();
    expect(screen.getByText("Player 2 — place your fleet")).toBeTruthy();
    expect(shipCellsOn("Player 2's fleet")).toBe(0);
  });

  it("needs no secure page, since nothing is hidden from a network", () => {
    vi.stubGlobal("crypto", undefined);
    setUpLocal();
    expect(screen.getByText("Player 1 — fire")).toBeTruthy();
  });
});

describe("Battleship on one device: the battle", () => {
  it("opens with Player 1 to fire and clean boards", () => {
    setUpLocal();
    expect(screen.getByText("Player 1 — fire")).toBeTruthy();
    expect(boards("Player 1's shots")).toHaveLength(1);
    expect(boards("Player 1's shots")[0].querySelectorAll('[data-state="empty"]')).toHaveLength(100);
    expect(shipCellsOn("Your fleet")).toBe(17);
    expect(score()).toBe("Player 1 0 · Player 2 0");
  });

  it("answers a shot at once, then hands the device over and says what happened to the next fleet", () => {
    setUpLocal();
    fireLocal(1, 0, 0); // Player 2's Carrier stands on A1
    expect(screen.getByText("Pass the device to Player 2")).toBeTruthy();
    expect(screen.getByText("You were hit at A1!")).toBeTruthy();
    expect(allBoards()).toHaveLength(0);

    ready();
    expect(screen.getByText("Player 2 — fire")).toBeTruthy();
    expect(stateAt("Your fleet", 0, 0)).toBe("hit"); // Player 2's own board
    fireLocal(2, 9, 9); // open water on Player 1's side
    expect(screen.getByText("They missed at J10")).toBeTruthy();

    ready();
    expect(screen.getByText("Player 1 — fire")).toBeTruthy();
    expect(stateAt("Player 1's shots", 0, 0)).toBe("hit");
    expect(stateAt("Your fleet", 9, 9)).toBe("miss");
  });

  it("tells a player their ship went down, and marks every cell of it", () => {
    setUpLocal();
    fireLocal(1, 0, 8); // Player 2's Destroyer stands on A9 and B9
    ready();
    fireLocal(2, ...water(0));
    ready();
    fireLocal(1, 1, 8);
    expect(screen.getByText("Your Destroyer was sunk")).toBeTruthy();
    ready();
    expect(stateAt("Your fleet", 0, 8)).toBe("sunk");
    expect(stateAt("Your fleet", 1, 8)).toBe("sunk");
    fireLocal(2, ...water(1));
    ready();
    expect(stateAt("Player 1's shots", 0, 8)).toBe("sunk");
    expect(stateAt("Player 1's shots", 1, 8)).toBe("sunk");
  });

  it("does not take a second shot at the same cell", () => {
    setUpLocal();
    fireLocal(1, 5, 5);
    ready();
    fireLocal(2, 5, 5);
    ready();
    expect(screen.getByText("Player 1 — fire")).toBeTruthy();
    fireLocal(1, 5, 5);
    expect(screen.getByText("Player 1 — fire")).toBeTruthy();
    expect(screen.queryByText("Pass the device to Player 2")).toBeNull();
    fireLocal(1, 5, 6);
    expect(screen.getByText("Pass the device to Player 2")).toBeTruthy();
  });

  it("makes a sound for a shot", () => {
    setUpLocal();
    const before = audio.oscillators();
    fireLocal(1, 0, 0);
    expect(audio.oscillators()).toBeGreaterThan(before);
  });

  it("ends when a player sinks the whole fleet, with their stats and the score", () => {
    setUpLocal();
    THEIR_CELLS.forEach(([row, col], i) => {
      fireLocal(1, row, col);
      if (i < THEIR_CELLS.length - 1) {
        ready();
        fireLocal(2, ...water(i));
        ready();
      }
    });
    expect(resultTitle("Player 1 wins!")).toBeTruthy();
    expect(announced()).toContain("Player 1 wins!");
    expect(screen.queryByText("Pass the device to Player 2")).toBeNull();
    expect(screen.getByRole("region", { name: "Result" })).toBeTruthy();
    expect(stat("Shots")).toBe("17");
    expect(stat("Accuracy")).toBe("100%");
    expect(stat("Ships sunk")).toBe("5");
    expect(stat("Best streak")).toBe("17");
    expect(score()).toBe("Player 1 1 · Player 2 0");
    // Nobody is checked against a fleet they locked in: the fleets were never hidden from the device.
    expect(screen.queryByText(/Waiting for them to show their fleet/)).toBeNull();
    expect(screen.queryByText(/Fair game/)).toBeNull();
    expect(boards("Player 1's shots")[0].querySelectorAll('[data-state="sunk"]')).toHaveLength(17);
    // No more shots once it is over.
    fireLocal(1, 9, 9);
    expect(stateAt("Player 1's shots", 9, 9)).toBe("empty");
  }, GAME);

  it("lets the second player win too, and credits them", () => {
    setUpLocal();
    MY_CELLS.forEach(([row, col], i) => {
      fireLocal(1, ...water(i));
      ready();
      fireLocal(2, row, col);
      if (i < MY_CELLS.length - 1) ready();
    });
    expect(resultTitle("Player 2 wins!")).toBeTruthy();
    expect(score()).toBe("Player 1 0 · Player 2 1");
    expect(stat("Shots")).toBe("17");
    expect(stat("Accuracy")).toBe("100%");
  }, GAME);

  it("counts misses against accuracy and breaks the streak", () => {
    setUpLocal();
    // Player 1: hit, hit, miss, then hits again.
    const shots: [number, number][] = [THEIR_CELLS[0], THEIR_CELLS[1], water(0), THEIR_CELLS[2]];
    shots.forEach(([row, col], i) => {
      fireLocal(1, row, col);
      ready();
      fireLocal(2, ...water(i + 10));
      ready();
    });
    // The game is not over: read the numbers off the next result instead by finishing it.
    THEIR_CELLS.slice(3).forEach(([row, col], i, rest) => {
      fireLocal(1, row, col);
      if (i < rest.length - 1) {
        ready();
        fireLocal(2, ...water(i + 20));
        ready();
      }
    });
    expect(resultTitle("Player 1 wins!")).toBeTruthy();
    expect(stat("Shots")).toBe("18");
    expect(stat("Accuracy")).toBe("94%"); // 17 of 18
    expect(stat("Best streak")).toBe("15"); // two hits, a miss, then the last fifteen
  }, GAME);

  it("starts again with the score kept and the other player shooting first", () => {
    setUpLocal();
    THEIR_CELLS.forEach(([row, col], i) => {
      fireLocal(1, row, col);
      if (i < THEIR_CELLS.length - 1) {
        ready();
        fireLocal(2, ...water(i));
        ready();
      }
    });
    fireEvent.click(button("Play Again"));
    expect(screen.getByText("Player 1 — place your fleet")).toBeTruthy();
    expect(score()).toBe("Player 1 1 · Player 2 0");
    expect(shipCellsOn("Player 1's fleet")).toBe(0);

    placeFleet("Player 1's fleet", MINE);
    fireEvent.click(button("Done"));
    ready();
    placeFleet("Player 2's fleet", THEIRS);
    fireEvent.click(button("Done"));
    expect(screen.getByText("Pass the device to Player 2")).toBeTruthy();
    ready();
    expect(screen.getByText("Player 2 — fire")).toBeTruthy();
    expect(stateAt("Player 2's shots", 0, 0)).toBe("empty");
    expect(shipCellsOn("Your fleet")).toBe(17);
  }, GAME);

  it("restarts from the header without asking anyone, keeping the score", () => {
    setUpLocal();
    fireLocal(1, 0, 0);
    ready();
    fireEvent.click(button("Restart"));
    expect(screen.getByText("Player 1 — place your fleet")).toBeTruthy();
    expect(score()).toBe("Player 1 0 · Player 2 0");
  });

  it("goes back to the games from any screen", () => {
    const onBack = vi.fn();
    wrap(<Battleship onBack={onBack} />);
    fireEvent.click(button("Back to games"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

// --- Online, against a pretend opponent ---

interface Rival {
  /** The fleet its answers follow. */
  layout: Placement[];
  /** The fleet its commitment was made from. A cheat commits to one and plays another. */
  committed: Placement[];
  salt: string;
  commit: string;
}

async function rival(played: Placement[] = THEIRS, committed: Placement[] = played): Promise<Rival> {
  const salt = newSalt();
  return { layout: played, committed, salt, commit: await commitFleet(committed, salt) };
}

interface Duel {
  wire: FakeWire;
  view: RenderResult;
  host: boolean;
  rival: Rival;
  round: number;
  /** The cells this device has shot at, for working out what the rival's fleet answers. */
  fired: { row: number; col: number }[];
}

interface Sent {
  type: string;
  round: number;
  move?: Record<string, unknown>;
}
const sent = (d: Duel) => d.wire.sent as Sent[];
const movesOf = (d: Duel, kind: string) =>
  sent(d)
    .filter((m) => m.type === "move" && m.move?.kind === kind)
    .map((m) => m.move as Record<string, unknown>);
const lastMove = (d: Duel) => sent(d)[sent(d).length - 1].move as Record<string, unknown>;

const online = (wire: FakeWire, host: boolean) =>
  wrap(<Battleship onBack={noop} isOnline isHost={host} sendData={wire.sendData} attach={wire.attach} />);

/** What Index hands the game when the link goes away or comes back: no sending while it is down. */
function setLink(d: Pick<Duel, "view" | "host" | "wire">, up: boolean) {
  d.view.rerender(
    <SettingsProvider>
      <Battleship onBack={noop} isOnline={up} isHost={d.host} sendData={up ? d.wire.sendData : undefined} attach={d.wire.attach} />
    </SettingsProvider>,
  );
}

/** This device has placed and locked in MINE; the rival has not said anything yet. */
async function lockedIn(host: boolean, them?: Rival): Promise<Duel> {
  const wire = fakeWire();
  const view = online(wire, host);
  placeFleet("Your fleet", MINE);
  fireEvent.click(button("Lock in fleet"));
  await waitFor(() => expect(wire.sent).toHaveLength(1));
  return { wire, view, host, rival: them ?? (await rival()), round: 0, fired: [] };
}

const send = (d: Duel, move: Record<string, unknown>) => d.wire.receive({ type: "move", round: d.round, move });
const theyReady = (d: Duel) => send(d, { kind: "ready", commit: d.rival.commit });
const theyReveal = (d: Duel, fleet: Placement[] = d.rival.committed, salt: string = d.rival.salt) =>
  send(d, { kind: "reveal", fleet, salt });

/** Both fleets are locked in; the host shoots first. */
async function inBattle(host: boolean, them?: Rival): Promise<Duel> {
  const d = await lockedIn(host, them);
  theyReady(d);
  return d;
}

/** This device fires, and the rival's device answers from its fleet. */
function shoot(d: Duel, row: number, col: number) {
  fireEvent.click(cellIn("Enemy waters", row, col));
  d.fired.push({ row, col });
  send(d, answerFor(d.rival.layout, d.fired, row, col));
}

/** The rival fires at this device, which answers by itself. Returns the answer it sent. */
function theyShoot(d: Duel, row: number, col: number) {
  send(d, { kind: "fire", row, col });
  return lastMove(d);
}

function winOnline(d: Duel) {
  THEIR_CELLS.forEach(([row, col], i) => {
    shoot(d, row, col);
    if (i < THEIR_CELLS.length - 1) theyShoot(d, ...water(i));
  });
}

function loseOnline(d: Duel) {
  MY_CELLS.forEach(([row, col], i) => {
    shoot(d, ...water(i));
    theyShoot(d, row, col);
  });
}


describe("Battleship online: locking in a fleet", () => {
  it("asks for a fleet first, and has no restart while placing", () => {
    online(fakeWire(), true);
    expect(screen.getByText("Place your fleet")).toBeTruthy();
    expect(boards("Your fleet")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Restart" })).toBeNull();
    expect(button("Back to games")).toBeTruthy();
  });

  it("sends only a commitment, never the fleet", async () => {
    const d = await lockedIn(true);
    expect(sent(d)).toHaveLength(1);
    expect(sent(d)[0]).toEqual({
      type: "move",
      round: 0,
      move: { kind: "ready", commit: expect.stringMatching(/^[0-9a-f]{64}$/) },
    });
    expect(screen.getByText("Fleet locked in. Waiting for the other player…")).toBeTruthy();
    expect(shipCellsOn("Your fleet (locked in)")).toBe(17);
    // A restart would only ask a rival who has not started yet.
    expect(screen.queryByRole("button", { name: "Restart" })).toBeNull();
  });

  it("sends the lock-in once, however fast the button is pressed", async () => {
    const wire = fakeWire();
    online(wire, true);
    placeFleet("Your fleet", MINE);
    const lock = button("Lock in fleet");
    fireEvent.click(lock);
    expect(screen.getByText("Locking in…")).toBeTruthy();
    expect((lock as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(lock);
    await waitFor(() => expect(screen.getByText("Fleet locked in. Waiting for the other player…")).toBeTruthy());
    expect(wire.sent).toHaveLength(1);
  });

  it("says why it cannot lock in when the page has no crypto, and sends nothing", () => {
    vi.stubGlobal("crypto", undefined);
    const wire = fakeWire();
    online(wire, true);
    placeFleet("Your fleet", MINE);
    expect(screen.getByRole("alert").textContent).toContain("secure page (https)");
    expect(screen.queryByRole("button", { name: "Lock in fleet" })).toBeNull();
    expect(wire.sent).toEqual([]);
  });

  it("lets the player try again when hashing fails", async () => {
    const wire = fakeWire();
    online(wire, true);
    placeFleet("Your fleet", MINE);
    vi.spyOn(crypto.subtle, "digest").mockRejectedValueOnce(new Error("no hashing today"));
    fireEvent.click(button("Lock in fleet"));
    await screen.findByText("Could not lock in the fleet. Try again.");
    expect(wire.sent).toEqual([]);
    expect(button("Lock in fleet")).toBeTruthy();

    fireEvent.click(button("Lock in fleet"));
    await waitFor(() => expect(wire.sent).toHaveLength(1));
    expect(screen.queryByText("Could not lock in the fleet. Try again.")).toBeNull();
  });

  it("sends nothing if the player leaves while the fleet is being locked", async () => {
    const wire = fakeWire();
    online(wire, true);
    placeFleet("Your fleet", MINE);
    fireEvent.click(button("Lock in fleet"));
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(wire.sent).toEqual([]);
  });

  it("does not start until both fleets are locked in, whichever locks first", async () => {
    const d = await lockedIn(true);
    expect(screen.getByText("Fleet locked in. Waiting for the other player…")).toBeTruthy();
    fireEvent.click(cellIn("Your fleet (locked in)", 9, 9));
    expect(movesOf(d, "fire")).toHaveLength(0);
    theyReady(d);
    expect(screen.getByText("Your turn — fire")).toBeTruthy();
  });

  it("starts in the battle when the rival locks in first", async () => {
    const wire = fakeWire();
    const them = await rival();
    online(wire, true);
    wire.receive({ type: "move", round: 0, move: { kind: "ready", commit: them.commit } });
    expect(screen.getByText("Place your fleet")).toBeTruthy();
    placeFleet("Your fleet", MINE);
    fireEvent.click(button("Lock in fleet"));
    await screen.findByText("Your turn — fire");
  });
});

describe("Battleship online: the battle", () => {
  it("lets the host open and makes the guest wait", async () => {
    await inBattle(true);
    expect(screen.getByText("Your turn — fire")).toBeTruthy();
    cleanup();

    const guest = await inBattle(false);
    expect(screen.getByText("Opponent's turn…")).toBeTruthy();
    fireEvent.click(cellIn("Enemy waters", 0, 0));
    expect(movesOf(guest, "fire")).toHaveLength(0);
    expect(stateAt("Enemy waters", 0, 0)).toBe("empty");
    expect(guest.wire.sent).toHaveLength(1); // only its own lock-in
  });

  it("sends a shot as a cell, waits for the answer and takes one shot at a time", async () => {
    const d = await inBattle(true);
    // On your turn the enemy board takes the keyboard; while a shot is out it does not.
    expect(boards("Enemy waters")[0].tabIndex).toBe(0);
    fireEvent.click(cellIn("Enemy waters", 3, 4));
    expect(lastMove(d)).toEqual({ kind: "fire", row: 3, col: 4 });
    expect(stateAt("Enemy waters", 3, 4)).toBe("pending");
    expect(screen.getByText("Waiting for their answer…")).toBeTruthy();
    expect(boards("Enemy waters")[0].tabIndex).toBe(-1);

    fireEvent.click(cellIn("Enemy waters", 5, 5));
    expect(movesOf(d, "fire")).toHaveLength(1);
    expect(stateAt("Enemy waters", 5, 5)).toBe("empty");
  });

  it("shows what the answer was and passes the turn to the rival", async () => {
    const d = await inBattle(true);
    shoot(d, 0, 0); // the rival's Carrier
    expect(stateAt("Enemy waters", 0, 0)).toBe("hit");
    expect(screen.getByText("Direct hit at A1")).toBeTruthy();
    expect(screen.getByText("Opponent's turn…")).toBeTruthy();
    expect(theyShoot(d, 9, 9)).toEqual({ kind: "answer", row: 9, col: 9, result: "miss" });
    expect(screen.getByText("They missed at J10")).toBeTruthy();
    expect(screen.getByText("Your turn — fire")).toBeTruthy();

    shoot(d, 9, 9);
    expect(stateAt("Enemy waters", 9, 9)).toBe("miss");
  });

  it("answers the rival's shots from its own fleet, and only the one it was asked", async () => {
    const d = await inBattle(false);
    expect(theyShoot(d, 0, 0)).toEqual({ kind: "answer", row: 0, col: 0, result: "hit" }); // the Carrier
    send(d, { kind: "fire", row: 9, col: 9 }); // a second shot before this device has fired
    expect(movesOf(d, "answer")).toHaveLength(1);
    expect(stateAt("Your fleet", 9, 9)).toBe("empty");
  });

  it("marks the answers on its own board", async () => {
    const d = await inBattle(false);
    theyShoot(d, 4, 0);
    shoot(d, ...water(0));
    expect(theyShoot(d, 4, 1)).toEqual({
      kind: "answer",
      row: 4,
      col: 1,
      result: "sunk",
      ship: { name: "Destroyer", cells: [[4, 0], [4, 1]] },
    });
    expect(stateAt("Your fleet", 4, 0)).toBe("sunk");
    expect(stateAt("Your fleet", 4, 1)).toBe("sunk");
    expect(stateAt("Your fleet", 0, 0)).toBe("ship");
  });

  it("keeps a shot out of turn from changing anything", async () => {
    const d = await inBattle(true);
    const before = d.wire.sent.length;
    send(d, { kind: "fire", row: 6, col: 6 }); // it is the host's turn
    send(d, { kind: "answer", row: 0, col: 0, result: "hit" }); // nothing was asked
    expect(d.wire.sent).toHaveLength(before);
    expect(stateAt("Your fleet", 6, 6)).toBe("empty");
    expect(screen.getByText("Your turn — fire")).toBeTruthy();
  });

  it("ignores messages from another round", async () => {
    const d = await inBattle(true);
    shoot(d, 0, 0);
    d.wire.receive({ type: "move", round: 7, move: { kind: "fire", row: 9, col: 9 } });
    expect(stateAt("Your fleet", 9, 9)).toBe("empty");
    expect(screen.getByText("Opponent's turn…")).toBeTruthy();
  });

  it("never puts the fleet or the salt on the wire before the round is over", async () => {
    const d = await inBattle(true);
    for (let i = 0; i < 6; i += 1) {
      shoot(d, ...water(i));
      theyShoot(d, ...MY_CELLS[i]);
    }
    expect(sent(d).some((m) => m.move && ("fleet" in m.move || "salt" in m.move))).toBe(false);
    expect(movesOf(d, "reveal")).toHaveLength(0);
  });

  it("rings the newest shot on the board it landed on", async () => {
    const d = await inBattle(true);
    // The fleet board is on the page twice (one copy per screen width, CSS hides one), so both must agree.
    const ringed = (label: string, row: number, col: number) => {
      const marks = boards(label).map((b) => b.querySelector<HTMLElement>(`[data-r="${row}"][data-c="${col}"]`)!.className.includes("ring-2"));
      expect(marks.length).toBeGreaterThan(0);
      expect(new Set(marks).size).toBe(1);
      return marks[0];
    };
    shoot(d, 0, 0);
    expect(ringed("Enemy waters", 0, 0)).toBe(true);
    theyShoot(d, 9, 9);
    expect(ringed("Your fleet", 9, 9)).toBe(true);
    expect(ringed("Enemy waters", 0, 0)).toBe(false);
    shoot(d, 9, 9);
    expect(ringed("Enemy waters", 9, 9)).toBe(true);
    expect(ringed("Enemy waters", 0, 0)).toBe(false);
    expect(ringed("Your fleet", 9, 9)).toBe(false);
  });

  it("sounds a shot", async () => {
    const d = await inBattle(true);
    const before = audio.oscillators();
    shoot(d, 0, 0);
    expect(audio.oscillators()).toBeGreaterThan(before);
  });
});

describe("Battleship online: a won round", () => {
  it("wins on the answer that sinks the last ship, scores it and shows the fleet it committed to", async () => {
    const d = await inBattle(true);
    winOnline(d);
    expect(resultTitle("Victory — enemy fleet destroyed")).toBeTruthy();
    expect(score()).toBe("You 1 · Opponent 0");
    expect(stat("Shots")).toBe("17");
    expect(stat("Accuracy")).toBe("100%");
    expect(stat("Ships sunk")).toBe("5");
    expect(button("Ask for a rematch")).toBeTruthy();

    const reveals = movesOf(d, "reveal");
    expect(reveals).toHaveLength(1);
    expect(reveals[0].fleet).toEqual(MINE);
    expect(reveals[0].salt).toMatch(/^[0-9a-f]{32}$/);
    const first = movesOf(d, "ready")[0];
    expect(await commitFleet(reveals[0].fleet, reveals[0].salt)).toBe(first.commit);
  }, GAME);

  it("waits for the rival's fleet, then calls the game fair when it checks out", async () => {
    const d = await inBattle(true);
    winOnline(d);
    expect(screen.getByText(/Waiting for them to show their fleet/)).toBeTruthy();
    theyReveal(d);
    // The check is not done yet, and an unchecked fleet is not a fair one.
    expect(screen.queryByText(/Fair game/)).toBeNull();
    await screen.findByText(/Fair game/);
    expect(screen.queryByText(/Waiting for them to show their fleet/)).toBeNull();
  }, GAME);

  it("flags a rival who shows a fleet other than the one they locked in", async () => {
    const d = await inBattle(true, await rival(THEIRS, MINE));
    winOnline(d);
    theyReveal(d, THEIRS);
    await screen.findByText(/not the one they locked in/);
    expect(screen.queryByText(/Fair game/)).toBeNull();
  }, GAME);

  it("flags a rival whose answers did not fit the fleet they showed", async () => {
    const d = await inBattle(true, await rival(THEIRS, MINE));
    winOnline(d);
    theyReveal(d); // the committed fleet, with the right salt: the lock-in holds, the answers do not
    await screen.findByText(/did not fit the fleet they showed/);
    expect(screen.queryByText(/Fair game/)).toBeNull();
  }, GAME);

  it("flags a reveal with the wrong salt", async () => {
    const d = await inBattle(true);
    winOnline(d);
    theyReveal(d, THEIRS, newSalt());
    await screen.findByText(/not the one they locked in/);
  }, GAME);

  it("makes no sound when the rival shows their fleet", async () => {
    const d = await inBattle(true);
    winOnline(d);
    const heard = audio.oscillators();
    theyReveal(d);
    await screen.findByText(/Fair game/);
    expect(audio.oscillators()).toBe(heard);
  }, GAME);

  it("does not show the winner's fleet twice or score the reveal again", async () => {
    const d = await inBattle(true);
    winOnline(d);
    theyReveal(d);
    await screen.findByText(/Fair game/);
    expect(score()).toBe("You 1 · Opponent 0");
    expect(movesOf(d, "reveal")).toHaveLength(1);
  }, GAME);
});

describe("Battleship online: a lost round", () => {
  it("loses on the answer that sinks the last ship, and shows the fleet to the rival", async () => {
    const d = await inBattle(true);
    loseOnline(d);
    expect(resultTitle("Defeat — your fleet is destroyed")).toBeTruthy();
    expect(score()).toBe("You 0 · Opponent 1");
    expect(movesOf(d, "answer")).toHaveLength(17);
    expect(lastMove(d).kind).toBe("reveal");
    expect(movesOf(d, "reveal")).toHaveLength(1);
    expect(boards("Enemy waters")[0].querySelectorAll('[data-state="ship"]')).toHaveLength(0);
  }, GAME);

  it("shows the rival's fleet on the enemy board once they reveal it", async () => {
    const d = await inBattle(true);
    loseOnline(d);
    theyReveal(d);
    await screen.findByText(/Fair game/);
    expect(boards("Enemy waters")[0].querySelectorAll('[data-state="ship"]')).toHaveLength(17);
    expect(stateAt("Enemy waters", 0, 0)).toBe("ship");
    expect(stateAt("Enemy waters", 5, 0)).toBe("miss");
  }, GAME);

  it("lets the guest lose too, on the rival's opening shot sequence", async () => {
    const d = await inBattle(false);
    MY_CELLS.forEach(([row, col], i) => {
      theyShoot(d, row, col);
      if (i < MY_CELLS.length - 1) shoot(d, ...water(i));
    });
    expect(resultTitle("Defeat — your fleet is destroyed")).toBeTruthy();
    expect(score()).toBe("Opponent 1 · You 0");
  }, GAME);
});

describe("Battleship online: rematch", () => {
  it("asks the rival, and starts a clean round with the score kept once they agree", async () => {
    const d = await inBattle(true);
    winOnline(d);
    const firstCommit = movesOf(d, "ready")[0].commit;
    d.wire.sent.length = 0;

    fireEvent.click(button("Ask for a rematch"));
    expect(d.wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(screen.getByText("Waiting for your opponent to say yes…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask for a rematch" })).toBeNull();

    d.wire.receive({ type: "rematch_accept", round: 0 });
    expect(screen.getByText("Place your fleet")).toBeTruthy();
    expect(screen.getByText("0/5 placed")).toBeTruthy();
    expect(shipCellsOn("Your fleet")).toBe(0);
    expect(score()).toBe("You 1 · Opponent 0");

    // The next round is round 1 on the wire, with a fresh salt even for the same layout.
    d.round = 1;
    placeFleet("Your fleet", MINE);
    fireEvent.click(button("Lock in fleet"));
    await waitFor(() => expect(movesOf(d, "ready")).toHaveLength(1));
    expect(sent(d)[sent(d).length - 1].round).toBe(1);
    expect(movesOf(d, "ready")[0].commit).not.toBe(firstCommit);
  }, GAME);

  it("lets the other player open the second round", async () => {
    const d = await inBattle(true);
    winOnline(d);
    fireEvent.click(button("Ask for a rematch"));
    d.wire.receive({ type: "rematch_accept", round: 0 });
    d.round = 1;
    placeFleet("Your fleet", MINE);
    fireEvent.click(button("Lock in fleet"));
    await waitFor(() => expect(movesOf(d, "ready")).toHaveLength(2));
    theyReady(d);
    expect(screen.getByText("Opponent's turn…")).toBeTruthy();
  }, GAME);

  it("accepts a rematch the rival asks for", async () => {
    const d = await inBattle(true);
    winOnline(d);
    d.wire.sent.length = 0;
    d.wire.receive({ type: "rematch_request", round: 0 });
    expect(screen.getByText("Your opponent wants a rematch.")).toBeTruthy();
    fireEvent.click(button("Accept"));
    expect(d.wire.sent).toEqual([{ type: "rematch_accept", round: 0 }]);
    expect(screen.getByText("Place your fleet")).toBeTruthy();
    expect(shipCellsOn("Your fleet")).toBe(0);
  }, GAME);

  it("makes the header restart a request the rival has to accept", async () => {
    const d = await inBattle(true);
    shoot(d, 0, 0);
    d.wire.sent.length = 0;
    fireEvent.click(button("Restart"));
    expect(d.wire.sent).toEqual([{ type: "rematch_request", round: 0 }]);
    expect(stateAt("Enemy waters", 0, 0)).toBe("hit");
    d.wire.receive({ type: "rematch_accept", round: 0 });
    expect(screen.getByText("Place your fleet")).toBeTruthy();
  });
});

describe("Battleship when the link drops and comes back", () => {
  it("keeps the round: the room stays open, so the other player can come back to it", async () => {
    const d = await inBattle(true);
    shoot(d, 0, 0);
    theyShoot(d, 9, 9);
    const sentBefore = d.wire.sent.length;

    setLink(d, false);
    expect(stateAt("Enemy waters", 0, 0)).toBe("hit");
    expect(stateAt("Your fleet", 9, 9)).toBe("miss");
    expect(shipCellsOn("Your fleet")).toBe(17);
    expect(score()).toBe("You 0 · Opponent 0");
    expect(screen.queryByText(/new Pass & Play game/)).toBeNull();

    setLink(d, true);
    expect(stateAt("Enemy waters", 0, 0)).toBe("hit");
    expect(stateAt("Your fleet", 9, 9)).toBe("miss");
    expect(d.wire.sent).toHaveLength(sentBefore);

    shoot(d, 1, 0);
    expect(d.wire.sent).toHaveLength(sentBefore + 1);
    expect(movesOf(d, "fire")).toEqual([{ kind: "fire", row: 0, col: 0 }, { kind: "fire", row: 1, col: 0 }]);
    expect(stateAt("Enemy waters", 1, 0)).toBe("hit");
  }, GAME);

  it("takes no shot on my own turn while the link is down, and takes it once the link is back", async () => {
    const d = await inBattle(true); // the host shoots first
    setLink(d, false);
    const sounds = audio.oscillators();
    fireEvent.click(cellIn("Enemy waters", 2, 2));
    expect(audio.oscillators()).toBe(sounds);
    expect(stateAt("Enemy waters", 2, 2)).toBe("empty");

    setLink(d, true);
    expect(movesOf(d, "fire")).toHaveLength(0);
    shoot(d, 2, 2);
    expect(movesOf(d, "fire")).toEqual([{ kind: "fire", row: 2, col: 2 }]);
  }, GAME);

  it("holds the answer to a shot that arrives while the link is down, takes no shot meanwhile, and answers once it is back", async () => {
    const d = await inBattle(false); // the host shoots first
    setLink(d, false);
    send(d, { kind: "fire", row: 9, col: 9 });
    expect(movesOf(d, "answer")).toHaveLength(0);

    // The shot is waiting for this device's answer, so a shot of its own would be out of order.
    const sounds = audio.oscillators();
    fireEvent.click(cellIn("Enemy waters", 0, 0));
    expect(audio.oscillators()).toBe(sounds);
    expect(stateAt("Enemy waters", 0, 0)).toBe("empty");
    expect(movesOf(d, "fire")).toHaveLength(0);

    setLink(d, true);
    expect(movesOf(d, "answer")).toEqual([{ kind: "answer", row: 9, col: 9, result: "miss" }]);
    shoot(d, 0, 0);
    expect(movesOf(d, "fire")).toEqual([{ kind: "fire", row: 0, col: 0 }]);
  }, GAME);

  it("shows the fleet after a win once the link is back, not into a dead link", async () => {
    const d = await inBattle(true);
    THEIR_CELLS.forEach(([row, col], i) => {
      if (i === THEIR_CELLS.length - 1) {
        fireEvent.click(cellIn("Enemy waters", row, col));
        d.fired.push({ row, col });
        setLink(d, false);
        send(d, answerFor(d.rival.layout, d.fired, row, col));
        return;
      }
      shoot(d, row, col);
      theyShoot(d, ...water(i));
    });
    expect(resultTitle("Victory — enemy fleet destroyed")).toBeTruthy();
    expect(movesOf(d, "reveal")).toHaveLength(0);
    setLink(d, true);
    expect(movesOf(d, "reveal")).toHaveLength(1);
  }, GAME);

  it("does not lock in a fleet whose hashing outlasts the link, and locks it in once the link is back", async () => {
    const wire = fakeWire();
    const link = { wire, host: true, view: online(wire, true) };
    placeFleet("Your fleet", MINE);
    fireEvent.click(button("Lock in fleet"));
    setLink(link, false);
    await screen.findByText("Could not lock in the fleet. Try again.");
    expect(wire.sent).toHaveLength(0);
    expect(screen.queryByText("Fleet locked in. Waiting for the other player…")).toBeNull();

    setLink(link, true);
    fireEvent.click(button("Lock in fleet"));
    await waitFor(() => expect(wire.sent).toHaveLength(1));
    expect((wire.sent[0] as Sent).move?.kind).toBe("ready");
  });

  it("asks for no rematch while the link is down, so the request is not lost on the way", async () => {
    const d = await inBattle(true);
    shoot(d, 0, 0);
    setLink(d, false);
    const sentBefore = d.wire.sent.length;
    fireEvent.click(button("Restart"));
    setLink(d, true);
    expect(d.wire.sent).toHaveLength(sentBefore);
    expect(screen.queryByText(/rematch/i)).toBeNull();
    fireEvent.click(button("Restart"));
    expect(d.wire.sent[sentBefore]).toEqual({ type: "rematch_request", round: 0 });
  }, GAME);

  it("keeps the ships already placed", () => {
    const wire = fakeWire();
    const link = { wire, host: true, view: online(wire, true) };
    fireEvent.click(cellIn("Your fleet", 0, 0));
    fireEvent.click(cellIn("Your fleet", 1, 0));
    setLink(link, false);
    setLink(link, true);
    expect(screen.getByText("2/5 placed")).toBeTruthy();
    expect(stateAt("Your fleet", 0, 4)).toBe("ship"); // the carrier's last cell
    expect(stateAt("Your fleet", 1, 3)).toBe("ship"); // the battleship's last cell
    expect(stateAt("Your fleet", 1, 4)).toBe("empty");
  });
});

describe("Battleship when the online game is given up", () => {
  // Index starts a new game (a new key) when the players choose Pass & Play, and says why.
  const gaveUp = (view: RenderResult) =>
    view.rerender(
      <SettingsProvider>
        <Battleship key="here" onBack={noop} gaveUpOnline />
      </SettingsProvider>,
    );

  it("carries on as a new Pass & Play game and says so", async () => {
    const d = await inBattle(true);
    shoot(d, 0, 0);
    gaveUp(d.view);
    expect(screen.getByText("Player 1 — place your fleet")).toBeTruthy();
    expect(screen.getByText(/new Pass & Play game/)).toBeTruthy();
    expect(shipCellsOn("Player 1's fleet")).toBe(0);
    expect(score()).toBe("Player 1 0 · Player 2 0");
    expect(movesOf(d, "fire")).toHaveLength(1);
  }, GAME);

  it("does not show that note in a game that was local from the start", () => {
    local();
    expect(screen.queryByText(/new Pass & Play game/)).toBeNull();
  });

  it("drops the note once a shot has been fired", () => {
    gaveUp(online(fakeWire(), true));
    placeFleet("Player 1's fleet", MINE);
    fireEvent.click(button("Done"));
    ready();
    placeFleet("Player 2's fleet", THEIRS);
    fireEvent.click(button("Done"));
    ready();
    expect(screen.getByText(/new Pass & Play game/)).toBeTruthy();
    fireLocal(1, 0, 0);
    ready();
    expect(screen.queryByText(/new Pass & Play game/)).toBeNull();
  });
});

describe("Battleship by keyboard", () => {
  const press = (label: string, key: string, times = 1) => {
    for (let i = 0; i < times; i += 1) fireEvent.keyDown(boards(label)[0], { key });
  };
  const focusBoard = (label: string) => boards(label)[0].focus();

  it("moves over the fleet board with the arrow keys and places a ship with Enter", () => {
    local();
    focusBoard("Player 1's fleet");
    press("Player 1's fleet", "ArrowDown", 2);
    press("Player 1's fleet", "ArrowRight", 3);
    press("Player 1's fleet", "Enter");
    expect(screen.getByText("1/5 placed")).toBeTruthy();
    expect(stateAt("Player 1's fleet", 2, 3)).toBe("ship");
    expect(stateAt("Player 1's fleet", 2, 7)).toBe("ship");
    expect(stateAt("Player 1's fleet", 2, 2)).toBe("empty");
    expect(stateAt("Player 1's fleet", 2, 8)).toBe("empty");
  });

  it("starts from the first cell, and Space works like Enter", () => {
    local();
    focusBoard("Player 1's fleet");
    press("Player 1's fleet", " ");
    expect(stateAt("Player 1's fleet", 0, 0)).toBe("ship");
    expect(stateAt("Player 1's fleet", 0, 4)).toBe("ship");
  });

  it("stops at the board's edges instead of running off it", () => {
    local();
    focusBoard("Player 1's fleet");
    press("Player 1's fleet", "ArrowUp", 3);
    press("Player 1's fleet", "ArrowLeft", 3);
    press("Player 1's fleet", "Enter"); // still A1
    expect(stateAt("Player 1's fleet", 0, 0)).toBe("ship");

    press("Player 1's fleet", "ArrowDown", 20);
    press("Player 1's fleet", "ArrowRight", 20);
    press("Player 1's fleet", "Enter"); // J10: a Battleship does not fit there
    expect(screen.getByText("1/5 placed")).toBeTruthy();
    press("Player 1's fleet", "ArrowLeft", 5);
    press("Player 1's fleet", "Enter"); // J5 to J8 does
    expect(screen.getByText("2/5 placed")).toBeTruthy();
    expect(stateAt("Player 1's fleet", 9, 4)).toBe("ship");
    expect(stateAt("Player 1's fleet", 9, 7)).toBe("ship");
    expect(stateAt("Player 1's fleet", 9, 8)).toBe("empty");
  });

  it("only takes keys while the board has focus, and leaves other keys alone", () => {
    local();
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(screen.getByText("0/5 placed")).toBeTruthy();

    const board = boards("Player 1's fleet")[0];
    board.focus();
    expect(fireEvent.keyDown(board, { key: "Tab" })).toBe(true); // not swallowed
    expect(fireEvent.keyDown(board, { key: "ArrowDown" })).toBe(false); // handled: the page does not scroll
    expect(fireEvent.keyDown(board, { key: "Enter" })).toBe(false);
  });

  it("fires from the keyboard on the shots board", () => {
    setUpLocal();
    focusBoard("Player 1's shots");
    press("Player 1's shots", "ArrowDown");
    press("Player 1's shots", "ArrowRight", 2);
    press("Player 1's shots", "Enter"); // B3: Player 2's Battleship
    expect(screen.getByText("Pass the device to Player 2")).toBeTruthy();
    expect(screen.getByText("You were hit at B3!")).toBeTruthy();
  });

  it("fires at A1 when Enter is pressed before any arrow", () => {
    setUpLocal();
    focusBoard("Player 1's shots");
    press("Player 1's shots", "Enter");
    expect(screen.getByText("You were hit at A1!")).toBeTruthy();
  });
});
