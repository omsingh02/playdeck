// Per-game visual themes. Each entry overrides CSS variables on the GameShell
// wrapper so existing semantic tokens (--background, --primary, --card, etc.)
// re-route to game-specific palettes without touching the game components.

export type GameThemeId =
  | "tictactoe"
  | "connectfour"
  | "battleship"
  | "reversi"
  | "checkers"
  | "dotsandboxes"
  | "minesweeper"
  | "snake"
  | "simon"
  | "whackamole"
  | "lobby";

export interface GameTheme {
  id: GameThemeId;
  name: string;
  tagline: string;
  /** CSS variable overrides applied to wrapper. Values are HSL triplets unless noted. */
  vars: Record<string, string>;
  /** Tailwind utility classes for the themed wrapper. */
  wrapperClass: string;
  /** Inline background style (textures, gradients) layered behind content. */
  backdrop: string;
  /** Heading font family stack. */
  headingFont: string;
  /** Body font family stack. */
  bodyFont: string;
  /** Tile gradient for the hub preview. */
  tileGradient: string;
  /** Accent hex (used in hub glow / preview accents). */
  accentHex: string;
  /** Secondary hex (used in hub preview). */
  secondaryHex: string;
}

const F_DEFAULT =
  "'Space Grotesk', system-ui, sans-serif";

// Google fonts loaded once at startup via index.css. Listed here so we can ship
// them as preconnect targets and per-theme classes use the family names directly.

export const GAME_THEMES: Record<GameThemeId, GameTheme> = {
  lobby: {
    id: "lobby",
    name: "Playdeck",
    tagline: "Choose your game",
    vars: {
      "--background": "44 100% 95%",
      "--foreground": "252 45% 14%",
      "--card": "0 0% 100%",
      "--primary": "252 85% 55%",
      "--primary-foreground": "0 0% 100%",
      "--secondary": "252 100% 93%",
      "--secondary-foreground": "252 45% 14%",
      "--accent": "45 100% 58%",
      "--accent-foreground": "252 45% 14%",
      "--border": "252 45% 14%",
      "--input": "252 45% 14%",
      "--muted": "44 60% 88%",
      "--muted-foreground": "252 20% 34%",
      "--destructive": "350 85% 45%",
      "--destructive-foreground": "0 0% 100%",
      "--success": "160 85% 25%",
      "--popover": "0 0% 100%",
      "--popover-foreground": "252 45% 14%",
      "--ring": "252 85% 55%",
      "--glow-primary": "none",
      "--glow-accent": "none",
      "--gradient-hero": "hsl(44 100% 95%)",
    },
    wrapperClass: "font-sans",
    backdrop: "",
    headingFont: "'Fredoka', system-ui, sans-serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    tileGradient: "none",
    accentHex: "#522BEE",
    secondaryHex: "#FFC929",
  },

  // Chalk on slate
  tictactoe: {
    id: "tictactoe",
    name: "Tic Tac Toe",
    tagline: "Chalk it up",
    vars: {
      "--background": "210 25% 14%",
      "--foreground": "40 30% 92%",
      "--card": "210 22% 18%",
      "--primary": "190 80% 70%",
      "--primary-foreground": "210 25% 12%",
      "--accent": "350 75% 75%",
      "--accent-foreground": "210 25% 12%",
      "--border": "210 18% 26%",
      "--muted": "210 20% 20%",
      "--muted-foreground": "40 15% 70%",
      "--ring": "190 80% 70%",
      "--glow-primary": "0 0 18px hsl(190 80% 70% / 0.35)",
      "--gradient-hero":
        "radial-gradient(ellipse at center, hsl(210 28% 18%) 0%, hsl(210 30% 10%) 100%)",
    },
    wrapperClass: "font-chalk",
    backdrop:
      "background-image: repeating-linear-gradient(0deg, transparent 0 38px, rgba(255,255,255,0.015) 38px 39px), repeating-linear-gradient(90deg, transparent 0 38px, rgba(255,255,255,0.015) 38px 39px);",
    headingFont: "'Caveat', cursive",
    bodyFont: "'Inter', system-ui, sans-serif",
    tileGradient:
      "linear-gradient(135deg, hsl(210 30% 18%), hsl(210 35% 10%))",
    accentHex: "#7dd3fc",
    secondaryHex: "#fda4af",
  },

  // Plastic arcade
  connectfour: {
    id: "connectfour",
    name: "Connect Four",
    tagline: "Drop & connect",
    vars: {
      "--background": "30 35% 10%",
      "--foreground": "40 40% 96%",
      "--card": "30 30% 14%",
      "--primary": "350 85% 58%",
      "--primary-foreground": "0 0% 100%",
      "--accent": "48 100% 58%",
      "--accent-foreground": "30 35% 10%",
      "--border": "30 25% 22%",
      "--muted": "30 25% 16%",
      "--muted-foreground": "40 20% 70%",
      "--ring": "350 85% 58%",
      "--glow-primary": "0 0 22px hsl(350 85% 58% / 0.4)",
      "--gradient-hero":
        "linear-gradient(180deg, hsl(30 35% 14%) 0%, hsl(20 35% 7%) 100%)",
    },
    wrapperClass: "font-sans",
    backdrop:
      "background-image: repeating-linear-gradient(90deg, hsl(28 40% 18% / 0.6) 0 6px, transparent 6px 18px);",
    headingFont: "'Fredoka', system-ui, sans-serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    tileGradient:
      "linear-gradient(135deg, #b91c3c 0%, #f59e0b 100%)",
    accentHex: "#ef4444",
    secondaryHex: "#fbbf24",
  },

  // Naval war room
  battleship: {
    id: "battleship",
    name: "Battleship",
    tagline: "Sink the fleet",
    vars: {
      "--background": "215 60% 6%",
      "--foreground": "190 80% 88%",
      "--card": "215 50% 10%",
      "--primary": "180 100% 60%",
      "--primary-foreground": "215 60% 6%",
      "--accent": "32 100% 55%",
      "--accent-foreground": "215 60% 6%",
      "--border": "190 60% 22%",
      "--muted": "215 40% 14%",
      "--muted-foreground": "190 30% 65%",
      "--ring": "180 100% 60%",
      "--glow-primary": "0 0 22px hsl(180 100% 60% / 0.5)",
      "--gradient-hero":
        "radial-gradient(ellipse at top, hsl(215 60% 14%) 0%, hsl(215 70% 4%) 100%)",
    },
    wrapperClass: "font-mono",
    backdrop:
      "background-image: linear-gradient(hsl(190 80% 60% / 0.06) 1px, transparent 1px), linear-gradient(90deg, hsl(190 80% 60% / 0.06) 1px, transparent 1px); background-size: 28px 28px;",
    headingFont: "'JetBrains Mono', monospace",
    bodyFont: "'JetBrains Mono', monospace",
    tileGradient:
      "linear-gradient(135deg, hsl(215 65% 12%), hsl(215 75% 6%))",
    accentHex: "#22d3ee",
    secondaryHex: "#fb923c",
  },

  // Casino felt
  reversi: {
    id: "reversi",
    name: "Reversi",
    tagline: "Flip the board",
    vars: {
      "--background": "150 35% 8%",
      "--foreground": "40 30% 95%",
      "--card": "150 30% 12%",
      "--primary": "45 65% 60%",
      "--primary-foreground": "150 35% 8%",
      "--accent": "0 0% 95%",
      "--accent-foreground": "150 35% 8%",
      "--border": "150 25% 20%",
      "--muted": "150 25% 14%",
      "--muted-foreground": "40 20% 70%",
      "--ring": "45 65% 60%",
      "--glow-primary": "0 0 18px hsl(45 65% 60% / 0.3)",
      "--gradient-hero":
        "radial-gradient(ellipse at center, hsl(150 40% 16%) 0%, hsl(150 45% 6%) 100%)",
    },
    wrapperClass: "font-serif",
    backdrop:
      "background-image: radial-gradient(circle at 1px 1px, hsl(150 50% 25% / 0.4) 1px, transparent 1px); background-size: 4px 4px;",
    headingFont: "'Playfair Display', serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    tileGradient:
      "radial-gradient(ellipse at center, hsl(150 50% 22%), hsl(150 55% 8%))",
    accentHex: "#d4af37",
    secondaryHex: "#f5f5f4",
  },

  // Carved wood
  checkers: {
    id: "checkers",
    name: "Checkers",
    tagline: "Crown the king",
    vars: {
      "--background": "25 35% 10%",
      "--foreground": "35 40% 95%",
      "--card": "25 30% 15%",
      "--primary": "15 80% 55%",
      "--primary-foreground": "0 0% 100%",
      "--accent": "45 70% 60%",
      "--accent-foreground": "25 35% 10%",
      "--border": "25 25% 24%",
      "--muted": "25 25% 18%",
      "--muted-foreground": "35 20% 70%",
      "--ring": "15 80% 55%",
      "--glow-primary": "0 0 18px hsl(15 80% 55% / 0.35)",
      "--gradient-hero":
        "linear-gradient(180deg, hsl(25 35% 14%) 0%, hsl(20 40% 6%) 100%)",
    },
    wrapperClass: "font-serif",
    backdrop:
      "background-image: repeating-linear-gradient(90deg, hsl(25 40% 12% / 0.7) 0 80px, hsl(25 35% 10% / 0.7) 80px 81px);",
    headingFont: "'Cormorant Garamond', serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    tileGradient:
      "linear-gradient(135deg, #92400e 0%, #451a03 100%)",
    accentHex: "#ea580c",
    secondaryHex: "#fbbf24",
  },

  // Graph paper notebook
  dotsandboxes: {
    id: "dotsandboxes",
    name: "Dots & Boxes",
    tagline: "Claim every square",
    vars: {
      "--background": "45 40% 95%",
      "--foreground": "215 50% 18%",
      "--card": "45 50% 98%",
      "--card-foreground": "215 50% 18%",
      "--primary": "215 70% 45%",
      "--primary-foreground": "0 0% 100%",
      "--accent": "350 70% 55%",
      "--accent-foreground": "0 0% 100%",
      "--border": "215 30% 80%",
      "--muted": "45 30% 88%",
      "--muted-foreground": "215 25% 35%",
      "--ring": "215 70% 45%",
      "--glow-primary": "0 0 0 transparent",
      "--gradient-hero":
        "linear-gradient(180deg, hsl(45 50% 96%) 0%, hsl(45 40% 90%) 100%)",
    },
    wrapperClass: "font-hand",
    backdrop:
      "background-image: linear-gradient(hsl(215 50% 60% / 0.15) 1px, transparent 1px), linear-gradient(90deg, hsl(215 50% 60% / 0.15) 1px, transparent 1px); background-size: 24px 24px;",
    headingFont: "'Patrick Hand', cursive",
    bodyFont: "'Patrick Hand', cursive",
    tileGradient:
      "linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)",
    accentHex: "#1d4ed8",
    secondaryHex: "#dc2626",
  },

  // Retro terminal
  minesweeper: {
    id: "minesweeper",
    name: "Minesweeper",
    tagline: "Defuse the grid",
    vars: {
      "--background": "210 8% 78%",
      "--foreground": "210 10% 12%",
      "--card": "210 8% 86%",
      "--card-foreground": "210 10% 12%",
      "--primary": "0 75% 50%",
      "--primary-foreground": "0 0% 100%",
      "--accent": "215 80% 45%",
      "--accent-foreground": "0 0% 100%",
      "--border": "210 8% 55%",
      "--muted": "210 8% 70%",
      "--muted-foreground": "210 10% 30%",
      "--ring": "0 75% 50%",
      "--glow-primary": "0 0 0 transparent",
      "--gradient-hero":
        "linear-gradient(180deg, hsl(210 8% 82%) 0%, hsl(210 8% 72%) 100%)",
    },
    wrapperClass: "font-mono",
    backdrop: "",
    headingFont: "'VT323', monospace",
    bodyFont: "'VT323', monospace",
    tileGradient:
      "linear-gradient(135deg, #d4d4d8 0%, #71717a 100%)",
    accentHex: "#dc2626",
    secondaryHex: "#1e293b",
  },

  // Nokia LCD
  snake: {
    id: "snake",
    name: "Snake",
    tagline: "Don't crash",
    vars: {
      "--background": "85 50% 55%",
      "--foreground": "85 60% 12%",
      "--card": "85 55% 62%",
      "--card-foreground": "85 60% 12%",
      "--primary": "85 70% 18%",
      "--primary-foreground": "85 50% 80%",
      "--accent": "85 60% 25%",
      "--accent-foreground": "85 50% 90%",
      "--border": "85 50% 35%",
      "--muted": "85 45% 48%",
      "--muted-foreground": "85 50% 22%",
      "--ring": "85 70% 18%",
      "--glow-primary": "0 0 0 transparent",
      "--gradient-hero":
        "radial-gradient(ellipse at center, hsl(85 55% 58%) 0%, hsl(85 50% 42%) 100%)",
    },
    wrapperClass: "font-pixel",
    backdrop:
      "background-image: repeating-linear-gradient(0deg, transparent 0 3px, rgba(0,0,0,0.04) 3px 4px);",
    headingFont: "'Press Start 2P', monospace",
    bodyFont: "'VT323', monospace",
    tileGradient:
      "linear-gradient(135deg, #9bbe5b 0%, #6b8e23 100%)",
    accentHex: "#1a2e05",
    secondaryHex: "#365314",
  },

  // 70s toy
  simon: {
    id: "simon",
    name: "Simon Says",
    tagline: "Repeat the pattern",
    vars: {
      "--background": "0 0% 8%",
      "--foreground": "0 0% 96%",
      "--card": "0 0% 12%",
      "--primary": "0 78% 45%",
      "--primary-foreground": "0 0% 100%",
      "--accent": "210 85% 55%",
      "--accent-foreground": "0 0% 100%",
      "--border": "0 0% 22%",
      "--muted": "0 0% 16%",
      "--muted-foreground": "0 0% 65%",
      "--ring": "0 80% 55%",
      "--glow-primary": "0 0 24px hsl(0 80% 55% / 0.45)",
      "--gradient-hero":
        "radial-gradient(circle at center, hsl(0 0% 14%) 0%, hsl(0 0% 4%) 100%)",
    },
    wrapperClass: "font-sans",
    backdrop: "",
    headingFont: "'Fredoka', system-ui, sans-serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    tileGradient:
      "conic-gradient(from 0deg, #dc2626 0deg 90deg, #facc15 90deg 180deg, #2563eb 180deg 270deg, #16a34a 270deg 360deg)",
    accentHex: "#dc2626",
    secondaryHex: "#16a34a",
  },

  // County fair
  whackamole: {
    id: "whackamole",
    name: "Whack-a-Mole",
    tagline: "Tap fast",
    vars: {
      "--background": "30 60% 25%",
      "--foreground": "45 90% 95%",
      "--card": "30 50% 30%",
      "--primary": "45 95% 55%",
      "--primary-foreground": "30 60% 15%",
      "--accent": "5 85% 55%",
      "--accent-foreground": "0 0% 100%",
      "--border": "30 40% 38%",
      "--muted": "30 45% 32%",
      "--muted-foreground": "45 50% 80%",
      "--ring": "45 95% 55%",
      "--glow-primary": "0 0 22px hsl(45 95% 55% / 0.5)",
      "--gradient-hero":
        "linear-gradient(180deg, hsl(30 60% 28%) 0%, hsl(25 65% 16%) 100%)",
    },
    wrapperClass: "font-sans",
    backdrop:
      "background-image: repeating-linear-gradient(90deg, hsl(30 65% 22% / 0.55) 0 32px, hsl(30 55% 28% / 0.55) 32px 64px);",
    headingFont: "'Fredoka', system-ui, sans-serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    tileGradient:
      "linear-gradient(135deg, #fbbf24 0%, #ea580c 100%)",
    accentHex: "#fbbf24",
    secondaryHex: "#dc2626",
  },
};

export function getTheme(id: GameThemeId): GameTheme {
  return GAME_THEMES[id] || GAME_THEMES.lobby;
}
