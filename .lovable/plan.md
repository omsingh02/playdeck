

## Plan: Add Reversi (Othello) as 4th Game

### Overview
Add a fully playable Reversi/Othello game with local and online P2P support, following the same component patterns as TicTacToe and ConnectFour.

### Game Rules (for implementation)
- 8x8 board, two players (Black/White). Black goes first.
- Place a disc to sandwich opponent's discs in any direction (horizontal, vertical, diagonal) — sandwiched discs flip to your color.
- A move is only valid if it flips at least one opponent disc.
- If a player has no valid moves, their turn is skipped.
- Game ends when neither player can move. Player with more discs wins.

### Changes

**1. New file: `src/components/games/Reversi.tsx`**
- Same props interface as other games (`onBack`, `isOnline`, `isHost`, `sendData`, `lastMessage`)
- 8x8 grid board with disc pieces (Black = primary color, White = accent color)
- Core logic: `getValidMoves()`, `getFlippedDiscs()`, `makeMove()`
- Score display showing disc counts for each player
- Valid move indicators (subtle dots on playable cells)
- Flip animation on captured discs (CSS scale/rotate transition)
- Online sync via same message protocol (`type: "move" | "reset"`)
- Score tracker (wins across rounds), ambient music, game effects — same as other games
- Auto-skip turn when no valid moves available (with brief toast notification)

**2. Update `src/pages/Index.tsx`**
- Add `"reversi"` to `GameType` union
- Import `Reversi` component
- Add rendering case in `renderGame()`
- Add game name to `gameNames` record
- Add 4th `GameCard` with `Disc` icon and stagger-4 animation

### Technical Notes
- Reversi logic is self-contained — no external libraries needed
- Online mode uses refs for state (same pattern as the Battleship refactor) to avoid stale closures
- Board is compact enough to fit mobile screens without scrolling (8x8 with small cells)

