import { useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Crown, RotateCcw } from "lucide-react";
import { useFeedback } from "@/lib/feedback/useFeedback";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useDuoSession, type MoveEvent } from "@/hooks/useDuoSession";
import { RematchBanner } from "@/components/RematchBanner";
import { GRID, boxKey, dotsAndBoxes, lineKey, type DotsState, type DotsTally, type LineType } from "@/lib/engines/dotsandboxes";

interface DotsAndBoxesProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  /** `usePeer().attach`: the other player's lines and rematch messages. */
  attach?: (handler: (data: unknown) => void) => () => void;
}

const P1_COLOR = "#1d4ed8"; // blue ink
const P2_COLOR = "#dc2626"; // red ink

/** The finish chime is two notes, this far apart. */
const CHIME_GAP_MS = 150;

export function DotsAndBoxes({ onBack, isOnline = false, isHost = true, sendData, attach }: DotsAndBoxesProps) {
  useAmbientMusic(true, "strategic");
  const { audio, vibrate } = useFeedback();
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const tone = useCallback((freq: number, dur = 0.1) => {
    try {
      const ctx = audio();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + dur);
    } catch { /* Audio is optional: a blocked AudioContext must not stop the game. */ }
  }, [audio]);

  // Sound and buzz only. Which boxes a line closes and whose turn comes next are the engine's call.
  const onMove = useCallback(
    ({ state, source }: MoveEvent<DotsState>) => {
      const closed = state.completed.length;
      if (closed > 0) {
        tone(660 + closed * 80, 0.18);
        if (source === "local") vibrate(20);
      } else {
        tone(420, 0.06);
        if (source === "local") vibrate(8);
      }
      if (state.outcome.kind !== "playing") {
        tone(523, 0.3);
        const timer = setTimeout(() => {
          timers.current.delete(timer);
          tone(784, 0.4);
        }, CHIME_GAP_MS);
        timers.current.add(timer);
      }
    },
    [tone, vibrate],
  );

  const session = useDuoSession<DotsState, DotsTally>({ engine: dotsAndBoxes, isOnline, isHost, sendData, attach, onMove });
  const { state } = session;
  const currentPlayer = state.turn;
  const scores: [number, number] = [state.scores[1], state.scores[2]];
  const gameOver = state.outcome.kind !== "playing";
  const isMyTurn = session.mySeat === null || state.turn === session.mySeat;
  // 0 is a tie.
  const winner = state.outcome.kind === "win" ? state.outcome.seat : state.outcome.kind === "draw" ? 0 : null;

  const draw = (type: LineType, row: number, col: number) => {
    session.play({ type, row, col });
  };

  // On one device this starts the next round at once. Online it asks the other player.
  const resetGame = () => session.requestRematch();

  const p1Label = isOnline ? (isHost ? "YOU" : "OPP") : "P1";
  const p2Label = isOnline ? (isHost ? "OPP" : "YOU") : "P2";

  const resultLine = (() => {
    if (winner === null) return "";
    if (winner === 0) return "Tie game!";
    const who = isOnline ? (winner === session.mySeat ? "You win" : "Opponent wins") : `P${winner} wins`;
    return `${who} ${scores[winner - 1]}–${scores[2 - winner]}!`;
  })();

  // SVG geometry
  const CELL = 56;
  const PAD = 18;
  const W = (GRID - 1) * CELL + PAD * 2;

  return (
    <div className="vh-fit flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <header className="px-3 pt-2 pb-1 flex items-center justify-between shrink-0">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to games" className="h-11 w-11 rounded-full text-stone-800 hover:bg-stone-900/10">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="text-stone-900 font-bold text-xl" style={{ fontFamily: "Patrick Hand, cursive" }}>Dots &amp; Boxes</h1>
        <Button variant="ghost" size="icon" onClick={resetGame} aria-label="Restart" className="h-11 w-11 rounded-full text-stone-800 hover:bg-stone-900/10">
          <RotateCcw className="w-5 h-5" />
        </Button>
      </header>

      {/* Score row */}
      <div className="flex items-center justify-center gap-4 px-4 py-2">
        <ScoreCard color={P1_COLOR} label={p1Label} score={scores[0]} active={!gameOver && currentPlayer === 1} won={winner === 1} />
        <div className="text-stone-700 font-bold" style={{ fontFamily: "Patrick Hand, cursive" }}>vs</div>
        <ScoreCard color={P2_COLOR} label={p2Label} score={scores[1]} active={!gameOver && currentPlayer === 2} won={winner === 2} />
      </div>

      {/* Status */}
      <div className="text-center min-h-[24px] mb-1" style={{ fontFamily: "Patrick Hand, cursive" }}>
        {gameOver ? (
          <span className="text-stone-900 text-lg font-bold">{resultLine}</span>
        ) : (
          <span className="text-stone-700 text-base">{isMyTurn ? "Your turn — connect two dots" : "Opponent thinking…"}</span>
        )}
      </div>

      {/* Notebook */}
      <main className="flex-1 flex items-center justify-center px-3 min-h-0">
        <div className="db-paper rounded p-2 sm:p-4 relative" style={{ maxWidth: "min(95vw, 480px)" }}>
          <svg
            viewBox={`0 0 ${W} ${W}`}
            className="w-full h-auto block select-none"
            style={{ touchAction: "manipulation" }}
          >
            {/* boxes */}
            {Array.from({ length: GRID - 1 }).map((_, r) =>
              Array.from({ length: GRID - 1 }).map((_, c) => {
                const owner = state.boxes[boxKey(r, c)];
                if (!owner) return null;
                const x = PAD + c * CELL + CELL / 2;
                const y = PAD + r * CELL + CELL / 2;
                const color = owner === 1 ? P1_COLOR : P2_COLOR;
                const label = (owner === 1 ? p1Label : p2Label).slice(0, 2);
                return (
                  <g key={`b-${r}-${c}`} className="db-claim">
                    <text x={x} y={y + 8} textAnchor="middle" fontSize="22" fontWeight="700" fill={color}
                      style={{ fontFamily: "Patrick Hand, cursive" }}>
                      {label}
                    </text>
                  </g>
                );
              })
            )}

            {/* horizontal lines */}
            {Array.from({ length: GRID }).map((_, r) =>
              Array.from({ length: GRID - 1 }).map((_, c) => {
                const placed = lineKey({ type: "h", row: r, col: c }) in state.lines;
                const x1 = PAD + c * CELL, x2 = PAD + (c + 1) * CELL, y = PAD + r * CELL;
                return (
                  <g key={`h-${r}-${c}`}>
                    {placed ? (
                      <line x1={x1} y1={y} x2={x2} y2={y} stroke="#0f172a" strokeWidth="3" strokeLinecap="round"
                        style={{ filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.1))" }} />
                    ) : (
                      <rect
                        x={x1 + 4} y={y - 12} width={x2 - x1 - 8} height={24} rx={6}
                        data-line={`h-${r}-${c}`}
                        role="button"
                        tabIndex={isMyTurn && !gameOver ? 0 : -1}
                        aria-label={`Horizontal line ${r},${c}`}
                        fill="transparent"
                        style={{ cursor: isMyTurn && !gameOver ? "pointer" : "default" }}
                        onClick={() => draw("h", r, c)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); draw("h", r, c); } }}
                      />
                    )}
                  </g>
                );
              })
            )}

            {/* vertical lines */}
            {Array.from({ length: GRID - 1 }).map((_, r) =>
              Array.from({ length: GRID }).map((_, c) => {
                const placed = lineKey({ type: "v", row: r, col: c }) in state.lines;
                const x = PAD + c * CELL, y1 = PAD + r * CELL, y2 = PAD + (r + 1) * CELL;
                return (
                  <g key={`v-${r}-${c}`}>
                    {placed ? (
                      <line x1={x} y1={y1} x2={x} y2={y2} stroke="#0f172a" strokeWidth="3" strokeLinecap="round"
                        style={{ filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.1))" }} />
                    ) : (
                      <rect
                        x={x - 12} y={y1 + 4} width={24} height={y2 - y1 - 8} rx={6}
                        data-line={`v-${r}-${c}`}
                        role="button"
                        tabIndex={isMyTurn && !gameOver ? 0 : -1}
                        aria-label={`Vertical line ${r},${c}`}
                        fill="transparent"
                        style={{ cursor: isMyTurn && !gameOver ? "pointer" : "default" }}
                        onClick={() => draw("v", r, c)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); draw("v", r, c); } }}
                      />
                    )}
                  </g>
                );
              })
            )}

            {/* dots on top */}
            {Array.from({ length: GRID }).map((_, r) =>
              Array.from({ length: GRID }).map((_, c) => (
                <circle key={`d-${r}-${c}`} cx={PAD + c * CELL} cy={PAD + r * CELL} r="4" fill="#1f2937" />
              ))
            )}
          </svg>
        </div>
      </main>

      {(gameOver || (isOnline && session.rematch !== "none")) && (
        <div className="px-4 pb-3 flex flex-col gap-3" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 12px)" }}>
          {isOnline && (
            <RematchBanner
              rematch={session.rematch}
              onAccept={session.requestRematch}
              onDecline={session.declineRematch}
              onDismiss={session.dismissRematch}
            />
          )}
          {gameOver && session.rematch === "none" && (
            <Button onClick={resetGame} size="lg" className="w-full h-12 font-bold">
              {isOnline ? "Ask for a rematch" : "New Round"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ScoreCard({ color, label, score, active, won }: { color: string; label: string; score: number; active: boolean; won?: boolean }) {
  return (
    <div
      className="px-3 py-1.5 rounded-md text-center transition-all"
      style={{
        background: active ? `${color}1a` : "transparent",
        boxShadow: active ? `inset 0 0 0 2px ${color}, 0 4px 0 ${color}33` : `inset 0 0 0 1.5px ${color}66`,
        transform: active ? "translateY(-2px)" : "none",
        color,
        fontFamily: "Patrick Hand, cursive",
      }}
    >
      <div className="text-[10px] tracking-[0.15em] font-bold leading-none flex items-center justify-center gap-1">
        {label}
        {won && <Crown className="w-3 h-3" aria-hidden="true" />}
      </div>
      <div className="text-3xl font-bold leading-none">{score}</div>
    </div>
  );
}
