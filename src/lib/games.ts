import type { GameThemeId } from "@/lib/gameThemes";

export type GameId = Exclude<GameThemeId, "lobby">;

export interface GameMeta {
  id: GameId;
  /** URL slug — part of the shareable link. */
  slug: string;
  title: string;
  tagline: string;
  /** Longer sentence used for per-game page descriptions. */
  description: string;
  players: string;
  solo: boolean;
  /** Bento tile footprint. */
  size: "sm" | "md" | "lg";
}

export const GAMES: GameMeta[] = [
  {
    id: "battleship",
    slug: "battleship",
    title: "Battleship",
    tagline: "Sink the fleet",
    description:
      "Hide your fleet, call your shots and sink your opponent's ships before they find yours.",
    players: "2 players",
    solo: false,
    size: "lg",
  },
  {
    id: "snake",
    slug: "snake",
    title: "Snake",
    tagline: "Don't crash",
    description: "The handheld classic: eat, grow, and stay off your own tail as the speed climbs.",
    players: "Solo",
    solo: true,
    size: "md",
  },
  {
    id: "tictactoe",
    slug: "tic-tac-toe",
    title: "Tic Tac Toe",
    tagline: "Chalk it up",
    description: "Three in a row on a schoolyard chalkboard. Quick games, long rivalries.",
    players: "2 players",
    solo: false,
    size: "sm",
  },
  {
    id: "connectfour",
    slug: "connect-four",
    title: "Connect Four",
    tagline: "Drop & connect",
    description: "Drop discs into the rack and line up four before your opponent does.",
    players: "2 players",
    solo: false,
    size: "md",
  },
  {
    id: "simon",
    slug: "simon-says",
    title: "Simon Says",
    tagline: "Repeat the pattern",
    description: "Watch the lights, repeat the sequence, and see how long your memory holds.",
    players: "Solo",
    solo: true,
    size: "lg",
  },
  {
    id: "reversi",
    slug: "reversi",
    title: "Reversi",
    tagline: "Flip the board",
    description: "Sandwich your opponent's discs to flip them. Whoever owns the most discs wins.",
    players: "2 players",
    solo: false,
    size: "sm",
  },
  {
    id: "checkers",
    slug: "checkers",
    title: "Checkers",
    tagline: "Crown the king",
    description: "Jump, capture and crown your kings on a classic wooden board.",
    players: "2 players",
    solo: false,
    size: "md",
  },
  {
    id: "minesweeper",
    slug: "minesweeper",
    title: "Minesweeper",
    tagline: "Defuse the grid",
    description: "Read the numbers, flag the mines and clear the field without a single wrong tap.",
    players: "Solo",
    solo: true,
    size: "sm",
  },
  {
    id: "dotsandboxes",
    slug: "dots-and-boxes",
    title: "Dots & Boxes",
    tagline: "Claim every square",
    description: "Draw lines on notebook paper and close boxes to claim them as your own.",
    players: "2 players",
    solo: false,
    size: "md",
  },
  {
    id: "whackamole",
    slug: "whack-a-mole",
    title: "Whack-a-Mole",
    tagline: "Tap fast",
    description: "Thirty seconds, nine holes and a combo meter that rewards fast hands.",
    players: "Solo",
    solo: true,
    size: "sm",
  },
];

export const GAME_BY_SLUG: Record<string, GameMeta> = Object.fromEntries(
  GAMES.map((g) => [g.slug, g])
);

export const GAME_BY_ID: Record<GameId, GameMeta> = Object.fromEntries(
  GAMES.map((g) => [g.id, g])
) as Record<GameId, GameMeta>;

export const SITE_URL = "https://peerjs.lovable.app";
export const SITE_NAME = "Playdeck";
