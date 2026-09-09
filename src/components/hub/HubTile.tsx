import { cn } from "@/lib/utils";
import { getTheme, type GameThemeId } from "@/lib/gameThemes";
import { PREVIEW_BY_ID } from "./HubPreviews";
import { ArrowUpRight } from "lucide-react";

interface HubTileProps {
  id: Exclude<GameThemeId, "lobby">;
  title: string;
  tagline: string;
  players: string;
  size?: "sm" | "md" | "lg";
  href: string;
  onSelect: () => void;
  index?: number;
}

export function HubTile({
  id, title, tagline, players, size = "md", href, onSelect, index = 0,
}: HubTileProps) {
  const theme = getTheme(id);
  const Preview = PREVIEW_BY_ID[id];

  const sizeClass =
    size === "lg"
      ? "col-span-2 row-span-2 aspect-square"
      : size === "sm"
      ? "col-span-1 row-span-1 aspect-[4/5] sm:aspect-square"
      : "col-span-1 row-span-1 aspect-[4/5] sm:aspect-square";

  return (
    <a
      href={href}
      onClick={(e) => {
        // Let modifier-clicks open a real new tab; otherwise route client-side.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onSelect();
      }}
      style={{ background: theme.tileGradient, animationDelay: `${Math.min(index, 9) * 45}ms` }}
      className={cn(
        "group relative block overflow-hidden rounded-3xl text-left isolate",
        "border border-white/10 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.8)]",
        "transition-transform duration-300 ease-out will-change-transform",
        "hover:-translate-y-1 active:scale-[0.985]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "animate-fade-in-up",
        sizeClass
      )}
      style-data-size={size}
      aria-label={`${title} — ${tagline}, ${players}`}
    >
      <div className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.04]">
        <Preview className="w-full h-full object-cover" />
      </div>

      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/5" />

      <div
        aria-hidden
        className="absolute -inset-px rounded-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
        style={{ boxShadow: `0 0 40px ${theme.accentHex}44, inset 0 0 32px ${theme.accentHex}1f` }}
      />

      <div className="relative z-10 h-full flex flex-col justify-between p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[10px] font-medium uppercase tracking-[0.14em] px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-sm border border-white/15 text-white/85">
            {players}
          </span>
          <span className="grid place-items-center w-8 h-8 rounded-full bg-white/10 border border-white/15 text-white/80 opacity-0 -translate-y-1 transition-all duration-300 group-hover:opacity-100 group-hover:translate-y-0">
            <ArrowUpRight className="w-4 h-4" />
          </span>
        </div>
        <div>
          <h3
            className={cn(
              "font-display text-white font-bold leading-tight drop-shadow",
              size === "lg" ? "text-2xl sm:text-3xl" : "text-base sm:text-lg"
            )}
          >
            {title}
          </h3>
          <p className="text-white/70 text-xs sm:text-sm mt-1 drop-shadow">{tagline}</p>
        </div>
      </div>
    </a>
  );
}
