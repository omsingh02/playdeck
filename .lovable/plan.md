## Battleship — "War Room" Overhaul

Goal: a Battleship that *feels* like a naval command terminal — blueprint grids, sonar pings, radar sweeps, satisfying ship-sinking moments — with pixel-perfect responsive layout, zero jank, and an audio palette so good it's addictive.

### 1. Visual identity (deepen the existing "naval" theme)

- **Color palette** (scoped via `GameShell` theme; tokens in `gameThemes.ts`):
  - Background: deep midnight navy → abyss gradient (`#04111d → #0a2540`)
  - Grid surface: brushed cyan blueprint (`#0e2a3f`) with 1px grid lines (`hsl(190 80% 60% / 0.12)`)
  - Primary (sonar): cyan `#22d3ee`
  - Hit: amber-orange ember `#ff7a3d`; Sunk: deep crimson `#dc2626` with smoke
  - Miss: cool steel `#6b8aa3`
- **Typography**: `Rajdhani` (semi-condensed, military) for headings & coords; `JetBrains Mono` for HUD numbers/coords. Already loaded via Google Fonts in hub theme set — extend.
- **Textures** (CSS only, no images): repeating linear-gradient blueprint hatching + subtle noise via SVG data-URI background; rivets via radial-gradient dots at intersections.
- **Cell states** (custom, not shadcn defaults):
  - Empty water: faint animated sonar shimmer (`@keyframes water` 8s, low CPU — single gradient transform on the grid wrapper, NOT per cell)
  - Hover (firing): crosshair SVG overlay scales in, cyan ring pulses once
  - Pending: sonar ping ring expands + fades (700ms)
  - Hit: amber radial burst → ember-glow that settles into a charred mark with smoke wisp (SVG, single instance per cell)
  - Miss: white splash droplet, ripples outward then settles to a small steel dot
  - Sunk: full ship outline drawn over its cells in crimson with a slow "listing" tilt animation

### 2. Layout & responsive system

Two distinct layouts, switched at `lg` breakpoint, both driven by a CSS Grid shell (no JS measurement).

**Mobile (`< 1024px`)**
```text
┌─────────────────────────────┐
│ ◀  BATTLESHIP        ⚙      │  56px header (sticky, blurs on scroll)
├─────────────────────────────┤
│  STATUS BAR (turn + flash)  │  44px
├─────────────────────────────┤
│  ENEMY WATERS  [primary]    │  full-width square grid
│  ┌────────────────────┐     │  uses min(100vw - 32px, 92svh - 280px)
│  │     10×10 grid     │     │  so it ALWAYS fits without scroll
│  └────────────────────┘     │
├─────────────────────────────┤
│  YOUR FLEET (mini)          │  fixed 120px tall, horizontally scaled
│  + fleet health pips inline │
├─────────────────────────────┤
│  Rotate · Random · Ready    │  setup-only action bar
└─────────────────────────────┘
```

**Desktop (`≥ 1024px`)**
```text
┌──────────────────────────────────────────────────────────┐
│ ◀  BATTLESHIP — WAR ROOM            turn indicator   ⚙  │
├─────────────┬─────────────────────────┬──────────────────┤
│ FLEET PANEL │   ENEMY WATERS          │  YOUR FLEET     │
│ (your hp)   │   primary, ~min(56vh,   │  secondary,     │
│ + ship list │   520px) square         │  ~min(40vh,     │
│ + sunk log  │                         │   400px) square │
│ 280px       │   center column flexes  │  320px          │
└─────────────┴─────────────────────────┴──────────────────┘
```

Sizing rules:
- Grid cell size = `clamp(22px, 7.6vw, 52px)` on mobile, `clamp(32px, 4.2vw, 48px)` on desktop.
- Row/col labels share the cell `1fr` track via CSS subgrid so labels & cells *never* misalign (current bug: hand-tuned `marginTop: 12px`).
- All paddings on a 4px scale; container max-width `min(1280px, 100vw - 32px)`.
- Use `dvh`/`svh` units, not `vh`, so mobile browser chrome doesn't clip the grid.
- `touch-action: manipulation` on cells to kill 300ms tap delay.

### 3. UX flows — fix every wrinkle

- **Setup**:
  - Auto-rotate hint chip appears for 2s on first ship.
  - **"Random Fleet"** button — instantly places all 5 ships; satisfying staggered drop animation.
  - **Drag-to-place** on touch (long-press → drag preview); tap-tap still works.
  - Rotate via: button, `R` key, or two-finger tap.
  - Hover/drag preview tints invalid placements crimson (currently just hides — confusing).
  - Undo last placement (back-arrow at top of action bar).
  - Progress: replace shadcn `Progress` with custom blueprint segmented bar (5 segments = 5 ships).
- **Pass-and-play handoff**: full-screen blackout with a swipe-up gesture to reveal — eliminates the awkward "click I'm ready" reveal when the next player is looking.
- **Battle**:
  - Sticky **turn indicator** with countdown ring (10s soft timer, visual only — never auto-skips, just nudges).
  - **Crosshair follows finger/cursor** with a smooth `transform` (no React state — direct DOM via `requestAnimationFrame` on the grid wrapper).
  - Long-press a fired cell to see coordinate label tooltip ("C-7: Miss").
  - **Fleet status drawer** on mobile — bottom sheet, drag-up to expand (uses `vaul` if available, else a CSS-only sheet).
  - Last-shot marker: gold ring on the most recent fire so players never lose track.
- **Game over**:
  - Replay of winning shot (1.2s zoom + slow-mo sunk animation) before showing the screen.
  - Stats: shots fired, accuracy %, ships sunk, longest hit streak.
- **Online**:
  - Disconnect banner with reconnect spinner.
  - "Opponent is placing ships…" animated dots (currently silent dead time).
  - Pending shot has a 6s timeout → rolls back with a "Lost connection to firing pin" toast.

### 4. Audio — make it addictive

All synthesized via existing Web Audio context (no new assets). Add `src/lib/battleshipAudio.ts`:

- **Sonar ping**: 880Hz sine, 200ms decay, on hover-tick (debounced 90ms)
- **Fire launch**: filtered noise sweep 2000→200Hz over 300ms (the "fwooom")
- **Splash (miss)**: short noise burst + low-pass + tiny pitch warble
- **Hit**: layered explosion — 60Hz sine thump + filtered noise + metallic clang (square wave 2.4kHz, 80ms)
- **Sunk**: descending minor 3rd horn (sawtooth, 2 oscillators detuned 7c) + low rumble
- **Win**: triumphant 4-note brass motif (Bb major)
- **Lose**: solemn 2-note minor descent
- **Ambient bed**: keep `tense` mood; add a subtle 0.06 gain "ocean low rumble" (filtered brown noise at -36dB) that ducks during SFX via a shared `gainNode`.
- All SFX share one `AudioContext`, pre-warmed on first interaction (mobile autoplay).

### 5. Performance

- **Grid render**: split into a single memoized `<BoardGrid cells={...} />` that does the 100-cell map; each cell is a `memo`'d component keyed by `r*10+c`. Hover state moves out of React entirely — track via CSS `:has()` and a `data-hover` attribute on the grid container set by a single `pointermove` handler (no per-cell state updates).
- **No per-cell event handlers** — single delegated `onClick` on the grid wrapper reads `data-r` / `data-c` from `event.target.closest('[data-cell]')`.
- **No re-renders on `statusFlash`** — moved into a sibling component that subscribes via a tiny zustand store, so the boards don't re-render on flash.
- **Animations**: pure CSS `@keyframes` + GPU transforms (`transform`, `opacity` only). No layout-thrashing properties.
- **Ambient water shimmer**: animate the grid's `background-position`, not each cell.
- **Refs over state** for hover preview in setup (`useRef<[number,number][]>`); the preview overlay is one absolute-positioned SVG that re-paints via `requestAnimationFrame`, not React state.
- **Reduced-motion** branch: disables shimmer, ripple, smoke; keeps essential feedback.

### 6. Accessibility

- Keyboard: arrow keys move a focus crosshair, Enter/Space fires, `R` rotates.
- ARIA: `role="grid"`, each cell `role="gridcell"` with `aria-label="Enemy waters C7, unfired"` / `"hit"` / `"miss"`.
- Live region announces "Hit! Cruiser sunk." for screen readers.
- Color-blind safe: hit/miss/sunk also differ in *shape* (burst / dot / outline), not only color.

### Files

**Edit**
- `src/components/games/Battleship.tsx` — split into orchestrator + subcomponents below
- `src/lib/gameThemes.ts` — refine `battleship` theme tokens (palette, fonts)
- `src/index.css` — add Battleship-scoped keyframes (`sonar-ping`, `water-shimmer`, `ember-burn`, `splash`, `ship-list`)

**New**
- `src/components/games/battleship/BoardGrid.tsx` — memoized 10×10 with delegated events
- `src/components/games/battleship/Cell.tsx` — memo'd cell, pure presentational
- `src/components/games/battleship/SetupPanel.tsx` — placement UI, Random Fleet, undo
- `src/components/games/battleship/BattleHUD.tsx` — turn indicator, last-shot, stats
- `src/components/games/battleship/FleetStatus.tsx` — ship hp list + bottom sheet on mobile
- `src/components/games/battleship/PassScreen.tsx` — swipe-to-reveal handoff
- `src/components/games/battleship/GameOverScreen.tsx` — replay + stats
- `src/components/games/battleship/useBattleshipState.ts` — reducer + online message handling extracted from the giant component
- `src/components/games/battleship/useBattleshipAudio.ts` — synthesized SFX
- `src/components/games/battleship/icons.tsx` — SVG ship outlines (carrier, battleship, cruiser, sub, destroyer)

### Out of scope
- AI opponent (single-player vs CPU)
- Persistent stats / leaderboards
- New game modes (salvo, advanced rules)
- Changing the hub tile design (only the in-game experience)

After approval I will implement everything above in one pass.