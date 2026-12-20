import { describe, expect, it } from "vitest";
import { Ledger, MAX_OUTBOX } from "./ledger";

describe("Ledger sending", () => {
  it("numbers every envelope in one sequence, data or not", () => {
    const ledger = new Ledger();
    expect(ledger.nextSeq()).toBe(0);
    expect(ledger.push("a").seq).toBe(1);
    expect(ledger.nextSeq()).toBe(2);
    expect(ledger.push("b").seq).toBe(3);
  });

  it("keeps data until it is acknowledged, oldest first", () => {
    const ledger = new Ledger();
    ledger.push("a");
    ledger.push("b");
    ledger.push("c");
    expect(ledger.unacknowledged().map((m) => m.data)).toEqual(["a", "b", "c"]);
    ledger.acknowledge(1);
    expect(ledger.unacknowledged().map((m) => m.data)).toEqual(["c"]);
  });

  it("does not return a live view the caller could corrupt", () => {
    const ledger = new Ledger();
    ledger.push("a");
    ledger.unacknowledged().pop();
    expect(ledger.unacknowledged()).toHaveLength(1);
  });

  it("ignores a stale or repeated acknowledgement", () => {
    const ledger = new Ledger();
    ledger.push("a");
    ledger.push("b");
    ledger.acknowledge(0);
    ledger.acknowledge(0);
    ledger.acknowledge(-5);
    expect(ledger.unacknowledged().map((m) => m.data)).toEqual(["b"]);
  });

  it("clears everything when the ack is past the newest message", () => {
    const ledger = new Ledger();
    ledger.push("a");
    ledger.acknowledge(999);
    expect(ledger.unacknowledged()).toEqual([]);
  });

  it("caps the outbox and drops the oldest first", () => {
    const ledger = new Ledger();
    for (let i = 0; i < MAX_OUTBOX + 3; i++) ledger.push(i);
    const kept = ledger.unacknowledged();
    expect(kept).toHaveLength(MAX_OUTBOX);
    expect(kept[0].data).toBe(3);
    expect(kept[kept.length - 1].data).toBe(MAX_OUTBOX + 2);
  });
});

describe("Ledger receiving", () => {
  it("accepts each data sequence number once", () => {
    const ledger = new Ledger();
    expect(ledger.accept(3)).toBe(true);
    expect(ledger.accept(3)).toBe(false);
  });

  it("rejects anything older than what it has delivered", () => {
    const ledger = new Ledger();
    expect(ledger.accept(5)).toBe(true);
    expect(ledger.accept(4)).toBe(false);
    expect(ledger.accept(0)).toBe(false);
  });

  it("allows gaps, because pings and pongs share the sequence", () => {
    const ledger = new Ledger();
    expect(ledger.accept(1)).toBe(true);
    expect(ledger.accept(4)).toBe(true);
    expect(ledger.accept(9)).toBe(true);
  });

  it("accepts sequence zero as the very first message", () => {
    const ledger = new Ledger();
    expect(ledger.accept(0)).toBe(true);
    expect(ledger.accept(0)).toBe(false);
  });

  it("reports nothing delivered until something has been, then the highest", () => {
    const ledger = new Ledger();
    expect(ledger.lastDelivered).toBeUndefined();
    ledger.accept(0);
    expect(ledger.lastDelivered).toBe(0);
    ledger.accept(6);
    ledger.accept(2);
    expect(ledger.lastDelivered).toBe(6);
  });
});

describe("Ledger reset", () => {
  it("forgets sent, received and numbering", () => {
    const ledger = new Ledger();
    ledger.push("a");
    ledger.accept(7);
    ledger.reset();
    expect(ledger.unacknowledged()).toEqual([]);
    expect(ledger.lastDelivered).toBeUndefined();
    expect(ledger.accept(0)).toBe(true);
    expect(ledger.nextSeq()).toBe(0);
  });
});
