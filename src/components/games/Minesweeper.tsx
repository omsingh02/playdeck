import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ArrowLeft, Bomb, Flag, Meh, Skull, Smile, Trophy } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useTimeouts } from "@/hooks/useTimeouts";
import {
  COLS,
  createMinesweeperState,
  minesLeft as calcMinesLeft,
  revealCell,
  toggleFlag,
  type MinesweeperState,
} from "@/lib/engines/minesweeper";

interface MinesweeperProps { onBack: () => void; }

export function Minesweeper({ onBack }: MinesweeperProps) {
  const [game, setGame] = useState<MinesweeperState>(createMinesweeperState);
  const [flagMode, setFlagMode] = useState(false);
  const [timer, setTimer] = useState(0);
  const [pressed, setPressed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const movedRef = useRef(false);
  const timeouts = useTimeouts();
  const { playMove, playWin, playLose, playClick } = useGameEffects();
  useAmbientMusic(true, "tense");

  const { board, status: state, firstClick } = game;

  useEffect(() => {
    if (state === "playing" && !firstClick) {
      timerRef.current = setInterval(() => setTimer(t => Math.min(999, t + 1)), 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [state, firstClick]);

  const minesLeft = useMemo(() => calcMinesLeft(board), [board]);

  const reveal = useCallback((r: number, c: number) => {
    setGame((prev) => {
      const next = revealCell(prev, r, c);
      if (next === prev) return prev;
      if (next.status === "lost") playLose();
      else if (next.status === "won") { playMove(); playWin(); }
      else playMove();
      return next;
    });
  }, [playMove, playLose, playWin]);

  const flag = useCallback((r: number, c: number) => {
    setGame((prev) => {
      const next = toggleFlag(prev, r, c);
      if (next !== prev) playClick();
      return next;
    });
  }, [playClick]);

  const cancelLongPress = () => {
    if (longPressRef.current !== null) {
      timeouts.clear(longPressRef.current);
      longPressRef.current = null;
    }
  };

  const onPointerDown = (r: number, c: number) => () => {
    movedRef.current = false;
    cancelLongPress();
    longPressRef.current = timeouts.set(() => {
      longPressRef.current = null;
      flag(r, c);
    }, 350);
  };
  const onPointerMove = () => { movedRef.current = true; };
  const onPointerUp = (r: number, c: number) => () => {
    const wasLong = longPressRef.current === null;
    cancelLongPress();
    if (wasLong || movedRef.current) return;
    if (flagMode) flag(r, c);
    else reveal(r, c);
  };
  const onContext = (r: number, c: number) => (e: React.MouseEvent) => { e.preventDefault(); flag(r, c); };

  const reset = () => {
    cancelLongPress();
    setGame(createMinesweeperState());
    setTimer(0);
    setFlagMode(false);
  };

  const faceIcon =
    state === "lost" ? (
      <Skull className="w-6 h-6 text-stone-900" aria-hidden="true" />
    ) : state === "won" ? (
      <Trophy className="w-6 h-6 text-amber-700" aria-hidden="true" />
    ) : pressed ? (
      <Meh className="w-6 h-6 text-stone-900" aria-hidden="true" />
    ) : (
      <Smile className="w-6 h-6 text-stone-900" aria-hidden="true" />
    );

  return (
    <div className="vh-fit flex flex-col items-center justify-center p-3" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="absolute top-2 left-2">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to games" className="h-11 w-11 rounded-full text-stone-800 hover:bg-stone-900/10">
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
            {faceIcon}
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
                  onPointerCancel={cancelLongPress}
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
                    cell.mine ? <Bomb className="w-4 h-4 text-stone-900" aria-hidden="true" /> :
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
