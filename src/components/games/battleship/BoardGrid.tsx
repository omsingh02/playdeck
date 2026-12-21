import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Cell } from "./Cell";
import { COL_LABELS, ROW_LABELS, type CellState } from "./types";
import { cn } from "@/lib/utils";

interface BoardGridProps {
  grid: CellState[][];
  showShips: boolean;
  variant: "attack" | "defense";
  onCellClick?: (row: number, col: number) => void;
  onCellHover?: (row: number, col: number) => void;
  hoverPreview?: [number, number][];
  hoverInvalid?: boolean;
  lastShot?: [number, number] | null;
  label?: string;
  /** Show animated crosshair following pointer (battle mode on attack board). */
  crosshair?: boolean;
  /** "active" gives blueprint glow accent. */
  active?: boolean;
}

function BoardGridInner({
  grid,
  showShips,
  variant,
  onCellClick,
  onCellHover,
  hoverPreview,
  hoverInvalid,
  lastShot,
  label,
  crosshair,
  active,
}: BoardGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const crosshairRef = useRef<HTMLDivElement>(null);
  const [keyFocus, setKeyFocus] = useState<[number, number] | null>(null);

  // Delegated click handler — single listener for 100 cells.
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      if (!onCellClick) return;
      const cell = (e.target as HTMLElement).closest("[data-cell]") as HTMLElement | null;
      if (!cell) return;
      const r = Number(cell.dataset.r);
      const c = Number(cell.dataset.c);
      if (!Number.isNaN(r) && !Number.isNaN(c)) onCellClick(r, c);
    },
    [onCellClick]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const cell = (e.target as HTMLElement).closest("[data-cell]") as HTMLElement | null;

      // Move crosshair via direct DOM (no React state)
      if (crosshair && crosshairRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        crosshairRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        crosshairRef.current.style.opacity = cell ? "1" : "0";
      }

      if (!cell || !onCellHover) return;
      const r = Number(cell.dataset.r);
      const c = Number(cell.dataset.c);
      if (!Number.isNaN(r) && !Number.isNaN(c)) onCellHover(r, c);
    },
    [onCellHover, crosshair]
  );

  const handlePointerLeave = useCallback(() => {
    if (crosshairRef.current) crosshairRef.current.style.opacity = "0";
    onCellHover?.(-1, -1);
  }, [onCellHover]);

  // Keyboard nav
  useEffect(() => {
    if (!onCellClick) return;
    const onKey = (e: KeyboardEvent) => {
      if (!containerRef.current?.contains(document.activeElement)) return;
      const f = keyFocus ?? [0, 0];
      let [r, c] = f;
      if (e.key === "ArrowUp") r = Math.max(0, r - 1);
      else if (e.key === "ArrowDown") r = Math.min(9, r + 1);
      else if (e.key === "ArrowLeft") c = Math.max(0, c - 1);
      else if (e.key === "ArrowRight") c = Math.min(9, c + 1);
      else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onCellClick(r, c);
        return;
      } else return;
      e.preventDefault();
      setKeyFocus([r, c]);
      onCellHover?.(r, c);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyFocus, onCellClick, onCellHover]);

  const hoverSet = hoverPreview
    ? new Set(hoverPreview.map(([r, c]) => `${r},${c}`))
    : null;

  return (
    <div className="w-full">
      {label && (
        <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[hsl(190_70%_70%)] mb-1.5 flex items-center gap-2">
          <span className={cn("w-1.5 h-1.5 rounded-full", active ? "bg-[hsl(180_100%_60%)] shadow-[0_0_8px_hsl(180_100%_60%)]" : "bg-[hsl(190_30%_40%)]")} />
          {label}
        </p>
      )}
      <div
        ref={containerRef}
        tabIndex={onCellClick ? 0 : -1}
        role="grid"
        aria-label={label}
        className={cn(
          "relative w-full rounded-md p-1.5 outline-none",
          "bg-[hsl(215_70%_5%)]",
          "border",
          active
            ? "border-[hsl(180_100%_60%/0.5)] shadow-[0_0_24px_hsl(180_100%_60%/0.25),inset_0_0_24px_hsl(180_100%_60%/0.06)]"
            : "border-[hsl(190_40%_25%/0.6)]",
        )}
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          backgroundImage:
            "linear-gradient(hsl(190 80% 60% / 0.08) 1px, transparent 1px), linear-gradient(90deg, hsl(190 80% 60% / 0.08) 1px, transparent 1px)",
          backgroundSize: "calc((100% - 12px) / 11) calc((100% - 12px) / 11)",
          backgroundPosition: "6px 6px",
        }}
      >
        <div
          className="grid gap-[2px]"
          style={{
            gridTemplateColumns: "1.25rem repeat(10, 1fr)",
            gridTemplateRows: "1rem repeat(10, 1fr)",
          }}
        >
          {/* Column headers */}
          <div role="row" className="contents">
            <div role="columnheader" aria-label="Row" />
            {COL_LABELS.map((l) => (
              <div
                key={`c-${l}`}
                role="columnheader"
                className="text-[9px] font-mono text-[hsl(190_50%_60%)] flex items-center justify-center"
              >
                {l}
              </div>
            ))}
          </div>
          {ROW_LABELS.map((rl, r) => (
            <Row
              key={rl}
              rowLabel={rl}
              r={r}
              row={grid[r]}
              showShips={showShips}
              variant={variant}
              hoverSet={hoverSet}
              hoverInvalid={!!hoverInvalid}
              lastShot={lastShot ?? null}
            />
          ))}
        </div>

        {/* Crosshair overlay */}
        {crosshair && (
          <div
            ref={crosshairRef}
            aria-hidden
            className="absolute top-0 left-0 w-10 h-10 pointer-events-none opacity-0 transition-opacity duration-150"
            style={{ willChange: "transform" }}
          >
            <svg viewBox="0 0 40 40" className="w-full h-full text-[hsl(48_95%_60%)] drop-shadow-[0_0_4px_hsl(48_95%_60%/0.8)]">
              <circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.7" />
              <circle cx="20" cy="20" r="2" fill="currentColor" />
              <path d="M20 2 V12 M20 28 V38 M2 20 H12 M28 20 H38" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}

interface RowProps {
  rowLabel: string;
  r: number;
  row: CellState[];
  showShips: boolean;
  variant: "attack" | "defense";
  hoverSet: Set<string> | null;
  hoverInvalid: boolean;
  lastShot: [number, number] | null;
}

const Row = memo(function Row({ rowLabel, r, row, showShips, variant, hoverSet, hoverInvalid, lastShot }: RowProps) {
  return (
    <div role="row" className="contents">
      <div role="rowheader" className="text-[9px] font-mono text-[hsl(190_50%_60%)] flex items-center justify-center">
        {rowLabel}
      </div>
      {row.map((state, c) => {
        const isHover = !!hoverSet?.has(`${r},${c}`);
        const isLast = !!lastShot && lastShot[0] === r && lastShot[1] === c;
        return (
          <Cell
            key={c}
            state={state}
            row={r}
            col={c}
            showShip={showShips}
            isHoverPreview={isHover}
            isHoverInvalid={isHover && hoverInvalid}
            isLastShot={isLast}
            variant={variant}
          />
        );
      })}
    </div>
  );
});

export const BoardGrid = memo(BoardGridInner);
