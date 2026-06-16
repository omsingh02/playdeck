## Plan: Personality, Polish & Performance Pass

Goal: every game looks and feels like its own product (not a re-skin of the same shell), the home screen is a real arcade hub, all flows are tightened, and it performs well on mobile + desktop.

---

### 1. Per-game visual identity (the big one)

Each game gets its own theme object: palette (HSL tokens), font pair, background texture, board surface, piece style, accent sound palette, and motion language. Themes are scoped via a wrapper component (`<GameTheme id="snake">`) that sets CSS variables on a root container so existing semantic tokens (`--primary`, `--accent`, `--card`, `--background`) re-route per game without touching component code.

**Themes:**


| Game         | Identity                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------- |
| Tic Tac Toe  | Chalk-on-slate. Hand-drawn marks, paper-grain bg, Caveat font for X/O, soft pastel chalk |
| Connect Four | Plastic arcade cabinet. Glossy red/yellow discs, wood-frame board, drop physics + thunk  |
| Battleship   | Naval war-room. Blueprint grid, monospace JetBrains Mono, sonar pings, amber CRT readout |
| Reversi      | Casino felt table. Deep green felt texture, ivory/onyx discs with shine, serif numerals  |
| Checkers     | Carved wood board. Warm walnut + cream squares, beveled pieces, brass crown for kings    |
| Dots & Boxes | Graph-paper notebook. Cream paper, blue grid lines, pencil strokes, Patrick Hand font    |
| Minesweeper  | Retro Win95 terminal. Classic gray bevels, red LED counter, MS Sans-style font           |
| Snake        | Nokia 3310 LCD. Pea-green background, pixel font (Press Start 2P), monochrome blocks     |
| Simon Says   | 70s toy. Glossy plastic quarters (R/G/B/Y), chrome center, big rounded display           |
| Whack-a-Mole | County fair. Wood plank background, canvas-tent stripe header, festive yellow/red        |


Implementation:

- New `src/lib/gameThemes.ts` — one record per game with `tokens` (CSS var overrides), `fontClass`, `bgClass`, `boardClass`.
- New `src/components/GameShell.tsx` — wraps every game render. Provides themed header (back button, game title with themed type, score slot, settings), themed background, and applies the theme's CSS vars + font import.
- Fonts loaded on demand via per-theme `<link>` injection (only the chosen game's font hits the network).
- New asset SVGs in `src/assets/themes/` for textures (felt, wood, paper, blueprint, LCD scanlines). All inline SVG, no external images.
- Each game file refactored to consume `GameShell` instead of building its own header/back row. Internal pieces (cells, discs, marks) read the theme via a small `useGameTheme()` hook to pick variant rendering (e.g. TicTacToe renders chalk SVG marks vs. plain X/O).

---

### 2. Arcade hub (replace uniform GameCard grid)

Replace the vertical stack of identical cards with a **Bento arcade grid** that previews each game's actual look.

- 10 tiles, mixed sizes (2 large "featured" tiles, rest small), responsive: 1-col mobile (varied heights), 2-col tablet, 3-col desktop.
- Each tile is a **mini-diorama**: themed background + a tiny stylized board preview (e.g. Snake tile shows a green LCD with a curled snake; Battleship tile shows a blueprint grid with a target reticle; Simon tile shows the 4 quarters lit in sequence).
- Hover/tap: tile lifts, mini-board animates (snake slithers, disc drops, mole pops), background gains a subtle parallax glow in that game's accent color.
- Header redesigned: animated logo mark, tagline, settings + a small "10 games" stat. Footer trimmed.
- New `src/components/HubTile.tsx` + 10 tiny `src/components/hub-previews/*.tsx` (pure SVG/CSS, no game logic).

---

### 3. Flow fixes

- **Back navigation:** unify all games to use `GameShell`'s back button which calls `onBack`, which now also resets game-local state (currently a few games keep stale state across re-entries due to the lobby skip).
- **Single-player lobby skip race:** `handleSelectGame` sets state in two `setState` calls — fine, but the lobby flickers on slow renders. Collapse to one transition object `{ game, mode }` to avoid the intermediate paint.
- **Disconnect on Home:** ensure `peer.disconnect()` is debounced/idempotent so rapid back-taps don't throw (`usePeer` audit).
- **Ambient music:** stop + dispose AudioContext on game unmount (currently leaks between games — verify in `useAmbientMusic`); fade out 300ms instead of hard-cut.
- **Online "start" message:** only handle when `currentGame !== "lobby"` to ignore stray packets after disconnect.
- **Mobile lobby code input:** add `inputMode="text"` + `autoCapitalize="characters"` + autofocus; share-code uses `navigator.share` when available.
- **Settings drawer:** add per-game theme preview toggle (light/dark) and a master "reduce motion" switch that disables float/ripple/parallax for accessibility + perf.

---

### 4. Performance pass

- Wrap each game component in `React.memo` and stabilize `commonProps` in `Index.tsx` with `useMemo` to stop re-rendering all games on every peer message.
- `usePeer` callback in Index is recreated each render → wrap in `useCallback` and memoize derived values.
- Tile previews use CSS animations (not JS rAF) and `prefers-reduced-motion` respected.
- Lazy-load every game with `React.lazy` + `Suspense` (themed skeleton). Cuts initial JS bundle ~60-70%.
- Replace google-fonts `<link>` for all fonts with `font-display: swap` and only preload the hub fonts; per-game fonts injected on entry.
- Audit Snake/WhackAMole `setTimeout` loops — replace with single `requestAnimationFrame` driver, store mutable state in refs.
- Move large static arrays (boards, mine maps) out of render bodies.
- Add `content-visibility: auto` to off-screen hub tiles.

---

### 5. Mobile + desktop layout

- Hub: 1 / 2 / 3 col responsive bento, tap targets ≥48px, safe-area padding (`env(safe-area-inset-*)`).
- Games: every board uses `min(100vw - padding, max-board-px)` so it never overflows; controls dock to bottom on mobile, side panel on desktop ≥1024px (e.g. Battleship gets a desktop side rail with fleet status instead of stacked).
- `GameShell` header collapses to compact on scroll on mobile.

---

### Files

**New**

- `src/lib/gameThemes.ts`
- `src/components/GameShell.tsx`
- `src/components/HubTile.tsx`
- `src/components/hub-previews/{TicTacToe,ConnectFour,Battleship,Reversi,Checkers,DotsAndBoxes,Minesweeper,Snake,Simon,WhackAMole}Preview.tsx`
- `src/hooks/useGameTheme.ts`
- `src/assets/themes/` (inline SVG textures as TS exports)

**Edited**

- `src/pages/Index.tsx` — bento hub, lazy games, memoized props, transition object
- `src/components/GameLobby.tsx` — themed via GameShell, share API, input polish
- `src/components/SettingsDrawer.tsx` — reduce-motion + theme controls
- `src/hooks/useAmbientMusic.ts` — proper teardown + fade
- `src/hooks/usePeer.ts` — idempotent disconnect guard
- All 10 game files in `src/components/games/` — adopt `GameShell`, read theme, theme-specific piece rendering, desktop side-rail where applicable
- `src/index.css` — theme variable defaults, texture utilities, reduce-motion overrides
- `tailwind.config.ts` — register new font families

### Out of scope

- AI opponents, stats/leaderboards, new games, account/cloud sync — none of these were asked for.

### Risks

- This is a wide change (every game file touched). I'll keep game logic untouched and only swap presentation + headers, so multiplayer protocols stay intact.
- Theming via CSS variables on a wrapper means components that read tokens at module scope (none currently) would need updating — verified none do.