import { memo } from "react";
import { Ship } from "lucide-react";
import type { ShipRow } from "./utils";
import { cn } from "@/lib/utils";

interface FleetStatusProps {
  rows: readonly ShipRow[];
  title: string;
}

/** What a screen reader hears for one ship: its name and how it is doing. */
const describeRow = ({ name, size, hits, sunk }: ShipRow): string =>
  sunk ? `${name}, sunk` : hits > 0 ? `${name}, ${hits} of ${size} cells hit` : `${name}, afloat`;

function FleetStatusInner({ rows, title }: FleetStatusProps) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-[9px] font-mono uppercase tracking-[0.2em] text-[hsl(190_50%_65%)]">{title}</p>
      <ul aria-label={title} className="space-y-1">
        {rows.map((row) => (
          <li
            key={row.name}
            aria-label={describeRow(row)}
            className={cn(
              "flex items-center gap-2 text-[10px] px-2 py-1.5 rounded border transition-all",
              row.sunk
                ? "bg-[hsl(0_60%_25%/0.4)] border-[hsl(0_70%_45%)] text-[hsl(0_80%_85%)] line-through"
                : row.hits > 0
                  ? "bg-[hsl(20_60%_25%/0.4)] border-[hsl(20_80%_50%)] text-[hsl(20_90%_80%)]"
                  : "bg-[hsl(215_50%_12%)] border-[hsl(190_40%_25%)] text-[hsl(190_40%_75%)]",
            )}
          >
            <Ship className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
            <span className="flex-1 font-mono uppercase tracking-wider">{row.name}</span>
            <div className="flex gap-0.5" aria-hidden="true">
              {Array.from({ length: row.size }).map((_, i) => (
                <div
                  key={i}
                  className={cn(
                    "w-1.5 h-2.5 rounded-[1px]",
                    i < row.hits
                      ? row.sunk
                        ? "bg-[hsl(0_80%_55%)]"
                        : "bg-[hsl(20_90%_55%)] shadow-[0_0_4px_hsl(20_90%_55%)]"
                      : "bg-[hsl(190_40%_30%)]",
                  )}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const FleetStatus = memo(FleetStatusInner);
