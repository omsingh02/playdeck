import { useState, useCallback, useEffect, useRef, useMemo, memo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useDuoSession, type MoveEvent } from "@/hooks/useDuoSession";
import { ticTacToe, type TttLine, type TttState } from "@/lib/engines/tictactoe";
import type { Seat } from "@/lib/engines/types";
import { RematchBanner } from "@/components/RematchBanner";
import { cssVars } from "@/lib/css";

type Player = "X" | "O" | null;

/** Seat 1 (the host online, the first player on one device) plays X. */
const symbolOf = (seat: Seat): "X" | "O" => (seat === 1 ? "X" : "O");

// Slight per-render jitter so chalk strokes feel hand-drawn (stable per cell index).
const wobble = (i: number, amp = 2) => {
  const s = Math.sin(i * 12.9898) * 43758.5453;
  return ((s - Math.floor(s)) - 0.5) * 2 * amp;
};

interface TicTacToeProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  /** `usePeer().attach`: the other player's moves and rematch messages. */
  attach?: (handler: (data: unknown) => void) => () => void;
}

// === SVG mark components ============================================
const ChalkX = memo(({ seed }: { seed: number }) => {
  const j = (n: number) => wobble(seed + n, 2.2);
  // two strokes; each ~80 length
  return (
    <g className="chalk-stroke chalk-x" strokeWidth={6}>
      <line
        x1={18 + j(1)} y1={18 + j(2)}
        x2={82 + j(3)} y2={82 + j(4)}
        className="chalk-draw"
        style={cssVars({ "--len": 110 })}
      />
      <line
        x1={82 + j(5)} y1={18 + j(6)}
        x2={18 + j(7)} y2={82 + j(8)}
        className="chalk-draw chalk-draw-2"
        style={cssVars({ "--len": 110 })}
      />
    </g>
  );
});
ChalkX.displayName = "ChalkX";

const ChalkO = memo(({ seed }: { seed: number }) => {
  const cx = 50 + wobble(seed + 1, 1.5);
  const cy = 50 + wobble(seed + 2, 1.5);
  const rx = 30 + wobble(seed + 3, 1.2);
  const ry = 30 + wobble(seed + 4, 1.2);
  // approximate ellipse path so we can dash-animate
  const d = `M ${cx + rx} ${cy} a ${rx} ${ry} 0 1 1 ${-rx * 2} 0 a ${rx} ${ry} 0 1 1 ${rx * 2} 0`;
  return (
    <g className="chalk-stroke chalk-o" strokeWidth={6}>
      <path d={d} className="chalk-draw" style={cssVars({ "--len": 210 })} />
    </g>
  );
});
ChalkO.displayName = "ChalkO";

// === Cell ============================================================
interface CellProps {
  index: number;
  value: Player;
  preview: "X" | "O" | null;
  winning: boolean;
  disabled: boolean;
  onClick: (i: number) => void;
}
const Cell = memo(({ index, value, preview, winning, disabled, onClick }: CellProps) => {
  const firedRef = useRef(false);
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    // Fire immediately on press — kills 300ms tap delay and feels instant.
    // Guard against the synthetic click that follows.
    firedRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onClick(index);
  };
  const handleClick = () => {
    if (firedRef.current) { firedRef.current = false; return; }
    if (disabled) return;
    onClick(index);
  };
  return (
    <button
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      disabled={disabled}
      aria-label={`Cell ${index + 1}${value ? `, ${value}` : ", empty"}`}
      style={{ touchAction: "manipulation", WebkitTapHighlightColor: "transparent", minHeight: 56 }}
      className={cn(
        "relative aspect-square w-full group select-none ttt-cell",
        "transition-transform duration-100 ease-out",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f1e8]/40 rounded-md",
        !disabled && "active:scale-[0.92] hover:scale-[1.02] cursor-pointer",
        disabled && !value && "cursor-not-allowed",
      )}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden>
        {value === "X" && <ChalkX seed={index} />}
        {value === "O" && <ChalkO seed={index} />}
        {!value && preview && (
          <g opacity={0} className="ttt-preview transition-opacity duration-200">
            {preview === "X" ? (
              <g className="chalk-stroke chalk-x" strokeWidth={5}>
                <line x1="22" y1="22" x2="78" y2="78" />
                <line x1="78" y1="22" x2="22" y2="78" />
              </g>
            ) : (
              <circle cx="50" cy="50" r="28" className="chalk-stroke chalk-o" strokeWidth={5} />
            )}
          </g>
        )}
      </svg>
      {/* Press ripple — only visible on tap */}
      <span aria-hidden className="ttt-press pointer-events-none absolute inset-1 rounded-md" />
      {winning && (
        <span className="absolute inset-0 rounded-md" style={{ boxShadow: "inset 0 0 0 2px rgba(255,255,200,0.35)" }} />
      )}
    </button>
  );
});
Cell.displayName = "Cell";

// === Tally marks =====================================================
const Tally = ({ count }: { count: number }) => {
  const groups = Math.floor(count / 5);
  const rem = count % 5;
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      {Array.from({ length: groups }).map((_, i) => (
        <svg key={`g${i}`} width="22" height="20" viewBox="0 0 22 20" className="text-[#f4f1e8]">
          <g className="chalk-stroke" strokeWidth={2.2} stroke="currentColor">
            <line x1="3" y1="2" x2="3" y2="18" />
            <line x1="7" y1="2" x2="7" y2="18" />
            <line x1="11" y1="2" x2="11" y2="18" />
            <line x1="15" y1="2" x2="15" y2="18" />
            <line x1="0" y1="16" x2="20" y2="3" />
          </g>
        </svg>
      ))}
      {rem > 0 && (
        <svg width={rem * 4 + 4} height="20" viewBox={`0 0 ${rem * 4 + 4} 20`} className="text-[#f4f1e8]">
          <g className="chalk-stroke" strokeWidth={2.2} stroke="currentColor">
            {Array.from({ length: rem }).map((_, i) => (
              <line key={i} x1={3 + i * 4} y1="2" x2={3 + i * 4} y2="18" />
            ))}
          </g>
        </svg>
      )}
      {count === 0 && <span className="text-[#f4f1e8]/40 text-sm font-hand">—</span>}
    </span>
  );
};

// === Main ============================================================
export function TicTacToe({ onBack, isOnline = false, isHost = true, sendData, attach }: TicTacToeProps) {
  const [dust, setDust] = useState<{ id: number; x: number; y: number }[]>([]);
  const { playMove, playWin, playLose, playDraw, playClick } = useGameEffects();
  const reducedMotion = useReducedMotion();
  useAmbientMusic(true, "chill");
  const dustIdRef = useRef(0);
  const dustTimers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = dustTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  const spawnDust = useCallback((index: number) => {
    if (reducedMotion) return;
    const id = ++dustIdRef.current;
    setDust((d) => [...d, { id, x: index % 3, y: Math.floor(index / 3) }]);
    const timer = setTimeout(() => {
      dustTimers.current.delete(timer);
      setDust((d) => d.filter((p) => p.id !== id));
    }, 700);
    dustTimers.current.add(timer);
  }, [reducedMotion]);

  // Sound and chalk dust follow every accepted move. The rules live in the engine.
  const onMove = useCallback(
    ({ state, mySeat, source }: MoveEvent<TttState>) => {
      if (source === "local") playMove();
      if (state.lastIndex !== null) spawnDust(state.lastIndex);
      if (state.outcome.kind === "win") {
        if (mySeat === null || state.outcome.seat === mySeat) playWin();
        else playLose();
      } else if (state.outcome.kind === "draw") {
        playDraw();
      }
    },
    [playMove, playWin, playLose, playDraw, spawnDust],
  );

  const session = useDuoSession<TttState, TttLine>({ engine: ticTacToe, isOnline, isHost, sendData, attach, onMove });
  const { state, play } = session;

  const board = useMemo<Player[]>(
    () => state.board.map((cell) => (cell === null ? null : symbolOf(cell))),
    [state.board],
  );
  const currentPlayer = symbolOf(state.turn);
  const mySymbol = session.mySeat === null ? currentPlayer : symbolOf(session.mySeat);
  const isMyTurn = session.mySeat === null || state.turn === session.mySeat;
  const winner: Player = state.outcome.kind === "win" ? symbolOf(state.outcome.seat) : null;
  const winningLine = state.outcome.kind === "win" ? state.outcome.line : null;
  const isDraw = state.outcome.kind === "draw";
  const scores = { X: session.scores[1], O: session.scores[2], draws: session.scores.draws };
  // Online, both players have to agree to a rematch, so the banner can show mid-game too.
  const showRematchBanner = isOnline && session.rematch !== "none";
  const showPlayAgain = (winner !== null || isDraw) && session.rematch === "none";

  const handleCellClick = useCallback((index: number) => {
    play({ index });
  }, [play]);

  // On one device this starts the next round at once. Online it asks the other player.
  const resetGame = () => {
    playClick();
    session.requestRematch();
  };

  // Compute slash endpoints for winning line.
  const slash = useMemo(() => {
    if (!winningLine) return null;
    const pos = (i: number) => ({ x: (i % 3) + 0.5, y: Math.floor(i / 3) + 0.5 });
    const a = pos(winningLine[0]);
    const c = pos(winningLine[2]);
    // extend slightly past endpoints
    const dx = c.x - a.x, dy = c.y - a.y;
    const len = Math.hypot(dx, dy);
    const ex = (dx / len) * 0.22, ey = (dy / len) * 0.22;
    return { x1: a.x - ex, y1: a.y - ey, x2: c.x + ex, y2: c.y + ey };
  }, [winningLine]);

  const statusText = winner
    ? isOnline
      ? winner === mySymbol ? "You win!" : "You lose"
      : `${winner} wins the round`
    : isDraw
      ? "Cat's game"
      : isOnline
        ? isMyTurn ? "Your turn" : "Opponent's turn…"
        : `${currentPlayer}'s turn`;

  return (
    <div className="min-h-[100svh] bg-hero-gradient bg-dot-grid flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between p-4 max-w-3xl mx-auto w-full">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Home">
          <Home className="w-5 h-5" />
        </Button>
        <h1 className="font-hand text-2xl tracking-wide text-[#f4f1e8]">Tic · Tac · Toe</h1>
        <Button variant="ghost" size="icon" onClick={resetGame} aria-label="New round">
          <RotateCcw className="w-5 h-5" />
        </Button>
      </header>

      {/* Scoreboard — chalk tally on slate strip */}
      <div className="px-4 mx-auto w-full max-w-3xl">
        <div className="ttt-board rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-[#f4f1e8] font-hand">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[#aee0ff] text-2xl leading-none">X</span>
            <Tally count={scores.X} />
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-xs uppercase tracking-[0.2em] opacity-60">draws</span>
            <Tally count={scores.draws} />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <Tally count={scores.O} />
            <span className="text-[#ffb6c4] text-2xl leading-none">O</span>
          </div>
        </div>
      </div>

      {/* Online indicator */}
      {isOnline && (
        <div className="text-center mt-2">
          <span className={cn(
            "text-xs font-hand px-3 py-1 rounded-full inline-flex items-center gap-1.5",
            mySymbol === "X" ? "bg-[#aee0ff]/15 text-[#aee0ff]" : "bg-[#ffb6c4]/15 text-[#ffb6c4]",
          )}>
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-current" />
            </span>
            You're {mySymbol}
          </span>
        </div>
      )}

      {/* Status */}
      <div className="text-center py-3">
        <p
          key={statusText}
          className={cn(
            "font-hand text-3xl tracking-wide animate-scale-in",
            winner ? (winner === "X" ? "text-[#aee0ff]" : "text-[#ffb6c4]") : "text-[#f4f1e8]",
          )}
        >
          {statusText}
        </p>
      </div>

      {/* Board with wooden frame */}
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="ttt-frame rounded-2xl p-3 sm:p-4" style={{ width: "min(92vw, 28rem)" }}>
          <div className="ttt-board relative rounded-lg p-3 sm:p-4">
            {/* SVG hand-drawn grid overlay */}
            <svg
              viewBox="0 0 3 3"
              className="absolute inset-3 sm:inset-4 w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] h-[calc(100%-1.5rem)] sm:h-[calc(100%-2rem)] pointer-events-none"
              preserveAspectRatio="none"
              aria-hidden
            >
              {/* vertical lines */}
              <line x1="1.005" y1="0.08" x2="0.99" y2="2.92" className="chalk-stroke chalk-grid" strokeWidth={0.04} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} />
              <line x1="2.0" y1="0.07" x2="2.01" y2="2.93" className="chalk-stroke chalk-grid" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} />
              {/* horizontal lines */}
              <line x1="0.08" y1="1.005" x2="2.92" y2="0.99" className="chalk-stroke chalk-grid" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} />
              <line x1="0.07" y1="2.0" x2="2.93" y2="2.01" className="chalk-stroke chalk-grid" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} />
              {/* winning slash */}
              {slash && (
                <line
                  x1={slash.x1} y1={slash.y1} x2={slash.x2} y2={slash.y2}
                  stroke={winner === "X" ? "#aee0ff" : "#ffb6c4"}
                  strokeWidth={5}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  className="chalk-draw"
                  style={cssVars({ "--len": 4 }, { filter: "drop-shadow(0 0 3px rgba(255,255,200,0.4))" })}
                />
              )}
            </svg>

            <div className="grid grid-cols-3 gap-1 sm:gap-1.5" style={{ touchAction: "manipulation" }}>
              {board.map((cell, index) => (
                <div key={index} className="relative">
                  <Cell
                    index={index}
                    value={cell}
                    preview={!cell && !winner && isMyTurn ? currentPlayer : null}
                    winning={!!winningLine?.includes(index)}
                    disabled={!!cell || !!winner || (isOnline && !isMyTurn)}
                    onClick={handleCellClick}
                  />
                </div>
              ))}
            </div>

            {/* Chalk dust */}
            {dust.map((d) => (
              <span
                key={d.id}
                className="pointer-events-none absolute rounded-full bg-white/60 ttt-dust"
                style={cssVars(
                  {
                    "--dx": `${wobble(d.id, 10)}px`,
                    "--dy": `${10 + Math.abs(wobble(d.id + 1, 6))}px`,
                  },
                  {
                    left: `calc(${(d.x + 0.5) * 33.333}% )`,
                    top: `calc(${(d.y + 0.7) * 33.333}% )`,
                    width: 6, height: 6,
                  },
                )}
              />
            ))}
          </div>

          {/* chalk + eraser tray */}
          <div className="mt-3 flex items-center gap-2 px-2 opacity-90">
            <div className="h-2 flex-1 rounded-full bg-gradient-to-r from-white/70 via-white/80 to-white/40 shadow-inner" />
            <div className="h-3 w-10 rounded-sm bg-gradient-to-b from-[#d8c4a3] to-[#7a5a3a]" />
            <div className="h-2 flex-1 rounded-full bg-gradient-to-r from-[#aee0ff]/70 via-[#ffb6c4]/70 to-white/40 shadow-inner" />
          </div>
        </div>
      </div>

      {/* Rematch prompts and replay. Sticks to the bottom of the screen on phones too short to show the board and this together. */}
      {(showRematchBanner || showPlayAgain) && (
        <div
          className="sticky bottom-0 z-10 mx-auto flex w-full max-w-md flex-col gap-3 px-6 pt-6 animate-slide-up"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1.5rem)" }}
        >
          {showRematchBanner && (
            <RematchBanner
              rematch={session.rematch}
              onAccept={session.requestRematch}
              onDecline={session.declineRematch}
              onDismiss={session.dismissRematch}
            />
          )}
          {showPlayAgain && (
            <Button onClick={resetGame} className="w-full font-hand text-lg" size="lg">
              {isOnline ? "Wipe the board · Ask for a rematch" : "Wipe the board · Play again"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
