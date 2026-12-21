import { useState, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useFeedback } from "@/lib/feedback/useFeedback";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useTimeouts } from "@/hooks/useTimeouts";
import { recordHighScore, safeGetNumber } from "@/lib/storage";
import { cssVars } from "@/lib/css";
import {
  createSimonState,
  finishShowing,
  pressSimon,
  sequenceSpeedMs,
  startSimon,
  type SimonState,
} from "@/lib/engines/simon";

interface SimonSaysProps { onBack: () => void; }

const PADS = [
  { name: "green",  color: "#22c55e", lit: "#86efac", freq: 415.30 },
  { name: "red",    color: "#ef4444", lit: "#fca5a5", freq: 311.13 },
  { name: "yellow", color: "#facc15", lit: "#fde047", freq: 247.94 },
  { name: "blue",   color: "#3b82f6", lit: "#93c5fd", freq: 207.65 },
];

export function SimonSays({ onBack }: SimonSaysProps) {
  useAmbientMusic(true, "chill");
  const [game, setGame] = useState<SimonState>(createSimonState);
  const [active, setActive] = useState<number | null>(null);
  const [highScore, setHighScore] = useState(() => safeGetNumber("simon-highscore"));
  const gameRef = useRef(game);
  gameRef.current = game;
  const timeouts = useTimeouts();
  const { audio, vibrate } = useFeedback();

  const { status: state, score } = game;

  const tone = useCallback((freq: number, dur = 0.32, fail = false) => {
    try {
      const ctx = audio();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = fail ? "sawtooth" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      if (fail) osc.frequency.exponentialRampToValueAtTime(60, t + 0.6);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(fail ? 0.22 : 0.28, t + 0.01);
      g.gain.linearRampToValueAtTime(0, t + dur);
      // soft overtone
      const osc2 = ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.value = freq * 2;
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0, t);
      g2.gain.linearRampToValueAtTime(0.06, t + 0.01);
      g2.gain.linearRampToValueAtTime(0, t + dur);
      osc.connect(g).connect(ctx.destination);
      osc2.connect(g2).connect(ctx.destination);
      osc.start(t); osc2.start(t);
      osc.stop(t + dur + 0.05); osc2.stop(t + dur + 0.05);
    } catch { /* noop */ }
  }, [audio]);

  const flashPad = useCallback((i: number, dur: number, onDone?: () => void) => {
    setActive(i);
    tone(PADS[i].freq, dur / 1000);
    timeouts.set(() => {
      setActive(null);
      if (onDone) timeouts.set(onDone, 130);
    }, dur);
  }, [tone, timeouts]);

  const showSequence = useCallback((seq: number[]) => {
    const speed = sequenceSpeedMs(seq.length);
    const playAt = (idx: number) => {
      if (idx >= seq.length) {
        const next = finishShowing(gameRef.current);
        gameRef.current = next;
        setGame(next);
        return;
      }
      flashPad(seq[idx], speed, () => playAt(idx + 1));
    };
    timeouts.set(() => playAt(0), 600);
  }, [flashPad, timeouts]);

  const start = useCallback(() => {
    timeouts.clearAll();
    setActive(null);
    const next = startSimon();
    gameRef.current = next;
    setGame(next);
    showSequence(next.sequence);
  }, [timeouts, showSequence]);

  const press = useCallback((i: number) => {
    const current = gameRef.current;
    if (current.status !== "input") return;
    flashPad(i, 220);
    const { state: next, correct, roundCleared } = pressSimon(current, i);
    gameRef.current = next;
    setGame(next);
    if (!correct) {
      tone(110, 0.7, true);
      vibrate([100, 50, 100]);
      return;
    }
    vibrate(8);
    if (roundCleared) {
      setHighScore(recordHighScore("simon-highscore", next.score));
      timeouts.set(() => showSequence(next.sequence), 700);
    }
  }, [flashPad, tone, vibrate, timeouts, showSequence]);

  // Quadrant paths
  const quad = (i: number) => {
    const cx = 200, cy = 200, R = 180, r = 75;
    const a0 = (i * 90 - 90) * Math.PI / 180;
    const a1 = (i * 90) * Math.PI / 180;
    const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0);
    const x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1);
    const xi0 = cx + r * Math.cos(a0), yi0 = cy + r * Math.sin(a0);
    const xi1 = cx + r * Math.cos(a1), yi1 = cy + r * Math.sin(a1);
    return `M ${xi0} ${yi0} L ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1} L ${xi1} ${yi1} A ${r} ${r} 0 0 0 ${xi0} ${yi0} Z`;
  };

  return (
    <div className="vh-fit flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <header className="px-3 pt-2 flex items-center justify-between shrink-0">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to games" className="h-11 w-11 rounded-full">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="font-bold text-base tracking-[0.2em] uppercase">Simon</h1>
        <div className="w-11" />
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 gap-4 min-h-0">
        {/* Disc */}
        <div
          className="simon-shell rounded-full p-3 relative aspect-square"
          style={{ width: "min(92vw, calc(100svh - 220px), 440px)" }}
        >
          <svg viewBox="0 0 400 400" className="w-full h-full">
            {PADS.map((p, i) => (
              <path
                key={p.name}
                d={quad(i)}
                fill={active === i ? p.lit : p.color}
                className="simon-pad"
                style={cssVars({ "--pad-color": p.color }, {
                  filter: active === i ? `brightness(1.6) drop-shadow(0 0 20px ${p.color})` : "brightness(0.7)",
                  cursor: state === "input" ? "pointer" : "default",
                  pointerEvents: state === "input" ? "auto" : "none",
                })}
                role="button"
                tabIndex={state === "input" ? 0 : -1}
                aria-label={p.name}
                onPointerDown={() => press(i)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    press(i);
                  }
                }}
              />
            ))}
            {/* center */}
            <circle cx="200" cy="200" r="78" className="simon-center" fill="currentColor" />
            {/* screen */}
            <foreignObject x="148" y="170" width="104" height="60">
              <div className="simon-screen rounded h-full flex flex-col items-center justify-center px-2">
                <div className="text-[9px] tracking-[0.2em] opacity-80">SCORE</div>
                <div className="text-3xl leading-none font-bold">{String(score).padStart(2, "0")}</div>
              </div>
            </foreignObject>
          </svg>
        </div>

        {/* Status */}
        <div className="text-center min-h-[24px]">
          {state === "idle" && <p className="text-sm text-foreground/70 tracking-wide uppercase">Press Start</p>}
          {state === "showing" && <p className="text-sm text-foreground/70 animate-pulse tracking-wide uppercase">Watching…</p>}
          {state === "input" && <p className="text-sm font-bold text-primary tracking-wide uppercase">Your Turn</p>}
          {state === "gameover" && <p className="text-sm font-bold text-destructive tracking-wide uppercase">Game Over — Score {score}</p>}
        </div>

        {/* Controls */}
        <div className="w-full max-w-xs flex items-center gap-2 pb-2" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 8px)" }}>
          <Button onClick={start} size="lg" className="flex-1 h-12 font-bold tracking-wide">
            {state === "idle" || state === "gameover" ? "START" : "RESTART"}
          </Button>
          <div className="text-center px-3">
            <div className="text-[10px] text-foreground/60 tracking-widest">BEST</div>
            <div className="text-2xl font-bold leading-none" style={{ fontFamily: "VT323, monospace", color: "#ef4444" }}>
              {String(highScore).padStart(2, "0")}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
