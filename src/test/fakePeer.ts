/**
 * An in-memory stand-in for PeerJS: a registry of peer ids (so collisions and
 * "no such peer" behave like the real server) plus data connections that deliver
 * JSON-cloned messages in order. Everything is asynchronous through microtasks,
 * so tests drive time with fake timers and stay deterministic.
 *
 * Failure controls the tests use:
 *   - FakePeer.signalingDown   new peers and reconnects fail like an unreachable server
 *   - FakePeer.hangOpen        new peers never finish opening
 *   - FakePeer.stallLinks      data connections are found but never open
 *   - conn.blackhole()         traffic in both directions vanishes, no close event
 *   - peer.loseSignaling()     the server forgets the peer, open connections survive
 */
import type { NetListener, PeerLike } from "@/lib/net/session";

type Handler = (...args: unknown[]) => void;

class Emitter {
  private handlers = new Map<string, Set<Handler>>();

  on(event: string, fn: NetListener): this {
    const set = this.handlers.get(event) ?? new Set<Handler>();
    set.add(fn as unknown as Handler);
    this.handlers.set(event, set);
    return this;
  }

  off(event: string, fn: NetListener): this {
    this.handlers.get(event)?.delete(fn as unknown as Handler);
    return this;
  }

  emit(event: string, ...args: unknown[]): void {
    for (const fn of [...(this.handlers.get(event) ?? [])]) fn(...args);
  }

  listenerCount(event: string): number {
    return this.handlers.get(event)?.size ?? 0;
  }
}

export function peerError(type: string, message = type): Error & { type: string } {
  return Object.assign(new Error(message), { type });
}

interface Link {
  cut: boolean;
}

export class FakeConn extends Emitter {
  open = false;
  closed = false;
  remote: FakeConn | null = null;
  /** Every message this side sent, as the other side would see it. */
  readonly sent: unknown[] = [];

  constructor(
    readonly owner: FakePeer,
    readonly peer: string,
    readonly link: Link,
  ) {
    super();
  }

  send(data: unknown): void {
    if (!this.open) throw new Error("Connection is not open");
    const copy = JSON.parse(JSON.stringify(data));
    this.sent.push(copy);
    const remote = this.remote;
    queueMicrotask(() => {
      if (this.link.cut || !remote?.open) return;
      remote.emit("data", copy);
    });
  }

  close(): void {
    if (this.closed) return;
    this.shut();
    const remote = this.remote;
    queueMicrotask(() => {
      if (!this.link.cut) remote?.shut();
    });
  }

  /** The network swallows traffic both ways; neither side is told. */
  blackhole(): void {
    this.link.cut = true;
  }

  shut(): void {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    this.emit("close");
  }
}

export class FakePeer extends Emitter {
  static instances: FakePeer[] = [];
  static registry = new Map<string, FakePeer>();
  static signalingDown = false;
  static hangOpen = false;
  static stallLinks = false;
  private static anonymous = 0;

  static reset(): void {
    FakePeer.instances = [];
    FakePeer.registry.clear();
    FakePeer.signalingDown = false;
    FakePeer.hangOpen = false;
    FakePeer.stallLinks = false;
    FakePeer.anonymous = 0;
  }

  id = "";
  open = false;
  disconnected = false;
  destroyed = false;
  readonly conns: FakeConn[] = [];

  constructor(
    readonly requestedId?: string,
    readonly options?: unknown,
  ) {
    super();
    FakePeer.instances.push(this);
    queueMicrotask(() => this.register());
  }

  private register(): void {
    if (this.destroyed || FakePeer.hangOpen) return;
    if (FakePeer.signalingDown) {
      this.disconnected = true;
      this.emit("error", peerError("network", "Lost or cannot establish a connection to the signalling server."));
      return;
    }
    const wanted = this.requestedId ?? `guest-${++FakePeer.anonymous}`;
    if (FakePeer.registry.has(wanted)) {
      this.emit("error", peerError("unavailable-id", `ID "${wanted}" is taken`));
      this.destroy();
      return;
    }
    this.id = wanted;
    FakePeer.registry.set(wanted, this);
    this.open = true;
    this.emit("open", wanted);
  }

  connect(remoteId: string, _options?: unknown): FakeConn {
    if (this.disconnected) {
      // The real PeerJS reports the error and hands back nothing.
      queueMicrotask(() => this.emit("error", peerError("disconnected", "Cannot connect while disconnected from the server")));
      return undefined as unknown as FakeConn;
    }
    const link: Link = { cut: false };
    const local = new FakeConn(this, remoteId, link);
    this.conns.push(local);

    queueMicrotask(() => {
      if (this.destroyed || local.closed) return;
      const target = FakePeer.registry.get(remoteId);
      if (!target || target.destroyed || target.disconnected) {
        this.emit("error", peerError("peer-unavailable", `Could not connect to peer ${remoteId}`));
        return;
      }
      const remote = new FakeConn(target, this.id, link);
      target.conns.push(remote);
      local.remote = remote;
      remote.remote = local;
      target.emit("connection", remote);
      if (FakePeer.stallLinks) return;
      queueMicrotask(() => {
        if (local.closed || remote.closed) return;
        local.open = true;
        remote.open = true;
        remote.emit("open");
        local.emit("open");
      });
    });
    return local;
  }

  reconnect(): void {
    if (this.destroyed) throw new Error("This peer cannot reconnect to the server. It has already been destroyed.");
    if (!this.disconnected) throw new Error(`Peer ${this.id} cannot reconnect because it is not disconnected from the server!`);
    this.disconnected = false;
    queueMicrotask(() => {
      if (this.destroyed) return;
      if (FakePeer.signalingDown) {
        this.disconnected = true;
        this.emit("error", peerError("network", "Lost or cannot establish a connection to the signalling server."));
        this.emit("disconnected", this.id);
        return;
      }
      FakePeer.registry.set(this.id, this);
      this.open = true;
      this.emit("open", this.id);
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.open = false;
    if (FakePeer.registry.get(this.id) === this) FakePeer.registry.delete(this.id);
    for (const conn of this.conns) conn.close();
    this.emit("close");
  }

  /** The signaling server drops this peer; established data connections keep working. */
  loseSignaling(): void {
    if (this.disconnected || this.destroyed) return;
    this.disconnected = true;
    this.open = false;
    if (FakePeer.registry.get(this.id) === this) FakePeer.registry.delete(this.id);
    this.emit("disconnected", this.id);
  }
}

export const asPeerLike = (peer: FakePeer): PeerLike => peer as unknown as PeerLike;
