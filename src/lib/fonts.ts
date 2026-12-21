import type { GameThemeId } from "@/lib/gameThemes";

interface FontSpec {
  family: string;
  file: string;
  weight: string;
}

/** Game-only fonts loaded on demand so the hub never fetches them. */
export const LAZY_FONTS: Readonly<Record<string, FontSpec>> = {
  Caveat: { family: "Caveat", file: "/fonts/caveat-latin.woff2", weight: "500 700" },
  "JetBrains Mono": { family: "JetBrains Mono", file: "/fonts/jetbrains-mono-latin.woff2", weight: "400 700" },
  "Playfair Display": { family: "Playfair Display", file: "/fonts/playfair-display-latin.woff2", weight: "600 700" },
  "Cormorant Garamond": { family: "Cormorant Garamond", file: "/fonts/cormorant-garamond-latin.woff2", weight: "600 700" },
  "Patrick Hand": { family: "Patrick Hand", file: "/fonts/patrick-hand-latin.woff2", weight: "400" },
  VT323: { family: "VT323", file: "/fonts/vt323-latin.woff2", weight: "400" },
  "Press Start 2P": { family: "Press Start 2P", file: "/fonts/press-start-2p-latin.woff2", weight: "400" },
};

const THEME_EXTRA_FONTS: Partial<Record<GameThemeId, readonly string[]>> = {
  tictactoe: ["Caveat"],
  battleship: ["JetBrains Mono"],
  reversi: ["Playfair Display"],
  checkers: ["Cormorant Garamond"],
  dotsandboxes: ["Patrick Hand"],
  minesweeper: ["VT323"],
  snake: ["Press Start 2P", "VT323"],
  simon: ["VT323"],
};

const loaded = new Set<string>();

/** Loads the self-hosted fonts required by `themeId` once, leaving the hub untouched. */
export function loadThemeFonts(themeId: GameThemeId): void {
  if (typeof window === "undefined" || typeof FontFace === "undefined" || !document.fonts) return;
  const families = THEME_EXTRA_FONTS[themeId];
  if (!families) return;
  for (const name of families) {
    if (loaded.has(name)) continue;
    const spec = LAZY_FONTS[name];
    if (!spec) continue;
    loaded.add(name);
    const face = new FontFace(spec.family, `url(${spec.file}) format("woff2")`, {
      weight: spec.weight,
      display: "swap",
    });
    face
      .load()
      .then((ready) => {
        document.fonts.add(ready);
      })
      .catch(() => {
        // Leave fallback system fonts active and allow a retry if a later game mounts.
        loaded.delete(name);
      });
  }
}
