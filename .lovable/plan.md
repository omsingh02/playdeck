

## Plan: Fix Battleship Logic, Sync, and UX Issues

### Problems Identified

1. **Stale closures in online message handler** — The `useEffect` for `lastMessage` captures stale values of `myShipsForOnline`, `opponentShips`, `phase`, `isMyTurn` because they're not in the dependency array. This causes missed hits, wrong sunk detection, and turn sync issues.

2. **No game-over for the losing player** — When your ships are all sunk, the opponent gets "You win!" via the "result" message, but the loser never transitions to game-over. They just see "Your turn — fire!" while their fleet is destroyed.

3. **State variable overload** — `opponentGrid` serves dual purpose (local P2 grid AND online opponent grid built from received ships), causing subtle bugs.

4. **sendData called inside setState** — The "fire" handler calls `sendData` inside `setMyGrid`'s callback, which is fragile and can send results based on stale grid state.

5. **No optimistic feedback on fire** — After firing online, the attacker sees nothing until the result comes back, making it feel laggy.

6. **Missing dependency array entries** — The `lastMessage` useEffect is missing critical deps, React won't re-bind the handler with fresh state.

### Fix Approach

**Refactor online message handling to use refs for all mutable game state** so the single `lastMessage` effect always reads current values. Specifically:

- Store `myShipsForOnline` and `opponentShips` in refs alongside state
- Extract the fire-response logic out of `setMyGrid` — read grid via ref, compute result, then update state and send data separately
- Add losing-side game-over: when `allSunk` is true in the fire handler, transition the loser to gameover with "You lose!" and `playLose()`
- Add optimistic "pending" visual on fired cell while waiting for result
- Separate `opponentGrid` (online: built from received ships) from local P2 grid usage — use a dedicated `localP2Grid` state for local mode
- Fix the dependency array on the `lastMessage` useEffect (or convert to ref-based reads so deps don't matter)

### Changes

**`src/components/games/Battleship.tsx`** — Full refactor of state management:

- Add refs: `myGridRef`, `myShipsRef`, `opponentShipsRef` that mirror their state counterparts
- Rewrite `lastMessage` useEffect to read from refs instead of closed-over state
- Move `sendData` call out of `setMyGrid` callback
- Add `"pending"` cell state for optimistic fire feedback
- Handle losing condition: when receiving "fire" and all ships sunk, transition to gameover with "You lose!"
- Rename `opponentGrid` → `localP2Grid` for local mode; keep `opponentGrid` only for online opponent's revealed grid
- Add a brief hit/miss toast or status flash after each shot for clarity

