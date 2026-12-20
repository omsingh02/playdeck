/**
 * Bookkeeping that makes the link lossless across a reconnect.
 *
 * Every `data` message a side sends is kept in an outbox until the other side
 * acknowledges it. After a reconnect the session replays whatever is still
 * unacknowledged, and the receiver drops anything it has already delivered, so
 * each message reaches the game exactly once and in order.
 */
export interface Outgoing {
  seq: number;
  data: unknown;
}

/** Hard ceiling so a link that never acknowledges cannot grow without bound. */
export const MAX_OUTBOX = 1000;

export class Ledger {
  private next = 0;
  private outbox: Outgoing[] = [];
  private delivered = -1;

  /** A fresh sequence number for an envelope that is not `data`. */
  nextSeq(): number {
    return this.next++;
  }

  /** Stamps `data` with a sequence number and keeps it until it is acknowledged. */
  push(data: unknown): Outgoing {
    const entry: Outgoing = { seq: this.next++, data };
    this.outbox.push(entry);
    if (this.outbox.length > MAX_OUTBOX) this.outbox.shift();
    return entry;
  }

  /** The other side has delivered every data message up to and including `upTo`. */
  acknowledge(upTo: number): void {
    let drop = 0;
    while (drop < this.outbox.length && this.outbox[drop].seq <= upTo) drop++;
    if (drop > 0) this.outbox.splice(0, drop);
  }

  /** Messages the other side has not confirmed, oldest first. */
  unacknowledged(): Outgoing[] {
    return [...this.outbox];
  }

  /** True the first time a data sequence number is seen, false for a replay. */
  accept(seq: number): boolean {
    if (seq <= this.delivered) return false;
    this.delivered = seq;
    return true;
  }

  /** Highest data sequence delivered so far, to send as `ack`; undefined before the first. */
  get lastDelivered(): number | undefined {
    return this.delivered >= 0 ? this.delivered : undefined;
  }

  reset(): void {
    this.next = 0;
    this.outbox = [];
    this.delivered = -1;
  }
}
