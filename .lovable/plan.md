

## Plan: Add 3 More Games

Current games: Tic Tac Toe, Connect Four, Battleship, Reversi, Checkers, Minesweeper, Snake (7 total). Adding 3 more to bring it to 10.

### New Games

**1. Simon Says (`src/components/games/SimonSays.tsx`)** — Single-player
- Memory game: watch a growing sequence of colored button flashes, then repeat it
- 4 colored quadrants (like the classic toy), each with a distinct tone
- Progressive difficulty — sequence grows by 1 each round
- High score tracking via localStorage
- Ambient mood: `chill`

**2. Whack-a-Mole (`src/components/games/WhackAMole.tsx`)** — Single-player
- 3x3 grid of holes; moles pop up randomly for a limited time
- 30-second timed rounds, score = moles whacked
- Speed increases over time
- High score tracking via localStorage
- Ambient mood: `upbeat`

**3. Dots and Boxes (`src/components/games/DotsAndBoxes.tsx`)** — 2-player (local + online)
- 5x5 dot grid; players take turns drawing lines between adjacent dots
- Completing a box earns a point and an extra turn
- Full P2P online support using existing message protocol
- Ambient mood: `strategic`

### Integration Changes

**`src/pages/Index.tsx`**
- Extend `GameType` with `"simon" | "whackamole" | "dotsandboxes"`
- Add `"simon"` and `"whackamole"` to `SINGLE_PLAYER_GAMES`
- Import components, add `GameCard` entries with icons (`Brain`, `Target`, `Grid2X2` from lucide)
- Add render cases and game names

**`src/hooks/useAmbientMusic.ts`**
- No changes needed — existing moods cover all new games

### Scope
- 3 new game component files
- Update Index.tsx with new game entries
- ~250-350 lines per game component

