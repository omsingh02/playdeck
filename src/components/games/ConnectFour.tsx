import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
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
  const { playMove, playWin, playLose, playDraw, playClick } = useGameEffects();
  const prevWinnerRef = useRef<Player>(null);
  // In online mode: Host is Player 1, Guest is Player 2
  const myPlayer: 1 | 2 = isOnline ? (isHost ? 1 : 2) : currentPlayer;
  const isMyTurn = !isOnline || currentPlayer === myPlayer;

  const checkWinner = useCallback((board: Board, row: number, col: number, player: Player): [number, number][] | null => {
    const directions = [
      [0, 1],   // Horizontal
      [1, 0],   // Vertical
      [1, 1],   // Diagonal down-right
      [1, -1],  // Diagonal down-left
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

  // Handle incoming messages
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

    // Send move to peer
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

  // Play sound effects on game end
  useEffect(() => {
    if (winner && winner !== prevWinnerRef.current) {
      if (isOnline) {
        winner === myPlayer ? playWin() : playLose();
      } else {
        playWin();
      }
    } else if (isDraw && !prevWinnerRef.current) {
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
    <div className="min-h-screen bg-hero-gradient flex flex-col">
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

      {/* Online indicator */}
      {isOnline && (
        <div className="text-center">
          <span className={cn(
            "text-sm px-3 py-1 rounded-full",
            isHost ? "bg-primary/20 text-primary" : "bg-accent/20 text-accent"
          )}>
            You are Player {myPlayer}
          </span>
        </div>
      )}

      {/* Game Status */}
      <div className="text-center py-4">
        {winner ? (
          <p className="text-2xl font-display font-bold">
            <span className={cn(
              winner === 1 ? "text-primary text-glow" : "text-accent text-glow-accent"
            )}>
              {isOnline ? (winner === myPlayer ? "You win!" : "You lose!") : `Player ${winner} wins!`}
            </span>
          </p>
        ) : isDraw ? (
          <p className="text-2xl font-display font-bold text-muted-foreground">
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

      {/* Game Board */}
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-card rounded-2xl p-3 border border-border">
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
                        cell === 1 && "bg-primary border-primary",
                        cell === 2 && "bg-accent border-accent",
                        isPreview && (currentPlayer === 1 
                          ? "bg-primary/30 border-primary/50" 
                          : "bg-accent/30 border-accent/50"
                        ),
                        isWinningCell(rowIndex, colIndex) && "animate-pulse-glow"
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
