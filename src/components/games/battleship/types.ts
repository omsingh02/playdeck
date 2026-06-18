export type CellState = "empty" | "ship" | "hit" | "miss" | "sunk" | "pending";
export type Phase = "setup" | "battle" | "passing" | "gameover";
export type Orientation = "horizontal" | "vertical";

export interface ShipPlacement {
  name: string;
  size: number;
  row: number;
  col: number;
  orientation: Orientation;
}

export const SHIPS = [
  { name: "Carrier", size: 5 },
  { name: "Battleship", size: 4 },
  { name: "Cruiser", size: 3 },
  { name: "Submarine", size: 3 },
  { name: "Destroyer", size: 2 },
] as const;

export const ROW_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
export const COL_LABELS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

export const GRID_SIZE = 10;
