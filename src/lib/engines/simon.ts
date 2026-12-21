export const PAD_COUNT = 4;

export type SimonStatus = "idle" | "showing" | "input" | "gameover";

export interface SimonState {
  sequence: number[];
  playerIdx: number;
  score: number;
  status: SimonStatus;
}

export interface SimonPressResult {
  state: SimonState;
  correct: boolean;
  roundCleared: boolean;
}

export type Rng = () => number;

function pickPad(rng: Rng): number {
  return Math.floor(rng() * PAD_COUNT);
}

export function sequenceSpeedMs(length: number): number {
  return Math.max(180, 420 - length * 12);
}

export function createSimonState(): SimonState {
  return { sequence: [], playerIdx: 0, score: 0, status: "idle" };
}

export function startSimon(rng: Rng = Math.random): SimonState {
  return { sequence: [pickPad(rng)], playerIdx: 0, score: 0, status: "showing" };
}

export function finishShowing(state: SimonState): SimonState {
  if (state.status !== "showing") return state;
  return { ...state, status: "input", playerIdx: 0 };
}

export function pressSimon(
  state: SimonState,
  pad: number,
  rng: Rng = Math.random,
): SimonPressResult {
  if (state.status !== "input") {
    return { state, correct: false, roundCleared: false };
  }
  if (pad !== state.sequence[state.playerIdx]) {
    return {
      state: { ...state, status: "gameover" },
      correct: false,
      roundCleared: false,
    };
  }
  const nextIdx = state.playerIdx + 1;
  if (nextIdx >= state.sequence.length) {
    return {
      state: {
        sequence: [...state.sequence, pickPad(rng)],
        playerIdx: 0,
        score: state.sequence.length,
        status: "showing",
      },
      correct: true,
      roundCleared: true,
    };
  }
  return {
    state: { ...state, playerIdx: nextIdx },
    correct: true,
    roundCleared: false,
  };
}
