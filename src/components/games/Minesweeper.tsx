import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Home, RotateCcw, Flag, Bomb, Smile, Frown } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

const ROWS = 9;
const COLS = 9;
const MINES = 10;

type CellState = {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
};
type Board = CellState[][];
type GameState = "playing" | "won" | "lost";

function createEmptyBoard(): Board {
  return Array(ROWS).fill(null).map(() =>
    Array(COLS).fill(null).map(() => ({ mine: false, revealed: false, flagged: false, adjacent: 0 }))
  );
}

function placeMines(board: Board, safeR: number, safeC: number): Board {
  const b = board.map(row => row.map(c => ({ ...c })));
  let placed = 0;
  while (placed < MINES) {
    const r = Math.floor(Math.random() * ROWS);
    const c = Math.floor(Math.random() * COLS);
    if (!b[r][c].mine && !(Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1)) {
      b[r][c].mine = true;
      placed++;
    }
  }
  // Calculate adjacents
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (b[r][c].mine) continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && b[nr][nc].mine) count++;
        }
      }
      b[r][c].adjacent = count;
    }
  }
  return b;
}

function floodReveal(board: Board, r: number, c: number): Board {
  const b = board.map(row => row.map(cell => ({ ...cell })));
  const stack: [number, number][] = [[r, c]];
  while (stack.length > 0) {
    const [cr, cc] = stack.pop()!;
    if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) continue;
    if (b[cr][cc].revealed || b[cr][cc].flagged) continue;
    b[cr][cc].revealed = true;
    if (b[cr][cc].adjacent === 0 && !b[cr][cc].mine) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr !== 0 || dc !== 0) stack.push([cr + dr, cc + dc]);
        }
      }
    }
  }
  return b;
}

const NUMBER_COLORS: Record<number, string> = {
  1: "text-primary",
  2: "text-success",
  3: "text-destructive",
  4: "text-accent",
  5: "text-destructive",
  6: "text-primary",
  7: "text-foreground",
  8: "text-muted-foreground",
};

interface MinesweeperProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

export function Minesweeper({ onBack }: MinesweeperProps) {
  const [board, setBoard] = useState<Board>(createEmptyBoard);
  const [gameState, setGameState] = useState<GameState>("playing");
  const [firstClick, setFirstClick] = useState(true);
  const [flagCount, setFlagCount] = useState(0);
  const [timer, setTimer] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { playMove, playWin, playLose, playClick } = useGameEffects();
  useAmbientMusic(true, "tense");

  useEffect(() => {
    if (gameState === "playing" && !firstClick) {
      timerRef.current = setInterval(() => setTimer(t => t + 1), 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [gameState, firstClick]);

  const checkWin = useCallback((b: Board) => {
    const unrevealed = b.flat().filter(c => !c.revealed && !c.mine).length;
    if (unrevealed === 0) {
      setGameState("won");
      playWin();
    }
  }, [playWin]);

  const handleReveal = useCallback((r: number, c: number) => {
    if (gameState !== "playing") return;
    let b = board;

    if (firstClick) {
      b = placeMines(b, r, c);
      setFirstClick(false);
    }

    const cell = b[r][c];
    if (cell.revealed || cell.flagged) return;

    if (cell.mine) {
      // Reveal all mines
      const lost = b.map(row => row.map(c => c.mine ? { ...c, revealed: true } : { ...c }));
      setBoard(lost);
      setGameState("lost");
      playLose();
      return;
    }

    const newBoard = floodReveal(b, r, c);
    setBoard(newBoard);
    playMove();
    checkWin(newBoard);
  }, [board, gameState, firstClick, playMove, playLose, checkWin]);

  const handleFlag = useCallback((r: number, c: number) => {
    if (gameState !== "playing") return;
    const cell = board[r][c];
    if (cell.revealed) return;

    const newBoard = board.map(row => row.map(c => ({ ...c })));
    newBoard[r][c].flagged = !newBoard[r][c].flagged;
    setBoard(newBoard);
    setFlagCount(newBoard.flat().filter(c => c.flagged).length);
    playClick();
  }, [board, gameState, playClick]);

  const handleContextMenu = (e: React.MouseEvent, r: number, c: number) => {
    e.preventDefault();
    handleFlag(r, c);
  };

  const handleTouchStart = (r: number, c: number) => {
    longPressRef.current = setTimeout(() => handleFlag(r, c), 500);
  };

  const handleTouchEnd = () => {
    if (longPressRef.current) clearTimeout(longPressRef.current);
  };

  const resetGame = () => {
    setBoard(createEmptyBoard());
    setGameState("playing");
    setFirstClick(true);
    setFlagCount(0);
    setTimer(0);
  };

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 animate-fade-in-up">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={onBack}>
            <Home className="w-5 h-5" />
          </Button>
          <h2 className="font-display text-xl font-bold text-glow">Minesweeper</h2>
          <Button variant="ghost" size="icon" onClick={resetGame}>
            <RotateCcw className="w-5 h-5" />
          </Button>
        </div>

        {/* Status bar */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-1.5 text-sm font-mono">
            <Bomb className="w-4 h-4 text-destructive" />
            <span className="text-foreground">{MINES - flagCount}</span>
          </div>
          <div>
            {gameState === "won" ? (
              <Smile className="w-6 h-6 text-primary" />
            ) : gameState === "lost" ? (
              <Frown className="w-6 h-6 text-destructive" />
            ) : (
              <Smile className="w-6 h-6 text-muted-foreground" />
            )}
          </div>
          <div className="text-sm font-mono text-foreground">{String(timer).padStart(3, "0")}</div>
        </div>

        {/* Board */}
        <div className="aspect-square w-full rounded-xl overflow-hidden border border-border box-glow">
          <div className="grid grid-cols-9 w-full h-full">
            {board.map((row, r) =>
              row.map((cell, c) => (
                <button
                  key={`${r}-${c}`}
                  onClick={() => handleReveal(r, c)}
                  onContextMenu={(e) => handleContextMenu(e, r, c)}
                  onTouchStart={() => handleTouchStart(r, c)}
                  onTouchEnd={handleTouchEnd}
                  className={cn(
                    "aspect-square flex items-center justify-center text-xs font-bold border border-border/30 transition-colors select-none",
                    cell.revealed
                      ? cell.mine
                        ? "bg-destructive/20"
                        : "bg-muted"
                      : "bg-card hover:bg-secondary active:bg-muted"
                  )}
                >
                  {cell.revealed && cell.mine && <Bomb className="w-3.5 h-3.5 text-destructive" />}
                  {cell.revealed && !cell.mine && cell.adjacent > 0 && (
                    <span className={NUMBER_COLORS[cell.adjacent]}>{cell.adjacent}</span>
                  )}
                  {!cell.revealed && cell.flagged && <Flag className="w-3.5 h-3.5 text-accent" />}
                </button>
              ))
            )}
          </div>
        </div>

        {/* Game Over */}
        {gameState !== "playing" && (
          <div className="text-center space-y-2 animate-fade-in-up">
            <p className="text-lg font-display font-bold text-glow">
              {gameState === "won" ? "You Win! 🎉" : "Game Over 💥"}
            </p>
            <p className="text-sm text-muted-foreground">Time: {timer}s</p>
            <Button onClick={resetGame} className="w-full">Play Again</Button>
          </div>
        )}
      </div>
    </div>
  );
}
