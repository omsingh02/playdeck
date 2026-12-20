import { afterEach, describe, expect, it, vi } from "vitest";
import { COMMIT_PATTERN, FLEET, SALT_PATTERN, answerFor, applyMove, initialState, shipCells, type BattleshipState, type Cell, type Placement } from "./battleship";
import { canCommit, commitFleet, commitmentText, matchesCommit, newSalt, verdictOn } from "./commit";
import type { Seat } from "./types";

const SALT = "b".repeat(32);

const ship = (name: string, row: number, col: number, orientation: Placement["orientation"]): Placement => ({
  name,
  size: (FLEET.find((s) => s.name === name) as { size: number }).size,
  row,
  col,
  orientation,
});

/** One ship per row, lying across from column 0. */
const FLEET_A: Placement[] = [
  ship("Carrier", 0, 0, "horizontal"),
  ship("Battleship", 1, 0, "horizontal"),
  ship("Cruiser", 2, 0, "horizontal"),
  ship("Submarine", 3, 0, "horizontal"),
  ship("Destroyer", 4, 0, "horizontal"),
];
/** One ship per column, standing from row 0. */
const FLEET_B: Placement[] = [
  ship("Carrier", 0, 9, "vertical"),
  ship("Battleship", 0, 8, "vertical"),
  ship("Cruiser", 0, 7, "vertical"),
  ship("Submarine", 0, 6, "vertical"),
  ship("Destroyer", 0, 5, "vertical"),
];

const copy = (fleet: readonly Placement[]): Placement[] => fleet.map((s) => ({ ...s }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the text that is hashed", () => {
  it("is the domain, the fleet as JSON in standard order, and the salt", () => {
    expect(commitmentText(FLEET_A, SALT)).toBe(
      'playdeck:battleship:2|[{"name":"Carrier","size":5,"row":0,"col":0,"orientation":"horizontal"},' +
        '{"name":"Battleship","size":4,"row":1,"col":0,"orientation":"horizontal"},' +
        '{"name":"Cruiser","size":3,"row":2,"col":0,"orientation":"horizontal"},' +
        '{"name":"Submarine","size":3,"row":3,"col":0,"orientation":"horizontal"},' +
        '{"name":"Destroyer","size":2,"row":4,"col":0,"orientation":"horizontal"}]|' +
        SALT,
    );
  });

  it("is the same for the same fleet however it was ordered or keyed", () => {
    const shuffled = [FLEET_A[3], FLEET_A[0], FLEET_A[4], FLEET_A[2], FLEET_A[1]].map((s) => ({
      orientation: s.orientation,
      col: s.col,
      row: s.row,
      size: s.size,
      name: s.name,
    }));
    expect(commitmentText(shuffled, SALT)).toBe(commitmentText(FLEET_A, SALT));
  });

  it("is null for a fleet that is not a legal fleet", () => {
    const overlapping = copy(FLEET_A);
    overlapping[1] = ship("Battleship", 0, 4, "vertical");
    const offBoard = copy(FLEET_A);
    offBoard[0] = ship("Carrier", 0, 7, "horizontal");
    for (const bad of [[], copy(FLEET_A).slice(1), overlapping, offBoard, null, undefined, "fleet", 5, { ...FLEET_A }]) {
      expect(commitmentText(bad, SALT), JSON.stringify(bad)).toBeNull();
    }
  });

  it("is null for a salt the engine would not accept at the reveal", () => {
    for (const bad of ["", "b".repeat(15), "b".repeat(65), "B".repeat(32), "z".repeat(32), 12345, null, undefined, ["b".repeat(32)]]) {
      expect(commitmentText(FLEET_A, bad), String(bad)).toBeNull();
    }
    expect(commitmentText(FLEET_A, "b".repeat(16))).not.toBeNull();
    expect(commitmentText(FLEET_A, "b".repeat(64))).not.toBeNull();
  });
});

describe("committing to a fleet", () => {
  // Hashes taken with `sha256sum`, not with this code, over the exact text above.
  it("is the SHA-256 of that text, in lower-case hex", async () => {
    expect(await commitFleet(FLEET_A, SALT)).toBe("2f4b9057d74797b3fa7b412410461d99af2582131d5b60781d60b088d6f2bf38");
    expect(await commitFleet(FLEET_B, SALT)).toBe("c69875c57019ed6febd12d95e86da77deacb7f85102d8efb46d616f1faaa8253");
    expect(await commitFleet(FLEET_A, "c".repeat(32))).toBe("fca89f7901b544111df21d4504bd6567c1b1a94d3210402f57709d750589566f");
  });

  it("makes something the engine accepts as a commitment", async () => {
    expect(COMMIT_PATTERN.test(await commitFleet(FLEET_A, SALT))).toBe(true);
  });

  it("does not depend on the order or the key order of the fleet", async () => {
    const shuffled = [FLEET_A[4], FLEET_A[2], FLEET_A[0], FLEET_A[1], FLEET_A[3]].map((s) => ({ ...s }));
    expect(await commitFleet(shuffled, SALT)).toBe(await commitFleet(FLEET_A, SALT));
  });

  it("changes with the salt, with the fleet, and with a single ship moved by one cell", async () => {
    const base = await commitFleet(FLEET_A, SALT);
    expect(await commitFleet(FLEET_A, "c".repeat(32))).not.toBe(base);
    expect(await commitFleet(FLEET_A, "b".repeat(31) + "c")).not.toBe(base);
    expect(await commitFleet(FLEET_B, SALT)).not.toBe(base);
    const moved = copy(FLEET_A);
    moved[4] = ship("Destroyer", 5, 0, "horizontal");
    expect(await commitFleet(moved, SALT)).not.toBe(base);
    const turned = copy(FLEET_A);
    turned[4] = ship("Destroyer", 4, 0, "vertical");
    expect(await commitFleet(turned, SALT)).not.toBe(base);
  });

  it("leaves the fleet it was given alone", async () => {
    const frozen = Object.freeze(FLEET_A.map((s) => Object.freeze({ ...s })));
    const before = JSON.stringify(frozen);
    await commitFleet(frozen, SALT);
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it("refuses an illegal fleet or a salt that could not be revealed later", async () => {
    const overlapping = copy(FLEET_A);
    overlapping[1] = ship("Battleship", 0, 4, "vertical");
    await expect(commitFleet(overlapping, SALT)).rejects.toThrow(/legal fleet/);
    await expect(commitFleet(copy(FLEET_A).slice(1), SALT)).rejects.toThrow();
    await expect(commitFleet(null, SALT)).rejects.toThrow();
    await expect(commitFleet(FLEET_A, "")).rejects.toThrow(/salt/);
    await expect(commitFleet(FLEET_A, "B".repeat(32))).rejects.toThrow();
    await expect(commitFleet(FLEET_A, undefined)).rejects.toThrow();
  });
});

describe("checking a reveal against a commitment", () => {
  it("matches the fleet and salt it was made from", async () => {
    const commit = await commitFleet(FLEET_A, SALT);
    expect(await matchesCommit(commit, FLEET_A, SALT)).toBe(true);
    expect(await matchesCommit(commit, copy(FLEET_A).reverse(), SALT)).toBe(true);
  });

  it("does not match a fleet with one ship moved or turned", async () => {
    const commit = await commitFleet(FLEET_A, SALT);
    const moved = copy(FLEET_A);
    moved[0] = ship("Carrier", 5, 0, "horizontal");
    const turned = copy(FLEET_A);
    turned[4] = ship("Destroyer", 4, 0, "vertical");
    expect(await matchesCommit(commit, moved, SALT)).toBe(false);
    expect(await matchesCommit(commit, turned, SALT)).toBe(false);
    expect(await matchesCommit(commit, FLEET_B, SALT)).toBe(false);
  });

  it("does not match another salt", async () => {
    const commit = await commitFleet(FLEET_A, SALT);
    expect(await matchesCommit(commit, FLEET_A, "b".repeat(31) + "c")).toBe(false);
    expect(await matchesCommit(commit, FLEET_A, "b".repeat(16))).toBe(false);
  });

  it("does not match another commitment, a commitment in capitals, or no commitment", async () => {
    const commit = await commitFleet(FLEET_A, SALT);
    expect(await matchesCommit(await commitFleet(FLEET_B, SALT), FLEET_A, SALT)).toBe(false);
    expect(await matchesCommit(commit.toUpperCase(), FLEET_A, SALT)).toBe(false);
    expect(await matchesCommit(commit.slice(1), FLEET_A, SALT)).toBe(false);
    expect(await matchesCommit(`${commit}0`, FLEET_A, SALT)).toBe(false);
    for (const bad of [null, undefined, "", 0, 42, [commit], { commit }]) {
      expect(await matchesCommit(bad, FLEET_A, SALT), JSON.stringify(bad)).toBe(false);
    }
  });

  it("says no, and does not throw, for a fleet or salt that is not valid", async () => {
    const commit = await commitFleet(FLEET_A, SALT);
    const overlapping = copy(FLEET_A);
    overlapping[1] = ship("Battleship", 0, 4, "vertical");
    expect(await matchesCommit(commit, overlapping, SALT)).toBe(false);
    expect(await matchesCommit(commit, null, SALT)).toBe(false);
    expect(await matchesCommit(commit, FLEET_A, "")).toBe(false);
    expect(await matchesCommit(commit, FLEET_A, undefined)).toBe(false);
  });
});

describe("salts", () => {
  it("are 32 lower-case hex digits the engine accepts", () => {
    for (let i = 0; i < 20; i += 1) {
      const salt = newSalt();
      expect(salt).toMatch(/^[0-9a-f]{32}$/);
      expect(SALT_PATTERN.test(salt)).toBe(true);
    }
  });

  it("are different every time", () => {
    expect(new Set(Array.from({ length: 200 }, newSalt)).size).toBe(200);
  });

  it("are 16 random bytes written out two digits each, small values padded", () => {
    const bytes = [0, 1, 9, 10, 15, 16, 127, 128, 200, 254, 255, 2, 3, 4, 5, 6];
    const getRandomValues = vi.fn(<T extends ArrayBufferView | null>(array: T): T => {
      (array as unknown as Uint8Array).set(bytes);
      return array;
    });
    vi.stubGlobal("crypto", { getRandomValues });
    expect(newSalt()).toBe("0001090a0f107f80c8feff0203040506");
    expect(getRandomValues).toHaveBeenCalledTimes(1);
    const asked = getRandomValues.mock.calls[0][0] as unknown as Uint8Array;
    expect(asked).toBeInstanceOf(Uint8Array);
    expect(asked.length).toBe(16);
  });
});

describe("whether this browser can commit", () => {
  const digest = async () => new ArrayBuffer(32);
  const getRandomValues = <T,>(array: T) => array;

  it("can, here", () => {
    expect(canCommit()).toBe(true);
  });

  it("can with a digest and a random source", () => {
    vi.stubGlobal("crypto", { subtle: { digest }, getRandomValues });
    expect(canCommit()).toBe(true);
  });

  it("cannot without crypto at all", () => {
    vi.stubGlobal("crypto", undefined);
    expect(canCommit()).toBe(false);
  });

  it("cannot on a page that has no crypto.subtle, such as plain http off localhost", () => {
    vi.stubGlobal("crypto", { getRandomValues });
    expect(canCommit()).toBe(false);
  });

  it("cannot without a digest function", () => {
    vi.stubGlobal("crypto", { subtle: {}, getRandomValues });
    expect(canCommit()).toBe(false);
  });

  it("cannot without a random source", () => {
    vi.stubGlobal("crypto", { subtle: { digest } });
    expect(canCommit()).toBe(false);
  });
});

describe("with the engine", () => {
  const FLEETS: Record<Seat, Placement[]> = { 1: FLEET_A, 2: FLEET_B };

  const play = (state: BattleshipState, move: Record<string, unknown>): BattleshipState => {
    const result = applyMove(state, move);
    if ("reason" in result) throw new Error(`move was rejected: ${result.reason}`);
    return result.state;
  };

  /** Both players commit, then seat 1 sinks the whole of seat 2's fleet while seat 2 misses. */
  async function finishedRound(commitFor: (seat: Seat) => Promise<string>): Promise<BattleshipState> {
    let state = initialState(1);
    state = play(state, { kind: "ready", seat: 1, commit: await commitFor(1) });
    state = play(state, { kind: "ready", seat: 2, commit: await commitFor(2) });
    const targets: Cell[] = FLEET_B.flatMap(shipCells);
    const empty: Cell[] = [];
    for (let row = 5; row < 10 && empty.length < targets.length; row += 1) for (let col = 0; col < 10; col += 1) empty.push([row, col]);
    targets.forEach(([row, col], i) => {
      state = play(state, { kind: "fire", seat: 1, row, col });
      const shot = answerFor(FLEET_B, state.shots[1].slice(0, -1), row, col);
      state = play(state, { ...shot, seat: 2 });
      if (state.outcome.kind !== "playing") return;
      const [er, ec] = empty[i];
      state = play(state, { kind: "fire", seat: 2, row: er, col: ec });
      state = play(state, { ...answerFor(FLEET_A, state.shots[2].slice(0, -1), er, ec), seat: 1 });
    });
    return state;
  }

  it("accepts the commitments, and an honest reveal checks out against them", async () => {
    const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
    let state = await finishedRound((seat) => commitFleet(FLEETS[seat], salts[seat]));
    expect(state.outcome).toMatchObject({ kind: "win", seat: 1 });
    for (const seat of [1, 2] as const) state = play(state, { kind: "reveal", seat, fleet: FLEETS[seat], salt: salts[seat] });
    for (const seat of [1, 2] as const) {
      const reveal = state.reveals[seat];
      expect(reveal?.honest).toBe(true);
      expect(await matchesCommit(state.commits[seat], reveal?.fleet, reveal?.salt)).toBe(true);
    }
  });

  it("lets a player show a different fleet than the one they committed to, and the commitment gives them away", async () => {
    const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
    // Seat 2 committed to a fleet but answered every shot from another one: the replay of their answers
    // against the fleet they show is honest, and only the commitment says it was not the fleet from the start.
    const committedTo = FLEET_A;
    let state = await finishedRound((seat) => commitFleet(seat === 2 ? committedTo : FLEETS[seat], salts[seat]));
    for (const seat of [1, 2] as const) state = play(state, { kind: "reveal", seat, fleet: FLEETS[seat], salt: salts[seat] });
    expect(state.reveals[2]?.honest).toBe(true);
    expect(await matchesCommit(state.commits[2], state.reveals[2]?.fleet, state.reveals[2]?.salt)).toBe(false);
    expect(await matchesCommit(state.commits[1], state.reveals[1]?.fleet, state.reveals[1]?.salt)).toBe(true);
  });

  it("catches a reveal with the right fleet and a different salt", async () => {
    const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
    let state = await finishedRound((seat) => commitFleet(FLEETS[seat], salts[seat]));
    state = play(state, { kind: "reveal", seat: 2, fleet: FLEET_B, salt: newSalt() });
    expect(await matchesCommit(state.commits[2], state.reveals[2]?.fleet, state.reveals[2]?.salt)).toBe(false);
  });

  describe("the verdict on a reveal", () => {
    it("is waiting until the fleet has been shown, whatever was committed", async () => {
      const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
      const state = await finishedRound((seat) => commitFleet(FLEETS[seat], salts[seat]));
      expect(state.reveals[2]).toBeNull();
      expect(await verdictOn(state.commits[2], state.reveals[2])).toBe("waiting");
      expect(await verdictOn(null, null)).toBe("waiting");
    });

    it("is fair for the fleet that was committed to when every answer fits it", async () => {
      const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
      let state = await finishedRound((seat) => commitFleet(FLEETS[seat], salts[seat]));
      for (const seat of [1, 2] as const) state = play(state, { kind: "reveal", seat, fleet: FLEETS[seat], salt: salts[seat] });
      expect(await verdictOn(state.commits[2], state.reveals[2])).toBe("fair");
      expect(await verdictOn(state.commits[1], state.reveals[1])).toBe("fair");
    });

    it("says the fleet changed when it is not the one that was committed to", async () => {
      const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
      let state = await finishedRound((seat) => commitFleet(seat === 2 ? FLEET_A : FLEETS[seat], salts[seat]));
      state = play(state, { kind: "reveal", seat: 2, fleet: FLEET_B, salt: salts[2] });
      expect(state.reveals[2]?.honest).toBe(true);
      expect(await verdictOn(state.commits[2], state.reveals[2])).toBe("fleet_changed");
    });

    it("says the fleet changed when there was no commitment to compare with", async () => {
      const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
      let state = await finishedRound((seat) => commitFleet(FLEETS[seat], salts[seat]));
      state = play(state, { kind: "reveal", seat: 2, fleet: FLEET_B, salt: salts[2] });
      expect(await verdictOn(null, state.reveals[2])).toBe("fleet_changed");
    });

    it("says the answers were false when the committed fleet is not the one the answers came from", async () => {
      const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
      // Seat 2 answered every shot from FLEET_B but committed to, and shows, FLEET_A.
      let state = await finishedRound((seat) => commitFleet(seat === 2 ? FLEET_A : FLEETS[seat], salts[seat]));
      state = play(state, { kind: "reveal", seat: 2, fleet: FLEET_A, salt: salts[2] });
      expect(state.reveals[2]?.honest).toBe(false);
      expect(await verdictOn(state.commits[2], state.reveals[2])).toBe("answers_false");
    });

    it("puts a changed fleet before false answers", async () => {
      const salts: Record<Seat, string> = { 1: newSalt(), 2: newSalt() };
      // Committed to FLEET_B, answered from FLEET_B, but showed FLEET_A: both are wrong, and the change is what counts.
      let state = await finishedRound((seat) => commitFleet(FLEETS[seat], salts[seat]));
      state = play(state, { kind: "reveal", seat: 2, fleet: FLEET_A, salt: salts[2] });
      expect(state.reveals[2]?.honest).toBe(false);
      expect(await verdictOn(state.commits[2], state.reveals[2])).toBe("fleet_changed");
    });
  });
});
