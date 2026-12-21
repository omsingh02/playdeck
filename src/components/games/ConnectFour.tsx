import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, ArrowLeft, Trophy } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useFeedback } from "@/lib/feedback/useFeedback";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useDuoSession, type MoveEvent } from "@/hooks/useDuoSession";
import { COLS, ROWS, connectFour, lowestOpenRow, type C4Line, type C4State } from "@/lib/engines/connectfour";
import { RematchBanner } from "@/components/RematchBanner";
import { cssVars } from "@/lib/css";

const P1 = "#fbbf24"; // gold
const P2 = "#ef4444"; // crimson

/** How long a disc takes to land. The win sound waits this long; the result itself does not. */
const DROP_MS = 380;

interface ConnectFourProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  /** `usePeer().attach`: the other player's moves and rematch messages. */
  attach?: (handler: (data: unknown) => void) => () => void;
}

// Solid plastic-clack via WebAudio
function useClack() {
  const { audio } = useFeedback();
  return useCallback((row: number) => {
    try {
      const ctx = audio();
      if (!ctx) return;
      const t = ctx.currentTime;
      // Knock
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(180 - row * 8, t);
      osc.frequency.exponentialRampToValueAtTime(60, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.18);
      // Click
      const buf = ctx.createBuffer(1, 1100, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const ng = ctx.createGain(); ng.gain.value = 0.12;
      src.connect(ng).connect(ctx.destination); src.start(t);
    } catch { /* noop */ }
  }, [audio]);
}

export function ConnectFour({ onBack, isOnline = false, isHost = true, sendData, attach }: ConnectFourProps) {
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const { playWin, playLose, playDraw } = useGameEffects();
  const clack = useClack();
  useAmbientMusic(true, "upbeat");
  const soundTimers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = soundTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  // The result shows the moment the winning disc is accepted. Only the jingle waits
  // for the disc to land, and that is a sound, not game state.
  const onMove = useCallback(
    ({ state, mySeat }: MoveEvent<C4State>) => {
      if (state.lastMove) clack(state.lastMove.row);
      const { outcome } = state;
      if (outcome.kind === "win") {
        const jingle = mySeat === null || outcome.seat === mySeat ? playWin : playLose;
        const timer = setTimeout(() => {
          soundTimers.current.delete(timer);
          jingle();
        }, DROP_MS);
        soundTimers.current.add(timer);
      } else if (outcome.kind === "draw") {
        playDraw();
      }
    },
    [clack, playWin, playLose, playDraw],
  );

  const session = useDuoSession<C4State, C4Line>({ engine: connectFour, isOnline, isHost, sendData, attach, onMove });
  const { state, play } = session;
  const board = state.board;
  const currentPlayer = state.turn;
  const winner = state.outcome.kind === "win" ? state.outcome.seat : null;
  const winCells = state.outcome.kind === "win" ? state.outcome.line : null;
  const isDraw = state.outcome.kind === "draw";
  const scores = { 1: session.scores[1], 2: session.scores[2], d: session.scores.draws };
  const myPlayer = session.mySeat ?? currentPlayer;
  const isMyTurn = session.mySeat === null || state.turn === session.mySeat;
  const dropAnim = state.lastMove;

  // On one device this starts the next round at once. Online it asks the other player.
  const resetGame = () => session.requestRematch();

  const handleCol = (col: number) => {
    play({ col });
  };

  const winSet = useMemo(() => new Set((winCells ?? []).map(([r, c]) => `${r}-${c}`)), [winCells]);

  return (
    <div className="vh-fit flex flex-col items-center" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      {/* Header */}
      <header className="w-full px-3 pt-2 pb-1 flex items-center justify-between shrink-0">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back" className="h-11 w-11 rounded-full">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="font-bold text-base tracking-wide uppercase" style={{ fontFamily: "Fredoka, sans-serif" }}>
          Connect Four
        </h1>
        <Button variant="ghost" size="icon" onClick={resetGame} aria-label="Reset" className="h-11 w-11 rounded-full">
          <RotateCcw className="w-5 h-5" />
        </Button>
      </header>

      {/* Score strip */}
      <div className="flex items-center gap-3 px-3 py-1.5 rounded-full bg-black/30 border border-white/10 backdrop-blur-sm mb-2">
        <ScorePill color={P1} active={!winner && currentPlayer === 1} label={isOnline && myPlayer === 1 ? "YOU" : "P1"} score={scores[1]} />
        <div className="flex items-center gap-1 text-xs text-white/60">
          <Trophy className="w-3 h-3" /> {scores.d}
        </div>
        <ScorePill color={P2} active={!winner && currentPlayer === 2} label={isOnline && myPlayer === 2 ? "YOU" : "P2"} score={scores[2]} />
      </div>

      {/* Status */}
      <div className="h-7 text-sm font-semibold tracking-wide">
        {winner ? (
          <span style={{ color: winner === 1 ? P1 : P2 }}>
            {isOnline ? (winner === myPlayer ? "YOU WIN" : "YOU LOSE") : `PLAYER ${winner} WINS`}
          </span>
        ) : isDraw ? (
          <span className="text-white/70">DRAW — BOARD FULL</span>
        ) : (
          <span className="text-white/70">
            {isOnline ? (isMyTurn ? "YOUR TURN" : "OPPONENT…") : `PLAYER ${currentPlayer}'S TURN`}
          </span>
        )}
      </div>

      {/* Board */}
      <div className="flex-1 w-full flex items-center justify-center px-2 min-h-0">
        <div
          className="c4-frame rounded-3xl p-2.5 sm:p-4"
          style={{
            width: "min(96vw, calc((100svh - 220px) * 7 / 6))",
            maxWidth: "min(96vw, 640px)",
          }}
        >
          <div
            className="grid gap-1.5 sm:gap-2.5"
            style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}
          >
            {Array.from({ length: COLS }).map((_, col) => (
              <button
                key={col}
                onClick={() => handleCol(col)}
                onPointerEnter={() => setHoverCol(col)}
                onPointerLeave={() => setHoverCol(null)}
                disabled={!!winner || !isMyTurn || lowestOpenRow(board, col) === -1}
                aria-label={`Drop in column ${col + 1}`}
                className={cn(
                  "relative flex flex-col gap-1.5 sm:gap-2.5 group",
                  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring rounded-md",
                  (!winner && isMyTurn) ? "cursor-pointer" : "cursor-not-allowed"
                )}
                style={{ touchAction: "manipulation" }}
              >
                {Array.from({ length: ROWS }).map((_, row) => {
                  const cell = board[row][col];
                  const isHovering = hoverCol === col && !winner && isMyTurn && lowestOpenRow(board, col) === row;
                  const animating = dropAnim?.row === row && dropAnim?.col === col;
                  const inWin = winSet.has(`${row}-${col}`);
                  const color = cell === 1 ? P1 : cell === 2 ? P2 : null;
                  return (
                    <div key={row} className="c4-hole rounded-full aspect-square relative overflow-hidden">
                      {cell !== null && (
                        <div
                          className={cn(
                            "absolute inset-[6%] rounded-full c4-disc",
                            animating && "c4-drop",
                            inWin && "c4-win-pulse"
                          )}
                          style={cssVars({
                            "--disc-color": color!,
                            "--from": animating ? `${-(row + 1) * 64}px` : "0",
                          })}
                        />
                      )}
                      {cell === null && isHovering && (
                        <div
                          className="absolute inset-[6%] rounded-full opacity-40"
                          style={{
                            background: `radial-gradient(circle, ${currentPlayer === 1 ? P1 : P2}, transparent 70%)`,
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Rematch + replay */}
      <div className="w-full px-4 pb-3 pt-2 shrink-0 flex flex-col gap-2" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 12px)" }}>
        {isOnline && (
          <RematchBanner
            rematch={session.rematch}
            onAccept={session.requestRematch}
            onDecline={session.declineRematch}
            onDismiss={session.dismissRematch}
          />
        )}
        {(winner || isDraw) ? (
          session.rematch === "none" && (
            <Button onClick={resetGame} size="lg" className="w-full h-12 font-bold tracking-wide">
              {isOnline ? "Ask for a rematch" : "Play Again"}
            </Button>
          )
        ) : (
          isOnline && session.rematch === "none" && (
            <p className="text-center text-xs text-white/40">
              {isHost ? "Hosting" : "Joined"} · {isMyTurn ? "Your move" : "Waiting"}
            </p>
          )
        )}
      </div>
    </div>
  );
}

function ScorePill({ color, active, label, score }: { color: string; active: boolean; label: string; score: number }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-bold transition-all",
        active && "scale-110"
      )}
      style={{
        background: active ? `${color}22` : "transparent",
        boxShadow: active ? `0 0 12px ${color}66, inset 0 0 0 1px ${color}` : "none",
        color,
      }}
    >
      <span className="w-3 h-3 rounded-full" style={{ background: color, boxShadow: `0 0 6px ${color}` }} />
      {label} {score}
    </div>
  );
}
