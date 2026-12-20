import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, ArrowLeft, Trophy } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { cssVars } from "@/lib/css";

type Player = 1 | 2 | null;
type Board = Player[][];

const ROWS = 6;
const COLS = 7;
const P1 = "#fbbf24"; // gold
const P2 = "#ef4444"; // crimson

interface GameMessage {
  type: "move" | "reset";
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

function emptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Player>(COLS).fill(null));
}

function checkWin(b: Board, row: number, col: number, p: Player): [number, number][] | null {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (const [dr, dc] of dirs) {
    const cells: [number, number][] = [[row, col]];
    for (let i = 1; i < 4; i++) {
      const r = row + dr * i, c = col + dc * i;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS || b[r][c] !== p) break;
      cells.push([r, c]);
    }
    for (let i = 1; i < 4; i++) {
      const r = row - dr * i, c = col - dc * i;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS || b[r][c] !== p) break;
      cells.push([r, c]);
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}

// Solid plastic-clack via WebAudio
function useClack() {
  const ctxRef = useRef<AudioContext | null>(null);
  return useCallback((row: number) => {
    try {
      const ctx = ctxRef.current ?? (ctxRef.current = new (window.AudioContext || window.webkitAudioContext)());
      if (ctx.state === "suspended") ctx.resume();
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
  }, []);
}

export function ConnectFour({ onBack, isOnline = false, isHost = true, sendData, lastMessage }: ConnectFourProps) {
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [winner, setWinner] = useState<Player>(null);
  const [winCells, setWinCells] = useState<[number, number][]>([]);
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const [scores, setScores] = useState({ 1: 0, 2: 0, d: 0 });
  const [dropAnim, setDropAnim] = useState<{ row: number; col: number; player: 1 | 2 } | null>(null);
  const { playWin, playLose, playDraw } = useGameEffects();
  const clack = useClack();
  useAmbientMusic(true, "upbeat");
  const prevWinner = useRef<Player>(null);

  const myPlayer: 1 | 2 = isOnline ? (isHost ? 1 : 2) : currentPlayer;
  const isMyTurn = !isOnline || currentPlayer === myPlayer;

  const lowestRow = useCallback((b: Board, col: number) => {
    for (let r = ROWS - 1; r >= 0; r--) if (b[r][col] === null) return r;
    return -1;
  }, []);

  const applyMove = useCallback((col: number, player: 1 | 2, fromNet = false): boolean => {
    const row = lowestRow(board, col);
    if (row === -1 || winner) return false;
    const next = board.map(r => [...r]);
    next[row][col] = player;
    setBoard(next);
    setDropAnim({ row, col, player });
    clack(row);
    const win = checkWin(next, row, col, player);
    if (win) {
      setTimeout(() => {
        setWinner(player);
        setWinCells(win);
      }, 380);
    } else {
      setCurrentPlayer(player === 1 ? 2 : 1);
    }
    if (!fromNet && isOnline && sendData) sendData({ type: "move", col, row, player });
    return true;
  }, [board, winner, isOnline, sendData, lowestRow, clack]);

  useEffect(() => {
    if (!isOnline || !lastMessage) return;
    const msg = lastMessage as GameMessage;
    if (msg.type === "move" && msg.col !== undefined && msg.player) {
      applyMove(msg.col, msg.player as 1 | 2, true);
    } else if (msg.type === "reset") {
      resetGame(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessage]);

  const isDraw = !winner && board.every(r => r.every(c => c !== null));

  useEffect(() => {
    if (winner && winner !== prevWinner.current) {
      setScores(s => ({ ...s, [winner]: s[winner as 1 | 2] + 1 }));
      if (isOnline) (winner === myPlayer ? playWin : playLose)();
      else playWin();
    } else if (isDraw && !prevWinner.current) {
      setScores(s => ({ ...s, d: s.d + 1 }));
      playDraw();
    }
    prevWinner.current = winner;
  }, [winner, isDraw, isOnline, myPlayer, playWin, playLose, playDraw]);

  const resetGame = useCallback((fromNet = false) => {
    prevWinner.current = null;
    setBoard(emptyBoard());
    setCurrentPlayer(1);
    setWinner(null);
    setWinCells([]);
    setDropAnim(null);
    if (!fromNet && isOnline && sendData) sendData({ type: "reset" });
  }, [isOnline, sendData]);

  const handleCol = (col: number) => {
    if (winner || !isMyTurn) return;
    applyMove(col, currentPlayer);
  };

  const winSet = useMemo(() => new Set(winCells.map(([r, c]) => `${r}-${c}`)), [winCells]);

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
        <Button variant="ghost" size="icon" onClick={() => resetGame()} aria-label="Reset" className="h-11 w-11 rounded-full">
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
                onPointerDown={() => handleCol(col)}
                onPointerEnter={() => setHoverCol(col)}
                onPointerLeave={() => setHoverCol(null)}
                disabled={!!winner || !isMyTurn || lowestRow(board, col) === -1}
                aria-label={`Drop in column ${col + 1}`}
                className={cn(
                  "relative flex flex-col gap-1.5 sm:gap-2.5 group",
                  "focus-visible:outline-none rounded-md",
                  (!winner && isMyTurn) ? "cursor-pointer" : "cursor-not-allowed"
                )}
                style={{ touchAction: "manipulation" }}
              >
                {Array.from({ length: ROWS }).map((_, row) => {
                  const cell = board[row][col];
                  const isHovering = hoverCol === col && !winner && isMyTurn && lowestRow(board, col) === row;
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

      {/* Replay */}
      <div className="w-full px-4 pb-3 pt-2 shrink-0" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 12px)" }}>
        {(winner || isDraw) ? (
          <Button onClick={() => resetGame()} size="lg" className="w-full h-12 font-bold tracking-wide">
            Play Again
          </Button>
        ) : (
          isOnline && (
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
