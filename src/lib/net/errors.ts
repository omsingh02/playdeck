/**
 * Why a connection failed, and what we tell the player. One place, so the lobby,
 * the in-game notice and the tests all agree on the wording.
 */
export type ConnectionErrorReason =
  | "invalid_code"
  | "room_not_found"
  | "room_full"
  | "other_game"
  | "version_mismatch"
  | "timeout"
  | "link_failed"
  | "server_unreachable"
  | "unsupported"
  | "no_room_code"
  | "peer_left"
  | "connection_lost"
  | "unknown";

export interface ConnectionError {
  reason: ConnectionErrorReason;
  message: string;
}

const MESSAGES: Record<ConnectionErrorReason, string> = {
  invalid_code: "Room codes are four letters or numbers.",
  room_not_found: "No room has that code. Check the letters, or ask your friend to host again.",
  room_full: "That room already has two players.",
  other_game: "Your friend picked a different game. Make sure you both chose the same one.",
  version_mismatch: "Your friend is on a different version of Playdeck. Refresh both pages and try again.",
  timeout: "Your friend didn't answer in time. Check the code and try again.",
  link_failed: "Couldn't open a direct link between your devices. Some networks block this. Try another network.",
  server_unreachable: "Couldn't reach the matchmaking server. Check your connection and try again.",
  unsupported: "This browser can't make direct connections. Try a recent Chrome, Safari or Firefox.",
  no_room_code: "Couldn't set up a room. Try again.",
  peer_left: "They closed the page or lost their connection.",
  connection_lost: "The connection dropped and didn't come back.",
  unknown: "Something went wrong with the connection.",
};

/** A short headline for each reason. A full Record, so a new reason cannot ship without one. */
const TITLES: Record<ConnectionErrorReason, string> = {
  invalid_code: "Check the code",
  room_not_found: "No room with that code",
  room_full: "Room is full",
  other_game: "Different game",
  version_mismatch: "Different version",
  timeout: "No answer",
  link_failed: "Couldn't link up",
  server_unreachable: "Can't reach the server",
  unsupported: "Browser not supported",
  no_room_code: "Couldn't create a room",
  peer_left: "Your friend left",
  connection_lost: "Connection lost",
  unknown: "Something went wrong",
};

export const PLAY_HERE_LABEL = "Play on this device instead";

export function connectionTitle(reason: ConnectionErrorReason): string {
  return TITLES[reason];
}

export function connectionError(reason: ConnectionErrorReason): ConnectionError {
  return { reason, message: MESSAGES[reason] };
}

/** Maps a PeerJS `PeerError.type` to the reason we show. */
export function reasonFromPeerError(type: string | undefined): ConnectionErrorReason {
  switch (type) {
    case "peer-unavailable":
      return "room_not_found";
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
    case "ssl-unavailable":
    case "invalid-key":
    case "disconnected":
      return "server_unreachable";
    case "webrtc":
      return "link_failed";
    case "browser-incompatible":
      return "unsupported";
    default:
      return "unknown";
  }
}
