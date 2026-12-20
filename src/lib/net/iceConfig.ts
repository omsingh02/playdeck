import type { PeerJSOption } from "peerjs";

/**
 * ICE and signaling configuration. With no environment variables set this is the
 * same setup Playdeck has always used: Google's public STUN servers and the free
 * PeerJS cloud server. Set the VITE_* variables in `.env.example` to point at your
 * own PeerServer or to add a TURN relay for networks where direct links fail.
 */
export const STUN_URLS = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
  "stun:stun2.l.google.com:19302",
  "stun:stun3.l.google.com:19302",
] as const;

export type NetEnv = Partial<Record<string, string | undefined>>;

const clean = (value: string | undefined): string => (value ?? "").trim();

function parseTurnUrls(raw: string): string[] {
  return raw
    .split(",")
    .map((url) => url.trim())
    .filter((url) => /^turns?:\S+$/i.test(url));
}

export function buildIceServers(env: NetEnv = import.meta.env as NetEnv): RTCIceServer[] {
  const servers: RTCIceServer[] = STUN_URLS.map((urls) => ({ urls }));

  const urls = parseTurnUrls(clean(env.VITE_TURN_URL));
  const username = clean(env.VITE_TURN_USERNAME);
  const credential = clean(env.VITE_TURN_CREDENTIAL);
  // Browsers reject a TURN entry without credentials, which would break every
  // connection attempt, so an incomplete entry is dropped instead.
  if (urls.length > 0 && username && credential) {
    servers.push({ urls: urls.length === 1 ? urls[0] : urls, username, credential });
  }
  return servers;
}

function parsePort(raw: string): number | undefined {
  if (!/^\d+$/.test(raw)) return undefined;
  const port = Number(raw);
  return port >= 1 && port <= 65535 ? port : undefined;
}

export function buildPeerOptions(env: NetEnv = import.meta.env as NetEnv): PeerJSOption {
  const options: PeerJSOption = { debug: 0, config: { iceServers: buildIceServers(env) } };

  const host = clean(env.VITE_PEER_HOST);
  if (!host) return options;

  options.host = host;
  const port = parsePort(clean(env.VITE_PEER_PORT));
  if (port !== undefined) options.port = port;
  const path = clean(env.VITE_PEER_PATH);
  if (path) options.path = path;
  const secure = clean(env.VITE_PEER_SECURE).toLowerCase();
  if (secure === "true") options.secure = true;
  else if (secure === "false") options.secure = false;
  return options;
}
