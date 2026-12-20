import { SALT_PATTERN, parseFleet, type Reveal } from "./battleship";

/**
 * Committing to a Battleship fleet without showing it.
 *
 * Before the first shot each player sends a hash of their fleet and a random salt. The hash binds them to
 * the layout; the salt keeps the other player from guessing it, since there are few enough layouts to try
 * them all. When the round is over the fleet and the salt are shown, and anyone can hash them again and
 * compare. Both devices must build the text to hash the same way, byte for byte, so the format below is
 * part of the Battleship wire protocol (version 2): change it and old and new clients will call each other
 * cheats.
 */

/** Tells apart hashes made for this game and this protocol version from any other use of SHA-256. */
const DOMAIN = "playdeck:battleship:2";

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Whether this browser can hash and draw random numbers. `crypto.subtle` only exists on https pages and
 * localhost, so a page opened over plain http on a local network fails this.
 */
export function canCommit(): boolean {
  const c = globalThis.crypto;
  return typeof c?.subtle?.digest === "function" && typeof c.getRandomValues === "function";
}

/** 32 hex digits from the browser's random source. */
export function newSalt(): string {
  return toHex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * The exact text that is hashed: the domain, the fleet as canonical JSON (standard ship order, fixed key
 * order), and the salt. Null when `fleet` is not a legal fleet or `salt` is not one the engine accepts, since
 * a commitment to either could never be revealed.
 */
export function commitmentText(fleet: unknown, salt: unknown): string | null {
  const parsed = parseFleet(fleet);
  if (!parsed || typeof salt !== "string" || !SALT_PATTERN.test(salt)) return null;
  return `${DOMAIN}|${JSON.stringify(parsed)}|${salt}`;
}

/** The commitment for a fleet and salt: 64 lower-case hex digits. Throws for a fleet or salt that cannot be revealed later. */
export async function commitFleet(fleet: unknown, salt: unknown): Promise<string> {
  const text = commitmentText(fleet, salt);
  if (text === null) throw new Error("A commitment needs a legal fleet and a salt of 16 to 64 hex digits");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return toHex(new Uint8Array(digest));
}

/** Whether `fleet` and `salt` are what `commit` was made from. A fleet or salt that is not valid never matches. */
export async function matchesCommit(commit: unknown, fleet: unknown, salt: unknown): Promise<boolean> {
  if (commitmentText(fleet, salt) === null) return false;
  return (await commitFleet(fleet, salt)) === commit;
}

/**
 * What a player's reveal says about them.
 *  - waiting        they have not shown their fleet yet
 *  - fair           the fleet is the one they committed to, and every answer they gave fits it
 *  - fleet_changed  the fleet they showed is not the one they committed to
 *  - answers_false  they committed to this fleet, but some answers they gave do not fit it
 * A changed fleet comes first: if the fleet is not theirs from the start, what the answers fit means nothing.
 */
export type Verdict = "waiting" | "fair" | "fleet_changed" | "answers_false";

export async function verdictOn(commit: string | null, reveal: Reveal | null): Promise<Verdict> {
  if (reveal === null) return "waiting";
  if (!(await matchesCommit(commit, reveal.fleet, reveal.salt))) return "fleet_changed";
  return reveal.honest ? "fair" : "answers_false";
}
