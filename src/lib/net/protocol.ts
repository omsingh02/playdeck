/**
 * Wire protocol between two Playdeck peers. Every message is an envelope:
 *
 *   { v, seq, t, ack?, ...fields }
 *
 * `seq` rises by one for each envelope a side sends. `ack` is the highest `data`
 * sequence number that side has received, so the other side can drop what has
 * arrived and replay what has not after a reconnect. Anything that is not a
 * valid envelope is ignored by the receiver.
 */
export const PROTOCOL_VERSION = 1;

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

export type Envelope = { v: typeof PROTOCOL_VERSION; seq: number; ack?: number } & EnvelopeBody;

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

export function isEnvelope(value: unknown): value is Envelope {
  if (!isRecord(value)) return false;
  if (value.v !== PROTOCOL_VERSION || !isCount(value.seq)) return false;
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
export function isForeignVersionHello(value: unknown): boolean {
  return isRecord(value) && value.t === "hello" && typeof value.v === "number" && value.v !== PROTOCOL_VERSION;
}

export function makeEnvelope(seq: number, body: EnvelopeBody, ack?: number): Envelope {
  const envelope = { v: PROTOCOL_VERSION, seq, ...body } as Envelope;
  if (ack !== undefined) envelope.ack = ack;
  return envelope;
}
