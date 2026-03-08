import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Home, RotateCcw, Trophy, Play } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

const GRID = 16;
const INITIAL_SPEED = 180;
const SPEED_INCREASE = 3;
const MIN_SPEED = 60;

type Pos = { r: number; c: number };
type Dir = "up" | "down" | "left" | "right";

function randomFood(snake: Pos[]): Pos {
  let pos: Pos;
  do {
    pos = { r: Math.floor(Math.random() * GRID), c: Math.floor(Math.random() * GRID) };
  } while (snake.some(s => s.r === pos.r && s.c === pos.c));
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
  const initialSnake: Pos[] = [{ r: 8, c: 8 }, { r: 8, c: 7 }, { r: 8, c: 6 }];
  const [snake, setSnake] = useState<Pos[]>(initialSnake);
  const [food, setFood] = useState<Pos>(() => randomFood(initialSnake));
  const [direction, setDirection] = useState<Dir>("right");
  const [gameState, setGameState] = useState<"idle" | "playing" | "over">("idle");
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    const saved = localStorage.getItem("snake-highscore");
    return saved ? parseInt(saved) : 0;
  });

  const dirRef = useRef(direction);
  const snakeRef = useRef(snake);
  const foodRef = useRef(food);
  const gameStateRef = useRef(gameState);
  const scoreRef = useRef(score);
  const speedRef = useRef(INITIAL_SPEED);

  dirRef.current = direction;
  snakeRef.current = snake;
  foodRef.current = food;
  gameStateRef.current = gameState;
  scoreRef.current = score;

  const { playMove, playWin, playLose } = useGameEffects();
  useAmbientMusic(true, "upbeat");

  const tickRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const gameLoop = useCallback(() => {
    if (gameStateRef.current !== "playing") return;

    const s = [...snakeRef.current];
    const head = { ...s[0] };
    const dir = dirRef.current;

    if (dir === "up") head.r--;
    else if (dir === "down") head.r++;
    else if (dir === "left") head.c--;
    else head.c++;

    // Wall collision
    if (head.r < 0 || head.r >= GRID || head.c < 0 || head.c >= GRID) {
      setGameState("over");
      playLose();
      if (scoreRef.current > highScore) {
        setHighScore(scoreRef.current);
        localStorage.setItem("snake-highscore", String(scoreRef.current));
      }
      return;
    }

    // Self collision
    if (s.some(seg => seg.r === head.r && seg.c === head.c)) {
      setGameState("over");
      playLose();
      if (scoreRef.current > highScore) {
        setHighScore(scoreRef.current);
        localStorage.setItem("snake-highscore", String(scoreRef.current));
      }
      return;
    }

    s.unshift(head);

    // Eat food
    if (head.r === foodRef.current.r && head.c === foodRef.current.c) {
      const newScore = scoreRef.current + 1;
      setScore(newScore);
      scoreRef.current = newScore;
      setFood(randomFood(s));
      speedRef.current = Math.max(MIN_SPEED, INITIAL_SPEED - newScore * SPEED_INCREASE);
      playMove();
    } else {
      s.pop();
    }

    setSnake(s);
    snakeRef.current = s;

    tickRef.current = setTimeout(gameLoop, speedRef.current);
  }, [playMove, playLose, highScore]);

  const startGame = () => {
    const s = [{ r: 8, c: 8 }, { r: 8, c: 7 }, { r: 8, c: 6 }];
    setSnake(s);
    snakeRef.current = s;
    setFood(randomFood(s));
    setDirection("right");
    dirRef.current = "right";
    setScore(0);
    scoreRef.current = 0;
    speedRef.current = INITIAL_SPEED;
    setGameState("playing");
    gameStateRef.current = "playing";
    tickRef.current = setTimeout(gameLoop, INITIAL_SPEED);
  };

  useEffect(() => {
    return () => { if (tickRef.current) clearTimeout(tickRef.current); };
  }, []);

  // Keyboard controls
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const d = dirRef.current;
      if ((e.key === "ArrowUp" || e.key === "w") && d !== "down") setDirection("up");
      else if ((e.key === "ArrowDown" || e.key === "s") && d !== "up") setDirection("down");
      else if ((e.key === "ArrowLeft" || e.key === "a") && d !== "right") setDirection("left");
      else if ((e.key === "ArrowRight" || e.key === "d") && d !== "left") setDirection("right");

      if (e.key === " " && gameStateRef.current !== "playing") startGame();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Swipe controls
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    const d = dirRef.current;

    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 20 && d !== "left") setDirection("right");
      else if (dx < -20 && d !== "right") setDirection("left");
    } else {
      if (dy > 20 && d !== "up") setDirection("down");
      else if (dy < -20 && d !== "down") setDirection("up");
    }
    touchStartRef.current = null;
  };

  const snakeSet = new Set(snake.map(s => `${s.r},${s.c}`));
  const headKey = `${snake[0].r},${snake[0].c}`;

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 animate-fade-in-up">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={onBack}>
            <Home className="w-5 h-5" />
          </Button>
          <h2 className="font-display text-xl font-bold text-glow">Snake</h2>
          <Button variant="ghost" size="icon" onClick={startGame}>
            <RotateCcw className="w-5 h-5" />
          </Button>
        </div>

        {/* Score */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">Score:</span>
            <span className="font-bold text-foreground">{score}</span>
          </div>
          <div className="flex items-center gap-1.5 text-sm">
            <Trophy className="w-3.5 h-3.5 text-accent" />
            <span className="text-muted-foreground">Best:</span>
            <span className="font-bold text-accent">{highScore}</span>
          </div>
        </div>

        {/* Board */}
        <div
          className="aspect-square w-full rounded-xl overflow-hidden border border-border box-glow bg-card"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="grid w-full h-full" style={{ gridTemplateColumns: `repeat(${GRID}, 1fr)` }}>
            {Array.from({ length: GRID * GRID }, (_, i) => {
              const r = Math.floor(i / GRID);
              const c = i % GRID;
              const key = `${r},${c}`;
              const isSnake = snakeSet.has(key);
              const isHead = key === headKey;
              const isFood = r === food.r && c === food.c;

              return (
                <div
                  key={key}
                  className={cn(
                    "aspect-square transition-colors",
                    isHead ? "bg-primary rounded-sm" :
                    isSnake ? "bg-primary/70 rounded-[1px]" :
                    isFood ? "bg-accent rounded-full scale-75" :
                    ""
                  )}
                />
              );
            })}
          </div>
        </div>

        {/* Start / Game Over overlay */}
        {gameState !== "playing" && (
          <div className="text-center space-y-3 animate-fade-in-up">
            <p className="text-lg font-display font-bold text-glow">
              {gameState === "over" ? `Game Over — ${score} pts` : "Snake"}
            </p>
            <Button onClick={startGame} className="w-full gap-2">
              <Play className="w-4 h-4" />
              {gameState === "over" ? "Play Again" : "Start Game"}
            </Button>
            <p className="text-xs text-muted-foreground">Arrow keys or swipe to move</p>
          </div>
        )}
      </div>
    </div>
  );
}
