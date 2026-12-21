import { type ReactNode, useEffect, useMemo } from "react";
import { loadThemeFonts } from "@/lib/fonts";
import { getTheme, type GameThemeId } from "@/lib/gameThemes";
import { cn } from "@/lib/utils";

interface GameShellProps {
  themeId: GameThemeId;
  children: ReactNode;
  className?: string;
}

/**
 * Wraps a game with its themed palette + backdrop. CSS variables are scoped
 * to this container so descendant components reading `--primary`, `--card`,
 * `--background`, etc. automatically pick up the per-game look without code
 * changes inside the games themselves.
 */
export function GameShell({ themeId, children, className }: GameShellProps) {
  const theme = useMemo(() => getTheme(themeId), [themeId]);

  useEffect(() => {
    loadThemeFonts(themeId);
  }, [themeId]);

  const cssVars = useMemo(() => {
    const out: Record<string, string> = { ...theme.vars };
    // Recompose gradients that depend on the new tokens
    return out as React.CSSProperties;
  }, [theme]);

  // Inline a tiny <style> for the backdrop pattern (CSS vars can't carry
  // background-image declarations cleanly across tokens).
  return (
    <div
      style={cssVars}
      className={cn(
        "min-h-screen w-full relative isolate text-foreground antialiased",
        theme.wrapperClass,
        className
      )}
    >
      <div
        aria-hidden
        className="absolute inset-0 -z-10"
        style={{ background: theme.vars["--gradient-hero"] }}
      />
      {theme.backdrop && (
        <div
          aria-hidden
          className="absolute inset-0 -z-10 opacity-90 pointer-events-none"
          style={{ ...parseBackdrop(theme.backdrop) }}
        />
      )}
      <div className="relative z-0" style={{ fontFamily: theme.bodyFont }}>
        {children}
      </div>
    </div>
  );
}

function parseBackdrop(decl: string): React.CSSProperties {
  // Convert "background-image: ...; background-size: ...;" into a style object.
  const out: Record<string, string> = {};
  decl.split(";").forEach((part) => {
    const [k, ...rest] = part.split(":");
    if (!k || rest.length === 0) return;
    const key = k.trim();
    const value = rest.join(":").trim();
    if (!key || !value) return;
    if (key === "background-image") out.backgroundImage = value;
    else if (key === "background-size") out.backgroundSize = value;
    else if (key === "background-position") out.backgroundPosition = value;
    else if (key === "background-repeat") out.backgroundRepeat = value;
    else if (key === "background") out.background = value;
  });
  return out as React.CSSProperties;
}
