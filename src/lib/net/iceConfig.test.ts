import { describe, expect, it } from "vitest";
import { STUN_URLS, buildIceServers, buildPeerOptions } from "./iceConfig";

describe("ICE servers", () => {
  it("defaults to the four public STUN servers and nothing else", () => {
    const servers = buildIceServers({});
    expect(servers).toEqual(STUN_URLS.map((urls) => ({ urls })));
    expect(servers).toHaveLength(4);
    expect(servers.every((s) => String(s.urls).startsWith("stun:"))).toBe(true);
  });

  it("adds a TURN relay only when a URL is configured", () => {
    const servers = buildIceServers({
      VITE_TURN_URL: "turn:relay.example.com:3478",
      VITE_TURN_USERNAME: "user",
      VITE_TURN_CREDENTIAL: "secret",
    });
    expect(servers).toHaveLength(5);
    expect(servers[4]).toEqual({ urls: "turn:relay.example.com:3478", username: "user", credential: "secret" });
  });

  it("allows several comma-separated TURN URLs in one entry", () => {
    const servers = buildIceServers({
      VITE_TURN_URL: "turn:a.example.com:3478, turns:a.example.com:5349",
      VITE_TURN_USERNAME: "u",
      VITE_TURN_CREDENTIAL: "c",
    });
    expect(servers[4].urls).toEqual(["turn:a.example.com:3478", "turns:a.example.com:5349"]);
  });

  it("ignores TURN without credentials, because the browser would reject it", () => {
    expect(buildIceServers({ VITE_TURN_URL: "turn:relay.example.com:3478" })).toHaveLength(4);
    expect(buildIceServers({ VITE_TURN_URL: "turn:r.example.com", VITE_TURN_USERNAME: "u" })).toHaveLength(4);
  });

  it("ignores a TURN value that is not a turn: or turns: URL", () => {
    const env = { VITE_TURN_URL: "https://example.com", VITE_TURN_USERNAME: "u", VITE_TURN_CREDENTIAL: "c" };
    expect(buildIceServers(env)).toHaveLength(4);
  });

  it("treats blank variables as unset", () => {
    expect(buildIceServers({ VITE_TURN_URL: "  ", VITE_TURN_USERNAME: "", VITE_TURN_CREDENTIAL: "" })).toHaveLength(4);
  });
});

describe("PeerJS options", () => {
  it("matches today's behaviour when nothing is configured", () => {
    const options = buildPeerOptions({});
    expect(options.debug).toBe(0);
    expect(options.config?.iceServers).toEqual(buildIceServers({}));
    for (const key of ["host", "port", "path", "secure"]) expect(options).not.toHaveProperty(key);
  });

  it("points at a self-hosted PeerServer when configured", () => {
    const options = buildPeerOptions({
      VITE_PEER_HOST: "peer.example.com",
      VITE_PEER_PORT: "9000",
      VITE_PEER_PATH: "/signal",
      VITE_PEER_SECURE: "true",
    });
    expect(options).toMatchObject({ host: "peer.example.com", port: 9000, path: "/signal", secure: true });
  });

  it("reads secure=false as false, not as unset", () => {
    expect(buildPeerOptions({ VITE_PEER_HOST: "h", VITE_PEER_SECURE: "false" }).secure).toBe(false);
  });

  it("drops an invalid port instead of passing NaN to PeerJS", () => {
    for (const port of ["abc", "0", "-1", "65536", "80.5", ""]) {
      expect(buildPeerOptions({ VITE_PEER_HOST: "h", VITE_PEER_PORT: port }), port).not.toHaveProperty("port");
    }
    expect(buildPeerOptions({ VITE_PEER_HOST: "h", VITE_PEER_PORT: "65535" })).toHaveProperty("port", 65535);
  });

  it("ignores server settings when no host is given", () => {
    const options = buildPeerOptions({ VITE_PEER_PORT: "9000", VITE_PEER_PATH: "/x", VITE_PEER_SECURE: "true" });
    for (const key of ["host", "port", "path", "secure"]) expect(options).not.toHaveProperty(key);
  });
});
