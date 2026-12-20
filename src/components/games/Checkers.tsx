import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home, Trophy, Crown } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useDuoSession, type MoveEvent } from "@/hooks/useDuoSession";
import { RematchBanner } from "@/components/RematchBanner";
import {
  NO_PROGRESS_LIMIT,
  checkers,
  legalMoves,
  type CheckersCell,
  type CheckersState,
  type CheckersTally,
  type Square,
} from "@/lib/engines/checkers";

interface CheckersProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  /** `usePeer().attach`: the other player's moves and rematch messages. */
  attach?: (handler: (data: unknown) => void) => () => void;
}

// The second player's pieces are drawn in the page's light foreground colour, so they are called White.
const COLOUR = { 1: "Red", 2: "White" } as const;

/** Say how many quiet moves are left once the draw is close enough to matter. */
const DRAW_NOTICE_AT = 10;

/** What a screen reader says for a square: where it is, what is on it and what it can do. */
function describeSquare(row: number, col: number, cell: CheckersCell, extra: string | null): string {
  const piece = cell ? `${COLOUR[cell.seat]} ${cell.king ? "king" : "man"}` : "empty";
  return [`Row ${row + 1}, column ${col + 1}`, piece, extra].filter(Boolean).join(", ");
}

export function Checkers({ onBack, isOnline = false, isHost = true, sendData, attach }: CheckersProps) {
  const { playMove, playWin, playLose, playDraw, playClick, playError } = useGameEffects();
  useAmbientMusic(true, "strategic");

  // Sound only. Every rule, including the forced jump and the draw, lives in the engine.
  const onMove = useCallback(
    ({ state, mySeat }: MoveEvent<CheckersState>) => {
      playMove();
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

  const session = useDuoSession<CheckersState, CheckersTally>({
    engine: checkers,
    isOnline,
    isHost,
    sendData,
    attach,
    onMove,
  });
  const { state, scores } = session;

  // The piece the player has picked up, tied to the board it was picked on: once the board changes (a move,
  // a new round) the choice is void, so it can never come back by surprise on a later turn.
  const [picked, setPicked] = useState<{ on: CheckersState; row: number; col: number } | null>(null);

  const gameOver = state.outcome.kind !== "playing";
  const winner = state.outcome.kind === "win" ? state.outcome.seat : null;
  const myPlayer = session.mySeat ?? state.turn;
  const yourMove = session.canMove;
  const hops = useMemo(() => (yourMove ? legalMoves(state) : []), [yourMove, state]);
  const mustJump = hops.some((hop) => hop.capture !== null);
  const jumping = yourMove && state.mustContinueFrom !== null;
  const movable = useMemo(() => new Set(hops.map((hop) => `${hop.from.row},${hop.from.col}`)), [hops]);

  // Half way through a multi-jump the piece is not a choice: it stays picked until its jump is over.
  const candidate: Square | null = yourMove
    ? (state.mustContinueFrom ?? (picked && picked.on === state ? picked : null))
    : null;
  const targets = candidate
    ? hops.filter((hop) => hop.from.row === candidate.row && hop.from.col === candidate.col)
    : [];
  const selected = targets.length > 0 ? candidate : null;
  const last = state.lastMove;
  const quietMovesLeft = NO_PROGRESS_LIMIT - state.noProgressMoves;

  const handleCellClick = (row: number, col: number) => {
    if (!yourMove) return;
    const hop = targets.find((t) => t.to.row === row && t.to.col === col);
    if (hop) {
      session.play({ fromRow: hop.from.row, fromCol: hop.from.col, toRow: row, toCol: col });
      return;
    }
    if (jumping) return;
    if (movable.has(`${row},${col}`)) {
      const same = selected !== null && selected.row === row && selected.col === col;
      setPicked(same ? null : { on: state, row, col });
      playClick();
      return;
    }
    setPicked(null);
    // One of your own pieces that cannot go anywhere: the usual reason is a jump somewhere else.
    if (mustJump && state.board[row][col]?.seat === state.turn) playError();
  };

  // On one device this starts the next round at once. Online it asks the other player.
  const restart = () => {
    playClick();
    session.requestRematch();
  };

  const turnName = COLOUR[state.turn];

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 animate-fade-in-up">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to games">
            <Home className="w-5 h-5" />
          </Button>
          <h1 className="font-display text-xl font-bold text-glow">Checkers</h1>
          <Button variant="ghost" size="icon" onClick={restart} aria-label="Restart">
            <RotateCcw className="w-5 h-5" />
          </Button>
        </div>

        {/* Pieces and scores */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-full bg-destructive border border-destructive/50" />
            <span className="text-sm font-medium">{state.pieces[1]} pcs</span>
            <Trophy className="w-3 h-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground" aria-label="Red wins">{scores[1]}</span>
          </div>
          <span className="text-xs text-muted-foreground">Draws {scores.draws}</span>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground" aria-label="White wins">{scores[2]}</span>
            <Trophy className="w-3 h-3 text-muted-foreground" />
            <span className="text-sm font-medium">{state.pieces[2]} pcs</span>
            <div className="w-4 h-4 rounded-full bg-foreground border border-foreground/50" />
          </div>
        </div>

        {/* Online indicator */}
        {isOnline && (
          <div className="text-center">
            <span className="text-xs px-3 py-1 rounded-full inline-flex items-center gap-1.5 bg-foreground/10 text-foreground">
              You are Player {myPlayer} ({COLOUR[myPlayer]})
            </span>
          </div>
        )}

        {/* Status */}
        <div className="text-center space-y-1" role="status">
          {gameOver ? (
            <>
              <p className="text-2xl font-display font-bold animate-bounce-in text-glow">
                {winner
                  ? isOnline
                    ? winner === myPlayer
                      ? "You win! 🎉"
                      : "You lose!"
                    : `${COLOUR[winner]} wins!`
                  : "It's a draw!"}
              </p>
              {!winner && (
                <p className="text-sm text-muted-foreground">
                  {NO_PROGRESS_LIMIT} moves went by with no capture and no man moved.
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-lg text-muted-foreground">
                {isOnline ? (
                  yourMove ? (
                    <span className="font-bold text-foreground">{jumping ? "Keep jumping!" : "Your turn"}</span>
                  ) : (
                    <span className="animate-pulse">Opponent's turn...</span>
                  )
                ) : (
                  <>
                    <span className="font-bold text-foreground">{turnName}</span>
                    {jumping ? " keeps jumping" : "'s turn"}
                  </>
                )}
              </p>
              {mustJump && !jumping && <p className="text-sm text-muted-foreground">A jump is available, so you have to take it.</p>}
              {quietMovesLeft <= DRAW_NOTICE_AT && (
                <p className="text-xs text-muted-foreground">
                  Draw if nobody captures or moves a man in {quietMovesLeft} more {quietMovesLeft === 1 ? "move" : "moves"}.
                </p>
              )}
            </>
          )}
        </div>

        {/* Board */}
        <div className="aspect-square w-full rounded-xl overflow-hidden border border-border box-glow">
          <div className="grid grid-cols-8 w-full h-full">
            {state.board.map((cells, row) =>
              cells.map((cell, col) => {
                const dark = (row + col) % 2 === 1;
                if (!dark) return <div key={`${row}-${col}`} className="aspect-square bg-card" aria-hidden="true" />;

                const isSelected = selected !== null && selected.row === row && selected.col === col;
                const target = targets.find((t) => t.to.row === row && t.to.col === col);
                const isLast =
                  last !== null &&
                  ((last.from.row === row && last.from.col === col) || (last.to.row === row && last.to.col === col));
                const landed = last !== null && last.to.row === row && last.to.col === col;
                // While a jump is compulsory, ring the pieces that can take one so nobody has to hunt for it.
                const canJump = mustJump && !isSelected && movable.has(`${row},${col}`);
                const note = isSelected
                  ? "selected"
                  : target
                    ? target.capture
                      ? "jump here"
                      : "move here"
                    : movable.has(`${row},${col}`)
                      ? "can move"
                      : null;

                return (
                  <button
                    key={`${row}-${col}`}
                    type="button"
                    onClick={() => handleCellClick(row, col)}
                    aria-label={describeSquare(row, col, cell, note)}
                    className={cn(
                      "aspect-square flex items-center justify-center relative transition-colors bg-secondary",
                      isLast && "ring-1 ring-inset ring-primary/40",
                      isSelected && "ring-2 ring-primary ring-inset",
                      target && "bg-primary/20",
                    )}
                  >
                    {cell && (
                      <div
                        className={cn(
                          "w-[75%] h-[75%] rounded-full border-2 flex items-center justify-center transition-transform",
                          cell.seat === 1
                            ? "bg-destructive border-destructive/70 shadow-lg shadow-destructive/30"
                            : "bg-foreground border-foreground/70 shadow-lg shadow-foreground/20",
                          isSelected && "scale-110",
                          canJump && "ring-2 ring-primary ring-offset-2 ring-offset-secondary",
                          landed && "animate-scale-in",
                        )}
                      >
                        {cell.king && (
                          <Crown
                            className={cn("w-3 h-3", cell.seat === 1 ? "text-destructive-foreground" : "text-background")}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    )}
                    {target && !cell && <div className="w-3 h-3 rounded-full bg-primary/50 animate-pulse" />}
                  </button>
                );
              }),
            )}
          </div>
        </div>

        {/* Rematch + play again */}
        {(gameOver || (isOnline && session.rematch !== "none")) && (
          <div className="flex flex-col gap-3 animate-fade-in-up">
            {isOnline && (
              <RematchBanner
                rematch={session.rematch}
                onAccept={session.requestRematch}
                onDecline={session.declineRematch}
                onDismiss={session.dismissRematch}
              />
            )}
            {gameOver && session.rematch === "none" && (
              <Button onClick={restart} className="w-full" size="lg">
                {isOnline ? "Ask for a rematch" : "Play Again"}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
