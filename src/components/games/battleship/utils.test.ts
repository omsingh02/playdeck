import { describe, expect, it } from "vitest";
import { FLEET, GRID_SIZE, shipCells, type LastEvent, type Placement, type Shot, type SunkShip } from "@/lib/engines/battleship";
import {
  attackGrid,
  canPlace,
  cellName,
  createEmptyGrid,
  defenseGrid,
  describeShot,
  enemyShipRows,
  fleetGrid,
  ownShipRows,
  randomFleet,
  shotStats,
} from "./utils";

const ship = (name: string, row: number, col: number, orientation: Placement["orientation"]): Placement => ({
  name,
  size: (FLEET.find((s) => s.name === name) as { size: number }).size,
  row,
  col,
  orientation,
});

/** Rows A to E, each ship starting in column 1 and running right. */
const FLEET_A: Placement[] = [
  ship("Carrier", 0, 0, "horizontal"),
  ship("Battleship", 1, 0, "horizontal"),
  ship("Cruiser", 2, 0, "horizontal"),
  ship("Submarine", 3, 0, "horizontal"),
  ship("Destroyer", 4, 0, "horizontal"),
];

const seeded = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shot = (row: number, col: number, result: Shot["result"]): Shot => ({ row, col, result });

describe("cellName", () => {
  it("names a cell the way the board's labels do: row letter, then column number", () => {
    expect(cellName(0, 0)).toBe("A1");
    expect(cellName(1, 3)).toBe("B4");
    expect(cellName(9, 9)).toBe("J10");
  });
});

describe("createEmptyGrid", () => {
  it("is ten by ten, all water, and a fresh grid each time", () => {
    const grid = createEmptyGrid();
    expect(grid).toHaveLength(GRID_SIZE);
    for (const row of grid) {
      expect(row).toHaveLength(GRID_SIZE);
      expect(row.every((cell) => cell === "empty")).toBe(true);
    }
    grid[0][0] = "ship";
    expect(createEmptyGrid()[0][0]).toBe("empty");
  });
});

describe("canPlace", () => {
  it("accepts a ship that fits in open water, in both directions", () => {
    expect(canPlace([], 0, 0, 5, "horizontal")).toBe(true);
    expect(canPlace([], 0, 0, 5, "vertical")).toBe(true);
  });

  it("accepts a ship that ends exactly on the last row or column", () => {
    expect(canPlace([], 0, 5, 5, "horizontal")).toBe(true);
    expect(canPlace([], 5, 0, 5, "vertical")).toBe(true);
    expect(canPlace([], 9, 9, 1, "horizontal")).toBe(true);
  });

  it("refuses a ship that runs off the right edge or the bottom edge by one cell", () => {
    expect(canPlace([], 0, 6, 5, "horizontal")).toBe(false);
    expect(canPlace([], 6, 0, 5, "vertical")).toBe(false);
  });

  it("refuses a start outside the board", () => {
    expect(canPlace([], -1, 0, 2, "horizontal")).toBe(false);
    expect(canPlace([], 0, -1, 2, "horizontal")).toBe(false);
    expect(canPlace([], 10, 0, 2, "horizontal")).toBe(false);
    expect(canPlace([], 0, 10, 2, "vertical")).toBe(false);
  });

  it("refuses to cover a ship that is already there, wherever the overlap is", () => {
    const placed = [ship("Carrier", 2, 2, "horizontal")]; // C3 to C7
    expect(canPlace(placed, 2, 2, 2, "horizontal")).toBe(false);
    expect(canPlace(placed, 2, 6, 3, "horizontal")).toBe(false); // overlaps the last cell only
    expect(canPlace(placed, 0, 4, 3, "vertical")).toBe(false); // crosses it
    expect(canPlace(placed, 2, 7, 3, "horizontal")).toBe(true); // starts right after it
    expect(canPlace(placed, 3, 2, 3, "horizontal")).toBe(true); // right below it: touching is allowed
  });
});

describe("fleetGrid", () => {
  it("marks exactly the cells the ships cover", () => {
    const grid = fleetGrid(FLEET_A);
    const ships = grid.flatMap((row, r) => row.flatMap((cell, c) => (cell === "ship" ? [`${r},${c}`] : [])));
    const expected = FLEET_A.flatMap(shipCells).map(([r, c]) => `${r},${c}`);
    expect(ships.sort()).toEqual(expected.sort());
    expect(ships).toHaveLength(17);
  });

  it("is an empty board for no ships", () => {
    expect(fleetGrid([])).toEqual(createEmptyGrid());
  });
});

describe("randomFleet", () => {
  it("places the whole standard fleet, inside the board, with no ships on top of each other", () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const fleet = randomFleet(seeded(seed));
      expect(fleet.map((s) => s.name)).toEqual(FLEET.map((s) => s.name));
      expect(fleet.map((s) => s.size)).toEqual(FLEET.map((s) => s.size));
      const cells = fleet.flatMap(shipCells);
      expect(cells).toHaveLength(17);
      expect(new Set(cells.map(([r, c]) => `${r},${c}`)).size).toBe(17);
      for (const [r, c] of cells) {
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThan(GRID_SIZE);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThan(GRID_SIZE);
      }
    }
  });

  it("gives the same fleet for the same random numbers, and a different one for others", () => {
    expect(randomFleet(seeded(7))).toEqual(randomFleet(seeded(7)));
    expect(randomFleet(seeded(7))).not.toEqual(randomFleet(seeded(8)));
  });

  it("uses both directions", () => {
    const orientations = new Set<string>();
    for (let seed = 1; seed <= 20; seed += 1) for (const s of randomFleet(seeded(seed))) orientations.add(s.orientation);
    expect(orientations).toEqual(new Set(["horizontal", "vertical"]));
  });

  it("reaches the far edge: a ship can start on the last row and column it fits in", () => {
    // The first ship's three draws are the top of their ranges: vertical, last row it fits from, last column.
    const rest = seeded(3);
    const first = [0.999999, 0.999999, 0.999999];
    const fleet = randomFleet(() => first.shift() ?? rest());
    expect(fleet[0]).toMatchObject({ name: "Carrier", orientation: "vertical", row: 5, col: 9 });
    expect(fleet.flatMap(shipCells)).toHaveLength(17);
  });

  it("starts the first ship at the top left when the draws are all zero", () => {
    const rest = seeded(3);
    const first = [0, 0, 0];
    const fleet = randomFleet(() => first.shift() ?? rest());
    expect(fleet[0]).toMatchObject({ name: "Carrier", orientation: "horizontal", row: 0, col: 0 });
  });

  it("gives up with an error, not half a fleet, when no fleet can be placed", () => {
    // Always the same spot: the second ship can never find room.
    expect(() => randomFleet(() => 0)).toThrow("Could not place a fleet");
  });
});

describe("attackGrid", () => {
  it("shows pending, miss, hit and sunk shots, and nothing else when the fleet is not known", () => {
    const shots = [shot(0, 0, null), shot(0, 1, "miss"), shot(0, 2, "hit"), shot(0, 3, "sunk")];
    const sunk: SunkShip[] = [{ name: "Destroyer", cells: [[0, 3], [0, 4]] }];
    const grid = attackGrid(shots, sunk);
    expect(grid[0].slice(0, 6)).toEqual(["pending", "miss", "hit", "sunk", "sunk", "empty"]);
    expect(grid.flat().filter((cell) => cell === "ship")).toHaveLength(0);
  });

  it("draws the revealed fleet under the shots, so a shot always wins over the ship under it", () => {
    const grid = attackGrid([shot(0, 0, "hit"), shot(9, 9, "miss")], [], FLEET_A);
    expect(grid[0][0]).toBe("hit");
    expect(grid[0][1]).toBe("ship");
    expect(grid[9][9]).toBe("miss");
  });

  it("paints a sunk ship over the hits on it", () => {
    const destroyer = ship("Destroyer", 4, 0, "horizontal");
    const grid = attackGrid([shot(4, 0, "hit"), shot(4, 1, "sunk")], [{ name: "Destroyer", cells: shipCells(destroyer) }], [destroyer]);
    expect(grid[4][0]).toBe("sunk");
    expect(grid[4][1]).toBe("sunk");
  });
});

describe("defenseGrid", () => {
  it("is a player's own ships with the other player's shots on them", () => {
    const grid = defenseGrid(FLEET_A, [shot(0, 0, "hit"), shot(7, 7, "miss"), shot(8, 8, null)], []);
    expect(grid[0][0]).toBe("hit");
    expect(grid[0][1]).toBe("ship");
    expect(grid[7][7]).toBe("miss");
    expect(grid[8][8]).toBe("pending");
  });
});

describe("ownShipRows", () => {
  it("counts hits per ship and flags the ones that are sunk", () => {
    const shots = [shot(0, 0, "hit"), shot(0, 1, "hit"), shot(4, 0, "hit"), shot(4, 1, "sunk"), shot(9, 9, "miss")];
    const sunk: SunkShip[] = [{ name: "Destroyer", cells: [[4, 0], [4, 1]] }];
    const rows = ownShipRows(FLEET_A, shots, sunk);
    expect(rows.map((r) => r.name)).toEqual(FLEET.map((s) => s.name));
    expect(rows.find((r) => r.name === "Carrier")).toEqual({ name: "Carrier", size: 5, hits: 2, sunk: false });
    expect(rows.find((r) => r.name === "Destroyer")).toEqual({ name: "Destroyer", size: 2, hits: 2, sunk: true });
    expect(rows.find((r) => r.name === "Cruiser")).toEqual({ name: "Cruiser", size: 3, hits: 0, sunk: false });
  });

  it("ignores shots that were misses or are still waiting for an answer", () => {
    const rows = ownShipRows(FLEET_A, [shot(0, 0, null), shot(0, 1, "miss")], []);
    expect(rows.every((r) => r.hits === 0 && !r.sunk)).toBe(true);
  });

  it("is empty before the fleet is placed", () => {
    expect(ownShipRows([], [], [])).toEqual([]);
  });
});

describe("enemyShipRows", () => {
  it("lists the whole standard fleet as afloat when nothing has been sunk", () => {
    const rows = enemyShipRows([]);
    expect(rows).toEqual(FLEET.map(({ name, size }) => ({ name, size, hits: 0, sunk: false })));
  });

  it("shows a sunk ship as fully hit, and only that ship", () => {
    const rows = enemyShipRows([{ name: "Cruiser", cells: [[0, 0], [0, 1], [0, 2]] }]);
    expect(rows.find((r) => r.name === "Cruiser")).toEqual({ name: "Cruiser", size: 3, hits: 3, sunk: true });
    expect(rows.filter((r) => r.sunk)).toHaveLength(1);
  });
});

describe("shotStats", () => {
  it("is zero before any shot, with no division by zero", () => {
    expect(shotStats([])).toEqual({ shots: 0, hits: 0, accuracy: 0, longestStreak: 0 });
  });

  it("does not count a shot that has no answer yet", () => {
    expect(shotStats([shot(0, 0, "hit"), shot(0, 1, null)])).toEqual({ shots: 1, hits: 1, accuracy: 100, longestStreak: 1 });
  });

  it("counts a sunk shot as a hit and rounds accuracy to a whole percent", () => {
    const stats = shotStats([shot(0, 0, "miss"), shot(0, 1, "hit"), shot(0, 2, "sunk")]);
    expect(stats).toEqual({ shots: 3, hits: 2, accuracy: 67, longestStreak: 2 });
  });

  it("keeps the longest run of hits, and a miss ends a run", () => {
    const stats = shotStats([
      shot(0, 0, "hit"),
      shot(0, 1, "hit"),
      shot(0, 2, "miss"),
      shot(0, 3, "hit"),
      shot(0, 4, "hit"),
      shot(0, 5, "hit"),
      shot(0, 6, "miss"),
      shot(0, 7, "hit"),
    ]);
    expect(stats.longestStreak).toBe(3);
    expect(stats.hits).toBe(6);
    expect(stats.accuracy).toBe(75);
  });

  it("is zero accuracy for all misses", () => {
    expect(shotStats([shot(0, 0, "miss"), shot(0, 1, "miss")])).toEqual({ shots: 2, hits: 0, accuracy: 0, longestStreak: 0 });
  });
});

describe("describeShot", () => {
  const answer = (by: 1 | 2, result: "miss" | "hit" | "sunk", ship: SunkShip | null = null): LastEvent => ({
    kind: "answer",
    by,
    row: 1,
    col: 3,
    result,
    ship,
  });
  const sunk: SunkShip = { name: "Cruiser", cells: [[1, 3], [1, 4], [1, 5]] };

  it("says nothing before the first answer, or for a shot that has not been answered", () => {
    expect(describeShot(null, 1)).toBeNull();
    expect(describeShot({ kind: "fire", by: 1, row: 0, col: 0 }, 1)).toBeNull();
  });

  it("tells the shooter what their shot did", () => {
    expect(describeShot(answer(1, "miss"), 1)).toBe("Miss at B4");
    expect(describeShot(answer(1, "hit"), 1)).toBe("Direct hit at B4");
    expect(describeShot(answer(1, "sunk", sunk), 1)).toBe("Sunk their Cruiser!");
  });

  it("tells the one who was shot at what it did to them", () => {
    expect(describeShot(answer(2, "miss"), 1)).toBe("They missed at B4");
    expect(describeShot(answer(2, "hit"), 1)).toBe("You were hit at B4!");
    expect(describeShot(answer(2, "sunk", sunk), 1)).toBe("Your Cruiser was sunk");
  });

  it("does not break on a sunk answer that names no ship", () => {
    expect(describeShot(answer(1, "sunk"), 1)).toBe("Sunk their ship!");
    expect(describeShot(answer(2, "sunk"), 1)).toBe("Your ship was sunk");
  });
});
