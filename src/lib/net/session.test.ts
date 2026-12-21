import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakePeer, asPeerLike, type FakeConn } from "@/test/fakePeer";
import { buildPeerOptions } from "./iceConfig";
import { makeEnvelope } from "./protocol";
import { toPeerId } from "./roomCode";
import { HELD_LIMIT, MAX_RECONNECT_ATTEMPTS, PeerSession, TIMING } from "./session";

const drain = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
};
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await drain();
};

let sessions: PeerSession[] = [];
const peersOf = new Map<PeerSession, FakePeer[]>();

function make(game = "tictactoe", random?: (length: number) => Uint8Array) {
  const mine: FakePeer[] = [];
  const session = new PeerSession({
    game: () => game,
    random,
    createPeer: (id) => {
      const peer = new FakePeer(id, buildPeerOptions({}));
      mine.push(peer);
      return asPeerLike(peer);
    },
  });
  peersOf.set(session, mine);
  sessions.push(session);
  return session;
}

/** The first PeerJS peer a session created. */
const ownPeer = (session: PeerSession) => (peersOf.get(session) as FakePeer[])[0];

function record(session: PeerSession) {
  const got: unknown[] = [];
  session.subscribe((data) => got.push(data));
  return got;
}

async function connectPair(game = "tictactoe") {
  const host = make(game);
  const guest = make(game);
  await host.hostGame();
  await drain();
  const code = host.getSnapshot().peerId as string;
  await guest.joinGame(code);
  await drain();
  return { host, guest, code };
}

const hostPeer = (code: string) => FakePeer.registry.get(toPeerId(code)) as FakePeer;
/** The data connection a guest dialled out on its first attempt. */
const guestConn = (guest: PeerSession): FakeConn => ownPeer(guest).conns[0];

/** A bare PeerJS client that speaks the wire protocol by hand. */
async function rawClient(code: string) {
  const peer = new FakePeer();
  await drain();
  const conn = peer.connect(toPeerId(code));
  const received: Array<Record<string, unknown>> = [];
  conn.on("data", ((message: Record<string, unknown>) => received.push(message)) as never);
  await drain();
  return { peer, conn, received };
}

const hello = (game: string, session: string) => makeEnvelope(0, { t: "hello", game, session });

beforeEach(() => {
  vi.useFakeTimers();
  FakePeer.reset();
});

afterEach(() => {
  for (const session of sessions) session.dispose();
  sessions = [];
  FakePeer.reset();
  vi.useRealTimers();
});

describe("hosting", () => {
  it("registers the namespaced id with the server but shows the bare code", async () => {
    const host = make();
    await host.hostGame();
    const { peerId, status, isHost } = host.getSnapshot();
    expect(peerId).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    expect(FakePeer.instances[0].requestedId).toBe(`playdeck-${peerId}`);
    expect(status).toBe("hosting");
    expect(isHost).toBe(true);
  });

  it("passes the configured ICE servers to PeerJS", async () => {
    const host = make();
    await host.hostGame();
    expect(FakePeer.instances[0].options).toEqual(buildPeerOptions({}));
  });

  it("picks another code when the server reports unavailable-id", async () => {
    const codes = [Uint8Array.of(0, 0, 0, 0), Uint8Array.of(1, 1, 1, 1)];
    let call = 0;
    new FakePeer("playdeck-AAAA");
    await drain();

    const host = make("tictactoe", () => codes[Math.min(call++, 1)]);
    await host.hostGame();

    expect(host.getSnapshot()).toMatchObject({ status: "hosting", peerId: "BBBB" });
    expect(FakePeer.instances.map((p) => p.requestedId)).toEqual(["playdeck-AAAA", "playdeck-AAAA", "playdeck-BBBB"]);
  });

  it("gives up after five collisions with a clear reason", async () => {
    new FakePeer("playdeck-AAAA");
    await drain();
    const host = make("tictactoe", () => Uint8Array.of(0, 0, 0, 0));
    await host.hostGame();

    expect(host.getSnapshot().status).toBe("disconnected");
    expect(host.getSnapshot().lastError?.reason).toBe("no_room_code");
    expect(FakePeer.instances.filter((p) => p.requestedId === "playdeck-AAAA")).toHaveLength(1 + 5);
  });

  it("does not retry on an error that is not a collision", async () => {
    FakePeer.signalingDown = true;
    const host = make();
    await host.hostGame();

    expect(host.getSnapshot()).toMatchObject({ status: "disconnected", peerId: null });
    expect(host.getSnapshot().lastError?.reason).toBe("server_unreachable");
    expect(FakePeer.instances).toHaveLength(1);
  });

  it("times out when the server never answers", async () => {
    FakePeer.hangOpen = true;
    const host = make();
    const done = host.hostGame();
    await advance(TIMING.openTimeoutMs + 100);
    await done;

    expect(host.getSnapshot().lastError?.reason).toBe("server_unreachable");
    expect(FakePeer.instances[0].destroyed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("releases the first room when hosting is started again", async () => {
    const host = make();
    await host.hostGame();
    const first = host.getSnapshot().peerId;
    await host.hostGame();

    expect(FakePeer.registry.size).toBe(1);
    expect(host.getSnapshot().peerId).not.toBe(first);
  });

  it("cancels cleanly when disconnected while the room is still opening", async () => {
    const host = make();
    const pending = host.hostGame();
    host.disconnect();
    await pending;
    await drain();

    expect(host.getSnapshot().status).toBe("disconnected");
    expect(FakePeer.registry.size).toBe(0);
    expect(FakePeer.instances.every((p) => p.destroyed)).toBe(true);
  });

  it("re-registers with the server after losing it, so a friend can still join", async () => {
    const host = make();
    await host.hostGame();
    await drain();
    const code = host.getSnapshot().peerId as string;
    hostPeer(code).loseSignaling();
    await advance(1500);
    expect(FakePeer.registry.has(toPeerId(code))).toBe(true);

    const guest = make();
    await guest.joinGame(code);
    await drain();
    expect(guest.getSnapshot().status).toBe("connected");
  });
});

describe("joining", () => {
  it("connects both sides and agrees on the room code", async () => {
    const { host, guest, code } = await connectPair();
    expect(host.getSnapshot()).toMatchObject({ status: "connected", isHost: true, peerId: code, lastError: null });
    expect(guest.getSnapshot()).toMatchObject({ status: "connected", isHost: false, peerId: code, lastError: null });
    expect(guest.getSnapshot().connectionQuality).toBe("good");
  });

  it("accepts a code typed in lower case with spaces", async () => {
    const host = make();
    await host.hostGame();
    await drain();
    const code = host.getSnapshot().peerId as string;
    const guest = make();
    await guest.joinGame(` ${code.toLowerCase().split("").join(" ")} `);
    await drain();
    expect(guest.getSnapshot().status).toBe("connected");
  });

  it("refuses a malformed code without touching the network", async () => {
    for (const bad of ["", "ABC", "AB0D", "ÄBCD"]) {
      const guest = make();
      await guest.joinGame(bad);
      expect(guest.getSnapshot().lastError?.reason, JSON.stringify(bad)).toBe("invalid_code");
    }
    expect(FakePeer.instances).toHaveLength(0);
  });

  it("says so when no room has that code", async () => {
    const guest = make();
    await guest.joinGame("ABCD");
    await drain();
    expect(guest.getSnapshot()).toMatchObject({ status: "disconnected", peerId: null });
    expect(guest.getSnapshot().lastError?.reason).toBe("room_not_found");
  });

  it("does not join a room that belongs to another app", async () => {
    new FakePeer("ABCD");
    await drain();
    const guest = make();
    await guest.joinGame("ABCD");
    await drain();
    expect(guest.getSnapshot().lastError?.reason).toBe("room_not_found");
  });

  it("is refused with a reason when the host picked another game", async () => {
    const host = make("reversi");
    await host.hostGame();
    await drain();
    const guest = make("tictactoe");
    await guest.joinGame(host.getSnapshot().peerId as string);
    await drain();

    expect(guest.getSnapshot()).toMatchObject({ status: "disconnected" });
    expect(guest.getSnapshot().lastError?.reason).toBe("other_game");
    expect(host.getSnapshot().status).toBe("hosting");
  });

  it("tells a client on another protocol version why it was refused", async () => {
    const host = make();
    await host.hostGame();
    await drain();
    const { conn, received } = await rawClient(host.getSnapshot().peerId as string);

    conn.send({ v: 2, seq: 0, t: "hello", game: "tictactoe", session: "zzz" });
    await drain();

    expect(received).toContainEqual(expect.objectContaining({ t: "reject", reason: "version_mismatch" }));
    await advance(1000);
    expect(conn.closed).toBe(true);
    expect(host.getSnapshot().status).toBe("hosting");
  });

  describe("a game with its own protocol version (Battleship speaks 2)", () => {
    it("connects two current clients and carries data in version 2 envelopes", async () => {
      const { host, guest } = await connectPair("battleship");
      expect(host.getSnapshot().status).toBe("connected");
      expect(guest.getSnapshot().status).toBe("connected");

      const atHost = record(host);
      const atGuest = record(guest);
      guest.sendData({ kind: "ping" });
      host.sendData({ kind: "pong" });
      await advance(100);

      expect(atHost).toEqual([{ kind: "ping" }]);
      expect(atGuest).toEqual([{ kind: "pong" }]);
    });

    it("tells an older Battleship client, in the version it reads, to refresh", async () => {
      const host = make("battleship");
      await host.hostGame();
      await drain();
      const { conn, received } = await rawClient(host.getSnapshot().peerId as string);

      conn.send({ v: 1, seq: 0, t: "hello", game: "battleship", session: "old" });
      await drain();

      expect(received).toContainEqual({ v: 1, seq: 0, t: "reject", reason: "version_mismatch" });
      await advance(1000);
      expect(conn.closed).toBe(true);
      expect(host.getSnapshot().status).toBe("hosting");
    });

    it("tells a client on a version 1 game that this room is another game, in version 1", async () => {
      const host = make("battleship");
      await host.hostGame();
      await drain();
      const { conn: link, received } = await rawClient(host.getSnapshot().peerId as string);

      link.send({ v: 1, seq: 0, t: "hello", game: "tictactoe", session: "old" });
      await drain();

      expect(received).toContainEqual({ v: 1, seq: 0, t: "reject", reason: "other_game" });
    });

    it("tells a Battleship client that this room, on version 1, is another game, in version 2", async () => {
      const host = make("tictactoe");
      await host.hostGame();
      await drain();
      const { conn: link, received } = await rawClient(host.getSnapshot().peerId as string);

      link.send({ v: 2, seq: 0, t: "hello", game: "battleship", session: "new" });
      await drain();

      expect(received).toContainEqual({ v: 2, seq: 0, t: "reject", reason: "other_game" });
    });

    it("lets a current Battleship guest fail with version_mismatch when the host is an older build", async () => {
      // An older host knows only version 1, so it refuses the version 2 hello in version 1.
      const old = new FakePeer(toPeerId("ABCD"));
      await drain();
      old.on("connection", ((link: FakeConn) => {
        link.on("data", (() => link.send({ v: 1, seq: 0, t: "reject", reason: "version_mismatch" })) as never);
      }) as never);

      const guest = make("battleship");
      await guest.joinGame("ABCD");
      await drain();

      expect(guest.getSnapshot().status).toBe("disconnected");
      expect(guest.getSnapshot().lastError?.reason).toBe("version_mismatch");
    });

    it("ignores a version 1 envelope on a version 2 link", async () => {
      const { host, guest } = await connectPair("battleship");
      const got = record(host);

      guestConn(guest).send({ v: 1, seq: 1, t: "data", data: { kind: "fire", row: 0, col: 0 } });
      await advance(100);

      expect(got).toEqual([]);
      expect(host.getSnapshot().status).toBe("connected");
    });

    it("does not let a stray version 1 refusal end a game that is already running", async () => {
      const { host, guest } = await connectPair("battleship");
      const got = record(guest);

      (guestConn(guest).remote as FakeConn).send({ v: 1, seq: 0, t: "reject", reason: "version_mismatch" });
      await advance(100);

      expect(guest.getSnapshot()).toMatchObject({ status: "connected", lastError: null });
      host.sendData({ kind: "fire", row: 1, col: 1 });
      await advance(100);
      expect(got).toEqual([{ kind: "fire", row: 1, col: 1 }]);
    });
  });

  it("closes a connection that never says hello", async () => {
    const host = make();
    await host.hostGame();
    await drain();
    const { conn } = await rawClient(host.getSnapshot().peerId as string);

    await advance(TIMING.helloTimeoutMs - 100);
    expect(conn.closed).toBe(false);
    await advance(200);
    expect(conn.closed).toBe(true);
    expect(host.getSnapshot().status).toBe("hosting");
  });

  it("drops a connection that opens with a legacy game message", async () => {
    const host = make();
    await host.hostGame();
    await drain();
    const got = record(host);
    const { conn } = await rawClient(host.getSnapshot().peerId as string);

    conn.send({ type: "move", cell: 3 });
    await advance(1000);

    expect(conn.closed).toBe(true);
    expect(got).toEqual([]);
    expect(host.getSnapshot().status).toBe("hosting");
  });

  it("reports a blocked link when the devices cannot open a connection", async () => {
    const host = make();
    await host.hostGame();
    await drain();
    FakePeer.stallLinks = true;
    const guest = make();
    await guest.joinGame(host.getSnapshot().peerId as string);
    await advance(TIMING.joinTimeoutMs + 100);

    expect(guest.getSnapshot().status).toBe("disconnected");
    expect(guest.getSnapshot().lastError?.reason).toBe("link_failed");
    expect(host.getSnapshot().status).toBe("hosting");
  });

  it("times out when the host accepts the link but never answers", async () => {
    new FakePeer("playdeck-ABCD");
    await drain();
    const guest = make();
    await guest.joinGame("ABCD");
    await advance(TIMING.joinTimeoutMs - 100);
    expect(guest.getSnapshot().status).toBe("connecting");

    await advance(200);
    expect(guest.getSnapshot().status).toBe("disconnected");
    expect(guest.getSnapshot().lastError?.reason).toBe("timeout");
  });
});

describe("a taken seat", () => {
  it("refuses a second guest with room_full and leaves the first one playing", async () => {
    const { host, guest, code } = await connectPair();
    const hostGot = record(host);
    const stranger = make();
    await stranger.joinGame(code);
    await advance(500);

    expect(stranger.getSnapshot().status).toBe("disconnected");
    expect(stranger.getSnapshot().lastError?.reason).toBe("room_full");
    expect(host.getSnapshot()).toMatchObject({ status: "connected", lastError: null });
    expect(guest.getSnapshot().status).toBe("connected");

    guest.sendData({ type: "move", cell: 4 });
    await drain();
    expect(hostGot).toEqual([{ type: "move", cell: 4 }]);
  });

  it("keeps the seat for a guest whose link dropped, and refuses a stranger", async () => {
    const { host, guest, code } = await connectPair();
    guestConn(guest).blackhole();
    await advance(TIMING.peerTimeoutMs + 500);
    expect(host.getSnapshot().status).toBe("hosting");

    const stranger = make();
    await stranger.joinGame(code);
    await advance(500);
    expect(stranger.getSnapshot().lastError?.reason).toBe("room_full");
  });

  it("frees the seat when the guest leaves on purpose", async () => {
    const { host, guest, code } = await connectPair();
    host.sendData("stale");
    await drain();
    guest.disconnect();
    await advance(TIMING.byeFlushMs + 50);

    expect(host.getSnapshot()).toMatchObject({ status: "hosting" });
    expect(host.getSnapshot().lastError?.reason).toBe("peer_left");

    const next = make();
    const nextGot = record(next);
    await next.joinGame(code);
    await advance(500);
    expect(next.getSnapshot().status).toBe("connected");
    expect(host.getSnapshot()).toMatchObject({ status: "connected", lastError: null });
    expect(nextGot).toEqual([]);
  });

  it("tells the guest when the host leaves, without trying to reconnect", async () => {
    const { host, guest } = await connectPair();
    host.disconnect();
    await advance(TIMING.byeFlushMs + 50);
    const peer = ownPeer(guest);

    await advance(60_000);
    expect(guest.getSnapshot()).toMatchObject({ status: "disconnected" });
    expect(guest.getSnapshot().lastError?.reason).toBe("peer_left");
    expect(peer.conns).toHaveLength(1);
  });
});

describe("messages", () => {
  it("delivers a burst of 50 in order, exactly once, in both directions", async () => {
    const { host, guest } = await connectPair();
    const hostGot = record(host);
    const guestGot = record(guest);

    for (let i = 0; i < 50; i++) guest.sendData({ n: i });
    for (let i = 0; i < 50; i++) host.sendData({ m: i });
    await drain();

    expect(hostGot).toEqual(Array.from({ length: 50 }, (_, n) => ({ n })));
    expect(guestGot).toEqual(Array.from({ length: 50 }, (_, m) => ({ m })));
  });

  it("keeps lastMessage as a mirror of the newest message only", async () => {
    const { host, guest } = await connectPair();
    for (let i = 0; i < 5; i++) guest.sendData(i);
    await drain();
    expect(host.getSnapshot().lastMessage).toBe(4);
  });

  it("delivers a replayed sequence number once", async () => {
    const { host, guest } = await connectPair();
    const got = record(host);
    guest.sendData("x");
    await drain();
    const conn = guestConn(guest);
    conn.send(conn.sent[conn.sent.length - 1]);
    await drain();
    expect(got).toEqual(["x"]);
  });

  it("ignores malformed traffic from the other side", async () => {
    const { host, guest } = await connectPair();
    const got = record(host);
    const conn = guestConn(guest);
    for (const junk of [null, "hi", 7, [1], {}, { type: "move" }, { v: 1, seq: -1, t: "data", data: 1 }, { v: 1, seq: 1, t: "data" }]) {
      conn.send(junk);
    }
    await drain();
    expect(got).toEqual([]);
    expect(host.getSnapshot().status).toBe("connected");
  });

  it("does not let one failing subscriber starve the others, and reports it", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, guest } = await connectPair();
    host.subscribe(() => {
      throw new Error("boom");
    });
    const got = record(host);
    guest.sendData("a");
    guest.sendData("b");
    await drain();
    expect(got).toEqual(["a", "b"]);
    expect(host.getSnapshot().status).toBe("connected");
    expect(report).toHaveBeenCalledTimes(2);
    report.mockRestore();
  });

  it("stops delivering to a subscriber that unsubscribed", async () => {
    const { host, guest } = await connectPair();
    const got: unknown[] = [];
    const off = host.subscribe((d) => got.push(d));
    guest.sendData(1);
    await drain();
    off();
    guest.sendData(2);
    await drain();
    expect(got).toEqual([1]);
  });

  describe("attach", () => {
    it("holds what arrives before any board is attached and hands it over once, in order", async () => {
      const { host, guest } = await connectPair();
      guest.sendData({ type: "start" });
      guest.sendData({ type: "move", n: 1 });
      guest.sendData({ type: "move", n: 2 });
      await drain();
      const got: unknown[] = [];
      host.attach((d) => got.push(d));
      expect(got).toEqual([{ type: "start" }, { type: "move", n: 1 }, { type: "move", n: 2 }]);

      const second: unknown[] = [];
      host.attach((d) => second.push(d));
      expect(second).toEqual([]);
    });

    it("delivers live messages to every attached board without holding them", async () => {
      const { host, guest } = await connectPair();
      const a: unknown[] = [];
      const b: unknown[] = [];
      host.attach((d) => a.push(d));
      host.attach((d) => b.push(d));
      guest.sendData(1);
      await drain();
      expect(a).toEqual([1]);
      expect(b).toEqual([1]);
      const late: unknown[] = [];
      host.attach((d) => late.push(d));
      expect(late).toEqual([]);
    });

    it("holds again after the last board detaches", async () => {
      const { host, guest } = await connectPair();
      const first: unknown[] = [];
      const off = host.attach((d) => first.push(d));
      guest.sendData("seen");
      await drain();
      off();
      guest.sendData("missed");
      await drain();
      const next: unknown[] = [];
      host.attach((d) => next.push(d));
      expect(first).toEqual(["seen"]);
      expect(next).toEqual(["missed"]);
    });

    it("keeps only the newest HELD_LIMIT messages", async () => {
      const { host, guest } = await connectPair();
      for (let i = 0; i < HELD_LIMIT + 5; i++) guest.sendData(i);
      await drain();
      const got: unknown[] = [];
      host.attach((d) => got.push(d));
      expect(got).toHaveLength(HELD_LIMIT);
      expect(got[0]).toBe(5);
      expect(got[HELD_LIMIT - 1]).toBe(HELD_LIMIT + 4);
    });

    it("forgets held messages when the room ends", async () => {
      const { host, guest } = await connectPair();
      guest.sendData("old room");
      await drain();
      host.disconnect();
      const got: unknown[] = [];
      host.attach((d) => got.push(d));
      expect(got).toEqual([]);
    });

    it("reports a handler that throws while replaying and still attaches it", async () => {
      const report = vi.spyOn(console, "error").mockImplementation(() => {});
      const { host, guest } = await connectPair();
      guest.sendData(1);
      await drain();
      const got: unknown[] = [];
      let first = true;
      host.attach((d) => {
        got.push(d);
        if (first) {
          first = false;
          throw new Error("boom");
        }
      });
      guest.sendData(2);
      await drain();
      expect(got).toEqual([1, 2]);
      expect(report).toHaveBeenCalledTimes(1);
      report.mockRestore();
    });
  });

  it("turns undefined into null so the payload survives JSON", async () => {
    const { host, guest } = await connectPair();
    const got = record(host);
    guest.sendData(undefined);
    await drain();
    expect(got).toEqual([null]);
  });

  it("drops sendData when there is no one to send to instead of replaying it to the next guest", async () => {
    const idle = make();
    expect(() => idle.sendData("x")).not.toThrow();
    const host = make();
    await host.hostGame();
    expect(() => host.sendData("early")).not.toThrow();
    await drain();
    const guest = make();
    const got = record(guest);
    await guest.joinGame(host.getSnapshot().peerId as string);
    await advance(100);
    expect(guest.getSnapshot().status).toBe("connected");
    expect(got).toEqual([]);
  });
});

describe("heartbeat", () => {
  it("keeps a healthy link open and never raises a false alarm", async () => {
    const { host, guest } = await connectPair();
    await advance(60_000);
    expect(host.getSnapshot()).toMatchObject({ status: "connected", lastError: null, connectionQuality: "good" });
    expect(guest.getSnapshot()).toMatchObject({ status: "connected", lastError: null, connectionQuality: "good" });
    const pings = guestConn(guest).sent.filter((m) => (m as { t?: string }).t === "ping");
    expect(pings.length).toBeGreaterThanOrEqual(18);
  });

  it("host: a guest that goes silent is reported as left within 10 seconds", async () => {
    const { host, guest } = await connectPair();
    guestConn(guest).blackhole();

    await advance(TIMING.peerTimeoutMs - 1500);
    expect(host.getSnapshot().status).toBe("connected");

    await advance(1600);
    expect(host.getSnapshot().status).toBe("hosting");
    expect(host.getSnapshot().lastError?.reason).toBe("peer_left");
    expect(host.getSnapshot().connectionQuality).toBe("unknown");
  });

  it("guest: a host that goes silent starts a reconnect within 10 seconds", async () => {
    const { guest } = await connectPair();
    guestConn(guest).blackhole();

    await advance(TIMING.peerTimeoutMs - 1500);
    expect(guest.getSnapshot().status).toBe("connected");

    await advance(1600);
    expect(guest.getSnapshot().status).toBe("reconnecting");
  });

  it("flags a poor connection before declaring the peer gone", async () => {
    const { guest } = await connectPair();
    guestConn(guest).blackhole();
    await advance(TIMING.poorAfterMs + 1500);
    expect(guest.getSnapshot()).toMatchObject({ status: "connected", connectionQuality: "poor" });
  });
});

describe("reconnecting", () => {
  it("brings a guest back after the link closes, with no error left behind", async () => {
    const { host, guest, code } = await connectPair();
    const hostConn = hostPeer(code).conns.find((c) => c.open) as FakeConn;
    hostConn.close();
    await advance(10);

    expect(guest.getSnapshot().status).toBe("reconnecting");
    expect(host.getSnapshot().lastError?.reason).toBe("peer_left");

    await advance(3000);
    expect(guest.getSnapshot()).toMatchObject({ status: "connected", lastError: null });
    expect(host.getSnapshot()).toMatchObject({ status: "connected", lastError: null });
  });

  it("replays what was lost during the outage, once and in order", async () => {
    const { host, guest } = await connectPair();
    const hostGot = record(host);
    const guestGot = record(guest);

    guestConn(guest).blackhole();
    guest.sendData("a");
    guest.sendData("b");
    guest.sendData("c");
    host.sendData("h1");
    await drain();
    expect(hostGot).toEqual([]);

    await advance(TIMING.peerTimeoutMs + 6000);

    expect(host.getSnapshot().status).toBe("connected");
    expect(guest.getSnapshot().status).toBe("connected");
    expect(hostGot).toEqual(["a", "b", "c"]);
    expect(guestGot).toEqual(["h1"]);
  });

  it("replays in the game's own protocol version, so a Battleship answer lost in an outage still lands", async () => {
    const { host, guest } = await connectPair("battleship");
    const hostGot = record(host);
    const guestGot = record(guest);

    guestConn(guest).blackhole();
    guest.sendData({ kind: "answer", n: 1 });
    host.sendData({ kind: "fire", n: 2 });
    await drain();
    expect(hostGot).toEqual([]);

    await advance(TIMING.peerTimeoutMs + 6000);

    expect(host.getSnapshot().status).toBe("connected");
    expect(hostGot).toEqual([{ kind: "answer", n: 1 }]);
    expect(guestGot).toEqual([{ kind: "fire", n: 2 }]);
  });

  it("does not replay a message that arrived before the link died", async () => {
    const { host, guest } = await connectPair();
    const guestGot = record(guest);
    host.sendData("m1");
    await drain();
    expect(guestGot).toEqual(["m1"]);

    guestConn(guest).blackhole();
    await advance(TIMING.peerTimeoutMs + 6000);

    expect(guest.getSnapshot().status).toBe("connected");
    expect(guestGot).toEqual(["m1"]);
  });

  it("gives up after five attempts and says the connection was lost", async () => {
    const { guest, code } = await connectPair();
    const peer = ownPeer(guest);
    hostPeer(code).destroy();
    await advance(120_000);

    expect(guest.getSnapshot()).toMatchObject({ status: "disconnected", peerId: null });
    expect(guest.getSnapshot().lastError?.reason).toBe("connection_lost");
    expect(peer.conns).toHaveLength(1 + MAX_RECONNECT_ATTEMPTS);
    await advance(120_000);
    expect(peer.conns).toHaveLength(1 + MAX_RECONNECT_ATTEMPTS);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("re-registers with the matchmaking server first if the guest lost it", async () => {
    const { host, guest, code } = await connectPair();
    ownPeer(guest).loseSignaling();
    hostPeer(code).conns.find((c) => c.open)?.close();
    await advance(10);
    expect(guest.getSnapshot().status).toBe("reconnecting");

    await advance(6000);
    expect(guest.getSnapshot().status).toBe("connected");
    expect(host.getSnapshot().status).toBe("connected");
  });
});

describe("lifecycle", () => {
  it("clears the state and the error on disconnect", async () => {
    const guest = make();
    await guest.joinGame("ABCD");
    await drain();
    expect(guest.getSnapshot().lastError).not.toBeNull();
    guest.disconnect();
    expect(guest.getSnapshot()).toMatchObject({ status: "disconnected", peerId: null, isHost: false, lastError: null, lastMessage: null });
  });

  it("notifies listeners only when something changed", async () => {
    const host = make();
    const listener = vi.fn();
    const off = host.onChange(listener);
    host.disconnect();
    expect(listener).not.toHaveBeenCalled();
    await host.hostGame();
    expect(listener).toHaveBeenCalled();
    const calls = listener.mock.calls.length;
    off();
    host.disconnect();
    expect(listener.mock.calls.length).toBe(calls);
  });

  it("leaves no timers and no registered peers after dispose", async () => {
    const { host, code } = await connectPair();
    const stranger = make();
    await stranger.joinGame(code);
    const raw = await rawClient(code);
    await advance(100);
    host.disconnect();
    raw.peer.destroy();

    for (const session of sessions) session.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(FakePeer.registry.size).toBe(0);
  });

  it("can be used again after dispose, as React StrictMode does", async () => {
    const host = make();
    await host.hostGame();
    host.dispose();
    expect(host.getSnapshot().status).toBe("disconnected");
    await host.hostGame();
    expect(host.getSnapshot().status).toBe("hosting");
  });

  it("closes the connection and peer when disposed mid-game", async () => {
    const { host, guest } = await connectPair();
    host.dispose();
    await advance(200);

    // The host said bye before it closed, so the guest learns the host left on
    // purpose, gives up cleanly and does not start reconnecting to a dead room.
    expect(host.getSnapshot().status).toBe("disconnected");
    expect(guest.getSnapshot().status).toBe("disconnected");
    expect(guest.getSnapshot().lastError?.reason).toBe("peer_left");
    expect(FakePeer.instances.filter((p) => !p.destroyed)).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
