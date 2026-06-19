import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Home, RotateCcw, Trophy, Play, Pause, Gauge } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

/**
 * Snake — Nokia LCD edition.
 * - Canvas renderer with sub-cell interpolation for buttery motion
 * - Pixel-perfect LCD background (dead pixels + ghost cells)
 * - Input queue prevents 180° reversal bugs on rapid keypress
 * - Pause on Space / tap, auto-pause on tab blur
 * - On-screen D-pad for mobile; swipe also works
 * - Score = segmented LCD digits
 */

const GRID = 20;
const INITIAL_TICK_MS = 170;
const MIN_TICK_MS = 65;
const SPEED_STEP_MS = 4;

type Pos = { r: number; c: number };
type Dir = "up" | "down" | "left" | "right";

const DIRS: Record<Dir, Pos> = {
  up: { r: -1, c: 0 },
  down: { r: 1, c: 0 },
  left: { r: 0, c: -1 },
  right: { r: 0, c: 1 },
};
const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

function randomFood(snake: Pos[]): Pos {
  let pos: Pos;
  do {
    pos = { r: Math.floor(Math.random() * GRID), c: Math.floor(Math.random() * GRID) };
  } while (snake.some((s) => s.r === pos.r && s.c === pos.c));
  return pos;
}

interface SnakeProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

export function Snake({ onBack }: SnakeProps) {
  const [highScore, setHighScore] = useState(() => {
    const saved = localStorage.getItem("snake-highscore");
    return saved ? parseInt(saved) : 0;
  });
  const [score, setScore] = useState(0);
  const [gameState, setGameState] = useState<"idle" | "playing" | "paused" | "over">("idle");
  const [, forceRender] = useState(0);

  const { playMove, playLose } = useGameEffects();
  useAmbientMusic(gameState === "playing", "upbeat");

  // Mutable game state (kept out of React to avoid re-render per tick)
  const snakeRef = useRef<Pos[]>([]);
  const foodRef = useRef<Pos>({ r: 0, c: 0 });
  const dirRef = useRef<Dir>("right");
  const queueRef = useRef<Dir[]>([]);
  const speedRef = useRef(INITIAL_TICK_MS);
  const scoreRef = useRef(0);
  const stateRef = useRef<"idle" | "playing" | "paused" | "over">("idle");
  const lastTickRef = useRef<number>(0);
  const prevSnakeRef = useRef<Pos[]>([]); // for interpolation
  const particlesRef = useRef<{ x: number; y: number; vx: number; vy: number; life: number }[]>([]);
  const shakeRef = useRef(0);
  const flashRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  stateRef.current = gameState;
  scoreRef.current = score;

  const reset = useCallback(() => {
    const s: Pos[] = [
      { r: 10, c: 10 },
      { r: 10, c: 9 },
      { r: 10, c: 8 },
    ];
    snakeRef.current = s;
    prevSnakeRef.current = s.map((p) => ({ ...p }));
    foodRef.current = randomFood(s);
    dirRef.current = "right";
    queueRef.current = [];
    speedRef.current = INITIAL_TICK_MS;
    particlesRef.current = [];
    shakeRef.current = 0;
    flashRef.current = 0;
    setScore(0);
    scoreRef.current = 0;
  }, []);

  const startGame = useCallback(() => {
    reset();
    lastTickRef.current = performance.now();
    setGameState("playing");
  }, [reset]);

  const togglePause = useCallback(() => {
    setGameState((s) => {
      if (s === "playing") return "paused";
      if (s === "paused") {
        lastTickRef.current = performance.now();
        return "playing";
      }
      return s;
    });
  }, []);

  const queueDir = useCallback((next: Dir) => {
    const last = queueRef.current.length > 0 ? queueRef.current[queueRef.current.length - 1] : dirRef.current;
    if (next === last || next === OPPOSITE[last]) return;
    if (queueRef.current.length < 2) queueRef.current.push(next);
  }, []);

  // Tick (game logic)
  const tick = useCallback(() => {
    if (queueRef.current.length > 0) {
      const next = queueRef.current.shift()!;
      if (next !== OPPOSITE[dirRef.current]) dirRef.current = next;
    }
    const dir = DIRS[dirRef.current];
    const snake = snakeRef.current;
    prevSnakeRef.current = snake.map((p) => ({ ...p }));
    const head = { r: snake[0].r + dir.r, c: snake[0].c + dir.c };

    // Wall
    if (head.r < 0 || head.r >= GRID || head.c < 0 || head.c >= GRID) return die();
    // Self
    for (let i = 0; i < snake.length - 1; i++) {
      if (snake[i].r === head.r && snake[i].c === head.c) return die();
    }

    const ate = head.r === foodRef.current.r && head.c === foodRef.current.c;
    const newSnake: Pos[] = [head, ...(ate ? snake : snake.slice(0, -1))];
    snakeRef.current = newSnake;

    if (ate) {
      const newScore = scoreRef.current + 1;
      scoreRef.current = newScore;
      setScore(newScore);
      speedRef.current = Math.max(MIN_TICK_MS, INITIAL_TICK_MS - newScore * SPEED_STEP_MS);
      foodRef.current = randomFood(newSnake);
      flashRef.current = 1;
      // particles
      const c = canvasRef.current;
      if (c) {
        const cell = c.width / GRID;
        const cx = (head.c + 0.5) * cell;
        const cy = (head.r + 0.5) * cell;
        for (let i = 0; i < 10; i++) {
          const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.5;
          const sp = 1 + Math.random() * 2;
          particlesRef.current.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1 });
        }
      }
      playMove();
    }
  }, [playMove]);

  const die = useCallback(() => {
    shakeRef.current = 1;
    playLose();
    if (scoreRef.current > highScore) {
      setHighScore(scoreRef.current);
      localStorage.setItem("snake-highscore", String(scoreRef.current));
    }
    setGameState("over");
  }, [highScore, playLose]);

  // Render loop (rAF, decoupled from tick)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.width * dpr); // square
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now: number) => {
      const w = canvas.clientWidth;
      const cell = w / GRID;

      // tick scheduler
      if (stateRef.current === "playing") {
        while (now - lastTickRef.current >= speedRef.current) {
          lastTickRef.current += speedRef.current;
          tick();
          if (stateRef.current !== "playing") break;
        }
      } else {
        lastTickRef.current = now;
      }

      const t =
        stateRef.current === "playing"
          ? Math.min(1, (now - lastTickRef.current) / speedRef.current)
          : 1;

      // Shake
      const shake = shakeRef.current;
      const ox = shake ? (Math.random() - 0.5) * 6 * shake : 0;
      const oy = shake ? (Math.random() - 0.5) * 6 * shake : 0;
      shakeRef.current = Math.max(0, shake - 0.04);
      flashRef.current = Math.max(0, flashRef.current - 0.08);

      ctx.save();
      ctx.translate(ox, oy);

      // LCD background
      ctx.fillStyle = "#9bbe5b";
      ctx.fillRect(-10, -10, w + 20, w + 20);

      // dead pixel grid (subtle)
      ctx.fillStyle = "rgba(26,46,5,0.08)";
      for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
          ctx.fillRect(c * cell + cell * 0.15, r * cell + cell * 0.15, cell * 0.7, cell * 0.7);
        }
      }

      // flash on eat
      if (flashRef.current > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flashRef.current * 0.18})`;
        ctx.fillRect(0, 0, w, w);
      }

      // food (pulsating square — classic Nokia pixel)
      const food = foodRef.current;
      const pulse = 0.85 + Math.sin(now / 180) * 0.1;
      const fSize = cell * 0.78 * pulse;
      const fx = food.c * cell + (cell - fSize) / 2;
      const fy = food.r * cell + (cell - fSize) / 2;
      ctx.fillStyle = "#1a2e05";
      ctx.fillRect(fx, fy, fSize, fSize);
      // inner highlight (Nokia 3-pixel food)
      ctx.fillStyle = "#365314";
      const inner = fSize * 0.3;
      ctx.fillRect(fx + inner, fy + inner, fSize - inner * 2, fSize - inner * 2);

      // snake (interpolated)
      const snake = snakeRef.current;
      const prev = prevSnakeRef.current;
      ctx.fillStyle = "#1a2e05";
      for (let i = 0; i < snake.length; i++) {
        const cur = snake[i];
        const p = prev[i] ?? cur;
        // Wrap-safe lerp (no wrap here since walls kill — straight lerp)
        const ix = (p.c + (cur.c - p.c) * t) * cell;
        const iy = (p.r + (cur.r - p.r) * t) * cell;
        const pad = i === 0 ? cell * 0.05 : cell * 0.12;
        ctx.fillRect(ix + pad, iy + pad, cell - pad * 2, cell - pad * 2);
      }

      // head eyes
      if (snake.length > 0) {
        const cur = snake[0];
        const p = prev[0] ?? cur;
        const ix = (p.c + (cur.c - p.c) * t) * cell;
        const iy = (p.r + (cur.r - p.r) * t) * cell;
        const d = DIRS[dirRef.current];
        ctx.fillStyle = "#9bbe5b";
        const ePad = cell * 0.22;
        const eSize = Math.max(2, cell * 0.14);
        // perpendicular offsets
        const px = d.r !== 0 ? 1 : 0;
        const py = d.c !== 0 ? 1 : 0;
        const cx = ix + cell / 2 + d.c * cell * 0.18;
        const cy = iy + cell / 2 + d.r * cell * 0.18;
        ctx.fillRect(cx - eSize - px * ePad + (px ? -eSize / 2 : 0), cy - eSize - py * ePad + (py ? -eSize / 2 : 0), eSize, eSize);
        ctx.fillRect(cx - eSize + px * ePad + (px ? -eSize / 2 : 0), cy - eSize + py * ePad + (py ? -eSize / 2 : 0), eSize, eSize);
      }

      // particles
      const parts = particlesRef.current;
      ctx.fillStyle = "#1a2e05";
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.04;
        if (p.life <= 0) {
          parts.splice(i, 1);
          continue;
        }
        const s = cell * 0.18 * p.life;
        ctx.globalAlpha = p.life;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;

      // LCD scanlines overlay
      ctx.fillStyle = "rgba(0,0,0,0.04)";
      for (let y = 0; y < w; y += 3) ctx.fillRect(0, y, w, 1);

      ctx.restore();

      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => {
      ro.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [tick]);

  // Init on mount
  useEffect(() => {
    reset();
    forceRender((n) => n + 1);
  }, [reset]);

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "arrowup" || k === "w") {
        e.preventDefault();
        queueDir("up");
      } else if (k === "arrowdown" || k === "s") {
        e.preventDefault();
        queueDir("down");
      } else if (k === "arrowleft" || k === "a") {
        e.preventDefault();
        queueDir("left");
      } else if (k === "arrowright" || k === "d") {
        e.preventDefault();
        queueDir("right");
      } else if (k === " " || k === "enter") {
        e.preventDefault();
        if (stateRef.current === "idle" || stateRef.current === "over") startGame();
        else togglePause();
      } else if (k === "p") {
        togglePause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [queueDir, startGame, togglePause]);

  // Auto-pause on blur
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && stateRef.current === "playing") setGameState("paused");
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Touch swipe
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? "right" : "left");
    else queueDir(dy > 0 ? "down" : "up");
  };

  const level = Math.floor(score / 5) + 1;
  const speedPct = Math.round(
    ((INITIAL_TICK_MS - speedRef.current) / (INITIAL_TICK_MS - MIN_TICK_MS)) * 100
  );

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-md mx-auto space-y-3 animate-fade-in">
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={onBack} aria-label="Home">
            <Home className="w-5 h-5" />
          </Button>
          <div
            className="px-3 py-1 rounded-md border border-primary/30 tracking-widest text-xs"
            style={{ fontFamily: "'Press Start 2P', monospace" }}
          >
            SNAKE
          </div>
          <Button variant="ghost" size="icon" onClick={startGame} aria-label="Restart">
            <RotateCcw className="w-5 h-5" />
          </Button>
        </div>

        {/* LCD frame */}
        <div
          className="rounded-[22px] p-3 sm:p-4 shadow-2xl"
          style={{
            background: "linear-gradient(160deg,#3a4a26 0%,#2a3618 100%)",
            boxShadow:
              "0 14px 40px -10px rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,255,255,0.07), inset 0 -2px 0 rgba(0,0,0,0.4)",
          }}
        >
          {/* LCD scoreboard */}
          <div
            className="flex items-center justify-between rounded-md px-3 py-2 mb-3"
            style={{
              background: "#9bbe5b",
              color: "#1a2e05",
              fontFamily: "'VT323', monospace",
              boxShadow: "inset 0 2px 6px rgba(0,0,0,0.25)",
            }}
          >
            <LCDStat label="SCORE" value={score} width={4} />
            <LCDStat label="LVL" value={level} width={2} />
            <LCDStat label="HI" value={highScore} width={4} icon={<Trophy className="w-3 h-3" />} />
          </div>

          {/* Canvas board */}
          <div
            className="relative rounded-md overflow-hidden"
            style={{
              background: "#8aae4a",
              boxShadow:
                "inset 0 0 0 2px #1a2e05, inset 0 0 24px rgba(0,0,0,0.18)",
            }}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            onClick={() => {
              if (gameState === "playing" || gameState === "paused") togglePause();
            }}
          >
            <canvas
              ref={canvasRef}
              className="block w-full aspect-square select-none"
              style={{ imageRendering: "pixelated", touchAction: "none" }}
            />

            {/* Overlays */}
            {gameState !== "playing" && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#1a2e05]/45 backdrop-blur-[1px]">
                <div
                  className="text-center px-6 py-5 rounded-md"
                  style={{
                    background: "#9bbe5b",
                    color: "#1a2e05",
                    fontFamily: "'Press Start 2P', monospace",
                    boxShadow: "0 6px 0 #1a2e05",
                  }}
                >
                  <p className="text-xs sm:text-sm mb-3">
                    {gameState === "over"
                      ? `GAME OVER`
                      : gameState === "paused"
                      ? "PAUSED"
                      : "READY?"}
                  </p>
                  {gameState === "over" && (
                    <p className="text-[10px] mb-3 opacity-80">
                      {score === highScore && score > 0 ? "NEW BEST!" : `SCORE ${score}`}
                    </p>
                  )}
                  <Button
                    onClick={gameState === "paused" ? togglePause : startGame}
                    size="sm"
                    className="gap-2 bg-[#1a2e05] text-[#9bbe5b] hover:bg-[#0e1a02] border-0"
                    style={{ fontFamily: "'Press Start 2P', monospace", fontSize: 10 }}
                  >
                    <Play className="w-3 h-3" />
                    {gameState === "over" ? "REPLAY" : gameState === "paused" ? "RESUME" : "START"}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Speed bar */}
          <div className="flex items-center gap-2 mt-3 text-[#c8e69b]">
            <Gauge className="w-3.5 h-3.5 opacity-80" />
            <div className="flex-1 h-1.5 rounded-full bg-[#1a2e05]/50 overflow-hidden">
              <div
                className="h-full bg-[#9bbe5b] transition-[width] duration-300"
                style={{ width: `${Math.max(6, speedPct)}%` }}
              />
            </div>
            <span
              className="text-[10px] tracking-widest"
              style={{ fontFamily: "'Press Start 2P', monospace" }}
            >
              SPD
            </span>
          </div>
        </div>

        {/* D-pad (mobile-first, also works on desktop) */}
        <div className="grid grid-cols-3 gap-2 max-w-[220px] mx-auto select-none sm:hidden">
          <div />
          <DpadBtn label="▲" onPress={() => queueDir("up")} />
          <div />
          <DpadBtn label="◀" onPress={() => queueDir("left")} />
          <DpadBtn
            label={gameState === "playing" ? "❚❚" : "▶"}
            onPress={() => {
              if (gameState === "idle" || gameState === "over") startGame();
              else togglePause();
            }}
            center
          />
          <DpadBtn label="▶" onPress={() => queueDir("right")} />
          <div />
          <DpadBtn label="▼" onPress={() => queueDir("down")} />
          <div />
        </div>

        <p className="hidden sm:block text-center text-xs text-muted-foreground">
          Arrow keys / WASD · Space to pause
        </p>
      </div>
    </div>
  );
}

/* ---------- helpers ---------- */

function LCDStat({
  label,
  value,
  width,
  icon,
}: {
  label: string;
  value: number;
  width: number;
  icon?: React.ReactNode;
}) {
  const padded = String(value).padStart(width, "0");
  return (
    <div className="flex flex-col items-center leading-none">
      <span
        className="text-[9px] tracking-[0.2em] opacity-70 flex items-center gap-1"
        style={{ fontFamily: "'Press Start 2P', monospace" }}
      >
        {icon}
        {label}
      </span>
      <span className="text-2xl sm:text-3xl mt-1 relative">
        {/* ghost digits */}
        <span className="absolute inset-0 opacity-15">{"8".repeat(width)}</span>
        <span className="relative">{padded}</span>
      </span>
    </div>
  );
}

function DpadBtn({
  label,
  onPress,
  center,
}: {
  label: string;
  onPress: () => void;
  center?: boolean;
}) {
  const handler = (e: React.SyntheticEvent) => {
    e.preventDefault();
    onPress();
  };
  return (
    <button
      onTouchStart={handler}
      onMouseDown={handler}
      className="aspect-square rounded-xl text-lg font-bold active:scale-95 transition-transform"
      style={{
        background: center
          ? "linear-gradient(160deg,#1a2e05,#0e1a02)"
          : "linear-gradient(160deg,#3a4a26,#2a3618)",
        color: "#9bbe5b",
        boxShadow:
          "0 4px 0 rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)",
        fontFamily: "'Press Start 2P', monospace",
        fontSize: 12,
        touchAction: "manipulation",
      }}
      aria-label={label}
    >
      {label}
    </button>
  );
}
