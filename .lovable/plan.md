

## Plan: Remove Scribble, Add Battleship Game

### Overview

Remove the Scribble drawing game and replace it with **Battleship** — a classic turn-based strategy game that fits perfectly with the existing P2P infrastructure. Players place ships on a hidden grid, then take turns firing at the opponent's grid to sink all their ships.

### Why Battleship

- Purely turn-based — ideal for P2P message passing
- Deep strategic gameplay with hidden information
- Works in both local (pass-and-play) and online modes
- Fits the existing 2-player game pattern

### Changes

**Remove:**
- Delete `src/components/games/Scribble.tsx`
- Remove all Scribble references from `src/pages/Index.tsx`

**Create `src/components/games/Battleship.tsx`:**
- **Setup phase**: Each player places 5 ships (sizes 5,4,3,3,2) on a 10x10 grid by tapping cells + toggling orientation
- **Battle phase**: Players alternate turns firing at opponent's grid; hits, misses, and sunk ships are tracked
- **Board rendering**: Two grids — your ships + incoming hits (top), your attacks on opponent (bottom)
- **Online mode**: Ships are placed locally, then moves are sent via `sendData`. Messages: `{ type: "ready", ships }`, `{ type: "fire", row, col }`, `{ type: "result", row, col, hit, sunk, shipName }`, `{ type: "reset" }`
- **Local mode**: Pass-and-play with a "pass device" screen between turns to hide boards
- **Win condition**: First to sink all 5 opponent ships wins
- Sound effects via existing `useGameEffects` hook
- Same prop interface as TicTacToe/ConnectFour (`onBack, isOnline, isHost, sendData, lastMessage`)

**Update `src/pages/Index.tsx`:**
- Replace Scribble import/card with Battleship
- Add `"battleship"` to `GameType` union, remove `"scribble"`
- Use `Crosshair` or `Target` icon from lucide-react
- Update game name mapping in lobby

