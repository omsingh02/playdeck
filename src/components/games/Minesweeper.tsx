import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowLeft, Flag } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

const ROWS = 9;
const COLS = 9;
const MINES = 10;

type CellState = { mine: boolean; revealed: boolean; flagged: boolean; adjacent: number };
type Board = CellState[][];
type GameState = "playing" | "won" | "lost";

function createEmpty(): Board {
  return Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => ({ mine: false, revealed: false, flagged: false, adjacent: 0 }))
  );
}

function placeMines(b: Board, sr: number, sc: number): Board {
  const out = b.map(r => r.map(c => ({ ...c })));
  let placed = 0;
  while (placed < MINES) {
    const r = Math.floor(Math.random() * ROWS);
    const c = Math.floor(Math.random() * COLS);
    if (!out[r][c].mine && !(Math.abs(r - sr) <= 1 && Math.abs(c - sc) <= 1)) {
      out[r][c].mine = true;
      placed++;
    }
  }
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (out[r][c].mine) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && out[nr][nc].mine) n++;
        }
      out[r][c].adjacent = n;
    }
  return out;
}

function flood(b: Board, r: number, c: number): Board {
  const out = b.map(row => row.map(cell => ({ ...cell })));
  const stack: [number, number][] = [[r, c]];
  while (stack.length) {
    const [cr, cc] = stack.pop()!;
    if (cr < 0 || cr >= ROWS || cc < 0 || cc >= COLS) continue;
    if (out[cr][cc].revealed || out[cr][cc].flagged) continue;
    out[cr][cc].revealed = true;
    if (out[cr][cc].adjacent === 0 && !out[cr][cc].mine) {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
        if (dr || dc) stack.push([cr + dr, cc + dc]);
    }
  }
  return out;
}

interface MinesweeperProps { onBack: () => void; }

export function Minesweeper({ onBack }: MinesweeperProps) {
  const [board, setBoard] = useState<Board>(createEmpty);
  const [state, setState] = useState<GameState>("playing");
  const [firstClick, setFirstClick] = useState(true);
  const [flagMode, setFlagMode] = useState(false);
  const [timer, setTimer] = useState(0);
  const [pressed, setPressed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const movedRef = useRef(false);
  const { playMove, playWin, playLose, playClick } = useGameEffects();
  useAmbientMusic(true, "tense");

  useEffect(() => {
    if (state === "playing" && !firstClick) {
      timerRef.current = setInterval(() => setTimer(t => Math.min(999, t + 1)), 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [state, firstClick]);

  const flagCount = useMemo(() => board.flat().filter(c => c.flagged).length, [board]);
  const minesLeft = MINES - flagCount;

  const reveal = useCallback((r: number, c: number) => {
    if (state !== "playing") return;
    let b = board;
    if (firstClick) { b = placeMines(b, r, c); setFirstClick(false); }
    const cell = b[r][c];
    if (cell.revealed || cell.flagged) return;
    if (cell.mine) {
      const lost = b.map((row, ri) => row.map((cl, ci) => cl.mine ? { ...cl, revealed: true } : { ...cl, hit: ri === r && ci === c })) as Board;
      setBoard(lost); setState("lost"); playLose(); return;
    }
    const nb = flood(b, r, c);
    setBoard(nb); playMove();
    if (nb.flat().filter(c => !c.revealed && !c.mine).length === 0) {
      setState("won"); playWin();
    }
  }, [board, state, firstClick, playMove, playLose, playWin]);

  const flag = useCallback((r: number, c: number) => {
    if (state !== "playing") return;
    const cell = board[r][c];
    if (cell.revealed) return;
    const nb = board.map(row => row.map(c => ({ ...c })));
    nb[r][c].flagged = !nb[r][c].flagged;
    setBoard(nb); playClick();
  }, [board, state, playClick]);

  const onPointerDown = (r: number, c: number) => (e: React.PointerEvent) => {
    movedRef.current = false;
    longPressRef.current = setTimeout(() => { flag(r, c); longPressRef.current = null; }, 350);
  };
  const onPointerMove = () => { movedRef.current = true; };
  const onPointerUp = (r: number, c: number) => () => {
    const wasLong = !longPressRef.current;
    if (longPressRef.current) { clearTimeout(longPressRef.current); longPressRef.current = null; }
    if (wasLong || movedRef.current) return;
    if (flagMode) flag(r, c);
    else reveal(r, c);
  };
  const onContext = (r: number, c: number) => (e: React.MouseEvent) => { e.preventDefault(); flag(r, c); };

  const reset = () => {
    setBoard(createEmpty()); setState("playing"); setFirstClick(true); setTimer(0); setFlagMode(false);
  };

  const face = state === "lost" ? "💀" : state === "won" ? "😎" : pressed ? "😮" : "🙂";

  return (
    <div className="vh-fit flex flex-col items-center justify-center p-3" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="absolute top-2 left-2">
        <Button variant="ghost" size="icon" onClick={onBack} className="h-11 w-11 rounded-full text-stone-800 hover:bg-stone-900/10">
          <ArrowLeft className="w-5 h-5" />
        </Button>
      </div>

      <div className="ms-shell p-2 sm:p-3 rounded-sm w-full" style={{ maxWidth: "min(95vw, 440px)" }}>
        {/* HUD */}
        <div className="ms-bezel-out p-2 mb-2 flex items-center justify-between">
          <div className="ms-led px-2 py-0.5 text-2xl font-bold tabular-nums tracking-widest min-w-[64px] text-center">
            {String(minesLeft).padStart(3, "0").replace("-", "−")}
          </div>
          <button
            className="ms-smiley w-12 h-12 flex items-center justify-center text-2xl"
            onClick={reset}
            aria-label="New game"
          >
            {face}
          </button>
          <div className="ms-led px-2 py-0.5 text-2xl font-bold tabular-nums tracking-widest min-w-[64px] text-center">
            {String(timer).padStart(3, "0")}
          </div>
        </div>

        {/* Board */}
        <div className="ms-bezel-out p-1">
          <div
            className="grid select-none"
            style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}
            onPointerDown={() => setPressed(true)}
            onPointerUp={() => setPressed(false)}
            onPointerLeave={() => setPressed(false)}
          >
            {board.map((row, r) => row.map((cell, c) => {
              const num = cell.adjacent;
              return (
                <button
                  key={`${r}-${c}`}
                  onPointerDown={onPointerDown(r, c)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp(r, c)}
                  onContextMenu={onContext(r, c)}
                  disabled={state !== "playing"}
                  className={cn(
                    "aspect-square flex items-center justify-center font-black",
                    "min-h-[34px] text-[18px] leading-none",
                    cell.revealed ? "ms-cell-revealed" : "ms-cell"
                  )}
                  style={{ touchAction: "manipulation" }}
                  aria-label={cell.revealed ? (cell.mine ? "mine" : `${num}`) : "hidden"}
                >
                  {cell.revealed ? (
                    cell.mine ? <span className="text-base">💣</span> :
                    num > 0 ? <span className={`ms-num-${num}`}>{num}</span> : null
                  ) : cell.flagged ? <Flag className="w-4 h-4 text-red-600 fill-red-600" /> : null}
                </button>
              );
            }))}
          </div>
        </div>

        {/* Mode toggle */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            onClick={() => setFlagMode(m => !m)}
            className={cn(
              "flex-1 h-11 rounded-sm font-bold text-sm transition-all",
              flagMode ? "bg-red-600 text-white ms-bezel-out" : "ms-cell text-stone-800"
            )}
            style={{ touchAction: "manipulation" }}
          >
            <Flag className="w-4 h-4 inline mr-1.5 -mt-0.5" />
            {flagMode ? "FLAG MODE" : "Tap = Reveal"}
          </button>
          <button
            onClick={reset}
            className="h-11 px-4 rounded-sm font-bold text-sm ms-cell text-stone-800"
            style={{ touchAction: "manipulation" }}
          >
            New
          </button>
        </div>

        <p className="mt-2 text-[10px] text-stone-700 text-center font-mono">
          {flagMode ? "Tap to plant flags · toggle off to dig" : "Long-press or right-click to flag"}
        </p>
      </div>

      {state !== "playing" && (
        <div className="mt-3 text-center animate-fade-in">
          <p className="text-stone-900 font-bold text-lg" style={{ fontFamily: "VT323, monospace" }}>
            {state === "won" ? `CLEARED IN ${timer}s` : "BOOM."}
          </p>
        </div>
      )}
    </div>
  );
}
