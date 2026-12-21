export const ROWS = 9;
export const COLS = 9;
export const MINES = 10;

export interface CellState {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
  hit?: boolean;
}

export type Board = CellState[][];
export type MinesweeperStatus = "playing" | "won" | "lost";

export interface MinesweeperState {
  board: Board;
  status: MinesweeperStatus;
  firstClick: boolean;
}

export type Rng = () => number;

function inBounds(r: number, c: number): boolean {
  return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => ({ ...cell })));
}

export function createEmptyBoard(): Board {
  return Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => ({
      mine: false,
      revealed: false,
      flagged: false,
      adjacent: 0,
    })),
  );
}

export function createMinesweeperState(): MinesweeperState {
  return { board: createEmptyBoard(), status: "playing", firstClick: true };
}

/**
 * Places exactly `MINES` mines outside the 3x3 neighbourhood of `(sr, sc)` and
 * fills every safe cell's adjacent mine count. Picks from the eligible cell
 * list without replacement so even a constant RNG terminates with exact count.
 */
export function placeMines(board: Board, sr: number, sc: number, rng: Rng = Math.random): Board {
  const out = cloneBoard(board);
  const candidates: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!(Math.abs(r - sr) <= 1 && Math.abs(c - sc) <= 1)) {
        candidates.push([r, c]);
      }
    }
  }
  for (let placed = 0; placed < MINES; placed++) {
    const idx = Math.floor(rng() * candidates.length);
    const [r, c] = candidates.splice(idx, 1)[0];
    out[r][c].mine = true;
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (out[r][c].mine) continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && out[nr][nc].mine) count++;
        }
      }
      out[r][c].adjacent = count;
    }
  }
  return out;
}

/**
 * Reveals `(r, c)` and iteratively expands zero-adjacent regions, stopping at
 * numbered cells and flagged cells.
 */
export function flood(board: Board, r: number, c: number): Board {
  const out = cloneBoard(board);
  const stack: [number, number][] = [[r, c]];
  while (stack.length > 0) {
    const [cr, cc] = stack.pop()!;
    if (!inBounds(cr, cc)) continue;
    const cell = out[cr][cc];
    if (cell.revealed || cell.flagged) continue;
    cell.revealed = true;
    if (cell.adjacent === 0 && !cell.mine) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr !== 0 || dc !== 0) stack.push([cr + dr, cc + dc]);
        }
      }
    }
  }
  return out;
}

export function revealCell(
  state: MinesweeperState,
  r: number,
  c: number,
  rng: Rng = Math.random,
): MinesweeperState {
  if (state.status !== "playing" || !inBounds(r, c)) return state;
  // Check revealed/flagged before placing mines so a flagged first click does
  // not consume the safe opening move (C11).
  const target = state.board[r][c];
  if (target.revealed || target.flagged) return state;

  const board = state.firstClick ? placeMines(state.board, r, c, rng) : state.board;
  const cell = board[r][c];
  if (cell.mine) {
    const lost = board.map((row, ri) =>
      row.map((cl, ci) =>
        cl.mine ? { ...cl, revealed: true, hit: ri === r && ci === c } : { ...cl },
      ),
    );
    return { board: lost, status: "lost", firstClick: false };
  }

  const nextBoard = flood(board, r, c);
  const remainingSafe = nextBoard.flat().filter((cl) => !cl.revealed && !cl.mine).length;
  return {
    board: nextBoard,
    status: remainingSafe === 0 ? "won" : "playing",
    firstClick: false,
  };
}

export function toggleFlag(state: MinesweeperState, r: number, c: number): MinesweeperState {
  if (state.status !== "playing" || !inBounds(r, c)) return state;
  if (state.board[r][c].revealed) return state;
  const nextBoard = cloneBoard(state.board);
  nextBoard[r][c].flagged = !nextBoard[r][c].flagged;
  return { ...state, board: nextBoard };
}

export function countFlags(board: Board): number {
  return board.flat().filter((cell) => cell.flagged).length;
}

export function minesLeft(board: Board): number {
  return MINES - countFlags(board);
}
