

## Plan: Add 3 New Games

Add **Checkers**, **Minesweeper**, and **Snake** to bring the total to 7 games. Each follows the existing component pattern with local + online P2P support (except Snake which is single-player, and Minesweeper which is single-player).

### New Games

**1. Checkers (`src/components/games/Checkers.tsx`)**
- 8x8 board, red vs black pieces, standard rules (diagonal movement, mandatory jumps, kinging)
- Click-to-select then click-to-move interaction
- Valid move highlighting, king crown indicator
- Full P2P online support via existing message protocol
- Ambient music mood: `strategic`

**2. Minesweeper (`src/components/games/Minesweeper.tsx`)**
- 9x9 grid, 10 mines (beginner difficulty)
- Left-click to reveal, long-press/right-click to flag
- Flood-fill for empty cells, mine counter, timer
- Single-player only (no online mode) — lobby skips straight to game
- Ambient music mood: `tense`

**3. Snake (`src/components/games/Snake.tsx`)**
- Classic snake game on a grid, swipe/arrow key controls
- Growing snake, random food spawns, score tracking, increasing speed
- Single-player only — lobby skips straight to game
- Ambient music mood: `upbeat`

### Integration Changes

**`src/pages/Index.tsx`**
- Extend `GameType` union with `"checkers" | "minesweeper" | "snake"`
- Import and render all 3 new components
- Add 3 new `GameCard` entries with appropriate icons (`Crown`, `Bomb`, `Worm` from lucide)
- For single-player games, lobby shows only "Play" button (no online option)

**`src/components/GameLobby.tsx`**
- Add a `singlePlayerOnly` prop; when true, hide the online/host/join options and show only a "Play" button

**`src/hooks/useAmbientMusic.ts`**
- No changes needed — `strategic`, `tense`, and `upbeat` moods already exist

### Scope
- 3 new game files, updates to Index.tsx and GameLobby.tsx
- Checkers has full online support; Minesweeper and Snake are single-player
- All games include score tracking, sound effects, and ambient music

