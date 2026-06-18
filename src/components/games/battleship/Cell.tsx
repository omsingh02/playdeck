import { memo } from "react";
import type { CellState } from "./types";
import { cn } from "@/lib/utils";

interface CellProps {
  state: CellState;
  row: number;
  col: number;
  showShip: boolean;
  isHoverPreview: boolean;
  isHoverInvalid: boolean;
  isLastShot: boolean;
  variant: "attack" | "defense";
}

/**
 * Pure presentational cell. Memoized so we can re-render the whole grid by
 * re-creating the cells array without paying per-cell render cost when state
 * is unchanged.
 */
function CellInner({
  state,
  row,
  col,
  showShip,
  isHoverPreview,
  isHoverInvalid,
  isLastShot,
  variant,
}: CellProps) {
  return (
    <div
      data-cell
      data-r={row}
      data-c={col}
      data-state={state}
      role="gridcell"
      aria-label={`${variant === "attack" ? "Enemy" : "Your"} ${String.fromCharCode(65 + row)}${col + 1}, ${state}`}
      className={cn(
        "relative aspect-square select-none",
        "transition-colors duration-150",
        "border border-[hsl(190_80%_60%/0.18)]",
        // Base water look
        variant === "attack"
          ? "bg-[hsl(210_70%_8%/0.7)]"
          : "bg-[hsl(210_60%_12%/0.55)]",
        // States
        state === "empty" && !isHoverPreview && "hover:bg-[hsl(190_80%_45%/0.18)]",
        isHoverPreview && !isHoverInvalid && "bg-[hsl(180_100%_50%/0.32)] border-[hsl(180_100%_60%)] shadow-[inset_0_0_8px_hsl(180_100%_60%/0.5)]",
        isHoverPreview && isHoverInvalid && "bg-[hsl(0_80%_50%/0.3)] border-[hsl(0_80%_60%)]",
        state === "ship" && showShip && "bg-[hsl(190_50%_22%)] border-[hsl(190_70%_45%)]",
        state === "pending" && "bg-[hsl(190_80%_30%/0.4)]",
        state === "miss" && "bg-[hsl(210_45%_14%)]",
        state === "hit" && "bg-[hsl(15_70%_25%)] border-[hsl(20_90%_55%/0.7)]",
        state === "sunk" && "bg-[hsl(0_60%_22%)] border-[hsl(0_80%_45%)]",
        isLastShot && "ring-2 ring-[hsl(48_95%_60%)] ring-offset-0 z-10",
      )}
      style={{ touchAction: "manipulation" }}
    >
      {/* Ship body */}
      {state === "ship" && showShip && (
        <div className="absolute inset-[14%] rounded-[2px] bg-[hsl(190_75%_55%/0.55)]" />
      )}
      {/* Pending sonar ping */}
      {state === "pending" && (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="absolute w-2 h-2 rounded-full bg-[hsl(180_100%_60%)] animate-bs-ping" />
        </span>
      )}
      {/* Miss splash */}
      {state === "miss" && (
        <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full opacity-70" aria-hidden>
          <circle cx="12" cy="12" r="2.5" fill="hsl(200 40% 80%)" />
          <circle cx="12" cy="12" r="6" fill="none" stroke="hsl(200 40% 80% / 0.35)" strokeWidth="0.6" />
          <circle cx="12" cy="12" r="9" fill="none" stroke="hsl(200 40% 80% / 0.15)" strokeWidth="0.5" />
        </svg>
      )}
      {/* Hit ember */}
      {state === "hit" && (
        <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full" aria-hidden>
          <defs>
            <radialGradient id={`hit-${row}-${col}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="hsl(48 100% 70%)" />
              <stop offset="55%" stopColor="hsl(20 95% 55%)" />
              <stop offset="100%" stopColor="hsl(0 80% 35% / 0)" />
            </radialGradient>
          </defs>
          <circle cx="12" cy="12" r="9" fill={`url(#hit-${row}-${col})`} />
          <path d="M5 5 L19 19 M19 5 L5 19" stroke="hsl(15 95% 22%)" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
        </svg>
      )}
      {/* Sunk: X over crimson */}
      {state === "sunk" && (
        <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full" aria-hidden>
          <path d="M5 5 L19 19 M19 5 L5 19" stroke="hsl(0 95% 75%)" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
}

export const Cell = memo(CellInner);
