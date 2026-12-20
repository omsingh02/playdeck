import { describe, expect, it } from "vitest";
import {
  PROTOCOL_VERSION,
  isEnvelope,
  isForeignVersionHello,
  isForeignVersionReject,
  makeEnvelope,
  protocolVersionFor,
  type Envelope,
  type RejectReason,
} from "./protocol";

const valid: Record<string, unknown> = {
  hello: { v: 1, seq: 0, t: "hello", game: "tictactoe", session: "abc123" },
  hello_ack: { v: 1, seq: 0, t: "hello_ack", game: "tictactoe" },
  reject: { v: 1, seq: 0, t: "reject", reason: "room_full" },
  ping: { v: 1, seq: 4, t: "ping" },
  pong: { v: 1, seq: 5, t: "pong" },
  bye: { v: 1, seq: 9, t: "bye" },
  data: { v: 1, seq: 2, t: "data", data: { type: "move", cell: 4 } },
};

describe("wire protocol", () => {
  it("is version 1", () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it.each(Object.entries(valid))("accepts a well-formed %s", (_name, msg) => {
    expect(isEnvelope(msg)).toBe(true);
  });

  it("accepts data whose payload is any JSON value, including null", () => {
    for (const data of [null, 0, "", false, [], {}, [1, { a: 2 }]]) {
      expect(isEnvelope({ v: 1, seq: 0, t: "data", data })).toBe(true);
    }
  });

  it.each([
    ["null", null],
    ["a string", "hello"],
    ["a number", 7],
    ["an array", [1, 2]],
    ["a legacy heartbeat", { __type: "heartbeat", ts: 1 }],
    ["a legacy game message", { type: "move", cell: 3 }],
    ["an empty object", {}],
  ])("rejects %s", (_name, msg) => {
    expect(isEnvelope(msg)).toBe(false);
  });

  it("rejects another protocol version", () => {
    expect(isEnvelope({ ...(valid.ping as object), v: 2 })).toBe(false);
    expect(isEnvelope({ ...(valid.ping as object), v: 0 })).toBe(false);
    expect(isEnvelope({ ...(valid.ping as object), v: "1" })).toBe(false);
  });

  it("rejects a bad sequence number", () => {
    for (const seq of [-1, 1.5, NaN, Infinity, "3", null, undefined]) {
      expect(isEnvelope({ v: 1, seq, t: "ping" }), String(seq)).toBe(false);
    }
  });

  it("rejects an unknown message type", () => {
    expect(isEnvelope({ v: 1, seq: 0, t: "launch_missiles" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: 5 })).toBe(false);
  });

  it("requires the fields each message type carries", () => {
    expect(isEnvelope({ v: 1, seq: 0, t: "hello", session: "x" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: "hello", game: "tictactoe" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: "hello", game: "", session: "x" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: "hello", game: "tictactoe", session: "" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: "hello_ack" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: "reject" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: "data" })).toBe(false);
  });

  it("bounds string fields so a peer cannot send an enormous game id or session", () => {
    const long = "x".repeat(65);
    expect(isEnvelope({ v: 1, seq: 0, t: "hello", game: long, session: "x" })).toBe(false);
    expect(isEnvelope({ v: 1, seq: 0, t: "hello", game: "g", session: long })).toBe(false);
  });

  it("accepts only the known reject reasons", () => {
    const reasons: RejectReason[] = ["room_full", "other_game", "version_mismatch"];
    for (const reason of reasons) expect(isEnvelope({ v: 1, seq: 0, t: "reject", reason })).toBe(true);
    expect(isEnvelope({ v: 1, seq: 0, t: "reject", reason: "because" })).toBe(false);
  });

  it("builds envelopes that pass its own guard", () => {
    const built: Envelope[] = [
      makeEnvelope(0, { t: "hello", game: "reversi", session: "s1" }),
      makeEnvelope(1, { t: "data", data: { type: "start" } }),
      makeEnvelope(2, { t: "ping" }),
      makeEnvelope(3, { t: "reject", reason: "other_game" }),
    ];
    built.forEach((e, i) => {
      expect(e.v).toBe(PROTOCOL_VERSION);
      expect(e.seq).toBe(i);
      expect(isEnvelope(JSON.parse(JSON.stringify(e)))).toBe(true);
    });
  });
});

describe("acknowledgements", () => {
  it("accepts an optional ack on any message type", () => {
    expect(isEnvelope({ v: 1, seq: 3, t: "ping", ack: 0 })).toBe(true);
    expect(isEnvelope({ v: 1, seq: 3, t: "data", data: 1, ack: 12 })).toBe(true);
    expect(isEnvelope({ v: 1, seq: 0, t: "hello", game: "g", session: "s", ack: 7 })).toBe(true);
  });

  it("rejects a malformed ack", () => {
    for (const ack of [-1, 1.5, NaN, Infinity, "3", null]) {
      expect(isEnvelope({ v: 1, seq: 3, t: "ping", ack }), String(ack)).toBe(false);
    }
  });

  it("stamps an ack only when one is given", () => {
    expect(makeEnvelope(1, { t: "ping" })).not.toHaveProperty("ack");
    expect(makeEnvelope(1, { t: "ping" }, 0)).toHaveProperty("ack", 0);
  });
});

describe("foreign protocol versions", () => {
  it("recognises a hello from another version so the host can say why it refuses", () => {
    expect(isForeignVersionHello({ v: 2, seq: 0, t: "hello", game: "g", session: "s" })).toBe(true);
    expect(isForeignVersionHello({ v: 0, t: "hello" })).toBe(true);
  });

  it("does not treat a current hello, or anything else, as foreign", () => {
    expect(isForeignVersionHello(valid.hello)).toBe(false);
    expect(isForeignVersionHello({ v: 2, t: "ping" })).toBe(false);
    expect(isForeignVersionHello({ v: "2", t: "hello" })).toBe(false);
    expect(isForeignVersionHello({ t: "hello" })).toBe(false);
    expect(isForeignVersionHello(null)).toBe(false);
    expect(isForeignVersionHello("hello")).toBe(false);
  });
});

describe("per-game protocol version", () => {
  it("speaks version 1 unless a game says otherwise", () => {
    for (const game of ["tictactoe", "connectfour", "reversi", "dotsandboxes", "checkers", "unknown", undefined]) {
      expect(protocolVersionFor(game), String(game)).toBe(PROTOCOL_VERSION);
    }
  });

  it("speaks version 2 for Battleship, whose answers and fleet commitments replaced the old ready message", () => {
    expect(protocolVersionFor("battleship")).toBe(2);
  });

  it("does not treat names from Object.prototype as games with their own version", () => {
    for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(protocolVersionFor(name), name).toBe(PROTOCOL_VERSION);
    }
  });

  it("accepts an envelope only in the version asked for", () => {
    const v2 = { v: 2, seq: 3, t: "ping" };
    expect(isEnvelope(v2, 2)).toBe(true);
    expect(isEnvelope(v2)).toBe(false);
    expect(isEnvelope(valid.ping, 2)).toBe(false);
    expect(isEnvelope(valid.ping, 1)).toBe(true);
  });

  it("stamps the version it is given and keeps the ack", () => {
    const e = makeEnvelope(4, { t: "data", data: 1 }, 2, 2);
    expect(e).toEqual({ v: 2, seq: 4, t: "data", data: 1, ack: 2 });
    expect(makeEnvelope(4, { t: "ping" }).v).toBe(PROTOCOL_VERSION);
  });

  it("spots a hello from another version, whichever version is expected", () => {
    const hello = { v: 1, seq: 0, t: "hello", game: "battleship", session: "s" };
    expect(isForeignVersionHello(hello, 2)).toBe(true);
    expect(isForeignVersionHello(hello, 1)).toBe(false);
    expect(isForeignVersionHello({ ...hello, v: 2 }, 2)).toBe(false);
    expect(isForeignVersionHello({ ...hello, v: 2 })).toBe(true);
  });

  describe("a refusal written in the other side's version", () => {
    const reject = { v: 1, seq: 0, t: "reject", reason: "version_mismatch" };

    it("is recognised when it names a version problem in another version", () => {
      expect(isForeignVersionReject(reject, 2)).toBe(true);
      expect(isForeignVersionReject({ ...reject, v: 3 })).toBe(true);
      expect(isForeignVersionReject({ ...reject, v: 0 }, 1)).toBe(true);
    });

    it("is not recognised in the version we speak: that is an ordinary envelope", () => {
      expect(isForeignVersionReject(reject, 1)).toBe(false);
      expect(isForeignVersionReject({ ...reject, v: 2 }, 2)).toBe(false);
    });

    it("is only for version_mismatch: other reasons from another version are not ours to read", () => {
      for (const reason of ["room_full", "other_game", "because", undefined, 7]) {
        expect(isForeignVersionReject({ ...reject, reason }, 2), String(reason)).toBe(false);
      }
    });

    it("needs a numeric version and the reject type", () => {
      expect(isForeignVersionReject({ ...reject, v: "1" }, 2)).toBe(false);
      expect(isForeignVersionReject({ t: "reject", reason: "version_mismatch" }, 2)).toBe(false);
      expect(isForeignVersionReject({ ...reject, t: "hello" }, 2)).toBe(false);
      expect(isForeignVersionReject(null, 2)).toBe(false);
      expect(isForeignVersionReject("reject", 2)).toBe(false);
    });
  });
});
