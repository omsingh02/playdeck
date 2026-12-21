// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { recordHighScore, safeGetNumber } from "@/lib/storage";
import {
  GRID,
  INITIAL_TICK_MS,
  MIN_TICK_MS,
  createSnakeState,
  enqueueDir,
  randomFood,
  step,
  tickMsForScore,
  type Pos,
  type SnakeState,
} from "./snake";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

function fullBoardExcept(gap: Pos): Pos[] {
  const cells: Pos[] = [];
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (r === gap.r && c === gap.c) continue;
      cells.push({ r, c });
    }
  }
  return cells;
}

describe("snake engine", () => {
  it("creates a 3-segment snake moving right with food off the snake", () => {
    const state = createSnakeState(() => 0);
    expect(state.snake).toEqual([
      { r: 10, c: 10 },
      { r: 10, c: 9 },
      { r: 10, c: 8 },
    ]);
    expect(state.dir).toBe("right");
    expect(state.score).toBe(0);
    expect(state.status).toBe("playing");
    expect(state.food).not.toBeNull();
    expect(state.snake.some((s) => s.r === state.food!.r && s.c === state.food!.c)).toBe(false);
  });

  it("rejects direct 180-degree reversal and duplicate directions", () => {
    const state = createSnakeState(() => 0);
    expect(enqueueDir(state, "left")).toBe(state);
    expect(enqueueDir(state, "right")).toBe(state);
    const turned = enqueueDir(state, "up");
    expect(turned.queue).toEqual(["up"]);
    // Opposite of the queued direction is rejected too.
    expect(enqueueDir(turned, "down")).toBe(turned);
    // Queue caps at 2 pending turns.
    const two = enqueueDir(turned, "left");
    expect(two.queue).toEqual(["up", "left"]);
    expect(enqueueDir(two, "down")).toBe(two);
  });

  it("turns cleanly across two ticks when two quick perpendicular keys arrive", () => {
    const state = createSnakeState(() => 0);
    const queued = enqueueDir(enqueueDir(state, "up"), "left");
    const first = step(queued);
    expect(first.state.dir).toBe("up");
    expect(first.state.snake[0]).toEqual({ r: 9, c: 10 });
    const second = step(first.state);
    expect(second.state.dir).toBe("left");
    expect(second.state.snake[0]).toEqual({ r: 9, c: 9 });
  });

  it("skips a pre-injected opposite direction in the queue", () => {
    const tampered: SnakeState = { ...createSnakeState(() => 0), queue: ["left"] };
    const next = step(tampered);
    expect(next.state.dir).toBe("right");
    expect(next.state.snake[0]).toEqual({ r: 10, c: 11 });
  });

  it("grows, increments score, and spawns food outside the snake when eating", () => {
    const state: SnakeState = {
      ...createSnakeState(() => 0),
      food: { r: 10, c: 11 },
    };
    const { state: next, ate } = step(state, undefined, () => 0);
    expect(ate).toBe(true);
    expect(next.score).toBe(1);
    expect(next.snake).toHaveLength(4);
    expect(next.snake[0]).toEqual({ r: 10, c: 11 });
    expect(next.food).not.toBeNull();
    expect(next.snake.some((s) => s.r === next.food!.r && s.c === next.food!.c)).toBe(false);
  });

  it("ends the game on wall collision across all four edges", () => {
    const cases: { head: Pos; dir: SnakeState["dir"] }[] = [
      { head: { r: 0, c: 5 }, dir: "up" },
      { head: { r: GRID - 1, c: 5 }, dir: "down" },
      { head: { r: 5, c: 0 }, dir: "left" },
      { head: { r: 5, c: GRID - 1 }, dir: "right" },
    ];
    for (const { head, dir } of cases) {
      const state: SnakeState = {
        snake: [head],
        food: { r: 10, c: 10 },
        dir,
        queue: [],
        score: 0,
        status: "playing",
      };
      expect(step(state).state.status).toBe("over");
    }
  });

  it("ends the game on self collision but allows stepping into the vacating tail tip", () => {
    const selfHit: SnakeState = {
      snake: [
        { r: 5, c: 5 },
        { r: 5, c: 6 },
        { r: 6, c: 6 },
        { r: 6, c: 5 },
        { r: 6, c: 4 },
      ],
      food: { r: 0, c: 0 },
      dir: "down",
      queue: [],
      score: 0,
      status: "playing",
    };
    expect(step(selfHit).state.status).toBe("over");

    // 2x2 loop: moving onto the tail tip is legal when not eating.
    const tailLoop: SnakeState = {
      snake: [
        { r: 5, c: 5 },
        { r: 5, c: 6 },
        { r: 6, c: 6 },
        { r: 6, c: 5 },
      ],
      food: { r: 0, c: 0 },
      dir: "down",
      queue: [],
      score: 0,
      status: "playing",
    };
    const next = step(tailLoop);
    expect(next.state.status).toBe("playing");
    expect(next.state.snake[0]).toEqual({ r: 6, c: 5 });
  });

  it("keeps tick speed monotonically non-increasing and floored at MIN_TICK_MS", () => {
    let prev = tickMsForScore(0);
    expect(prev).toBe(INITIAL_TICK_MS);
    for (let score = 1; score <= 100; score++) {
      const ms = tickMsForScore(score);
      expect(ms).toBeLessThanOrEqual(prev);
      expect(ms).toBeGreaterThanOrEqual(MIN_TICK_MS);
      prev = ms;
    }
    expect(tickMsForScore(100)).toBe(MIN_TICK_MS);
  });

  it("returns null food and wins cleanly when the snake fills the board", () => {
    const gap = { r: 0, c: 0 };
    const body = fullBoardExcept(gap);
    // Ensure head is adjacent to (0, 0) so stepping left eats the last cell.
    const headIdx = body.findIndex((p) => p.r === 0 && p.c === 1);
    const [head] = body.splice(headIdx, 1);
    const state: SnakeState = {
      snake: [head, ...body],
      food: gap,
      dir: "left",
      queue: [],
      score: GRID * GRID - 2,
      status: "playing",
    };
    const { state: next, ate } = step(state);
    expect(ate).toBe(true);
    expect(next.status).toBe("won");
    expect(next.food).toBeNull();
    expect(next.snake).toHaveLength(GRID * GRID);
    expect(randomFood(next.snake)).toBeNull();
    // Subsequent steps on a finished game are no-ops.
    expect(step(next).state).toBe(next);
  });

  it("never picks an occupied cell even with a constant RNG", () => {
    const snake = createSnakeState(() => 0).snake;
    const food = randomFood(snake, () => 0);
    expect(food).toEqual({ r: 0, c: 0 });
    expect(snake.some((s) => s.r === food!.r && s.c === food!.c)).toBe(false);
  });

  it("accepts a queuedDir directly in step()", () => {
    const state = createSnakeState(() => 0);
    const next = step(state, "down");
    expect(next.state.dir).toBe("down");
    expect(next.state.snake[0]).toEqual({ r: 11, c: 10 });
  });

  it("regression (phase 001): round 2 score 3 never overwrites round 1 high score 5", () => {
    const key = "snake-highscore";
    // Round 1 reaches score 5 and ends.
    let round1: SnakeState = { ...createSnakeState(() => 0), snake: [{ r: 0, c: 5 }], dir: "up", score: 5, food: { r: 10, c: 10 } };
    round1 = step(round1).state;
    expect(round1.status).toBe("over");
    expect(recordHighScore(key, round1.score)).toBe(5);
    expect(safeGetNumber(key)).toBe(5);

    // Round 2 reaches score 3 and ends.
    let round2: SnakeState = { ...createSnakeState(() => 0), snake: [{ r: 0, c: 5 }], dir: "up", score: 3, food: { r: 10, c: 10 } };
    round2 = step(round2).state;
    expect(round2.status).toBe("over");
    expect(recordHighScore(key, round2.score)).toBe(5);
    expect(safeGetNumber(key)).toBe(5);
  });
});
