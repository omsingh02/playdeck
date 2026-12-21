import {
  FLEET,
  GRID_SIZE,
  lineCells,
  shipCells,
  type LastEvent,
  type Orientation,
  type Placement,
  type Shot,
  type SunkShip,
} from "@/lib/engines/battleship";
import type { Seat } from "@/lib/engines/types";
import { ROW_LABELS, type CellState } from "./types";

const key = (row: number, col: number) => `${row},${col}`;

export const createEmptyGrid = (): CellState[][] =>
  Array.from({ length: GRID_SIZE }, () => Array<CellState>(GRID_SIZE).fill("empty"));

/** "B4": row letter, column number, as the board's labels show them. */
export const cellName = (row: number, col: number): string => `${ROW_LABELS[row]}${col + 1}`;

/** Whether a ship of `size` fits at (row, col) on the board without covering a ship already placed. */
export function canPlace(
  placed: readonly Placement[],
  row: number,
  col: number,
  size: number,
  orientation: Orientation,
): boolean {
  const taken = new Set(placed.flatMap(shipCells).map(([r, c]) => key(r, c)));
  return lineCells(row, col, size, orientation).every(
    ([r, c]) => r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE && !taken.has(key(r, c)),
  );
}

/** A board with the given ships on it and nothing else. */
export function fleetGrid(fleet: readonly Placement[]): CellState[][] {
  const grid = createEmptyGrid();
  for (const [r, c] of fleet.flatMap(shipCells)) grid[r][c] = "ship";
  return grid;
}

/**
 * A fleet placed at random. `rand` returns numbers from 0 up to, not including, 1; a test can hand in its own
 * to get the same fleet every time. A ship that finds no room restarts the whole fleet, and a fleet that
 * cannot be placed after many restarts is an error rather than half a fleet.
 */
export function randomFleet(rand: () => number = Math.random): Placement[] {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const placed: Placement[] = [];
    for (const { name, size } of FLEET) {
      let spot: Placement | null = null;
      for (let tries = 0; tries < 200 && spot === null; tries += 1) {
        const orientation: Orientation = rand() < 0.5 ? "horizontal" : "vertical";
        const row = Math.floor(rand() * (orientation === "vertical" ? GRID_SIZE - size + 1 : GRID_SIZE));
        const col = Math.floor(rand() * (orientation === "horizontal" ? GRID_SIZE - size + 1 : GRID_SIZE));
        if (canPlace(placed, row, col, size, orientation)) spot = { name, size, row, col, orientation };
      }
      if (spot === null) break;
      placed.push(spot);
    }
    if (placed.length === FLEET.length) return placed;
  }
  throw new Error("Could not place a fleet");
}

/**
 * The board a player shoots at: what their shots found and nothing else. `revealed` is the opponent's fleet once
 * they have shown it, drawn under the shots.
 */
export function attackGrid(
  shots: readonly Shot[],
  sunk: readonly SunkShip[],
  revealed: readonly Placement[] | null = null,
): CellState[][] {
  const grid = revealed ? fleetGrid(revealed) : createEmptyGrid();
  for (const { row, col, result } of shots) grid[row][col] = result === null ? "pending" : result === "miss" ? "miss" : "hit";
  for (const ship of sunk) for (const [r, c] of ship.cells) grid[r][c] = "sunk";
  return grid;
}

/** A player's own board: their ships and what the other player's shots did to them. */
export function defenseGrid(fleet: readonly Placement[], theirShots: readonly Shot[], theirSunk: readonly SunkShip[]): CellState[][] {
  return attackGrid(theirShots, theirSunk, fleet);
}

/** One ship's line in a fleet panel. */
export interface ShipRow {
  name: string;
  size: number;
  hits: number;
  sunk: boolean;
}

/** Your own ships: how many cells of each the other player has hit, and which are gone. */
export function ownShipRows(fleet: readonly Placement[], theirShots: readonly Shot[], theirSunk: readonly SunkShip[]): ShipRow[] {
  const landed = new Set(theirShots.filter((s) => s.result === "hit" || s.result === "sunk").map((s) => key(s.row, s.col)));
  const gone = new Set(theirSunk.map((s) => s.name));
  return fleet.map((ship) => ({
    name: ship.name,
    size: ship.size,
    hits: shipCells(ship).filter(([r, c]) => landed.has(key(r, c))).length,
    sunk: gone.has(ship.name),
  }));
}

/** The other player's ships: all you know is which ones you have sunk. */
export function enemyShipRows(sunk: readonly SunkShip[]): ShipRow[] {
  const gone = new Set(sunk.map((s) => s.name));
  return FLEET.map(({ name, size }) => ({ name, size, hits: gone.has(name) ? size : 0, sunk: gone.has(name) }));
}

export interface ShotStats {
  /** Shots that have been answered. */
  shots: number;
  hits: number;
  /** Whole percent. */
  accuracy: number;
  /** Most hits in a row. */
  longestStreak: number;
}

export function shotStats(shots: readonly Shot[]): ShotStats {
  let answered = 0;
  let hits = 0;
  let streak = 0;
  let longestStreak = 0;
  for (const { result } of shots) {
    if (result === null) continue;
    answered += 1;
    if (result === "miss") {
      streak = 0;
    } else {
      hits += 1;
      streak += 1;
      longestStreak = Math.max(longestStreak, streak);
    }
  }
  return { shots: answered, hits, accuracy: answered === 0 ? 0 : Math.round((hits / answered) * 100), longestStreak };
}

/** What the latest answer meant for `viewer`, in a line. Null before the first answer. */
export function describeShot(last: LastEvent | null, viewer: Seat): string | null {
  if (last === null || last.kind !== "answer") return null;
  const where = cellName(last.row, last.col);
  const sunkName = last.ship?.name ?? "ship";
  if (last.by === viewer) {
    if (last.result === "miss") return `Miss at ${where}`;
    return last.result === "hit" ? `Direct hit at ${where}` : `Sunk their ${sunkName}!`;
  }
  if (last.result === "miss") return `They missed at ${where}`;
  return last.result === "hit" ? `You were hit at ${where}!` : `Your ${sunkName} was sunk`;
}
