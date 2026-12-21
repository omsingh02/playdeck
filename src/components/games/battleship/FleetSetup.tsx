import { useEffect, useState } from "react";
import { RotateCw, Shuffle, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FLEET, lineCells, type Orientation, type Placement } from "@/lib/engines/battleship";
import { BoardGrid } from "./BoardGrid";
import { canPlace, cellName, fleetGrid, randomFleet } from "./utils";

interface FleetSetupProps {
  /** The board's label: whose fleet is being placed. */
  title: string;
  /** Called with the finished fleet when the player says they are done. */
  onDone: (fleet: Placement[]) => void;
  doneLabel: string;
  /** True while the fleet is being locked in, so it cannot be sent twice. */
  busy?: boolean;
  /** Why the fleet cannot be locked in right now, shown instead of the button. */
  blocked?: string | null;
  onClick?: () => void;
  onError?: () => void;
}

/**
 * Placing a fleet: pick a spot for each ship in turn, flip it with R or the button, or let the game place
 * the whole fleet. Nothing leaves this component until `onDone`.
 */
export function FleetSetup({ title, onDone, doneLabel, busy = false, blocked = null, onClick, onError }: FleetSetupProps) {
  const [placed, setPlaced] = useState<Placement[]>([]);
  const [orientation, setOrientation] = useState<Orientation>("horizontal");
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);

  const next = placed.length < FLEET.length ? FLEET[placed.length] : null;
  const complete = next === null;

  const flip = () => {
    setOrientation((o) => (o === "horizontal" ? "vertical" : "horizontal"));
    onClick?.();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "r" && e.key !== "R") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      setOrientation((o) => (o === "horizontal" ? "vertical" : "horizontal"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const place = (row: number, col: number) => {
    if (row < 0 || next === null) return;
    if (!canPlace(placed, row, col, next.size, orientation)) {
      onError?.();
      return;
    }
    onClick?.();
    setPlaced([...placed, { name: next.name, size: next.size, row, col, orientation }]);
    setHover(null);
  };

  const preview =
    hover && next ? lineCells(hover.row, hover.col, next.size, orientation) : undefined;
  const previewInvalid = hover && next ? !canPlace(placed, hover.row, hover.col, next.size, orientation) : false;

  return (
    <div className="flex-1 px-3 sm:px-5 pt-3 pb-4 mx-auto w-full max-w-5xl">
      <div className="flex items-center justify-between mb-3 gap-3">
        <div className="flex gap-1 flex-1" aria-hidden="true">
          {FLEET.map((ship, i) => (
            <div
              key={ship.name}
              className={cn(
                "h-1 flex-1 rounded-full transition-all",
                i < placed.length
                  ? "bg-[hsl(180_100%_60%)] shadow-[0_0_6px_hsl(180_100%_60%)]"
                  : i === placed.length
                    ? "bg-[hsl(48_95%_60%)]"
                    : "bg-[hsl(190_30%_25%)]",
              )}
            />
          ))}
        </div>
        <span className="text-[10px] font-mono uppercase tracking-widest text-[hsl(190_50%_70%)]">
          {placed.length}/{FLEET.length} placed
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Button
          size="sm"
          variant="outline"
          onClick={flip}
          disabled={busy || complete}
          className="gap-1.5 font-mono uppercase tracking-widest text-xs h-8"
        >
          <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
          {orientation === "horizontal" ? "Horizontal" : "Vertical"}
          <kbd className="hidden sm:inline ml-1 text-[9px] opacity-60">R</kbd>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setPlaced(randomFleet());
            setHover(null);
            onClick?.();
          }}
          className="gap-1.5 font-mono uppercase tracking-widest text-xs h-8"
        >
          <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
          Random
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || placed.length === 0}
          onClick={() => {
            setPlaced(placed.slice(0, -1));
            onClick?.();
          }}
          className="gap-1.5 font-mono uppercase tracking-widest text-xs h-8"
        >
          <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          Undo
        </Button>
        <p role="status" className="ml-auto text-[10px] font-mono uppercase tracking-widest text-[hsl(190_60%_75%)]">
          {next ? `Place your ${next.name} (${next.size})` : "Fleet placed"}
        </p>
      </div>

      <div className="grid lg:grid-cols-[1fr,260px] gap-4 items-start">
        <div className="max-w-[min(560px,100%)] mx-auto w-full space-y-3">
          <BoardGrid
            grid={fleetGrid(placed)}
            showShips
            variant="defense"
            onCellClick={busy ? undefined : place}
            onCellHover={(row, col) => setHover(row < 0 ? null : { row, col })}
            hoverPreview={preview}
            hoverInvalid={previewInvalid}
            label={title}
            active
          />
          {complete && (
            <div className="space-y-2">
              {blocked ? (
                <p role="alert" className="text-sm text-[hsl(48_90%_75%)]">
                  {blocked}
                </p>
              ) : (
                <Button
                  size="lg"
                  className="w-full gap-2 font-mono uppercase tracking-widest"
                  disabled={busy}
                  onClick={() => onDone(placed)}
                >
                  {busy ? "Locking in…" : doneLabel}
                </Button>
              )}
            </div>
          )}
        </div>
        <div className="hidden lg:block">
          <div className="rounded-md border border-[hsl(190_40%_25%/0.6)] bg-[hsl(215_60%_8%/0.7)] p-3">
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[hsl(190_60%_75%)] mb-2">Fleet roster</p>
            <ul className="space-y-1.5">
              {FLEET.map((ship, i) => {
                const at = placed[i];
                return (
                  <li
                    key={ship.name}
                    className={cn(
                      "flex items-center justify-between text-xs font-mono px-2 py-1.5 rounded border",
                      i < placed.length
                        ? "bg-[hsl(180_60%_15%/0.6)] border-[hsl(180_70%_45%)] text-[hsl(180_70%_80%)]"
                        : i === placed.length
                          ? "bg-[hsl(48_50%_15%/0.6)] border-[hsl(48_90%_55%)] text-[hsl(48_90%_80%)]"
                          : "bg-[hsl(215_50%_10%)] border-[hsl(190_30%_25%)] text-[hsl(190_40%_60%)]",
                    )}
                  >
                    <span className="uppercase tracking-wider">{ship.name}</span>
                    <span>{at ? cellName(at.row, at.col) : "▮".repeat(ship.size)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
