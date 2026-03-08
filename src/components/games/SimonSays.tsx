import { useState, useCallback, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Home, RotateCcw } from "lucide-react";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

interface SimonSaysProps {
  onBack: () => void;
}

const COLORS = [
  { name: "green", bg: "bg-emerald-500", active: "bg-emerald-300", freq: 392 },
  { name: "red", bg: "bg-red-500", active: "bg-red-300", freq: 330 },
  { name: "yellow", bg: "bg-yellow-500", active: "bg-yellow-300", freq: 262 },
  { name: "blue", bg: "bg-blue-500", active: "bg-blue-300", freq: 220 },
];

type GameState = "idle" | "showing" | "input" | "gameover";

export function SimonSays({ onBack }: SimonSaysProps) {
  useAmbientMusic(true, "chill");

  const [sequence, setSequence] = useState<number[]>([]);
  const [playerIndex, setPlayerIndex] = useState(0);
  const [activeButton, setActiveButton] = useState<number | null>(null);
  const [gameState, setGameState] = useState<GameState>("idle");
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    return parseInt(localStorage.getItem("simon-highscore") || "0", 10);
  });

  const audioCtxRef = useRef<AudioContext | null>(null);

  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    return audioCtxRef.current;
  }, []);

  const playTone = useCallback((freq: number, duration = 300) => {
    try {
      const ctx = getAudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration / 1000);
    } catch {}
  }, [getAudioCtx]);

  const flashButton = useCallback((index: number, duration = 400): Promise<void> => {
    return new Promise((resolve) => {
      setActiveButton(index);
      playTone(COLORS[index].freq, duration);
      setTimeout(() => {
        setActiveButton(null);
        setTimeout(resolve, 150);
      }, duration);
    });
  }, [playTone]);

  const showSequence = useCallback(async (seq: number[]) => {
    setGameState("showing");
    await new Promise((r) => setTimeout(r, 500));
    for (const idx of seq) {
      await flashButton(idx);
    }
    setGameState("input");
    setPlayerIndex(0);
  }, [flashButton]);

  const startGame = useCallback(() => {
    const first = Math.floor(Math.random() * 4);
    const newSeq = [first];
    setSequence(newSeq);
    setScore(0);
    setPlayerIndex(0);
    showSequence(newSeq);
  }, [showSequence]);

  const nextRound = useCallback((currentSeq: number[]) => {
    const next = [...currentSeq, Math.floor(Math.random() * 4)];
    setSequence(next);
    const newScore = next.length - 1;
    setScore(newScore);
    if (newScore > highScore) {
      setHighScore(newScore);
      localStorage.setItem("simon-highscore", String(newScore));
    }
    showSequence(next);
  }, [showSequence, highScore]);

  const handlePress = useCallback((index: number) => {
    if (gameState !== "input") return;

    flashButton(index, 250);

    if (index !== sequence[playerIndex]) {
      setGameState("gameover");
      playTone(110, 600);
      return;
    }

    const nextIndex = playerIndex + 1;
    if (nextIndex >= sequence.length) {
      setPlayerIndex(0);
      setTimeout(() => nextRound(sequence), 600);
    } else {
      setPlayerIndex(nextIndex);
    }
  }, [gameState, sequence, playerIndex, flashButton, nextRound, playTone]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        try { audioCtxRef.current.close(); } catch {}
      }
    };
  }, []);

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
        <div className="text-center min-w-[48px]">
          <p className="text-xs text-muted-foreground">Best</p>
          <p className="font-display font-bold text-lg text-primary">{highScore}</p>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-4 gap-6">
        {gameState === "idle" && (
          <div className="text-center space-y-4 animate-fade-in-up">
            <h2 className="font-display text-3xl font-bold text-glow">Simon Says</h2>
            <p className="text-muted-foreground">Watch the sequence, then repeat it</p>
            <Button onClick={startGame} size="lg">Start</Button>
          </div>
        )}

        {gameState === "gameover" && (
          <div className="text-center space-y-4 animate-fade-in-up">
            <h2 className="font-display text-2xl font-bold">Game Over!</h2>
            <p className="text-muted-foreground">You scored <span className="text-primary font-bold">{score}</span></p>
            <Button onClick={startGame} size="lg">
              <RotateCcw className="w-4 h-4 mr-2" /> Play Again
            </Button>
          </div>
        )}

        {(gameState === "showing" || gameState === "input") && (
          <p className="text-sm text-muted-foreground animate-pulse">
            {gameState === "showing" ? "Watch carefully..." : "Your turn!"}
          </p>
        )}

        {/* Simon board */}
        {gameState !== "idle" && (
          <div className="grid grid-cols-2 gap-3 w-64 h-64">
            {COLORS.map((color, i) => (
              <button
                key={color.name}
                disabled={gameState !== "input"}
                onClick={() => handlePress(i)}
                className={`
                  rounded-2xl transition-all duration-150 border-2 border-transparent
                  ${activeButton === i ? color.active + " scale-95 border-white/50 shadow-lg" : color.bg + " opacity-60"}
                  ${gameState === "input" ? "cursor-pointer hover:opacity-80 active:scale-95" : "cursor-default"}
                `}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
