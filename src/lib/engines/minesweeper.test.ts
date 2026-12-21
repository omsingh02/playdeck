import { describe, expect, it } from "vitest";
import {
  COLS,
  MINES,
  ROWS,
  countFlags,
  createEmptyBoard,
  createMinesweeperState,
  flood,
  minesLeft,
  placeMines,
  revealCell,
  toggleFlag,
  type Board,
} from "./minesweeper";

function countMines(board: Board): number {
  return board.flat().filter((cell) => cell.mine).length;
}

function withMines(coords: [number, number][]): Board {
  const board = createEmptyBoard();
  for (const [r, c] of coords) board[r][c].mine = true;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c].mine) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[nr][nc].mine) n++;
        }
      }
      board[r][c].adjacent = n;
    }
  }
  return board;
}

describe("minesweeper engine", () => {
  it("starts with an empty 9x9 board and firstClick true", () => {
    const state = createMinesweeperState();
    expect(state.status).toBe("playing");
    expect(state.firstClick).toBe(true);
    expect(state.board).toHaveLength(ROWS);
    expect(state.board[0]).toHaveLength(COLS);
    expect(countMines(state.board)).toBe(0);
    expect(minesLeft(state.board)).toBe(MINES);
  });

  it("places exactly 10 mines and keeps the first click and its 8 neighbours mine-free", () => {
    for (const [sr, sc] of [[0, 0], [4, 4], [8, 8], [0, 8], [8, 0]]) {
      const board = placeMines(createEmptyBoard(), sr, sc, () => 0);
      expect(countMines(board)).toBe(MINES);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = sr + dr;
          const nc = sc + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
            expect(board[nr][nc].mine).toBe(false);
          }
        }
      }
    }
  });

  it("computes accurate adjacent mine counts", () => {
    const board = withMines([[0, 0], [0, 2], [2, 1]]);
    expect(board[1][1].adjacent).toBe(3);
    expect(board[0][1].adjacent).toBe(2);
    expect(board[1][0].adjacent).toBe(2);
    expect(board[5][5].adjacent).toBe(0);
  });

  it("C11: revealing a flagged cell on the first click does nothing and keeps firstClick true", () => {
    const flagged = toggleFlag(createMinesweeperState(), 4, 4);
    expect(flagged.board[4][4].flagged).toBe(true);

    const after = revealCell(flagged, 4, 4, () => 0);
    expect(after).toBe(flagged);
    expect(after.firstClick).toBe(true);
    expect(after.board[4][4].revealed).toBe(false);
    expect(countMines(after.board)).toBe(0);

    // Unflagging and clicking the same cell still gets the safe opening 3x3.
    const unflagged = toggleFlag(after, 4, 4);
    const opened = revealCell(unflagged, 4, 4, () => 0);
    expect(opened.firstClick).toBe(false);
    expect(opened.board[4][4].revealed).toBe(true);
    expect(countMines(opened.board)).toBe(MINES);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        expect(opened.board[4 + dr][4 + dc].mine).toBe(false);
      }
    }
  });

  it("flood fill stops at numbered cells and flagged cells", () => {
    const board = withMines([[0, 1], [1, 0]]);
    board[5][5].flagged = true;
    const filled = flood(board, 8, 8);
    expect(filled[8][8].revealed).toBe(true);
    expect(filled[1][1].revealed).toBe(true);
    expect(filled[1][1].adjacent).toBe(2);
    expect(filled[0][1].revealed).toBe(false);
    expect(filled[1][0].revealed).toBe(false);
    expect(filled[5][5].revealed).toBe(false);
    // Corner walled off by mines stays unrevealed.
    expect(filled[0][0].revealed).toBe(false);
  });

  it("wins when all safe cells are revealed", () => {
    const board = withMines([[0, 0]]);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if ((r === 0 && c === 0) || (r === 8 && c === 8)) continue;
        board[r][c].revealed = true;
      }
    }
    const state = { board, status: "playing" as const, firstClick: false };
    const next = revealCell(state, 8, 8);
    expect(next.status).toBe("won");
    expect(next.board[0][0].revealed).toBe(false);
  });

  it("reveals all mines and marks the clicked mine on loss", () => {
    const board = withMines([[1, 1], [5, 5]]);
    const state = { board, status: "playing" as const, firstClick: false };
    const lost = revealCell(state, 5, 5);
    expect(lost.status).toBe("lost");
    expect(lost.board[1][1].revealed).toBe(true);
    expect(lost.board[1][1].hit).toBe(false);
    expect(lost.board[5][5].revealed).toBe(true);
    expect(lost.board[5][5].hit).toBe(true);
    expect(lost.board[0][0].revealed).toBe(false);
  });

  it("ignores flag toggle on revealed cells and out-of-bounds or finished games", () => {
    const board = withMines([[0, 1], [1, 0]]);
    const state = { board, status: "playing" as const, firstClick: false };
    const opened = revealCell(state, 8, 8);
    expect(opened.status).toBe("playing");
    expect(toggleFlag(opened, 8, 8)).toBe(opened);
    expect(toggleFlag(opened, -1, 0)).toBe(opened);
    expect(toggleFlag(opened, 0, COLS)).toBe(opened);
    expect(revealCell(opened, 8, 8)).toBe(opened);
    expect(revealCell(opened, ROWS, 0)).toBe(opened);
    expect(revealCell(opened, 1.5, 2)).toBe(opened);

    const flagged = toggleFlag(opened, 0, 0);
    expect(countFlags(flagged.board)).toBe(1);
    expect(minesLeft(flagged.board)).toBe(MINES - 1);

    const lost = { ...opened, status: "lost" as const };
    expect(toggleFlag(lost, 0, 1)).toBe(lost);
    expect(revealCell(lost, 0, 1)).toBe(lost);
  });
});
