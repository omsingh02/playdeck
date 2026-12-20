import { User, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { getTheme, type GameThemeId } from "@/lib/gameThemes";
import { PREVIEW_BY_ID } from "./previewRegistry";

interface HubTileProps {
  id: Exclude<GameThemeId, "lobby">;
  title: string;
  tagline: string;
  players: string;
  solo: boolean;
  size?: "sm" | "md" | "lg";
  href: string;
  onSelect: () => void;
  index?: number;
}

export function HubTile({
  id, title, tagline, players, solo, size = "md", href, onSelect, index = 0,
}: HubTileProps) {
  const theme = getTheme(id);
  const Preview = PREVIEW_BY_ID[id];
  const PlayersIcon = solo ? User : Users;

  return (
    <a
      href={href}
      onClick={(e) => {
        // Let modifier-clicks open a real new tab; otherwise route client-side.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onSelect();
      }}
      style={{ animationDelay: `${Math.min(index, 9) * 45}ms` }}
      className={cn(
        "flex flex-col overflow-hidden rounded-3xl border-[3px] border-foreground bg-card text-left",
        "shadow-[4px_4px_0_hsl(var(--foreground))] transition-[transform,box-shadow] duration-150",
        "hover:-translate-y-0.5 hover:shadow-[6px_6px_0_hsl(var(--foreground))]",
        "active:translate-x-1 active:translate-y-1 active:shadow-none",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "animate-fade-in-up",
        size === "lg" ? "col-span-2 md:row-span-2" : "col-span-1"
      )}
      aria-label={`${title} — ${tagline}, ${players}`}
    >
      {/* Previews are square SVGs. The large tile only stretches to fill its two
          grid rows from md up, where neighbours sit beside it; on the two-column
          mobile grid there is no second row to fill, so it stays square. */}
      <div
        className={cn("relative border-b-[3px] border-foreground", size === "lg" ? "aspect-square md:aspect-auto md:min-h-0 md:flex-1" : "aspect-square")}
        style={{ background: `hsl(${theme.vars["--background"]})` }}
      >
        <Preview className="absolute inset-0 h-full w-full" />
        <span
          className={cn(
            "absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border-2 border-foreground px-2.5 py-0.5 text-xs font-semibold",
            solo ? "bg-accent text-accent-foreground" : "bg-primary text-primary-foreground"
          )}
        >
          <PlayersIcon className="h-3 w-3" />
          {players}
        </span>
      </div>
      <div className="px-4 py-3">
        <h3 className={cn("font-brand font-bold leading-tight", size === "lg" ? "text-2xl" : "text-lg sm:text-xl")}>
          {title}
        </h3>
        <p className="text-sm text-muted-foreground">{tagline}</p>
      </div>
    </a>
  );
}
