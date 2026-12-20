import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

interface DotsAndBoxesProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

const GRID = 5; // 5x5 dots = 4x4 boxes
const TOTAL = (GRID - 1) * (GRID - 1);

type LineType = "h" | "v";
interface Line { type: LineType; row: number; col: number; }

const lineKey = (l: Line) => `${l.type}-${l.row}-${l.col}`;

const P1_COLOR = "#1d4ed8"; // blue ink
const P2_COLOR = "#dc2626"; // red ink

export function DotsAndBoxes({ onBack, isOnline, isHost, sendData, lastMessage }: DotsAndBoxesProps) {
  useAmbientMusic(true, "strategic");

  const [lines, setLines] = useState<Set<string>>(new Set());
  const [boxes, setBoxes] = useState<Map<string, 1 | 2>>(new Map());
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [gameOver, setGameOver] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const linesRef = useRef(lines);
  const boxesRef = useRef(boxes);
  const cpRef = useRef(currentPlayer);
  const scoresRef = useRef(scores);

  useEffect(() => { linesRef.current = lines; }, [lines]);
  useEffect(() => { boxesRef.current = boxes; }, [boxes]);
  useEffect(() => { cpRef.current = currentPlayer; }, [currentPlayer]);
  useEffect(() => { scoresRef.current = scores; }, [scores]);

  const myPlayer: 1 | 2 = isOnline ? (isHost ? 1 : 2) : currentPlayer;
  const isMyTurn = !isOnline || myPlayer === currentPlayer;

  const tone = useCallback((freq: number, dur = 0.1) => {
    try {
      const ctx = ctxRef.current ?? (ctxRef.current = new (window.AudioContext || window.webkitAudioContext)());
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + dur);
    } catch { /* Audio is optional: a blocked AudioContext must not stop the game. */ }
  }, []);

  const placeLine = useCallback((line: Line, fromNet = false) => {
    const key = lineKey(line);
    if (linesRef.current.has(key)) return;
    if (!fromNet && !isMyTurn) return;

    const newLines = new Set(linesRef.current); newLines.add(key);
    setLines(newLines);

    // count completed boxes for the player who just drew
    const player = cpRef.current;
    const adj: { row: number; col: number }[] = [];
    if (line.type === "h") {
      if (line.row > 0) adj.push({ row: line.row - 1, col: line.col });
      if (line.row < GRID - 1) adj.push({ row: line.row, col: line.col });
    } else {
      if (line.col > 0) adj.push({ row: line.row, col: line.col - 1 });
      if (line.col < GRID - 1) adj.push({ row: line.row, col: line.col });
    }
    let completed = 0;
    const nextBoxes = new Map(boxesRef.current);
    for (const { row, col } of adj) {
      if (row < 0 || row >= GRID - 1 || col < 0 || col >= GRID - 1) continue;
      const top    = lineKey({ type: "h", row, col });
      const bottom = lineKey({ type: "h", row: row + 1, col });
      const left   = lineKey({ type: "v", row, col });
      const right  = lineKey({ type: "v", row, col: col + 1 });
      if (newLines.has(top) && newLines.has(bottom) && newLines.has(left) && newLines.has(right)) {
        const bk = `${row}-${col}`;
        if (!nextBoxes.has(bk)) { nextBoxes.set(bk, player); completed++; }
      }
    }
    if (completed > 0) {
      setBoxes(nextBoxes);
      tone(660 + completed * 80, 0.18);
      if (!fromNet && navigator.vibrate) navigator.vibrate(20);
    } else {
      tone(420, 0.06);
      if (!fromNet && navigator.vibrate) navigator.vibrate(8);
    }

    const newScores: [number, number] = [...scoresRef.current];
    newScores[player - 1] += completed;
    setScores(newScores);

    if (newScores[0] + newScores[1] >= TOTAL) {
      setGameOver(true);
      tone(523, 0.3); setTimeout(() => tone(784, 0.4), 150);
    } else if (completed === 0) {
      setCurrentPlayer(player === 1 ? 2 : 1);
    }

    if (!fromNet && isOnline && sendData) sendData({ type: "move", line });
  }, [isMyTurn, isOnline, sendData, tone]);

  const resetGame = useCallback((fromNet = false) => {
    setLines(new Set()); setBoxes(new Map());
    setCurrentPlayer(1); setScores([0, 0]); setGameOver(false);
    if (!fromNet && isOnline && sendData) sendData({ type: "reset" });
  }, [isOnline, sendData]);

  useEffect(() => {
    if (!lastMessage || !isOnline) return;
    const msg = lastMessage as { type: string; line?: Line };
    if (msg.type === "move" && msg.line) placeLine(msg.line, true);
    if (msg.type === "reset") resetGame(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessage]);

  const p1Label = isOnline ? (isHost ? "YOU" : "OPP") : "P1";
  const p2Label = isOnline ? (isHost ? "OPP" : "YOU") : "P2";
  const winner = gameOver ? (scores[0] > scores[1] ? 1 : scores[1] > scores[0] ? 2 : 0) : null;

  // SVG geometry
  const CELL = 56;
  const PAD = 18;
  const W = (GRID - 1) * CELL + PAD * 2;

  return (
    <div className="vh-fit flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <header className="px-3 pt-2 pb-1 flex items-center justify-between shrink-0">
        <Button variant="ghost" size="icon" onClick={onBack} className="h-11 w-11 rounded-full text-stone-800 hover:bg-stone-900/10">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="text-stone-900 font-bold text-xl" style={{ fontFamily: "Patrick Hand, cursive" }}>Dots &amp; Boxes</h1>
        <Button variant="ghost" size="icon" onClick={() => resetGame()} className="h-11 w-11 rounded-full text-stone-800 hover:bg-stone-900/10">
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
          <span className="text-stone-900 text-lg font-bold">
            {winner === 0 ? "Tie game!" : `${winner === 1 ? p1Label : p2Label} wins ${scores[winner - 1]}–${scores[2 - winner]}!`}
          </span>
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
                const owner = boxes.get(`${r}-${c}`);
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
                const key = lineKey({ type: "h", row: r, col: c });
                const placed = lines.has(key);
                const x1 = PAD + c * CELL, x2 = PAD + (c + 1) * CELL, y = PAD + r * CELL;
                const dx = (Math.random() - 0.5) * 2; // sketchy
                return (
                  <g key={`h-${r}-${c}`}>
                    {placed ? (
                      <line x1={x1} y1={y} x2={x2} y2={y} stroke="#0f172a" strokeWidth="3" strokeLinecap="round"
                        style={{ filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.1))" }} />
                    ) : (
                      <line
                        x1={x1} y1={y} x2={x2} y2={y}
                        stroke="transparent" strokeWidth="20" strokeLinecap="round"
                        style={{ cursor: isMyTurn && !gameOver ? "pointer" : "default" }}
                        onPointerDown={() => placeLine({ type: "h", row: r, col: c })}
                      />
                    )}
                  </g>
                );
              })
            )}

            {/* vertical lines */}
            {Array.from({ length: GRID - 1 }).map((_, r) =>
              Array.from({ length: GRID }).map((_, c) => {
                const key = lineKey({ type: "v", row: r, col: c });
                const placed = lines.has(key);
                const x = PAD + c * CELL, y1 = PAD + r * CELL, y2 = PAD + (r + 1) * CELL;
                return (
                  <g key={`v-${r}-${c}`}>
                    {placed ? (
                      <line x1={x} y1={y1} x2={x} y2={y2} stroke="#0f172a" strokeWidth="3" strokeLinecap="round"
                        style={{ filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.1))" }} />
                    ) : (
                      <line
                        x1={x} y1={y1} x2={x} y2={y2}
                        stroke="transparent" strokeWidth="20" strokeLinecap="round"
                        style={{ cursor: isMyTurn && !gameOver ? "pointer" : "default" }}
                        onPointerDown={() => placeLine({ type: "v", row: r, col: c })}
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

      {gameOver && (
        <div className="px-4 pb-3" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 12px)" }}>
          <Button onClick={() => resetGame()} size="lg" className="w-full h-12 font-bold">New Round</Button>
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
      <div className="text-[10px] tracking-[0.15em] font-bold leading-none">{label}{won && " 👑"}</div>
      <div className="text-3xl font-bold leading-none">{score}</div>
    </div>
  );
}
