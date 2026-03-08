import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home, Trophy } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

type Player = 1 | 2 | null;
type Board = Player[][];

const ROWS = 6;
const COLS = 7;

interface GameMessage {
  type: "move" | "reset" | "start";
  col?: number;
  row?: number;
  player?: Player;
}

interface ConnectFourProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

export function ConnectFour({ onBack, isOnline = false, isHost = true, sendData, lastMessage }: ConnectFourProps) {
  const [board, setBoard] = useState<Board>(() => 
    Array(ROWS).fill(null).map(() => Array(COLS).fill(null))
  );
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [winner, setWinner] = useState<Player>(null);
  const [winningCells, setWinningCells] = useState<[number, number][]>([]);
  const [hoverColumn, setHoverColumn] = useState<number | null>(null);
  const [scores, setScores] = useState({ 1: 0, 2: 0, draws: 0 });
  const { playMove, playWin, playLose, playDraw, playClick } = useGameEffects();
  useAmbientMusic(true, "upbeat");
  const prevWinnerRef = useRef<Player>(null);

  const myPlayer: 1 | 2 = isOnline ? (isHost ? 1 : 2) : currentPlayer;
  const isMyTurn = !isOnline || currentPlayer === myPlayer;

  const checkWinner = useCallback((board: Board, row: number, col: number, player: Player): [number, number][] | null => {
    const directions = [
      [0, 1], [1, 0], [1, 1], [1, -1],
    ];

    for (const [dr, dc] of directions) {
      const cells: [number, number][] = [[row, col]];
      for (let i = 1; i < 4; i++) {
        const r = row + dr * i;
        const c = col + dc * i;
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === player) {
          cells.push([r, c]);
        } else break;
      }
      for (let i = 1; i < 4; i++) {
        const r = row - dr * i;
        const c = col - dc * i;
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === player) {
          cells.push([r, c]);
        } else break;
      }
      if (cells.length >= 4) return cells;
    }

    return null;
  }, []);

  useEffect(() => {
    if (!isOnline || !lastMessage) return;
    const msg = lastMessage as GameMessage;
    if (msg.type === "move" && msg.col !== undefined && msg.row !== undefined && msg.player) {
      setBoard((prev) => {
        const newBoard = prev.map((r) => [...r]);
        newBoard[msg.row!][msg.col!] = msg.player!;
        const winCells = checkWinner(newBoard, msg.row!, msg.col!, msg.player!);
        if (winCells) {
          setWinner(msg.player!);
          setWinningCells(winCells);
        }
        return newBoard;
      });
      setCurrentPlayer((prev) => (prev === 1 ? 2 : 1));
    } else if (msg.type === "reset") {
      setBoard(Array(ROWS).fill(null).map(() => Array(COLS).fill(null)));
      setCurrentPlayer(1);
      setWinner(null);
      setWinningCells([]);
    }
  }, [lastMessage, isOnline, checkWinner]);

  const getLowestEmptyRow = (col: number): number => {
    for (let row = ROWS - 1; row >= 0; row--) {
      if (board[row][col] === null) return row;
    }
    return -1;
  };

  const handleColumnClick = (col: number) => {
    if (winner || (isOnline && !isMyTurn)) return;
    const row = getLowestEmptyRow(col);
    if (row === -1) return;
    playMove();
    const newBoard = board.map((r) => [...r]);
    newBoard[row][col] = currentPlayer;
    setBoard(newBoard);
    if (isOnline && sendData) {
      sendData({ type: "move", col, row, player: currentPlayer });
    }
    const winCells = checkWinner(newBoard, row, col, currentPlayer);
    if (winCells) {
      setWinner(currentPlayer);
      setWinningCells(winCells);
    } else {
      setCurrentPlayer(currentPlayer === 1 ? 2 : 1);
    }
  };

  const isDraw = !winner && board.every((row) => row.every((cell) => cell !== null));

  useEffect(() => {
    if (winner && winner !== prevWinnerRef.current) {
      setScores((s) => ({ ...s, [winner]: s[winner as 1 | 2] + 1 }));
      if (isOnline) {
        winner === myPlayer ? playWin() : playLose();
      } else {
        playWin();
      }
    } else if (isDraw && !prevWinnerRef.current) {
      setScores((s) => ({ ...s, draws: s.draws + 1 }));
      playDraw();
    }
    prevWinnerRef.current = winner;
  }, [winner, isDraw, isOnline, myPlayer, playWin, playLose, playDraw]);

  const resetGame = () => {
    playClick();
    prevWinnerRef.current = null;
    setBoard(Array(ROWS).fill(null).map(() => Array(COLS).fill(null)));
    setCurrentPlayer(1);
    setWinner(null);
    setWinningCells([]);
    if (isOnline && sendData) {
      sendData({ type: "reset" });
    }
  };

  const isWinningCell = (row: number, col: number) => {
    return winningCells.some(([r, c]) => r === row && c === col);
  };

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
        <h1 className="font-display font-bold text-xl">Connect Four</h1>
        <Button variant="ghost" size="icon" onClick={resetGame}>
          <RotateCcw className="w-5 h-5" />
        </Button>
      </header>

      {/* Score Tracker */}
      <div className="flex items-center justify-center gap-4 px-4 mb-2">
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium",
          "bg-primary/10 border-primary/30 text-primary"
        )}>
          <span className="w-3 h-3 rounded-full bg-primary" />
          <span>{scores[1]}</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border text-sm text-muted-foreground">
          <Trophy className="w-3.5 h-3.5" />
          <span>{scores.draws}</span>
        </div>
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium",
          "bg-accent/10 border-accent/30 text-accent"
        )}>
          <span className="w-3 h-3 rounded-full bg-accent" />
          <span>{scores[2]}</span>
        </div>
      </div>

      {/* Online indicator */}
      {isOnline && (
        <div className="text-center mb-1">
          <span className={cn(
            "text-xs px-3 py-1 rounded-full inline-flex items-center gap-1.5",
            isHost ? "bg-primary/20 text-primary" : "bg-accent/20 text-accent"
          )}>
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-current" />
            </span>
            You are Player {myPlayer}
          </span>
        </div>
      )}

      {/* Game Status */}
      <div className="text-center py-3">
        {winner ? (
          <p className="text-2xl font-display font-bold animate-bounce-in">
            <span className={cn(
              winner === 1 ? "text-primary text-glow" : "text-accent text-glow-accent"
            )}>
              {isOnline ? (winner === myPlayer ? "You win! 🎉" : "You lose!") : `Player ${winner} wins!`}
            </span>
          </p>
        ) : isDraw ? (
          <p className="text-2xl font-display font-bold text-muted-foreground animate-scale-in">
            It's a draw!
          </p>
        ) : (
          <p className="text-lg text-muted-foreground">
            {isOnline ? (
              isMyTurn ? (
                <span className={cn("font-bold", myPlayer === 1 ? "text-primary" : "text-accent")}>
                  Your turn
                </span>
              ) : (
                <span className="animate-pulse">Opponent's turn...</span>
              )
            ) : (
              <>
                <span className={cn(
                  "font-bold",
                  currentPlayer === 1 ? "text-primary" : "text-accent"
                )}>
                  Player {currentPlayer}
                </span>'s turn
              </>
            )}
          </p>
        )}
      </div>

      {/* Column hover indicators */}
      <div className="flex justify-center px-4">
        <div className="bg-card/50 rounded-t-xl px-3 pt-2">
          <div className="grid grid-cols-7 gap-1.5">
            {Array(COLS).fill(null).map((_, colIndex) => (
              <div key={colIndex} className="flex justify-center h-4">
                {hoverColumn === colIndex && !winner && isMyTurn && getLowestEmptyRow(colIndex) !== -1 && (
                  <div className={cn(
                    "w-3 h-3 rounded-full animate-bounce-in",
                    currentPlayer === 1 ? "bg-primary/60" : "bg-accent/60"
                  )} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Game Board */}
      <div className="flex-1 flex items-start justify-center px-4">
        <div className="bg-card rounded-2xl p-3 border border-border grid-glow">
          <div className="grid grid-cols-7 gap-1.5">
            {Array(COLS).fill(null).map((_, colIndex) => (
              <div
                key={colIndex}
                className={cn(
                  "flex flex-col gap-1.5",
                  (!winner && isMyTurn) ? "cursor-pointer" : "cursor-not-allowed"
                )}
                onClick={() => handleColumnClick(colIndex)}
                onMouseEnter={() => setHoverColumn(colIndex)}
                onMouseLeave={() => setHoverColumn(null)}
              >
                {Array(ROWS).fill(null).map((_, rowIndex) => {
                  const cell = board[rowIndex][colIndex];
                  const isPreview = !winner && isMyTurn && hoverColumn === colIndex && 
                    getLowestEmptyRow(colIndex) === rowIndex;
                  
                  return (
                    <div
                      key={rowIndex}
                      className={cn(
                        "w-10 h-10 sm:w-12 sm:h-12 rounded-full transition-all duration-200",
                        "border-2",
                        cell === null && "bg-secondary border-border",
                        cell === 1 && "bg-primary border-primary animate-bounce-in",
                        cell === 2 && "bg-accent border-accent animate-bounce-in",
                        isPreview && (currentPlayer === 1 
                          ? "bg-primary/30 border-primary/50" 
                          : "bg-accent/30 border-accent/50"
                        ),
                        isWinningCell(rowIndex, colIndex) && "animate-pulse-glow",
                        hoverColumn === colIndex && !cell && !winner && isMyTurn && "bg-secondary/80"
                      )}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Play Again */}
      {(winner || isDraw) && (
        <div className="p-6 animate-slide-up">
          <Button onClick={resetGame} className="w-full" size="lg">
            Play Again
          </Button>
        </div>
      )}
    </div>
  );
}
