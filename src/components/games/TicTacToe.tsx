import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home } from "lucide-react";

type Player = "X" | "O" | null;
type Board = Player[];

const WINNING_COMBINATIONS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
  [0, 4, 8], [2, 4, 6], // Diagonals
];

interface TicTacToeProps {
  onBack: () => void;
}

export function TicTacToe({ onBack }: TicTacToeProps) {
  const [board, setBoard] = useState<Board>(Array(9).fill(null));
  const [currentPlayer, setCurrentPlayer] = useState<"X" | "O">("X");
  const [winningLine, setWinningLine] = useState<number[] | null>(null);

  const checkWinner = useCallback((squares: Board): { winner: Player; line: number[] | null } => {
    for (const [a, b, c] of WINNING_COMBINATIONS) {
      if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
        return { winner: squares[a], line: [a, b, c] };
      }
    }
    return { winner: null, line: null };
  }, []);

  const { winner, line } = checkWinner(board);
  const isDraw = !winner && board.every((cell) => cell !== null);

  const handleCellClick = (index: number) => {
    if (board[index] || winner) return;

    const newBoard = [...board];
    newBoard[index] = currentPlayer;
    setBoard(newBoard);

    const result = checkWinner(newBoard);
    if (result.winner) {
      setWinningLine(result.line);
    } else {
      setCurrentPlayer(currentPlayer === "X" ? "O" : "X");
    }
  };

  const resetGame = () => {
    setBoard(Array(9).fill(null));
    setCurrentPlayer("X");
    setWinningLine(null);
  };

  return (
    <div className="min-h-screen bg-hero-gradient flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
        <h1 className="font-display font-bold text-xl">Tic Tac Toe</h1>
        <Button variant="ghost" size="icon" onClick={resetGame}>
          <RotateCcw className="w-5 h-5" />
        </Button>
      </header>

      {/* Game Status */}
      <div className="text-center py-4">
        {winner ? (
          <p className="text-2xl font-display font-bold text-glow">
            <span className={winner === "X" ? "text-primary" : "text-accent"}>
              Player {winner}
            </span>{" "}
            wins!
          </p>
        ) : isDraw ? (
          <p className="text-2xl font-display font-bold text-muted-foreground">
            It's a draw!
          </p>
        ) : (
          <p className="text-lg text-muted-foreground">
            <span className={cn(
              "font-bold",
              currentPlayer === "X" ? "text-primary" : "text-accent"
            )}>
              Player {currentPlayer}
            </span>'s turn
          </p>
        )}
      </div>

      {/* Game Board */}
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="grid grid-cols-3 gap-3 w-full max-w-xs aspect-square">
          {board.map((cell, index) => (
            <button
              key={index}
              onClick={() => handleCellClick(index)}
              disabled={!!cell || !!winner}
              className={cn(
                "aspect-square rounded-xl bg-card border-2 transition-all duration-200",
                "flex items-center justify-center",
                "text-5xl font-display font-bold",
                !cell && !winner && "hover:bg-secondary hover:border-primary/50 active:scale-95",
                winningLine?.includes(index) && "animate-pulse-glow border-primary",
                cell === "X" ? "text-primary" : "text-accent",
                !cell && !winner ? "border-border" : "border-border"
              )}
            >
              {cell && (
                <span className={cn(
                  "animate-scale-in",
                  cell === "X" ? "text-glow" : "text-glow-accent"
                )}>
                  {cell}
                </span>
              )}
            </button>
          ))}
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
