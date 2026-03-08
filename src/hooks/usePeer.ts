import { useState, useEffect, useCallback, useRef } from "react";
import Peer, { DataConnection } from "peerjs";

type ConnectionStatus = "disconnected" | "connecting" | "hosting" | "connected" | "reconnecting";

interface UsePeerReturn {
  peerId: string | null;
  status: ConnectionStatus;
  isHost: boolean;
  hostGame: () => void;
  joinGame: (hostId: string) => void;
  sendData: <T>(data: T) => void;
  disconnect: () => void;
  lastMessage: unknown;
  connectionQuality: "good" | "poor" | "unknown";
}

const HEARTBEAT_INTERVAL = 3000;
const HEARTBEAT_TIMEOUT = 10000;
const CONNECTION_TIMEOUT = 15000;
const MAX_RECONNECT_ATTEMPTS = 5;
const BASE_RECONNECT_DELAY = 800;
const MAX_MESSAGE_QUEUE = 50;

// Internal message types
interface HeartbeatMsg { __type: "heartbeat" | "heartbeat_ack"; ts: number }
interface QueuedMessage<T = unknown> { data: T; timestamp: number }

function isInternalMsg(data: unknown): data is HeartbeatMsg {
  return !!data && typeof data === "object" && "__type" in data;
}

export function usePeer(onMessage?: (data: unknown) => void): UsePeerReturn {
  const [peerId, setPeerId] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [isHost, setIsHost] = useState(false);
  const [lastMessage, setLastMessage] = useState<unknown>(null);
  const [connectionQuality, setConnectionQuality] = useState<"good" | "poor" | "unknown">("unknown");

  const peerRef = useRef<Peer | null>(null);
  const connectionRef = useRef<DataConnection | null>(null);
  const heartbeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastHeartbeatRef = useRef<number>(0);
  const reconnectAttemptsRef = useRef(0);
  const hostIdRef = useRef<string | null>(null);
  const isHostRef = useRef(false);
  const connectionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onMessageRef = useRef(onMessage);
  const statusRef = useRef<ConnectionStatus>("disconnected");
  const messageQueueRef = useRef<QueuedMessage[]>([]);
  const destroyedRef = useRef(false);

  useEffect(() => { onMessageRef.current = onMessage; }, [onMessage]);

  // Sync status to ref to avoid stale closures
  const updateStatus = useCallback((s: ConnectionStatus) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  const generateGameCode = useCallback(() => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const arr = new Uint8Array(4);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => chars[b % chars.length]).join("");
  }, []);

  const clearTimers = useCallback(() => {
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
    if (connectionTimeoutRef.current) {
      clearTimeout(connectionTimeoutRef.current);
      connectionTimeoutRef.current = null;
    }
  }, []);

  // Flush queued messages when connection opens
  const flushQueue = useCallback(() => {
    const conn = connectionRef.current;
    if (!conn?.open || messageQueueRef.current.length === 0) return;

    const now = Date.now();
    // Drop messages older than 30s
    const fresh = messageQueueRef.current.filter((m) => now - m.timestamp < 30_000);
    messageQueueRef.current = [];

    for (const msg of fresh) {
      try { conn.send(msg.data); } catch { /* will be caught by quality monitor */ }
    }
  }, []);

  const startHeartbeat = useCallback(() => {
    clearTimers();
    lastHeartbeatRef.current = Date.now();
    setConnectionQuality("good");

    heartbeatIntervalRef.current = setInterval(() => {
      const conn = connectionRef.current;
      if (!conn?.open) return;

      try {
        conn.send({ __type: "heartbeat", ts: Date.now() } satisfies HeartbeatMsg);
      } catch {
        // Swallow — quality check below handles degradation
      }

      const elapsed = Date.now() - lastHeartbeatRef.current;
      setConnectionQuality(elapsed > HEARTBEAT_TIMEOUT ? "poor" : "good");
    }, HEARTBEAT_INTERVAL);
  }, [clearTimers]);

  const handleData = useCallback((data: unknown) => {
    if (isInternalMsg(data)) {
      lastHeartbeatRef.current = Date.now();
      if (data.__type === "heartbeat") {
        try {
          connectionRef.current?.send({ __type: "heartbeat_ack", ts: Date.now() } satisfies HeartbeatMsg);
        } catch { /* ignore */ }
      }
      return;
    }
    setLastMessage(data);
    onMessageRef.current?.(data);
  }, []);

  // Exponential backoff with jitter
  const getReconnectDelay = useCallback((attempt: number) => {
    const exp = BASE_RECONNECT_DELAY * Math.pow(2, Math.min(attempt, 4));
    return exp + Math.random() * 500;
  }, []);

  const attemptReconnect = useCallback(() => {
    if (isHostRef.current || !hostIdRef.current) return;
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      updateStatus("disconnected");
      return;
    }

    updateStatus("reconnecting");
    const attempt = reconnectAttemptsRef.current++;
    const delay = getReconnectDelay(attempt);

    console.log(`Reconnecting (${attempt + 1}/${MAX_RECONNECT_ATTEMPTS}) in ${Math.round(delay)}ms...`);

    setTimeout(() => {
      const peer = peerRef.current;
      const hostId = hostIdRef.current;
      if (!peer || peer.destroyed || !hostId) {
        updateStatus("disconnected");
        return;
      }

      // Ensure peer is connected to signaling server first
      if (peer.disconnected && !peer.destroyed) {
        peer.reconnect();
      }

      // Wait briefly for peer reconnection, then connect to host
      const tryConnect = () => {
        if (!peer.open) {
          if (reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
            attemptReconnect();
          } else {
            updateStatus("disconnected");
          }
          return;
        }
        const conn = peer.connect(hostId, { reliable: true, serialization: "json" });
        setupConnection(conn);
      };

      if (peer.open) {
        tryConnect();
      } else {
        peer.once("open", tryConnect);
        // Timeout if peer doesn't reopen
        setTimeout(() => {
          if (!peer.open && statusRef.current === "reconnecting") {
            attemptReconnect();
          }
        }, 5000);
      }
    }, delay);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getReconnectDelay, updateStatus]);

  const setupConnection = useCallback((conn: DataConnection) => {
    if (connectionTimeoutRef.current) {
      clearTimeout(connectionTimeoutRef.current);
      connectionTimeoutRef.current = null;
    }

    // Close previous connection gracefully
    if (connectionRef.current && connectionRef.current !== conn) {
      try { connectionRef.current.close(); } catch { /* ignore */ }
    }
    connectionRef.current = conn;

    conn.on("open", () => {
      console.log("Connection established");
      updateStatus("connected");
      reconnectAttemptsRef.current = 0;
      startHeartbeat();
      flushQueue();
    });

    conn.on("data", handleData);

    conn.on("close", () => {
      console.log("Connection closed");
      clearTimers();
      // Only act if this is still the active connection
      if (connectionRef.current === conn) {
        connectionRef.current = null;
        setConnectionQuality("unknown");

        if (isHostRef.current) {
          updateStatus("hosting");
        } else {
          attemptReconnect();
        }
      }
    });

    conn.on("error", (err) => {
      console.error("Connection error:", err);
      setConnectionQuality("poor");
    });
  }, [startHeartbeat, handleData, clearTimers, updateStatus, flushQueue, attemptReconnect]);

  const createPeer = useCallback((id?: string): Promise<Peer> => {
    return new Promise((resolve, reject) => {
      if (destroyedRef.current) {
        reject(new Error("Hook unmounted"));
        return;
      }

      const peer = new Peer(id || undefined, {
        debug: 0,
        config: {
          iceServers: [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" },
            { urls: "stun:stun2.l.google.com:19302" },
            { urls: "stun:stun3.l.google.com:19302" },
          ],
        },
      });

      const timeout = setTimeout(() => {
        peer.destroy();
        reject(new Error("Peer creation timeout"));
      }, CONNECTION_TIMEOUT);

      peer.on("open", () => {
        clearTimeout(timeout);
        resolve(peer);
      });

      peer.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  }, []);

  const hostGame = useCallback(async () => {
    clearTimers();
    peerRef.current?.destroy();

    updateStatus("connecting");
    setIsHost(true);
    isHostRef.current = true;
    reconnectAttemptsRef.current = 0;
    messageQueueRef.current = [];

    for (let attempt = 0; attempt < 5; attempt++) {
      const gameCode = generateGameCode();
      try {
        const peer = await createPeer(gameCode);

        peer.on("connection", (conn) => {
          console.log("Guest connected");
          setupConnection(conn);
        });

        peer.on("disconnected", () => {
          if (!peer.destroyed) peer.reconnect();
        });

        peer.on("error", (err) => {
          console.error("Peer error:", err);
        });

        peerRef.current = peer;
        setPeerId(gameCode);
        updateStatus("hosting");
        return;
      } catch (err: unknown) {
        const isIdTaken =
          err instanceof Error &&
          (err.message.includes("unavailable") || err.message.includes("taken"));
        if (!isIdTaken) {
          console.error("Failed to create peer:", err);
          updateStatus("disconnected");
          return;
        }
        // Try next code
      }
    }

    console.error("Failed to create host after 5 attempts");
    updateStatus("disconnected");
  }, [generateGameCode, createPeer, setupConnection, clearTimers, updateStatus]);

  const joinGame = useCallback(async (hostId: string) => {
    clearTimers();
    peerRef.current?.destroy();

    const normalizedHostId = hostId.toUpperCase().trim();
    if (!normalizedHostId) return;

    hostIdRef.current = normalizedHostId;
    updateStatus("connecting");
    setIsHost(false);
    isHostRef.current = false;
    reconnectAttemptsRef.current = 0;
    messageQueueRef.current = [];

    try {
      const peer = await createPeer();

      peer.on("disconnected", () => {
        if (!peer.destroyed) peer.reconnect();
      });

      peer.on("error", (err) => {
        console.error("Peer error:", err);
        if (err.type === "peer-unavailable") {
          updateStatus("disconnected");
        }
      });

      peerRef.current = peer;
      setPeerId(peer.id);

      connectionTimeoutRef.current = setTimeout(() => {
        if (statusRef.current === "connecting") {
          console.error("Connection timeout");
          updateStatus("disconnected");
        }
      }, CONNECTION_TIMEOUT);

      const conn = peer.connect(normalizedHostId, { reliable: true, serialization: "json" });
      setupConnection(conn);
    } catch (err) {
      console.error("Failed to join:", err);
      updateStatus("disconnected");
    }
  }, [createPeer, setupConnection, clearTimers, updateStatus]);

  const sendData = useCallback(<T,>(data: T) => {
    const conn = connectionRef.current;
    if (!conn?.open) {
      // Queue message for when connection reopens
      if (messageQueueRef.current.length < MAX_MESSAGE_QUEUE) {
        messageQueueRef.current.push({ data, timestamp: Date.now() });
      }
      console.warn("Cannot send data: connection not open (queued)");
      return;
    }

    try {
      conn.send(data);
    } catch (err) {
      console.error("Failed to send data:", err);
      setConnectionQuality("poor");
      // Queue for retry
      if (messageQueueRef.current.length < MAX_MESSAGE_QUEUE) {
        messageQueueRef.current.push({ data, timestamp: Date.now() });
      }
    }
  }, []);

  const disconnect = useCallback(() => {
    clearTimers();

    if (connectionRef.current) {
      try { connectionRef.current.close(); } catch { /* ignore */ }
      connectionRef.current = null;
    }

    if (peerRef.current) {
      try { peerRef.current.destroy(); } catch { /* ignore */ }
      peerRef.current = null;
    }

    hostIdRef.current = null;
    reconnectAttemptsRef.current = 0;
    messageQueueRef.current = [];
    setPeerId(null);
    updateStatus("disconnected");
    setIsHost(false);
    isHostRef.current = false;
    setConnectionQuality("unknown");
    setLastMessage(null);
  }, [clearTimers, updateStatus]);

  useEffect(() => {
    destroyedRef.current = false;
    return () => {
      destroyedRef.current = true;
      clearTimers();
      try { peerRef.current?.destroy(); } catch { /* ignore */ }
    };
  }, [clearTimers]);

  return {
    peerId,
    status,
    isHost,
    hostGame,
    joinGame,
    sendData,
    disconnect,
    lastMessage,
    connectionQuality,
  };
}
