import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home, Trophy } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

type Player = "X" | "O" | null;
type Board = Player[];

const WINNING_COMBINATIONS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

interface GameMessage {
  type: "move" | "reset" | "start";
  index?: number;
  player?: Player;
}

interface TicTacToeProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

export function TicTacToe({ onBack, isOnline = false, isHost = true, sendData, lastMessage }: TicTacToeProps) {
  const [board, setBoard] = useState<Board>(Array(9).fill(null));
  const [currentPlayer, setCurrentPlayer] = useState<"X" | "O">("X");
  const [winningLine, setWinningLine] = useState<number[] | null>(null);
  const [scores, setScores] = useState({ X: 0, O: 0, draws: 0 });
  const { playMove, playWin, playLose, playDraw, playClick } = useGameEffects();
  useAmbientMusic(true, "chill");
  const prevWinnerRef = useRef<Player>(null);

  const mySymbol: "X" | "O" = isOnline ? (isHost ? "X" : "O") : currentPlayer;
  const isMyTurn = !isOnline || currentPlayer === mySymbol;

  const checkWinner = useCallback((squares: Board): { winner: Player; line: number[] | null } => {
    for (const [a, b, c] of WINNING_COMBINATIONS) {
      if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
        return { winner: squares[a], line: [a, b, c] };
      }
    }
    return { winner: null, line: null };
  }, []);

  useEffect(() => {
    if (!isOnline || !lastMessage) return;
    const msg = lastMessage as GameMessage;
    if (msg.type === "move" && msg.index !== undefined && msg.player) {
      setBoard((prev) => {
        const newBoard = [...prev];
        newBoard[msg.index!] = msg.player!;
        const result = checkWinner(newBoard);
        if (result.winner) {
          setWinningLine(result.line);
        }
        return newBoard;
      });
      setCurrentPlayer((prev) => (prev === "X" ? "O" : "X"));
    } else if (msg.type === "reset") {
      setBoard(Array(9).fill(null));
      setCurrentPlayer("X");
      setWinningLine(null);
    }
  }, [lastMessage, isOnline, checkWinner]);

  const { winner } = checkWinner(board);
  const isDraw = !winner && board.every((cell) => cell !== null);

  useEffect(() => {
    if (winner && winner !== prevWinnerRef.current) {
      setScores((s) => ({ ...s, [winner]: s[winner as "X" | "O"] + 1 }));
      if (isOnline) {
        winner === mySymbol ? playWin() : playLose();
      } else {
        playWin();
      }
    } else if (isDraw && !prevWinnerRef.current) {
      setScores((s) => ({ ...s, draws: s.draws + 1 }));
      playDraw();
    }
    prevWinnerRef.current = winner;
  }, [winner, isDraw, isOnline, mySymbol, playWin, playLose, playDraw]);

  const handleCellClick = (index: number) => {
    if (board[index] || winner || (isOnline && !isMyTurn)) return;
    playMove();
    const newBoard = [...board];
    newBoard[index] = currentPlayer;
    setBoard(newBoard);
    if (isOnline && sendData) {
      sendData({ type: "move", index, player: currentPlayer });
    }
    const result = checkWinner(newBoard);
    if (result.winner) {
      setWinningLine(result.line);
    } else {
      setCurrentPlayer(currentPlayer === "X" ? "O" : "X");
    }
  };

  const resetGame = () => {
    playClick();
    prevWinnerRef.current = null;
    setBoard(Array(9).fill(null));
    setCurrentPlayer("X");
    setWinningLine(null);
    if (isOnline && sendData) {
      sendData({ type: "reset" });
    }
  };

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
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

      {/* Score Tracker */}
      <div className="flex items-center justify-center gap-4 px-4 mb-2">
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium",
          "bg-primary/10 border-primary/30 text-primary"
        )}>
          <span className="font-display font-bold">X</span>
          <span>{scores.X}</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border text-sm text-muted-foreground">
          <Trophy className="w-3.5 h-3.5" />
          <span>{scores.draws}</span>
        </div>
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium",
          "bg-accent/10 border-accent/30 text-accent"
        )}>
          <span className="font-display font-bold">O</span>
          <span>{scores.O}</span>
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
            You are {mySymbol}
          </span>
        </div>
      )}

      {/* Game Status */}
      <div className="text-center py-3">
        {winner ? (
          <p className="text-2xl font-display font-bold text-glow animate-bounce-in">
            <span className={winner === "X" ? "text-primary" : "text-accent"}>
              {isOnline ? (winner === mySymbol ? "You win! 🎉" : "You lose!") : `Player ${winner} wins!`}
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
                <span className="text-primary font-bold">Your turn</span>
              ) : (
                <span className="animate-pulse">Opponent's turn...</span>
              )
            ) : (
              <>
                <span className={cn(
                  "font-bold",
                  currentPlayer === "X" ? "text-primary" : "text-accent"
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
        <div className="grid grid-cols-3 gap-3 w-full max-w-xs aspect-square grid-glow rounded-2xl p-2">
          {board.map((cell, index) => (
            <button
              key={index}
              onClick={() => handleCellClick(index)}
              disabled={!!cell || !!winner || (isOnline && !isMyTurn)}
              className={cn(
                "aspect-square rounded-xl bg-card border-2 transition-all duration-200",
                "flex items-center justify-center",
                "text-5xl font-display font-bold",
                !cell && !winner && isMyTurn && "hover:bg-secondary hover:border-primary/50 active:scale-95",
                !cell && !winner && isMyTurn && (
                  currentPlayer === "X" 
                    ? "hover:text-primary/20" 
                    : "hover:text-accent/20"
                ),
                winningLine?.includes(index) && "animate-pulse-glow border-primary",
                cell === "X" ? "text-primary" : cell === "O" ? "text-accent" : "",
                !cell && !winner ? "border-border" : "border-border",
                isOnline && !isMyTurn && !cell && "opacity-50"
              )}
            >
              {cell ? (
                <span className={cn(
                  "animate-scale-in",
                  cell === "X" ? "text-glow" : "text-glow-accent"
                )}>
                  {cell}
                </span>
              ) : (
                // Ghost preview of current player on hover
                !winner && isMyTurn && (
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity">
                    {currentPlayer}
                  </span>
                )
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
