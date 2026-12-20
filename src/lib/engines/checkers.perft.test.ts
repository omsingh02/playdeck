import { describe, expect, it } from "vitest";
import { applyMove, initialState, legalMoves, type CheckersState } from "./checkers";

/**
 * Perft: how many different positions can the two players reach in N whole turns from the start?
 * A multi-jump counts as one turn. The totals are the published ones for English draughts (OEIS A133046,
 * Aart Bik's perft table), so matching them means forced capture, multi-jumps, jumped pieces leaving the board
 * as they are taken, and crowning ending a turn all agree with independent implementations.
 *
 * Depth 7 is as far as it goes: depth 8 (845,931 positions) only adds seconds to every run, which coverage
 * instrumentation turns into half a minute. Kings and promotion are covered by the oracle test in checkers.test.ts,
 * which asserts that its random games actually reach them.
 */
function finishedTurns(start: CheckersState): CheckersState[] {
  const seat = start.turn;
  const done: CheckersState[] = [];
  const walk = (state: CheckersState) => {
    for (const hop of legalMoves(state)) {
      const result = applyMove(state, {
        seat,
        fromRow: hop.from.row,
        fromCol: hop.from.col,
        toRow: hop.to.row,
        toCol: hop.to.col,
      });
      if ("reason" in result) throw new Error(`a legal hop was refused: ${result.reason}`);
      if (result.state.mustContinueFrom) walk(result.state);
      else done.push(result.state);
    }
  };
  walk(start);
  return done;
}

function perft(state: CheckersState, depth: number): number {
  if (depth === 0) return 1;
  let total = 0;
  for (const next of finishedTurns(state)) total += perft(next, depth - 1);
  return total;
}

describe("checkers engine: perft from the starting position", () => {
  const expected = [7, 49, 302, 1469, 7361, 36768, 179740];
  expected.forEach((count, i) => {
    it(`reaches ${count} positions after ${i + 1} whole turn${i === 0 ? "" : "s"}`, () => {
      expect(perft(initialState(), i + 1)).toBe(count);
    }, 60_000);
  });
});
