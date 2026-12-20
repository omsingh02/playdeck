import { describe, expect, it } from "vitest";
import {
  PEER_ID_PREFIX,
  ROOM_ALPHABET,
  fromPeerId,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  toPeerId,
} from "./roomCode";

describe("room codes", () => {
  it("uses a 32-character alphabet with no look-alikes", () => {
    expect(ROOM_ALPHABET).toHaveLength(32);
    expect(new Set(ROOM_ALPHABET).size).toBe(32);
    for (const bad of "01OI") expect(ROOM_ALPHABET).not.toContain(bad);
  });

  it("generates valid four-character codes", () => {
    for (let i = 0; i < 200; i++) expect(isValidRoomCode(generateRoomCode())).toBe(true);
  });

  it("maps every random byte to a character from the alphabet", () => {
    const code = generateRoomCode(() => Uint8Array.of(0, 31, 32, 255));
    expect(code).toBe("A9A9");
  });

  it("accepts only four characters from the alphabet", () => {
    expect(isValidRoomCode("ABCD")).toBe(true);
    expect(isValidRoomCode("A2B9")).toBe(true);
    for (const bad of ["", "ABC", "ABCDE", "abcd", "AB0D", "ABOD", "AB1D", "ABID", "AB D", "AB-D", "ÄBCD", "ABCD\n"]) {
      expect(isValidRoomCode(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it("normalises pasted or typed input", () => {
    expect(normalizeRoomCode("abcd")).toBe("ABCD");
    expect(normalizeRoomCode("  a b-c.d  ")).toBe("ABCD");
    expect(normalizeRoomCode("ab0cd")).toBe("ABCD");
    expect(normalizeRoomCode("ABCDEFG")).toBe("ABCD");
    expect(normalizeRoomCode("")).toBe("");
    expect(normalizeRoomCode("0oOiI1")).toBe("");
  });

  it("namespaces the code on the public PeerServer and round-trips it", () => {
    expect(PEER_ID_PREFIX).toBe("playdeck-");
    expect(toPeerId("ABCD")).toBe("playdeck-ABCD");
    expect(fromPeerId("playdeck-ABCD")).toBe("ABCD");
  });

  it("does not read a foreign or malformed peer id as a room", () => {
    expect(fromPeerId("ABCD")).toBeNull();
    expect(fromPeerId("playdeck-abcd")).toBeNull();
    expect(fromPeerId("playdeck-ABCDE")).toBeNull();
    expect(fromPeerId("other-ABCD")).toBeNull();
  });
});
