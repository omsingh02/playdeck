import { memo } from "react";
import { Ship } from "lucide-react";
import type { CellState, ShipPlacement } from "./types";
import { getShipCells, isShipSunk } from "./utils";
import { cn } from "@/lib/utils";

interface FleetStatusProps {
  ships: ShipPlacement[];
  grid: CellState[][];
  title: string;
  compact?: boolean;
}

function FleetStatusInner({ ships, grid, title, compact }: FleetStatusProps) {
  if (ships.length === 0) return null;
  return (
    <div className={cn("space-y-1.5", compact && "space-y-1")}>
      <p className="text-[9px] font-mono uppercase tracking-[0.2em] text-[hsl(190_50%_65%)]">{title}</p>
      <div className={cn("space-y-1", compact && "grid grid-cols-1 gap-1 space-y-0")}>
        {ships.map((ship) => {
          const sunk = isShipSunk(ship, grid);
          const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
          const hitCount = cells.filter(([r, c]) => grid[r][c] === "hit" || grid[r][c] === "sunk").length;
          return (
            <div
              key={ship.name}
              className={cn(
                "flex items-center gap-2 text-[10px] px-2 py-1.5 rounded border transition-all",
                sunk
                  ? "bg-[hsl(0_60%_25%/0.4)] border-[hsl(0_70%_45%)] text-[hsl(0_80%_85%)] line-through"
                  : hitCount > 0
                  ? "bg-[hsl(20_60%_25%/0.4)] border-[hsl(20_80%_50%)] text-[hsl(20_90%_80%)]"
                  : "bg-[hsl(215_50%_12%)] border-[hsl(190_40%_25%)] text-[hsl(190_40%_75%)]"
              )}
            >
              <Ship className="w-3 h-3 flex-shrink-0" />
              <span className="flex-1 font-mono uppercase tracking-wider">{ship.name}</span>
              <div className="flex gap-0.5">
                {Array.from({ length: ship.size }).map((_, i) => (
                  <div
                    key={i}
                    className={cn(
                      "w-1.5 h-2.5 rounded-[1px]",
                      i < hitCount
                        ? sunk
                          ? "bg-[hsl(0_80%_55%)]"
                          : "bg-[hsl(20_90%_55%)] shadow-[0_0_4px_hsl(20_90%_55%)]"
                        : "bg-[hsl(190_40%_30%)]"
                    )}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const FleetStatus = memo(FleetStatusInner);
