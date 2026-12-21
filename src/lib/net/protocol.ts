/**
 * Wire protocol between two Playdeck peers. Every message is an envelope:
 *
 *   { v, seq, t, ack?, ...fields }
 *
 * `seq` rises by one for each envelope a side sends. `ack` is the highest `data`
 * sequence number that side has received, so the other side can drop what has
 * arrived and replay what has not after a reconnect. Anything that is not a
 * valid envelope is ignored by the receiver.
 *
 * Every game speaks version 1 unless its wire format changed in a way an older tab
 * cannot follow. That game gets its own version, so an older tab is told to refresh
 * instead of being misread (or, worse, handed something it should never see).
 */
export const PROTOCOL_VERSION = 1;

/** Games that speak a newer version. Battleship: answers and fleet commitments replaced the old `ready { ships }`. */
const GAME_PROTOCOL_VERSIONS: Readonly<Record<string, number>> = { battleship: 2 };

/** The envelope version two peers must share to play `game`. */
export function protocolVersionFor(game: string | undefined): number {
  if (game === undefined || !Object.prototype.hasOwnProperty.call(GAME_PROTOCOL_VERSIONS, game)) return PROTOCOL_VERSION;
  return GAME_PROTOCOL_VERSIONS[game];
}

/** Longest `game` or `session` string accepted from a peer. */
export const MAX_FIELD_LENGTH = 64;

export type RejectReason = "room_full" | "other_game" | "version_mismatch";

export type EnvelopeBody =
  | { t: "hello"; game: string; session: string }
  | { t: "hello_ack"; game: string }
  | { t: "reject"; reason: RejectReason }
  | { t: "ping" }
  | { t: "pong" }
  | { t: "bye" }
  | { t: "data"; data: unknown };

export type Envelope = { v: number; seq: number; ack?: number } & EnvelopeBody;

export type EnvelopeOf<T extends Envelope["t"]> = Extract<Envelope, { t: T }>;

const REJECT_REASONS: readonly string[] = ["room_full", "other_game", "version_mismatch"];
const SIMPLE_TYPES: readonly string[] = ["ping", "pong", "bye"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isBoundedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_FIELD_LENGTH;
}

export function isEnvelope(value: unknown, version: number = PROTOCOL_VERSION): value is Envelope {
  if (!isRecord(value)) return false;
  if (value.v !== version || !isCount(value.seq)) return false;
  if (value.ack !== undefined && !isCount(value.ack)) return false;

  const t = value.t;
  if (typeof t !== "string") return false;
  if (SIMPLE_TYPES.includes(t)) return true;
  switch (t) {
    case "hello":
      return isBoundedString(value.game) && isBoundedString(value.session);
    case "hello_ack":
      return isBoundedString(value.game);
    case "reject":
      return typeof value.reason === "string" && REJECT_REASONS.includes(value.reason);
    case "data":
      return Object.prototype.hasOwnProperty.call(value, "data");
    default:
      return false;
  }
}

/**
 * True for a `hello` sent by a build that speaks another protocol version. Such a
 * message fails `isEnvelope`, but the host can still tell the sender why.
 */
export function isForeignVersionHello(value: unknown, version: number = PROTOCOL_VERSION): boolean {
  return isRecord(value) && value.t === "hello" && typeof value.v === "number" && value.v !== version;
}

/**
 * True for a refusal that names a version problem but was written in the other side's
 * version, which is how a host on another version has to send it. Such a message fails
 * `isEnvelope`, but the guest can still tell the player to refresh.
 */
export function isForeignVersionReject(value: unknown, version: number = PROTOCOL_VERSION): boolean {
  return (
    isRecord(value) &&
    value.t === "reject" &&
    value.reason === "version_mismatch" &&
    typeof value.v === "number" &&
    value.v !== version
  );
}

export function makeEnvelope(seq: number, body: EnvelopeBody, ack?: number, version: number = PROTOCOL_VERSION): Envelope {
  const envelope = { v: version, seq, ...body } as Envelope;
  if (ack !== undefined) envelope.ack = ack;
  return envelope;
}
