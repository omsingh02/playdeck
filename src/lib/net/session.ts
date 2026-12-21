/**
 * The Playdeck peer-to-peer transport, with no React in it.
 *
 * One PeerSession is one player's side of one room. It owns every PeerJS object,
 * timer and listener it creates, so tearing it down leaves nothing behind.
 *
 *   host:  hostGame()  -> registers `playdeck-ABCD` -> waits for a guest's `hello`
 *   guest: joinGame()  -> dials that id            -> sends `hello` -> gets `hello_ack`
 *
 * Rules the rest of the app can rely on:
 *   - A room seats one guest. A second connection is refused with `room_full`;
 *     the seat stays reserved for the same guest (by session id) until they leave.
 *   - Both sides must name the same game and protocol version before play starts.
 *   - A silent peer is noticed within 10 seconds. A guest then reconnects (five
 *     attempts, backed off); a host reports `peer_left` and keeps the room open.
 *   - Every message reaches `subscribe` handlers in order and exactly once, even
 *     across a reconnect (see ledger.ts).
 */
import type { PeerJSOption } from "peerjs";
import { connectionError, reasonFromPeerError, type ConnectionError, type ConnectionErrorReason } from "./errors";
import { buildPeerOptions } from "./iceConfig";
import { Ledger } from "./ledger";
import {
  isEnvelope,
  isForeignVersionHello,
  isForeignVersionReject,
  makeEnvelope,
  protocolVersionFor,
  type Envelope,
  type EnvelopeBody,
  type EnvelopeOf,
  type RejectReason,
} from "./protocol";
import { generateRoomCode, isValidRoomCode, normalizeRoomCode, toPeerId } from "./roomCode";

export type ConnectionStatus = "disconnected" | "connecting" | "hosting" | "connected" | "reconnecting";
export type ConnectionQuality = "good" | "poor" | "unknown";

/** The slice of PeerJS this file uses, so tests can supply an in-memory fake. */
export type NetListener = (...args: never[]) => void;

export interface ConnLike {
  open: boolean;
  send(data: unknown): void;
  close(): void;
  on(event: string, fn: NetListener): unknown;
  off(event: string, fn: NetListener): unknown;
}

export interface PeerLike {
  id: string;
  open: boolean;
  disconnected: boolean;
  destroyed: boolean;
  connect(id: string, options?: { reliable?: boolean; serialization?: string }): ConnLike;
  reconnect(): void;
  destroy(): void;
  on(event: string, fn: NetListener): unknown;
  off(event: string, fn: NetListener): unknown;
}

export const TIMING = {
  /** How often the link is checked. */
  tickMs: 1000,
  pingEveryMs: 3000,
  /** Silence this long marks the connection "poor". */
  poorAfterMs: 5000,
  /** Silence this long means the other side is gone. */
  peerTimeoutMs: 10_000,
  /** Registering with the matchmaking server. */
  openTimeoutMs: 15_000,
  /** Opening a link to the host and finishing the handshake. */
  joinTimeoutMs: 15_000,
  /** Same, for each reconnect attempt. */
  attemptTimeoutMs: 8000,
  /** A host closes a connection that has not said hello by now. */
  helloTimeoutMs: 5000,
  /** Grace period so a `reject` reaches the other side before we hang up. */
  refuseCloseMs: 500,
  /** Grace period so a `bye` is sent before the connection is torn down. */
  byeFlushMs: 150,
  reconnectBaseMs: 800,
  signalingBaseMs: 1000,
  signalingMaxMs: 8000,
} as const;

export const MAX_RECONNECT_ATTEMPTS = 5;
const MAX_ROOM_CODE_TRIES = 5;
const MAX_SIGNALING_RETRIES = 5;
/** Most messages kept for a board that has not mounted yet. */
export const HELD_LIMIT = 100;

export interface PeerSnapshot {
  /** The four-letter room code, for both host and guest. */
  peerId: string | null;
  status: ConnectionStatus;
  isHost: boolean;
  connectionQuality: ConnectionQuality;
  lastError: ConnectionError | null;
}

const IDLE: PeerSnapshot = {
  peerId: null,
  status: "disconnected",
  isHost: false,
  connectionQuality: "unknown",
  lastError: null,
};

export interface SessionOptions {
  /** The game being played, read when a handshake happens. */
  game: () => string | undefined;
  createPeer?: (id?: string) => PeerLike | Promise<PeerLike>;
  /** Random bytes for room codes; defaults to the browser's CSPRNG. */
  random?: (length: number) => Uint8Array;
}

type Timer = ReturnType<typeof setTimeout>;
type Phase = "idle" | "joining" | "reconnecting" | "joined";
type OpenResult = { peer: PeerLike } | { type: string };
interface Farewell {
  timer: Timer;
  run: () => void;
}

type PeerCtor = typeof import("peerjs")["default"];
let cachedPeerCtor: PeerCtor | null = null;
let peerCtorPromise: Promise<PeerCtor> | null = null;

const loadPeerCtor = (): Promise<PeerCtor> => {
  peerCtorPromise ??= import("peerjs").then((m) => {
    cachedPeerCtor = m.default;
    return m.default;
  });
  return peerCtorPromise;
};

const instantiatePeer = (Peer: PeerCtor, id?: string): PeerLike => {
  const options: PeerJSOption = buildPeerOptions();
  return (id ? new Peer(id, options) : new Peer(options)) as unknown as PeerLike;
};

function newSessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export class PeerSession {
  private snap: PeerSnapshot = IDLE;
  private readonly changeListeners = new Set<() => void>();
  private readonly subscribers = new Set<(data: unknown) => void>();
  /** Boards currently listening (see `attach`). */
  private readonly attached = new Set<(data: unknown) => void>();
  /** Messages that arrived while no board was attached, oldest first. */
  private held: unknown[] = [];

  private readonly timers = new Set<Timer>();
  private readonly leaving = new Set<Farewell>();
  /** Connections we closed on purpose; their late events are ignored. */
  private readonly quiet = new WeakSet<ConnLike>();
  /** Host: connections that have not said hello yet. */
  private readonly pending = new Map<ConnLike, Timer>();
  private readonly refusing = new Set<ConnLike>();

  private ledger = new Ledger();
  /** Bumped by every start, failure and teardown so stale async steps stop. */
  private epoch = 0;
  private peer: PeerLike | null = null;
  private conn: ConnLike | null = null;
  private ready = false;
  private phase: Phase = "idle";
  private opening: (() => void) | null = null;
  private attemptLive = false;
  private attemptTimer: Timer | null = null;
  private heartbeat: Timer | null = null;
  private attempts = 0;
  private signalingRetries = 0;
  private lastSeen = 0;
  private lastPing = 0;
  /** Host: the session id that holds the one seat. Guest: this player's own id. */
  private seat: string | null = null;
  private sessionId = "";
  private hostPeerId = "";

  private readonly createPeer?: (id?: string) => PeerLike | Promise<PeerLike>;
  private readonly random?: (length: number) => Uint8Array;

  constructor(private readonly options: SessionOptions) {
    this.createPeer = options.createPeer;
    this.random = options.random;
  }

  /* ------------------------------------------------------------ observing */

  getSnapshot = (): PeerSnapshot => this.snap;

  onChange = (listener: () => void): (() => void) => {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  };

  /** Receives every message from the other player, in order, exactly once. */
  subscribe = (handler: (data: unknown) => void): (() => void) => {
    this.subscribers.add(handler);
    return () => {
      this.subscribers.delete(handler);
    };
  };

  /**
   * Like `subscribe`, but for the board. The other player's game can be a lazy
   * chunk away from mounting when the first move arrives, so anything delivered
   * while no board was attached is held and handed over, in order, to the next
   * board that attaches. Held messages are dropped when the room ends.
   */
  attach = (handler: (data: unknown) => void): (() => void) => {
    this.attached.add(handler);
    const backlog = this.held;
    this.held = [];
    for (const data of backlog) this.callHandler(handler, data);
    return () => {
      this.attached.delete(handler);
    };
  };

  private callHandler(handler: (data: unknown) => void, data: unknown): void {
    try {
      handler(data);
    } catch (error) {
      console.error("[playdeck] a message handler threw", error);
    }
  }

  private set(patch: Partial<PeerSnapshot>): void {
    const next = { ...this.snap, ...patch };
    const changed = (Object.keys(patch) as Array<keyof PeerSnapshot>).some((key) => next[key] !== this.snap[key]);
    if (!changed) return;
    this.snap = next;
    for (const listener of [...this.changeListeners]) listener();
  }

  /* ------------------------------------------------------------- commands */

  hostGame = async (): Promise<void> => {
    const epoch = this.begin(true);
    try {
      for (let attempt = 0; attempt < MAX_ROOM_CODE_TRIES; attempt++) {
        const code = generateRoomCode(this.random);
        const result = await this.openPeer(toPeerId(code));
        if (epoch !== this.epoch) {
          if ("peer" in result) this.destroyPeer(result.peer);
          return;
        }
        if ("peer" in result) {
          this.peer = result.peer;
          this.attachPeer(result.peer, epoch);
          this.set({ peerId: code, status: "hosting" });
          return;
        }
        // Only a taken id is worth another try; anything else will fail again.
        if (result.type !== "unavailable-id") {
          this.fail(result.type === "timeout" ? "server_unreachable" : reasonFromPeerError(result.type));
          return;
        }
      }
      this.fail("no_room_code");
    } catch {
      if (epoch === this.epoch) this.fail("unknown");
    }
  };

  joinGame = async (rawCode: string): Promise<void> => {
    const epoch = this.begin(false);
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      this.fail("invalid_code");
      return;
    }
    this.hostPeerId = toPeerId(code);
    this.sessionId = newSessionId();
    this.phase = "joining";
    this.set({ peerId: code });
    try {
      const result = await this.openPeer();
      if (epoch !== this.epoch) {
        if ("peer" in result) this.destroyPeer(result.peer);
        return;
      }
      if (!("peer" in result)) {
        this.fail(result.type === "timeout" ? "server_unreachable" : reasonFromPeerError(result.type));
        return;
      }
      this.peer = result.peer;
      this.attachPeer(result.peer, epoch);
      this.attemptLive = true;
      this.dial(result.peer, epoch);
    } catch {
      if (epoch === this.epoch) this.fail("unknown");
    }
  };

  sendData = (data: unknown): void => {
    if (this.snap.status !== "connected" && this.snap.status !== "reconnecting") return;
    const entry = this.ledger.push(data === undefined ? null : data);
    if (this.conn && this.ready) {
      this.rawSend(this.conn, makeEnvelope(entry.seq, { t: "data", data: entry.data }, this.ledger.lastDelivered, this.version()));
    }
  };

  /** The player chose to leave. Tells the other side, then tears everything down. */
  disconnect = (): void => {
    const farewell = this.conn !== null && this.ready;
    if (farewell) this.send(this.conn, { t: "bye" });
    this.release(farewell ? TIMING.byeFlushMs : 0);
    this.reset();
    this.set({ ...IDLE });
  };

  /** The page is going away: tear down at once and leave no timers behind. */
  dispose = (): void => {
    if (this.conn && this.ready) this.send(this.conn, { t: "bye" });
    this.release(0);
    for (const farewell of [...this.leaving]) {
      clearTimeout(farewell.timer);
      farewell.run();
    }
    this.leaving.clear();
    this.reset();
    this.set({ ...IDLE });
  };

  /* ----------------------------------------------------------- lifecycle */

  private begin(isHost: boolean): number {
    this.release(0);
    this.reset();
    this.set({ ...IDLE, status: "connecting", isHost });
    return this.epoch;
  }

  /** Forgets all per-room state and invalidates anything still in flight. */
  private reset(): void {
    this.epoch++;
    this.ledger.reset();
    this.held = [];
    this.seat = null;
    this.sessionId = "";
    this.hostPeerId = "";
    this.phase = "idle";
    this.attemptLive = false;
    this.attempts = 0;
    this.signalingRetries = 0;
  }

  private fail(reason: ConnectionErrorReason): void {
    this.release(0);
    this.reset();
    this.set({ ...IDLE, lastError: connectionError(reason) });
  }

  /**
   * Lets go of every connection, peer and timer. With a delay the actual closing
   * waits, so a final `bye` or `reject` can leave first.
   */
  private release(delayMs: number): void {
    const conns = [this.conn, ...this.pending.keys(), ...this.refusing].filter((c): c is ConnLike => c !== null);
    const peer = this.peer;
    const abortOpen = this.opening;

    this.clearTimers();
    this.conn = null;
    this.peer = null;
    this.ready = false;
    this.opening = null;
    this.pending.clear();
    this.refusing.clear();
    for (const conn of conns) this.quiet.add(conn);
    abortOpen?.();

    const close = () => {
      for (const conn of conns) this.closeConn(conn);
      this.destroyPeer(peer);
    };
    if (delayMs <= 0) {
      close();
      return;
    }
    const farewell: Farewell = {
      timer: setTimeout(() => {
        this.leaving.delete(farewell);
        close();
      }, delayMs),
      run: close,
    };
    this.leaving.add(farewell);
  }

  /* -------------------------------------------------------------- helpers */

  private gameId(): string {
    return this.options.game() ?? "unknown";
  }

  /** The envelope version both players must speak for the game being played. */
  private version(): number {
    return protocolVersionFor(this.gameId());
  }

  private after(ms: number, fn: () => void): Timer {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private cancel(id: Timer | null | undefined): null {
    if (id != null) {
      clearTimeout(id);
      this.timers.delete(id);
    }
    return null;
  }

  private clearTimers(): void {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.heartbeat = null;
    this.attemptTimer = null;
  }

  private closeConn(conn: ConnLike | null | undefined): void {
    if (!conn) return;
    this.quiet.add(conn);
    try {
      conn.close();
    } catch {
      /* already closed */
    }
  }

  private destroyPeer(peer: PeerLike | null | undefined): void {
    if (!peer) return;
    try {
      peer.destroy();
    } catch {
      /* already destroyed */
    }
  }

  private rawSend(conn: ConnLike | null, envelope: Envelope): void {
    if (!conn) return;
    try {
      conn.send(envelope);
    } catch {
      // The link is closing. Its close event or the heartbeat takes it from here.
    }
  }

  private send(conn: ConnLike | null, body: EnvelopeBody): void {
    this.rawSend(conn, makeEnvelope(this.ledger.nextSeq(), body, this.ledger.lastDelivered, this.version()));
  }

  /** Registers a peer with the server, resolving with the peer or the error type. */
  private openPeer(id?: string): Promise<OpenResult> {
    const startEpoch = this.epoch;
    return new Promise((resolve) => {
      const attach = (peer: PeerLike) => {
        let timer: Timer | null = null;
        const finish = (result: OpenResult) => {
          timer = this.cancel(timer);
          peer.off("open", onOpen);
          peer.off("error", onError);
          this.opening = null;
          resolve(result);
        };
        const onOpen = () => finish({ peer });
        const onError = (err?: { type?: string }) => {
          this.destroyPeer(peer);
          finish({ type: err?.type ?? "unknown" });
        };
        this.opening = () => {
          this.destroyPeer(peer);
          finish({ type: "cancelled" });
        };
        timer = this.after(TIMING.openTimeoutMs, () => {
          timer = null;
          this.destroyPeer(peer);
          finish({ type: "timeout" });
        });
        peer.on("open", onOpen);
        peer.on("error", onError);
      };

      const attachAfterCreate = (make: () => PeerLike) => {
        let peer: PeerLike;
        try {
          peer = make();
        } catch {
          this.opening = null;
          resolve({ type: "browser-incompatible" });
          return;
        }
        attach(peer);
      };

      if (!this.createPeer) {
        if (cachedPeerCtor) {
          attachAfterCreate(() => instantiatePeer(cachedPeerCtor!, id));
          return;
        }
        this.opening = () => {
          this.opening = null;
          resolve({ type: "cancelled" });
        };
        loadPeerCtor().then(
          (Peer) => {
            if (startEpoch !== this.epoch) {
              resolve({ type: "cancelled" });
              return;
            }
            // Construct and register open/error listeners synchronously in the same turn.
            attachAfterCreate(() => instantiatePeer(Peer, id));
          },
          () => {
            this.opening = null;
            resolve({ type: "browser-incompatible" });
          },
        );
        return;
      }

      let created: PeerLike | Promise<PeerLike>;
      try {
        created = this.createPeer(id);
      } catch {
        resolve({ type: "browser-incompatible" });
        return;
      }
      if (created instanceof Promise) {
        this.opening = () => {
          this.opening = null;
          resolve({ type: "cancelled" });
        };
        created.then(
          (peer) => {
            if (startEpoch !== this.epoch) {
              this.destroyPeer(peer);
              resolve({ type: "cancelled" });
              return;
            }
            attach(peer);
          },
          () => {
            this.opening = null;
            resolve({ type: "browser-incompatible" });
          },
        );
      } else {
        attach(created);
      }
    });
  }

  private attachPeer(peer: PeerLike, epoch: number): void {
    const current = () => epoch === this.epoch && peer === this.peer;
    peer.on("connection", (conn: ConnLike) => this.onIncoming(conn, current()));
    peer.on("disconnected", () => {
      if (current()) this.recoverSignaling(peer, epoch);
    });
    peer.on("open", () => {
      if (current()) this.signalingRetries = 0;
    });
    peer.on("error", (err?: { type?: string }) => {
      if (current()) this.onPeerError(err?.type);
    });
    peer.on("close", () => {
      // The peer was destroyed under us. A game in progress does not need it any
      // more, but a room nobody has joined yet is now unreachable.
      if (current() && this.snap.isHost && !this.conn) this.fail("server_unreachable");
    });
  }

  private onPeerError(type: string | undefined): void {
    // Matchmaking trouble is retried from the `disconnected` event. A host has
    // nothing to do about a guest's failed negotiation: the guest retries.
    if (this.snap.isHost || this.ready) return;
    if (type === "peer-unavailable" || type === "webrtc") this.attemptFailed(reasonFromPeerError(type));
  }

  /** Re-registers with the matchmaking server, backing off between tries. */
  private recoverSignaling(peer: PeerLike, epoch: number): void {
    if (peer.destroyed) return;
    if (this.signalingRetries >= MAX_SIGNALING_RETRIES) {
      // A running game does not need the server; a room nobody has reached does.
      if (this.snap.isHost && !this.conn) this.fail("server_unreachable");
      return;
    }
    const delay = Math.min(TIMING.signalingBaseMs * 2 ** this.signalingRetries, TIMING.signalingMaxMs);
    this.signalingRetries++;
    this.after(delay, () => {
      if (epoch !== this.epoch || peer !== this.peer || peer.destroyed || !peer.disconnected) return;
      try {
        peer.reconnect();
      } catch {
        /* already reconnecting */
      }
    });
  }

  /* ----------------------------------------------------------------- host */

  private onIncoming(conn: ConnLike, current: boolean): void {
    if (!current || !this.snap.isHost) {
      this.closeConn(conn);
      return;
    }
    this.pending.set(
      conn,
      this.after(TIMING.helloTimeoutMs, () => {
        this.pending.delete(conn);
        this.closeConn(conn);
      }),
    );
    conn.on("data", (raw: unknown) => this.onHostData(conn, raw));
    conn.on("close", () => this.onHostClose(conn));
    conn.on("error", () => {
      /* a close event follows */
    });
  }

  private onHostData(conn: ConnLike, raw: unknown): void {
    if (this.quiet.has(conn)) return;
    if (conn === this.conn) {
      if (isEnvelope(raw, this.version())) this.handleEnvelope(raw);
      return;
    }
    if (this.pending.has(conn)) this.onHello(conn, raw);
  }

  private onHello(conn: ConnLike, raw: unknown): void {
    if (isForeignVersionHello(raw, this.version())) {
      // Another build. Answer in the version it speaks, or it cannot read why it was refused.
      const hello = raw as { v: number; game?: unknown };
      const otherGame = typeof hello.game === "string" && hello.game !== this.gameId();
      this.refuse(conn, otherGame ? "other_game" : "version_mismatch", hello.v);
      return;
    }
    if (!isEnvelope(raw, this.version()) || raw.t !== "hello") {
      this.dropPending(conn, true);
      return;
    }
    if (raw.game !== this.gameId()) {
      this.refuse(conn, "other_game");
      return;
    }
    if (this.seat !== null && raw.session !== this.seat) {
      this.refuse(conn, "room_full");
      return;
    }

    // Accepted. If this is the same guest coming back before we noticed their old
    // link had died, the old link goes quietly.
    this.dropPending(conn, false);
    if (this.conn && this.conn !== conn) this.closeConn(this.conn);
    this.conn = conn;
    this.seat = raw.session;
    if (raw.ack !== undefined) this.ledger.acknowledge(raw.ack);
    this.send(conn, { t: "hello_ack", game: this.gameId() });
    this.becomeReady();
  }

  private dropPending(conn: ConnLike, close: boolean): void {
    this.cancel(this.pending.get(conn));
    this.pending.delete(conn);
    if (close) this.closeConn(conn);
  }

  private refuse(conn: ConnLike, reason: RejectReason, version: number = this.version()): void {
    this.dropPending(conn, false);
    this.rawSend(conn, makeEnvelope(0, { t: "reject", reason }, undefined, version));
    this.refusing.add(conn);
    this.after(TIMING.refuseCloseMs, () => {
      this.refusing.delete(conn);
      this.closeConn(conn);
    });
  }

  private onHostClose(conn: ConnLike): void {
    if (this.pending.has(conn)) {
      this.dropPending(conn, false);
      return;
    }
    if (this.quiet.has(conn) || conn !== this.conn) return;
    this.hostLosesGuest(false);
  }

  /**
   * The guest is gone. The room stays open; the seat stays theirs unless they
   * left on purpose, so a stranger cannot slip into a game in progress.
   */
  private hostLosesGuest(freeSeat: boolean): void {
    this.closeConn(this.conn);
    this.conn = null;
    this.ready = false;
    this.heartbeat = this.cancel(this.heartbeat);
    if (freeSeat) {
      this.seat = null;
      this.ledger.reset();
    }
    this.set({ status: "hosting", connectionQuality: "unknown", lastError: connectionError("peer_left") });
  }

  /* ---------------------------------------------------------------- guest */

  private dial(peer: PeerLike, epoch: number): void {
    if (this.conn || epoch !== this.epoch) return;
    let conn: ConnLike | undefined;
    try {
      conn = peer.connect(this.hostPeerId, { reliable: true, serialization: "json" });
    } catch {
      conn = undefined;
    }
    // PeerJS hands back nothing when this peer has lost the matchmaking server.
    if (!conn) {
      this.attemptFailed("server_unreachable");
      return;
    }
    const link = conn;
    this.conn = link;
    this.ready = false;
    if (this.phase === "joining") {
      this.attemptTimer = this.after(TIMING.joinTimeoutMs, () => {
        this.attemptTimer = null;
        this.attemptFailed("timeout");
      });
    }
    link.on("open", () => {
      if (link !== this.conn || this.quiet.has(link)) return;
      this.send(link, { t: "hello", game: this.gameId(), session: this.sessionId });
    });
    link.on("data", (raw: unknown) => this.onGuestData(link, raw));
    link.on("close", () => this.onGuestClose(link));
    link.on("error", () => {
      /* a close event follows */
    });
  }

  private onGuestData(conn: ConnLike, raw: unknown): void {
    if (conn !== this.conn || this.quiet.has(conn)) return;
    if (!this.ready && isForeignVersionReject(raw, this.version())) {
      // The host is on another version and says so in its own.
      this.fail("version_mismatch");
      return;
    }
    if (!isEnvelope(raw, this.version())) return;
    if (this.ready) {
      this.handleEnvelope(raw);
      return;
    }
    if (raw.t === "reject") {
      this.fail(raw.reason);
    } else if (raw.t === "hello_ack") {
      if (raw.game !== this.gameId()) {
        this.fail("other_game");
        return;
      }
      if (raw.ack !== undefined) this.ledger.acknowledge(raw.ack);
      this.becomeReady();
    }
  }

  private onGuestClose(conn: ConnLike): void {
    if (conn !== this.conn || this.quiet.has(conn)) return;
    const wasReady = this.ready;
    this.conn = null;
    this.ready = false;
    this.heartbeat = this.cancel(this.heartbeat);
    if (wasReady) this.beginReconnect();
    else this.attemptFailed("link_failed");
  }

  /** A joining or reconnecting attempt did not work out. */
  private attemptFailed(reason: ConnectionErrorReason): void {
    if (!this.attemptLive) return;
    this.attemptLive = false;
    if (this.phase === "joining") {
      this.fail(reason);
      return;
    }
    if (this.phase !== "reconnecting") return;
    this.attemptTimer = this.cancel(this.attemptTimer);
    this.opening?.();
    this.closeConn(this.conn);
    this.conn = null;
    this.ready = false;
    this.scheduleReconnect();
  }

  private beginReconnect(): void {
    if (this.snap.isHost || this.phase === "reconnecting") return;
    this.phase = "reconnecting";
    this.attempts = 0;
    this.heartbeat = this.cancel(this.heartbeat);
    this.set({ status: "reconnecting", connectionQuality: "unknown" });
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.attempts >= MAX_RECONNECT_ATTEMPTS) {
      this.fail("connection_lost");
      return;
    }
    const backoff = TIMING.reconnectBaseMs * 2 ** Math.min(this.attempts, 4);
    this.attempts++;
    const epoch = this.epoch;
    this.after(backoff + Math.random() * 500, () => this.runAttempt(epoch));
  }

  private runAttempt(epoch: number): void {
    if (epoch !== this.epoch || this.phase !== "reconnecting") return;
    this.attemptLive = true;
    this.attemptTimer = this.after(TIMING.attemptTimeoutMs, () => {
      this.attemptTimer = null;
      this.attemptFailed("timeout");
    });

    const peer = this.peer;
    if (!peer || peer.destroyed) {
      void this.openFreshPeer(epoch);
      return;
    }
    if (!peer.disconnected) {
      this.dial(peer, epoch);
      return;
    }
    // Lost the matchmaking server too: get it back before dialling.
    const onOpen = () => {
      peer.off("open", onOpen);
      if (epoch === this.epoch && peer === this.peer && this.attemptLive) this.dial(peer, epoch);
    };
    peer.on("open", onOpen);
    try {
      peer.reconnect();
    } catch {
      /* already reconnecting */
    }
  }

  private async openFreshPeer(epoch: number): Promise<void> {
    const result = await this.openPeer();
    if (epoch !== this.epoch || !this.attemptLive) {
      if ("peer" in result) this.destroyPeer(result.peer);
      return;
    }
    if (!("peer" in result)) {
      this.attemptFailed(result.type === "timeout" ? "server_unreachable" : reasonFromPeerError(result.type));
      return;
    }
    this.peer = result.peer;
    this.attachPeer(result.peer, epoch);
    this.dial(result.peer, epoch);
  }

  /* --------------------------------------------------------------- shared */

  /** The handshake is done: start the heartbeat and replay anything unconfirmed. */
  private becomeReady(): void {
    this.ready = true;
    this.phase = "joined";
    this.attemptLive = false;
    this.attempts = 0;
    this.attemptTimer = this.cancel(this.attemptTimer);
    this.lastSeen = this.lastPing = Date.now();
    this.set({ status: "connected", connectionQuality: "good", lastError: null });
    this.heartbeat = this.after(TIMING.tickMs, this.tick);
    for (const message of this.ledger.unacknowledged()) {
      this.rawSend(this.conn, makeEnvelope(message.seq, { t: "data", data: message.data }, this.ledger.lastDelivered, this.version()));
    }
  }

  private handleEnvelope(envelope: Envelope): void {
    this.lastSeen = Date.now();
    if (envelope.ack !== undefined) this.ledger.acknowledge(envelope.ack);
    switch (envelope.t) {
      case "ping":
        this.send(this.conn, { t: "pong" });
        break;
      case "data":
        this.deliver(envelope);
        break;
      case "bye":
        if (this.snap.isHost) this.hostLosesGuest(true);
        else this.fail("peer_left");
        break;
      default:
        // pong, or a handshake message on a link that is already established
        break;
    }
  }

  private deliver(envelope: EnvelopeOf<"data">): void {
    if (!this.ledger.accept(envelope.seq)) return;
    for (const handler of [...this.subscribers]) this.callHandler(handler, envelope.data);
    if (this.attached.size === 0) {
      this.held.push(envelope.data);
      if (this.held.length > HELD_LIMIT) this.held.shift();
    } else {
      for (const handler of [...this.attached]) this.callHandler(handler, envelope.data);
    }
  }

  private tick = (): void => {
    this.heartbeat = null;
    if (!this.conn || !this.ready) return;
    const now = Date.now();
    const silent = now - this.lastSeen;
    if (silent >= TIMING.peerTimeoutMs) {
      this.onSilent();
      return;
    }
    if (now - this.lastPing >= TIMING.pingEveryMs) {
      this.lastPing = now;
      this.send(this.conn, { t: "ping" });
    }
    this.set({ connectionQuality: silent >= TIMING.poorAfterMs ? "poor" : "good" });
    this.heartbeat = this.after(TIMING.tickMs, this.tick);
  };

  /** Nothing has arrived for too long. */
  private onSilent(): void {
    if (this.snap.isHost) {
      this.hostLosesGuest(false);
      return;
    }
    this.closeConn(this.conn);
    this.conn = null;
    this.ready = false;
    this.beginReconnect();
  }
}
