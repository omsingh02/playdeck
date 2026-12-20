// @vitest-environment jsdom
import { StrictMode, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakePeer } from "@/test/fakePeer";
import { TIMING } from "@/lib/net/session";
import { usePeer } from "./usePeer";

// The hook builds its own PeerSession, so the PeerJS module itself is swapped.
// Real PeerJS takes (id, options) or just (options); the fake takes (id, options).
vi.mock("peerjs", async () => {
  const { FakePeer: Fake } = await import("@/test/fakePeer");
  class MockPeer extends Fake {
    constructor(first?: unknown, second?: unknown) {
      super(typeof first === "string" ? first : undefined, typeof first === "string" ? second : first);
    }
  }
  return { default: MockPeer };
});

const settle = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 60; i++) await Promise.resolve();
  });
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 60; i++) await Promise.resolve();
  });

beforeEach(() => {
  vi.useFakeTimers();
  FakePeer.reset();
});

afterEach(() => {
  vi.useRealTimers();
  FakePeer.reset();
});

/** A host and a guest, each in their own hook, joined on one room. */
async function connectPair(hostGame = "tictactoe", guestGame = "tictactoe") {
  const onHost = vi.fn();
  const onGuest = vi.fn();
  const host = renderHook(() => usePeer(onHost, { game: hostGame }));
  const guest = renderHook(() => usePeer(onGuest, { game: guestGame }));
  act(() => host.result.current.hostGame());
  await settle();
  const code = host.result.current.peerId as string;
  act(() => guest.result.current.joinGame(code));
  await settle();
  return { host, guest, code, onHost, onGuest };
}

describe("usePeer", () => {
  it("starts idle and exposes the full connection surface", () => {
    const { result } = renderHook(() => usePeer());
    expect(result.current).toMatchObject({
      peerId: null,
      status: "disconnected",
      isHost: false,
      connectionQuality: "unknown",
      lastError: null,
      lastMessage: null,
    });
    for (const fn of ["hostGame", "joinGame", "sendData", "disconnect", "subscribe"] as const) {
      expect(typeof result.current[fn]).toBe("function");
    }
  });

  it("hosts a room and reports a four-letter code", async () => {
    const { result } = renderHook(() => usePeer(undefined, { game: "tictactoe" }));
    act(() => result.current.hostGame());
    expect(result.current.status).toBe("connecting");
    await settle();
    expect(result.current.status).toBe("hosting");
    expect(result.current.isHost).toBe(true);
    expect(result.current.peerId).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    expect(FakePeer.registry.has(`playdeck-${result.current.peerId}`)).toBe(true);
  });

  it("connects a guest to a host and re-renders both", async () => {
    const { host, guest } = await connectPair();
    expect(host.result.current.status).toBe("connected");
    expect(guest.result.current.status).toBe("connected");
    expect(guest.result.current.isHost).toBe(false);
    expect(guest.result.current.lastError).toBeNull();
  });

  it("calls onMessage for every message, in order, exactly once", async () => {
    const { host, guest, onGuest } = await connectPair();
    act(() => {
      for (let i = 0; i < 20; i++) host.result.current.sendData({ type: "move", i });
    });
    await settle();
    expect(onGuest.mock.calls.map((call) => (call[0] as { i: number }).i)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    // The deprecated mirror still shows the newest message.
    expect(guest.result.current.lastMessage).toEqual({ type: "move", i: 19 });
  });

  it("delivers to subscribers added after mount and stops after they unsubscribe", async () => {
    const { host, guest } = await connectPair();
    const seen: unknown[] = [];
    let off = () => {};
    act(() => {
      off = guest.result.current.subscribe((data) => seen.push(data));
    });
    act(() => host.result.current.sendData("one"));
    await settle();
    off();
    act(() => host.result.current.sendData("two"));
    await settle();
    expect(seen).toEqual(["one"]);
  });

  it("always calls the newest onMessage without reconnecting", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const host = renderHook(() => usePeer(undefined, { game: "tictactoe" }));
    const guest = renderHook(({ cb }) => usePeer(cb, { game: "tictactoe" }), { initialProps: { cb: first } });
    act(() => host.result.current.hostGame());
    await settle();
    act(() => guest.result.current.joinGame(host.result.current.peerId as string));
    await settle();

    guest.rerender({ cb: second });
    act(() => host.result.current.sendData("hello"));
    await settle();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("hello");
    expect(guest.result.current.status).toBe("connected");
  });

  it("tells a guest who picked a different game why they were refused", async () => {
    const { host, guest } = await connectPair("tictactoe", "connectfour");
    expect(guest.result.current.status).toBe("disconnected");
    expect(guest.result.current.lastError?.reason).toBe("other_game");
    expect(guest.result.current.lastError?.message).toMatch(/different game/i);
    expect(host.result.current.status).toBe("hosting");
  });

  it("reports a missing room with a readable reason", async () => {
    const { result } = renderHook(() => usePeer(undefined, { game: "tictactoe" }));
    act(() => result.current.joinGame("ZZZZ"));
    await settle();
    expect(result.current.status).toBe("disconnected");
    expect(result.current.lastError?.reason).toBe("room_not_found");
  });

  it("rejects a malformed code before touching the network", async () => {
    const { result } = renderHook(() => usePeer(undefined, { game: "tictactoe" }));
    act(() => result.current.joinGame("O0I1"));
    await settle();
    expect(result.current.lastError?.reason).toBe("invalid_code");
    expect(FakePeer.instances).toHaveLength(0);
  });

  it("clears the error when the player disconnects", async () => {
    const { result } = renderHook(() => usePeer(undefined, { game: "tictactoe" }));
    act(() => result.current.joinGame("ZZZZ"));
    await settle();
    expect(result.current.lastError).not.toBeNull();
    act(() => result.current.disconnect());
    expect(result.current).toMatchObject({ status: "disconnected", lastError: null, peerId: null });
  });

  it("shows a silent link going poor, then lost, then healed, without a reload", async () => {
    const { host, guest } = await connectPair();
    // Cut the one data link both ways, with no close event, like a dead Wi-Fi.
    const dialled = FakePeer.instances.find((peer) => !peer.requestedId)?.conns[0];
    expect(dialled).toBeDefined();
    dialled?.blackhole();

    await advance(TIMING.peerTimeoutMs - 1500);
    expect(host.result.current).toMatchObject({ status: "connected", connectionQuality: "poor", lastError: null });
    expect(guest.result.current).toMatchObject({ status: "connected", connectionQuality: "poor" });

    // Both sides notice at about ten seconds of silence.
    await advance(1600);
    expect(host.result.current.status).toBe("hosting");
    expect(host.result.current.lastError?.reason).toBe("peer_left");
    expect(guest.result.current.status).toBe("reconnecting");

    // The guest redials over a fresh link and takes its old seat back.
    await advance(5000);
    expect(host.result.current).toMatchObject({ status: "connected", lastError: null });
    expect(guest.result.current).toMatchObject({ status: "connected", lastError: null });
  });

  it("keeps the hook's functions and result stable while nothing changes", async () => {
    const { result, rerender } = renderHook(() => usePeer(vi.fn(), { game: "tictactoe" }));
    const before = result.current;
    rerender();
    expect(result.current).toBe(before);
    expect(result.current.disconnect).toBe(before.disconnect);
    expect(result.current.sendData).toBe(before.sendData);
  });

  it("leaves no timers or live peers behind when the component unmounts", async () => {
    const { host, guest } = await connectPair();
    await advance(5000);
    host.unmount();
    guest.unmount();
    await advance(1000);
    expect(vi.getTimerCount()).toBe(0);
    expect(FakePeer.instances.filter((peer) => !peer.destroyed)).toHaveLength(0);
  });

  it("works under React StrictMode's mount, unmount, mount cycle", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const host = renderHook(() => usePeer(undefined, { game: "tictactoe" }), { wrapper });
    const guest = renderHook(() => usePeer(undefined, { game: "tictactoe" }), { wrapper });
    act(() => host.result.current.hostGame());
    await settle();
    act(() => guest.result.current.joinGame(host.result.current.peerId as string));
    await settle();
    expect(host.result.current.status).toBe("connected");
    expect(guest.result.current.status).toBe("connected");
  });

  it("reads the game id at handshake time, not at mount", async () => {
    const host = renderHook(({ game }: { game: string }) => usePeer(undefined, { game }), { initialProps: { game: "tictactoe" } });
    const guest = renderHook(({ game }: { game: string }) => usePeer(undefined, { game }), { initialProps: { game: "reversi" } });
    host.rerender({ game: "reversi" });
    act(() => host.result.current.hostGame());
    await settle();
    act(() => guest.result.current.joinGame(host.result.current.peerId as string));
    await settle();
    expect(guest.result.current.status).toBe("connected");
  });
});

