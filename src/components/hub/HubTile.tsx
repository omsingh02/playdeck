import { cn } from "@/lib/utils";
import { getTheme, type GameThemeId } from "@/lib/gameThemes";
import { PREVIEW_BY_ID } from "./HubPreviews";

interface HubTileProps {
  id: Exclude<GameThemeId, "lobby">;
  title: string;
  tagline: string;
  players: string;
  size?: "sm" | "md" | "lg";
  onClick: () => void;
  index?: number;
}

export function HubTile({ id, title, tagline, players, size = "md", onClick, index = 0 }: HubTileProps) {
  const theme = getTheme(id);
  const Preview = PREVIEW_BY_ID[id];

  const sizeClass =
    size === "lg"
      ? "col-span-2 row-span-2 min-h-[280px]"
      : size === "sm"
      ? "col-span-1 row-span-1 min-h-[160px]"
      : "col-span-1 row-span-1 min-h-[200px]";


  return (
    <button
      onClick={onClick}
      style={{
        background: theme.tileGradient,
        animationDelay: `${Math.min(index, 9) * 50}ms`,
      }}
      className={cn(
        "group relative overflow-hidden rounded-2xl text-left",
        "border border-white/10 shadow-lg shadow-black/30",
        "transition-all duration-300 active:scale-[0.98]",
        "hover:shadow-2xl hover:-translate-y-0.5",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
        "animate-fade-in-up",
        sizeClass
      )}
    >
      {/* preview diorama */}
      <div className="absolute inset-0 opacity-90 group-hover:opacity-100 transition-opacity">
        <Preview className="w-full h-full object-cover" />
      </div>

      {/* gradient veil for legibility */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

      {/* glow */}
      <div
        aria-hidden
        className="absolute -inset-px rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
        style={{ boxShadow: `0 0 40px ${theme.accentHex}55, inset 0 0 30px ${theme.accentHex}22` }}
      />

      {/* meta */}
      <div className="relative z-10 h-full flex flex-col justify-between p-4">
        <div className="flex items-start justify-between gap-2">
          <span
            className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded-full bg-black/40 backdrop-blur-sm border border-white/15 text-white/80"
          >
            {players}
          </span>
        </div>
        <div>
          <h3
            className="text-white font-bold leading-tight drop-shadow-md"
            style={{ fontFamily: theme.headingFont, fontSize: size === "lg" ? "1.65rem" : "1.15rem" }}
          >
            {title}
          </h3>
          <p className="text-white/75 text-xs mt-0.5 drop-shadow">{tagline}</p>
        </div>
      </div>
    </button>
  );
}
