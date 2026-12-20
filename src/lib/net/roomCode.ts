/**
 * Room codes: four characters people read aloud or type on a phone.
 * The alphabet drops 0/O and 1/I. It has 32 symbols, so a random byte maps to a
 * character with no modulo bias (256 / 32 is exact).
 */
export const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 4;

/**
 * Codes live in the public PeerServer's single global ID space. The prefix keeps
 * a Playdeck room from colliding with, or being joined by, any other PeerJS app.
 */
export const PEER_ID_PREFIX = "playdeck-";

const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}$/;

type RandomBytes = (length: number) => Uint8Array;

const browserRandom: RandomBytes = (length) => crypto.getRandomValues(new Uint8Array(length));

export function generateRoomCode(random: RandomBytes = browserRandom): string {
  const bytes = random(ROOM_CODE_LENGTH);
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  return code;
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_PATTERN.test(code);
}

/**
 * Cleans typed or pasted input: ASCII letters and 2-9 only, upper-cased, at most
 * four characters. Look-alikes (0, 1, O, I) are dropped rather than guessed at.
 */
export function normalizeRoomCode(input: string): string {
  const ascii = input.replace(/[^A-Za-z2-9]/g, "").toUpperCase();
  let out = "";
  for (const ch of ascii) if (ROOM_ALPHABET.includes(ch)) out += ch;
  return out.slice(0, ROOM_CODE_LENGTH);
}

export function toPeerId(code: string): string {
  return `${PEER_ID_PREFIX}${code}`;
}

/** The room code for a Playdeck peer id, or null for anything else. */
export function fromPeerId(peerId: string): string | null {
  if (!peerId.startsWith(PEER_ID_PREFIX)) return null;
  const code = peerId.slice(PEER_ID_PREFIX.length);
  return isValidRoomCode(code) ? code : null;
}
