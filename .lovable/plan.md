

## Plan: Enhance Overall UI and UX

### Overview

Polish the entire app with better visual design, smoother interactions, and improved usability across the home screen, game lobby, and all three games.

### Changes

**1. Home Screen (`Index.tsx`)**
- Add a subtle animated background pattern (CSS grid dots or gradient mesh)
- Improve game cards with a staggered entrance animation
- Add a "version" or tagline in the footer with a subtle glow
- Better spacing and visual hierarchy

**2. Game Cards (`GameCard.tsx`)**
- Add arrow/chevron indicator on the right side for affordance
- Add a subtle gradient overlay on hover
- Improve the badge styling with a pill shape and border glow

**3. Game Lobby (`GameLobby.tsx`)**
- Add entrance animations to each screen state
- Improve the code display with a monospace grid of individual character boxes
- Add a pulsing connection indicator dot
- Better button hierarchy and spacing

**4. Battleship (`Battleship.tsx`)**
- Add row/column labels (A-J, 1-10) to grids for orientation
- Add a ship health tracker sidebar showing which ships are alive/sunk
- Improve the setup phase with a progress bar for ships placed
- Better cell sizing with `max-w` constraints so grids don't overflow
- Animated status banner with slide-in transitions
- Add water ripple effect on empty cells (subtle CSS animation)

**5. Tic Tac Toe (`TicTacToe.tsx`)**
- Add a score tracker (wins for X, O, draws) that persists across rounds
- Improve cell hover states with the current player's color preview
- Add a subtle grid line glow effect

**6. Connect Four (`ConnectFour.tsx`)**
- Add drop animation for pieces (already has some, enhance it)
- Add score tracker similar to TicTacToe
- Improve column hover indicator

**7. Global CSS (`index.css`)**
- Add new keyframe animations: `slide-up`, `scale-in`, `fade-in`, `ripple`
- Add a subtle dot-grid background pattern utility class
- Add CSS for row/column grid labels

**8. Settings Drawer (`SettingsDrawer.tsx`)**
- Add a theme color picker (accent color options)
- Improve visual styling with section dividers

### Scope

All changes are cosmetic/UX — no game logic modifications. Focus on making the app feel premium: smooth animations, clear visual feedback, and polished details.

