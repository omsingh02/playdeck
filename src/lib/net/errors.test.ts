import { describe, expect, it } from "vitest";
import { PLAY_HERE_LABEL, connectionError, connectionTitle, reasonFromPeerError, type ConnectionErrorReason } from "./errors";

const ALL: ConnectionErrorReason[] = [
  "invalid_code",
  "room_not_found",
  "room_full",
  "other_game",
  "version_mismatch",
  "timeout",
  "link_failed",
  "server_unreachable",
  "unsupported",
  "no_room_code",
  "peer_left",
  "connection_lost",
  "unknown",
];

describe("connection errors", () => {
  it("has a distinct, non-empty sentence for every reason", () => {
    const messages = ALL.map((reason) => connectionError(reason).message);
    for (const message of messages) {
      expect(message.length).toBeGreaterThan(10);
      expect(message.endsWith(".")).toBe(true);
    }
    expect(new Set(messages).size).toBe(ALL.length);
  });

  it("has a short, distinct headline for every reason, with no raw codes in it", () => {
    const titles = ALL.map(connectionTitle);
    for (const title of titles) {
      expect(title.length).toBeGreaterThan(3);
      expect(title.length).toBeLessThan(30);
      expect(title).not.toMatch(/_/);
    }
    expect(new Set(titles).size).toBe(ALL.length);
  });

  it("names the Pass & Play escape hatch in plain words", () => {
    expect(PLAY_HERE_LABEL).toBe("Play on this device instead");
  });

  it("keeps the reason on the error", () => {
    for (const reason of ALL) expect(connectionError(reason).reason).toBe(reason);
  });

  it("never blames the player in code jargon", () => {
    for (const reason of ALL) {
      expect(connectionError(reason).message).not.toMatch(/\b(peer|ice|stun|turn|webrtc|signal(ing)?|nat)\b/i);
    }
  });

  it("maps PeerJS error types to a reason", () => {
    expect(reasonFromPeerError("peer-unavailable")).toBe("room_not_found");
    for (const type of ["network", "server-error", "socket-error", "socket-closed", "ssl-unavailable", "invalid-key", "disconnected"]) {
      expect(reasonFromPeerError(type), type).toBe("server_unreachable");
    }
    expect(reasonFromPeerError("webrtc")).toBe("link_failed");
    expect(reasonFromPeerError("browser-incompatible")).toBe("unsupported");
  });

  it("falls back to unknown for a type it has not seen", () => {
    expect(reasonFromPeerError("invalid-id")).toBe("unknown");
    expect(reasonFromPeerError("something-new")).toBe("unknown");
    expect(reasonFromPeerError(undefined)).toBe("unknown");
  });
});
