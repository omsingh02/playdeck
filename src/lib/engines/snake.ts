export const GRID = 20;
export const INITIAL_TICK_MS = 170;
export const MIN_TICK_MS = 65;
export const SPEED_STEP_MS = 4;
export const MAX_QUEUE_LEN = 2;

export interface Pos {
  r: number;
  c: number;
}

export type Dir = "up" | "down" | "left" | "right";
export type SnakeStatus = "playing" | "won" | "over";

export interface SnakeState {
  snake: Pos[];
  food: Pos | null;
  dir: Dir;
  queue: Dir[];
  score: number;
  status: SnakeStatus;
}

export interface StepResult {
  state: SnakeState;
  ate: boolean;
}

export type Rng = () => number;

export const DIRS: Record<Dir, Pos> = {
  up: { r: -1, c: 0 },
  down: { r: 1, c: 0 },
  left: { r: 0, c: -1 },
  right: { r: 0, c: 1 },
};

export const OPPOSITE: Record<Dir, Dir> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

export function tickMsForScore(score: number): number {
  return Math.max(MIN_TICK_MS, INITIAL_TICK_MS - score * SPEED_STEP_MS);
}

/**
 * Picks an empty cell uniformly using `rng`, or returns `null` when the snake
 * occupies the entire board (preventing an infinite retry loop on a full grid).
 */
export function randomFood(snake: Pos[], rng: Rng = Math.random): Pos | null {
  const occupied = new Set(snake.map((s) => `${s.r},${s.c}`));
  const free: Pos[] = [];
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (!occupied.has(`${r},${c}`)) free.push({ r, c });
    }
  }
  if (free.length === 0) return null;
  const idx = Math.floor(rng() * free.length);
  return free[idx];
}

export function createSnakeState(rng: Rng = Math.random): SnakeState {
  const snake: Pos[] = [
    { r: 10, c: 10 },
    { r: 10, c: 9 },
    { r: 10, c: 8 },
  ];
  return {
    snake,
    food: randomFood(snake, rng),
    dir: "right",
    queue: [],
    score: 0,
    status: "playing",
  };
}

export function enqueueDir(state: SnakeState, next: Dir): SnakeState {
  const last = state.queue.length > 0 ? state.queue[state.queue.length - 1] : state.dir;
  if (next === last || next === OPPOSITE[last]) return state;
  if (state.queue.length >= MAX_QUEUE_LEN) return state;
  return { ...state, queue: [...state.queue, next] };
}

/**
 * Advances the snake one tick. If `queuedDir` is supplied it is validated and
 * appended to the queue before the next queued turn is consumed.
 */
export function step(
  state: SnakeState,
  queuedDir?: Dir,
  rng: Rng = Math.random,
): StepResult {
  if (state.status !== "playing") return { state, ate: false };

  const withQueued = queuedDir ? enqueueDir(state, queuedDir) : state;
  let dir = withQueued.dir;
  const queue = [...withQueued.queue];
  if (queue.length > 0) {
    const next = queue.shift()!;
    if (next !== OPPOSITE[dir]) dir = next;
  }

  const delta = DIRS[dir];
  const snake = withQueued.snake;
  const head: Pos = { r: snake[0].r + delta.r, c: snake[0].c + delta.c };

  if (head.r < 0 || head.r >= GRID || head.c < 0 || head.c >= GRID) {
    return { state: { ...withQueued, dir, queue, status: "over" }, ate: false };
  }
  // Exclude the tail tip because it vacates on a non-eating step; food never spawns on the snake.
  for (let i = 0; i < snake.length - 1; i++) {
    if (snake[i].r === head.r && snake[i].c === head.c) {
      return { state: { ...withQueued, dir, queue, status: "over" }, ate: false };
    }
  }

  const ate = withQueued.food !== null && head.r === withQueued.food.r && head.c === withQueued.food.c;
  const newSnake: Pos[] = [head, ...(ate ? snake : snake.slice(0, -1))];

  if (!ate) {
    return {
      state: { ...withQueued, snake: newSnake, dir, queue },
      ate: false,
    };
  }

  const score = withQueued.score + 1;
  const food = randomFood(newSnake, rng);
  return {
    state: {
      snake: newSnake,
      food,
      dir,
      queue,
      score,
      status: food === null ? "won" : "playing",
    },
    ate: true,
  };
}
