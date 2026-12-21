import { useState, useCallback, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Flame } from "lucide-react";
import { useFeedback } from "@/lib/feedback/useFeedback";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useTimeouts } from "@/hooks/useTimeouts";
import { recordHighScore, safeGetNumber } from "@/lib/storage";

interface WhackAMoleProps { onBack: () => void; }

const HOLES = 9;
const DURATION = 30;

type GameState = "idle" | "playing" | "gameover";
type Popup = { id: number; x: number; y: number; value: string };

export function WhackAMole({ onBack }: WhackAMoleProps) {
  useAmbientMusic(true, "upbeat");
  const [state, setState] = useState<GameState>("idle");
  const [score, setScore] = useState(0);
  const [time, setTime] = useState(DURATION);
  const [active, setActive] = useState<Set<number>>(new Set());
  const [bonking, setBonking] = useState<Set<number>>(new Set());
  const [popups, setPopups] = useState<Popup[]>([]);
  const [highScore, setHighScore] = useState(() => safeGetNumber("whackamole-highscore"));
  const [combo, setCombo] = useState(0);

  const stateRef = useRef<GameState>("idle");
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const activeRef = useRef<Map<number, number>>(new Map());
  const moleTokenRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeouts = useTimeouts();
  const { audio, vibrate } = useFeedback();
  const startedAtRef = useRef(0);
  const popupIdRef = useRef(0);

  const cleanup = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    timeouts.clearAll();
  }, [timeouts]);

  const playBonk = useCallback(() => {
    try {
      const ctx = audio();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(800, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.15);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.18);
    } catch { /* Audio is optional: a blocked AudioContext must not stop the game. */ }
  }, [audio]);

  const playMiss = useCallback(() => {
    try {
      const ctx = audio();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = 200;
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.1);
    } catch { /* Audio is optional: a blocked AudioContext must not stop the game. */ }
  }, [audio]);

  const spawnLoop = useCallback(() => {
    if (stateRef.current !== "playing") return;
    const elapsed = (Date.now() - startedAtRef.current) / 1000;
    const speed = Math.max(380, 1100 - elapsed * 30);
    const showTime = Math.max(420, 950 - elapsed * 18);
    const burst = elapsed > 15 && Math.random() < 0.25 ? 2 : 1;

    for (let i = 0; i < burst; i++) {
      const empties = Array.from({ length: HOLES }, (_, h) => h).filter((h) => !activeRef.current.has(h));
      if (empties.length === 0) break;
      const hole = empties[Math.floor(Math.random() * empties.length)];
      const token = ++moleTokenRef.current;
      activeRef.current.set(hole, token);
      timeouts.set(() => {
        if (activeRef.current.get(hole) !== token) return;
        activeRef.current.delete(hole);
        setActive(new Set(activeRef.current.keys()));
        // An untouched mole ducking back down breaks the combo.
        if (comboRef.current !== 0) {
          comboRef.current = 0;
          setCombo(0);
        }
      }, showTime);
    }
    setActive(new Set(activeRef.current.keys()));
    timeouts.set(spawnLoop, speed);
  }, [timeouts]);

  const start = useCallback(() => {
    cleanup();
    scoreRef.current = 0;
    comboRef.current = 0;
    activeRef.current.clear();
    stateRef.current = "playing";
    setScore(0);
    setCombo(0);
    setTime(DURATION);
    setActive(new Set());
    setBonking(new Set());
    setPopups([]);
    setState("playing");
    startedAtRef.current = Date.now();
    timerRef.current = setInterval(() => setTime((t) => Math.max(0, t - 1)), 1000);
    timeouts.set(() => {
      cleanup();
      activeRef.current.clear();
      stateRef.current = "gameover";
      setState("gameover");
      setActive(new Set());
      setBonking(new Set());
      setPopups([]);
      setHighScore(recordHighScore("whackamole-highscore", scoreRef.current));
    }, DURATION * 1000);
    timeouts.set(spawnLoop, 600);
  }, [cleanup, spawnLoop, timeouts]);

  useEffect(() => cleanup, [cleanup]);

  const whack = (i: number, e: React.PointerEvent) => {
    if (stateRef.current !== "playing") { if (stateRef.current === "idle") start(); return; }
    if (!activeRef.current.has(i)) {
      comboRef.current = 0;
      setCombo(0);
      playMiss();
      vibrate(15);
      return;
    }
    activeRef.current.delete(i);
    setActive(new Set(activeRef.current.keys()));
    playBonk();
    vibrate(25);
    setBonking((p) => new Set(p).add(i));
    timeouts.set(() => setBonking((p) => { const n = new Set(p); n.delete(i); return n; }), 240);

    comboRef.current += 1;
    setCombo(comboRef.current);
    const points = 1 + Math.floor(comboRef.current / 3);
    scoreRef.current += points;
    setScore(scoreRef.current);

    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const parent = target.offsetParent?.getBoundingClientRect() ?? rect;
    const id = ++popupIdRef.current;
    setPopups((p) => [...p, { id, x: rect.left - parent.left + rect.width / 2, y: rect.top - parent.top, value: `+${points}` }]);
    timeouts.set(() => setPopups((p) => p.filter((pp) => pp.id !== id)), 700);
  };

  return (
    <div className="vh-fit flex flex-col" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      {/* Tent */}
      <div className="wam-tent h-12 sm:h-14 shrink-0" />

      <header className="px-3 pt-2 pb-1 flex items-center justify-between shrink-0">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to games" className="h-11 w-11 rounded-full bg-amber-950/40">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="flex items-center gap-3 text-amber-50">
          <Stat label="SCORE" value={score} />
          <Stat label="TIME" value={time} highlight={time <= 5 && state === "playing"} />
          <Stat label="BEST" value={highScore} dim />
        </div>
        <div className="w-11" />
      </header>

      {combo >= 3 && state === "playing" && (
        <div className="text-center text-amber-300 font-extrabold text-sm tracking-widest animate-pulse flex items-center justify-center gap-1">
          <Flame className="w-4 h-4" aria-hidden="true" />
          {combo}× COMBO
        </div>
      )}

      <main className="flex-1 relative wam-grass flex items-center justify-center p-3 min-h-0">
        <div
          className="grid grid-cols-3 gap-3 relative"
          style={{
            width: "min(92vw, calc(100svh - 280px))",
            aspectRatio: "1 / 1",
            maxWidth: 460,
          }}
        >
          {Array.from({ length: HOLES }).map((_, i) => {
            const up = active.has(i);
            const bonk = bonking.has(i);
            return (
              <div key={i} className="relative">
                <div className="wam-hole absolute inset-0 rounded-[50%_50%_45%_45%/55%_55%_40%_40%]" />
                <button
                  onPointerDown={(e) => whack(i, e)}
                  className="absolute inset-0 rounded-full overflow-hidden flex items-end justify-center"
                  style={{ touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
                  aria-label={up ? "mole" : "empty hole"}
                >
                  <div
                    className={
                      bonk ? "wam-bonk w-[78%] h-[82%]" :
                      up ? "wam-mole-up w-[78%] h-[82%]" :
                      "wam-mole-down w-[78%] h-[82%]"
                    }
                  >
                    <Mole bonk={bonk} />
                  </div>
                </button>
              </div>
            );
          })}
          {popups.map(p => (
            <div key={p.id} className="absolute wam-popup text-2xl" style={{ left: p.x, top: p.y, transform: "translate(-50%, 0)" }}>
              {p.value}
            </div>
          ))}
        </div>
      </main>

      {state !== "playing" && (
        <div className="absolute inset-x-0 bottom-0 p-4 flex flex-col items-center gap-3" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 16px)" }}>
          {state === "gameover" && (
            <div className="bg-amber-950/90 backdrop-blur px-5 py-3 rounded-2xl text-amber-50 text-center shadow-2xl border border-amber-700">
              <div className="text-xs tracking-widest opacity-80">FINAL SCORE</div>
              <div className="text-4xl font-extrabold">{score}</div>
              {score === highScore && score > 0 && <div className="text-xs text-amber-300 mt-1">NEW BEST!</div>}
            </div>
          )}
          <Button onClick={start} size="lg" className="h-14 px-10 text-lg font-extrabold tracking-widest bg-amber-500 hover:bg-amber-400 text-amber-950 shadow-xl">
            {state === "idle" ? "START" : "PLAY AGAIN"}
          </Button>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, highlight, dim }: { label: string; value: number | string; highlight?: boolean; dim?: boolean }) {
  return (
    <div className={`text-center px-2 ${dim ? "opacity-60" : ""}`}>
      <div className="text-[9px] tracking-[0.15em] leading-none opacity-80">{label}</div>
      <div className={`text-xl font-extrabold leading-none tabular-nums ${highlight ? "text-red-400 animate-pulse" : ""}`} style={{ fontFamily: "Fredoka, sans-serif" }}>
        {value}
      </div>
    </div>
  );
}

function Mole({ bonk }: { bonk: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible">
      {/* body */}
      <ellipse cx="50" cy="58" rx="36" ry="38" fill="#92400e" />
      <ellipse cx="50" cy="68" rx="28" ry="22" fill="#a16207" />
      {/* face */}
      <ellipse cx="50" cy="62" rx="20" ry="14" fill="#fde68a" />
      {/* eyes */}
      {bonk ? (
        <>
          <path d="M38 50 L46 56 M46 50 L38 56" stroke="#000" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M54 50 L62 56 M62 50 L54 56" stroke="#000" strokeWidth="2.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="42" cy="52" r="3.5" fill="#000" />
          <circle cx="58" cy="52" r="3.5" fill="#000" />
          <circle cx="43" cy="51" r="1" fill="#fff" />
          <circle cx="59" cy="51" r="1" fill="#fff" />
        </>
      )}
      {/* nose */}
      <ellipse cx="50" cy="60" rx="3.5" ry="2.5" fill="#1f2937" />
      {/* teeth */}
      <rect x="46" y="64" width="3" height="5" fill="#fff" />
      <rect x="51" y="64" width="3" height="5" fill="#fff" />
      {/* whiskers */}
      <g stroke="#1f2937" strokeWidth="0.8" strokeLinecap="round" opacity="0.7">
        <line x1="30" y1="58" x2="42" y2="60" />
        <line x1="30" y1="62" x2="42" y2="62" />
        <line x1="70" y1="58" x2="58" y2="60" />
        <line x1="70" y1="62" x2="58" y2="62" />
      </g>
      {bonk && (
        <g>
          <path d="M20 30 L26 36 M14 38 L22 38 M22 22 L26 30" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
          <text x="50" y="22" textAnchor="middle" fontSize="14" fontWeight="900" fill="#fbbf24" stroke="#7c2d12" strokeWidth="0.8">BONK!</text>
        </g>
      )}
    </svg>
  );
}
