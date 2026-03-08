import { useState, useCallback, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Home, RotateCcw } from "lucide-react";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

interface WhackAMoleProps {
  onBack: () => void;
}

const GRID_SIZE = 9; // 3x3
const GAME_DURATION = 30_000;

type GameState = "idle" | "playing" | "gameover";

export function WhackAMole({ onBack }: WhackAMoleProps) {
  useAmbientMusic(true, "upbeat");

  const [gameState, setGameState] = useState<GameState>("idle");
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [activeMoles, setActiveMoles] = useState<Set<number>>(new Set());
  const [whacked, setWhacked] = useState<number | null>(null);
  const [highScore, setHighScore] = useState(() =>
    parseInt(localStorage.getItem("whackamole-highscore") || "0", 10)
  );

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const moleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameEndRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scoreRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const cleanup = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (moleTimerRef.current) clearTimeout(moleTimerRef.current);
    if (gameEndRef.current) clearTimeout(gameEndRef.current);
  }, []);

  const playHit = useCallback(() => {
    try {
      const ctx = audioCtxRef.current || (audioCtxRef.current = new AudioContext());
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = 600;
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    } catch {}
  }, []);

  const spawnMole = useCallback(() => {
    const elapsed = GAME_DURATION - (timeLeft * 1000);
    const speed = Math.max(500, 1200 - elapsed * 0.02);
    const showTime = Math.max(400, 1000 - elapsed * 0.015);

    const hole = Math.floor(Math.random() * GRID_SIZE);
    setActiveMoles((prev) => new Set(prev).add(hole));

    setTimeout(() => {
      setActiveMoles((prev) => {
        const next = new Set(prev);
        next.delete(hole);
        return next;
      });
    }, showTime);

    moleTimerRef.current = setTimeout(() => spawnMole(), speed);
  }, [timeLeft]);

  const startGame = useCallback(() => {
    cleanup();
    setScore(0);
    scoreRef.current = 0;
    setTimeLeft(30);
    setActiveMoles(new Set());
    setGameState("playing");

    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) return 0;
        return t - 1;
      });
    }, 1000);

    gameEndRef.current = setTimeout(() => {
      cleanup();
      setGameState("gameover");
      setActiveMoles(new Set());
      const final = scoreRef.current;
      const stored = parseInt(localStorage.getItem("whackamole-highscore") || "0", 10);
      if (final > stored) {
        localStorage.setItem("whackamole-highscore", String(final));
        setHighScore(final);
      }
    }, GAME_DURATION);

    // Start spawning
    const doSpawn = () => {
      const hole = Math.floor(Math.random() * GRID_SIZE);
      setActiveMoles((prev) => new Set(prev).add(hole));
      setTimeout(() => {
        setActiveMoles((prev) => {
          const next = new Set(prev);
          next.delete(hole);
          return next;
        });
      }, 900);
      moleTimerRef.current = setTimeout(doSpawn, Math.max(500, 1200 - scoreRef.current * 30));
    };
    setTimeout(doSpawn, 500);
  }, [cleanup]);

  const handleWhack = useCallback((index: number) => {
    if (gameState !== "playing") return;
    if (!activeMoles.has(index)) return;

    playHit();
    setWhacked(index);
    setTimeout(() => setWhacked(null), 150);

    setActiveMoles((prev) => {
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
    scoreRef.current += 1;
    setScore((s) => s + 1);
  }, [gameState, activeMoles, playHit]);

  useEffect(() => {
    return () => {
      cleanup();
      if (audioCtxRef.current) try { audioCtxRef.current.close(); } catch {}
    };
  }, [cleanup]);

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
        <div className="text-center">
          <p className="text-xs text-muted-foreground">Score</p>
          <p className="font-display font-bold text-lg">{score}</p>
        </div>
        <div className="flex gap-4">
          {gameState === "playing" && (
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Time</p>
              <p className={`font-display font-bold text-lg ${timeLeft <= 5 ? "text-destructive" : ""}`}>{timeLeft}</p>
            </div>
          )}
          <div className="text-center min-w-[40px]">
            <p className="text-xs text-muted-foreground">Best</p>
            <p className="font-display font-bold text-lg text-primary">{highScore}</p>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-4 gap-6">
        {gameState === "idle" && (
          <div className="text-center space-y-4 animate-fade-in-up">
            <h2 className="font-display text-3xl font-bold text-glow">Whack-a-Mole</h2>
            <p className="text-muted-foreground">Tap the moles before they hide!</p>
            <Button onClick={startGame} size="lg">Start</Button>
          </div>
        )}

        {gameState === "gameover" && (
          <div className="text-center space-y-4 animate-fade-in-up">
            <h2 className="font-display text-2xl font-bold">Time's Up!</h2>
            <p className="text-muted-foreground">You whacked <span className="text-primary font-bold">{score}</span> moles</p>
            <Button onClick={startGame} size="lg">
              <RotateCcw className="w-4 h-4 mr-2" /> Play Again
            </Button>
          </div>
        )}

        {/* Grid */}
        {gameState !== "idle" && (
          <div className="grid grid-cols-3 gap-3 w-72">
            {Array.from({ length: GRID_SIZE }).map((_, i) => {
              const hasMole = activeMoles.has(i);
              const wasWhacked = whacked === i;
              return (
                <button
                  key={i}
                  onClick={() => handleWhack(i)}
                  className={`
                    aspect-square rounded-2xl border-2 transition-all duration-100
                    flex items-center justify-center text-3xl
                    ${hasMole
                      ? "bg-amber-800 border-amber-600 scale-105 shadow-lg cursor-pointer"
                      : "bg-card border-border cursor-default"
                    }
                    ${wasWhacked ? "scale-90 bg-primary/30" : ""}
                  `}
                >
                  {hasMole && !wasWhacked && "🐹"}
                  {wasWhacked && "💥"}
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
