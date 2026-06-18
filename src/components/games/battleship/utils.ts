import { CellState, Orientation, ShipPlacement, SHIPS, GRID_SIZE } from "./types";

export const createEmptyGrid = (): CellState[][] =>
  Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill("empty"));

export const getShipCells = (
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): [number, number][] => {
  const cells: [number, number][] = [];
  for (let i = 0; i < size; i++) {
    const r = orientation === "vertical" ? row + i : row;
    const c = orientation === "horizontal" ? col + i : col;
    cells.push([r, c]);
  }
  return cells;
};

export const canPlaceShip = (
  grid: CellState[][],
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): boolean => {
  const cells = getShipCells(row, col, size, orientation);
  return cells.every(
    ([r, c]) =>
      r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE && grid[r][c] === "empty"
  );
};

export const placeShipOnGrid = (
  grid: CellState[][],
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): CellState[][] => {
  const newGrid = grid.map((r) => [...r]);
  for (const [r, c] of getShipCells(row, col, size, orientation)) {
    newGrid[r][c] = "ship";
  }
  return newGrid;
};

export const allShipsSunk = (grid: CellState[][]): boolean =>
  !grid.some((row) => row.some((cell) => cell === "ship"));

export function randomFleet(): { grid: CellState[][]; ships: ShipPlacement[] } {
  for (let attempt = 0; attempt < 50; attempt++) {
    let grid = createEmptyGrid();
    const ships: ShipPlacement[] = [];
    let ok = true;
    for (const s of SHIPS) {
      let placed = false;
      for (let i = 0; i < 200; i++) {
        const orientation: Orientation = Math.random() < 0.5 ? "horizontal" : "vertical";
        const row = Math.floor(
          Math.random() * (orientation === "vertical" ? GRID_SIZE - s.size + 1 : GRID_SIZE)
        );
        const col = Math.floor(
          Math.random() * (orientation === "horizontal" ? GRID_SIZE - s.size + 1 : GRID_SIZE)
        );
        if (canPlaceShip(grid, row, col, s.size, orientation)) {
          grid = placeShipOnGrid(grid, row, col, s.size, orientation);
          ships.push({ name: s.name, size: s.size, row, col, orientation });
          placed = true;
          break;
        }
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (ok) return { grid, ships };
  }
  return { grid: createEmptyGrid(), ships: [] };
}

export function isShipSunk(ship: ShipPlacement, grid: CellState[][]): boolean {
  return getShipCells(ship.row, ship.col, ship.size, ship.orientation).every(
    ([r, c]) => grid[r][c] === "hit" || grid[r][c] === "sunk"
  );
}
