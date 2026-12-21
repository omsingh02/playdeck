import { useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home, Trophy } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useDuoSession, type MoveEvent } from "@/hooks/useDuoSession";
import { RematchBanner } from "@/components/RematchBanner";
import { toast } from "@/hooks/use-toast";
import { SIZE, legalMoves, reversi, type ReversiState, type ReversiTally } from "@/lib/engines/reversi";

interface ReversiProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  /** `usePeer().attach`: the other player's moves and rematch messages. */
  attach?: (handler: (data: unknown) => void) => () => void;
}

export function Reversi({ onBack, isOnline = false, isHost = true, sendData, attach }: ReversiProps) {
  const { playMove, playWin, playLose, playDraw, playClick } = useGameEffects();
  useAmbientMusic(true, "strategic");

  // Sound and the "skipped" notice only. The rules, including who has to pass, live in the engine.
  const onMove = useCallback(
    ({ state, mySeat }: MoveEvent<ReversiState>) => {
      playMove();
      if (state.passed !== null) {
        toast({ title: `Player ${state.passed} has no moves — skipped!`, duration: 2000 });
      }
      const { outcome } = state;
      if (outcome.kind === "win") {
        const jingle = mySeat === null || outcome.seat === mySeat ? playWin : playLose;
        jingle();
      } else if (outcome.kind === "draw") {
        playDraw();
      }
    },
    [playMove, playWin, playLose, playDraw],
  );

  const session = useDuoSession<ReversiState, ReversiTally>({ engine: reversi, isOnline, isHost, sendData, attach, onMove });
  const { state, play } = session;
  const board = state.board;
  const currentPlayer = state.turn;
  const discCount = state.discs;
  const scores = session.scores;
  const gameOver = state.outcome.kind !== "playing";
  const winner = state.outcome.kind === "win" ? state.outcome.seat : null;
  const myPlayer = session.mySeat ?? currentPlayer;
  const isMyTurn = session.mySeat === null || state.turn === session.mySeat;
  const lastFlipped = useMemo(() => new Set(state.flipped), [state.flipped]);
  const validMoves = useMemo(() => (gameOver ? [] : legalMoves(board, currentPlayer)), [gameOver, board, currentPlayer]);

  const isValidMove = (row: number, col: number) =>
    !gameOver && isMyTurn && validMoves.some(([r, c]) => r === row && c === col);

  const handleCellClick = (row: number, col: number) => {
    if (!isValidMove(row, col)) return;
    play({ row, col });
  };

  // On one device this starts the next round at once. Online it asks the other player.
  const resetGame = () => {
    playClick();
    session.requestRematch();
  };

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to games">
          <Home className="w-5 h-5" />
        </Button>
        <h1 className="font-display font-bold text-xl">Reversi</h1>
        <Button variant="ghost" size="icon" onClick={resetGame} aria-label="Restart">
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

      {/* Disc Count */}
      <div className="flex items-center justify-center gap-6 text-sm text-muted-foreground mb-1">
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-full bg-primary border border-primary/50" />
          {discCount[1]}
        </span>
        <span className="text-muted-foreground/40">vs</span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-full bg-accent border border-accent/50" />
          {discCount[2]}
        </span>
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
        {gameOver ? (
          <p className="text-2xl font-display font-bold animate-bounce-in">
            {winner ? (
              <span className={cn(winner === 1 ? "text-primary text-glow" : "text-accent text-glow-accent")}>
                {isOnline ? (winner === myPlayer ? "You win! 🎉" : "You lose!") : `Player ${winner} wins!`}
              </span>
            ) : (
              <span className="text-muted-foreground">It's a draw!</span>
            )}
          </p>
        ) : (
          <p className="text-lg text-muted-foreground">
            {isOnline ? (
              isMyTurn ? (
                <span className={cn("font-bold", myPlayer === 1 ? "text-primary" : "text-accent")}>Your turn</span>
              ) : (
                <span className="animate-pulse">Opponent's turn...</span>
              )
            ) : (
              <>
                <span className={cn("font-bold", currentPlayer === 1 ? "text-primary" : "text-accent")}>
                  Player {currentPlayer}
                </span>'s turn
              </>
            )}
          </p>
        )}
      </div>

      {/* Board */}
      <div className="flex-1 flex items-start justify-center px-4">
        <div className="bg-card rounded-2xl p-3 border border-border grid-glow">
          <div className="grid grid-cols-8 gap-1">
            {Array(SIZE).fill(null).map((_, row) =>
              Array(SIZE).fill(null).map((_, col) => {
                const cell = board[row][col];
                const valid = isValidMove(row, col);
                const flipped = lastFlipped.has(`${row},${col}`);

                return (
                  <button
                    key={`${row}-${col}`}
                    onClick={() => handleCellClick(row, col)}
                    aria-label={`Row ${row + 1}, column ${col + 1}, ${cell === 1 ? "Player 1" : cell === 2 ? "Player 2" : valid ? "valid move" : "empty"}`}
                    className={cn(
                      "w-9 h-9 sm:w-10 sm:h-10 rounded-sm transition-all duration-200",
                      "bg-secondary/60 border border-border/50",
                      valid && "cursor-pointer hover:bg-secondary",
                      !valid && "cursor-default"
                    )}
                  >
                    {cell !== null ? (
                      <div className={cn(
                        "w-7 h-7 sm:w-8 sm:h-8 rounded-full mx-auto transition-all duration-300",
                        cell === 1 ? "bg-primary shadow-[0_0_8px_hsl(var(--primary)/0.4)]" : "bg-accent shadow-[0_0_8px_hsl(var(--accent)/0.4)]",
                        flipped && "animate-scale-in"
                      )} />
                    ) : valid ? (
                      <div className={cn(
                        "w-2.5 h-2.5 rounded-full mx-auto opacity-40",
                        currentPlayer === 1 ? "bg-primary" : "bg-accent"
                      )} />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Rematch + play again */}
      {(gameOver || (isOnline && session.rematch !== "none")) && (
        <div className="p-6 flex flex-col gap-3 animate-slide-up">
          {isOnline && (
            <RematchBanner
              rematch={session.rematch}
              onAccept={session.requestRematch}
              onDecline={session.declineRematch}
              onDismiss={session.dismissRematch}
            />
          )}
          {gameOver && session.rematch === "none" && (
            <Button onClick={resetGame} className="w-full" size="lg">
              {isOnline ? "Ask for a rematch" : "Play Again"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
