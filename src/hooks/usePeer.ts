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
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY = 1000;

export function usePeer(onMessage?: (data: unknown) => void): UsePeerReturn {
  const [peerId, setPeerId] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [isHost, setIsHost] = useState(false);
  const [lastMessage, setLastMessage] = useState<unknown>(null);
  const [connectionQuality, setConnectionQuality] = useState<"good" | "poor" | "unknown">("unknown");

  const peerRef = useRef<Peer | null>(null);
  const connectionRef = useRef<DataConnection | null>(null);
  const heartbeatIntervalRef = useRef<number | null>(null);
  const lastHeartbeatRef = useRef<number>(Date.now());
  const reconnectAttemptsRef = useRef(0);
  const hostIdRef = useRef<string | null>(null);
  const isHostRef = useRef(false);
  const connectionTimeoutRef = useRef<number | null>(null);
  const onMessageRef = useRef(onMessage);

  // Keep onMessage ref updated
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  // Generate a short, readable game code
  const generateGameCode = useCallback(() => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }, []);

  // Clear all timers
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

  // Start heartbeat monitoring
  const startHeartbeat = useCallback(() => {
    clearTimers();
    lastHeartbeatRef.current = Date.now();
    setConnectionQuality("good");

    heartbeatIntervalRef.current = window.setInterval(() => {
      const conn = connectionRef.current;
      if (!conn?.open) return;

      // Send heartbeat
      try {
        conn.send({ __type: "heartbeat", timestamp: Date.now() });
      } catch (e) {
        console.warn("Failed to send heartbeat:", e);
      }

      // Check if we've received a heartbeat recently
      const timeSinceLastHeartbeat = Date.now() - lastHeartbeatRef.current;
      if (timeSinceLastHeartbeat > HEARTBEAT_TIMEOUT) {
        setConnectionQuality("poor");
        console.warn("Connection quality degraded - no heartbeat received");
      } else {
        setConnectionQuality("good");
      }
    }, HEARTBEAT_INTERVAL);
  }, [clearTimers]);

  // Handle incoming data
  const handleData = useCallback((data: unknown) => {
    // Handle internal heartbeat messages
    if (data && typeof data === "object" && "__type" in data) {
      const msg = data as { __type: string; timestamp?: number };
      if (msg.__type === "heartbeat") {
        lastHeartbeatRef.current = Date.now();
        // Send heartbeat response
        try {
          connectionRef.current?.send({ __type: "heartbeat_ack", timestamp: Date.now() });
        } catch (e) {
          // Ignore
        }
        return;
      }
      if (msg.__type === "heartbeat_ack") {
        lastHeartbeatRef.current = Date.now();
        return;
      }
    }

    // Handle user messages
    setLastMessage(data);
    onMessageRef.current?.(data);
  }, []);

  // Setup connection handlers
  const setupConnection = useCallback((conn: DataConnection) => {
    // Clear any existing connection timeout
    if (connectionTimeoutRef.current) {
      clearTimeout(connectionTimeoutRef.current);
      connectionTimeoutRef.current = null;
    }

    connectionRef.current = conn;

    conn.on("open", () => {
      console.log("Connection established");
      setStatus("connected");
      reconnectAttemptsRef.current = 0;
      startHeartbeat();
    });

    conn.on("data", handleData);

    conn.on("close", () => {
      console.log("Connection closed");
      clearTimers();
      connectionRef.current = null;
      
      // Attempt reconnection if we're the guest
      if (!isHostRef.current && hostIdRef.current && reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
        setStatus("reconnecting");
        reconnectAttemptsRef.current++;
        console.log(`Attempting reconnection (${reconnectAttemptsRef.current}/${MAX_RECONNECT_ATTEMPTS})...`);
        
        setTimeout(() => {
          if (peerRef.current?.open && hostIdRef.current) {
            const newConn = peerRef.current.connect(hostIdRef.current, { reliable: true });
            setupConnection(newConn);
          }
        }, RECONNECT_DELAY * reconnectAttemptsRef.current);
      } else {
        setStatus(isHostRef.current ? "hosting" : "disconnected");
      }
    });

    conn.on("error", (err) => {
      console.error("Connection error:", err);
      setConnectionQuality("poor");
    });
  }, [startHeartbeat, handleData, clearTimers]);

  // Create and configure peer instance
  const createPeer = useCallback((id?: string): Promise<Peer> => {
    return new Promise((resolve, reject) => {
      const peer = new Peer(id || undefined, {
        debug: 0,
        config: {
          iceServers: [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" },
            { urls: "stun:stun2.l.google.com:19302" },
          ],
        },
      });

      const timeout = setTimeout(() => {
        peer.destroy();
        reject(new Error("Peer creation timeout"));
      }, CONNECTION_TIMEOUT);

      peer.on("open", (peerId) => {
        clearTimeout(timeout);
        resolve(peer);
      });

      peer.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  }, []);

  // Host a game
  const hostGame = useCallback(async () => {
    // Cleanup existing
    clearTimers();
    if (peerRef.current) {
      peerRef.current.destroy();
    }

    setStatus("connecting");
    setIsHost(true);
    isHostRef.current = true;
    reconnectAttemptsRef.current = 0;

    const tryHost = async (attempts = 0): Promise<void> => {
      if (attempts >= 5) {
        console.error("Failed to create host after 5 attempts");
        setStatus("disconnected");
        return;
      }

      const gameCode = generateGameCode();
      
      try {
        const peer = await createPeer(gameCode);
        
        peer.on("connection", (conn) => {
          console.log("Guest connected");
          setupConnection(conn);
        });

        peer.on("disconnected", () => {
          console.log("Peer disconnected from server, attempting reconnect...");
          if (!peer.destroyed) {
            peer.reconnect();
          }
        });

        peer.on("error", (err) => {
          console.error("Peer error:", err);
          if (err.type === "unavailable-id") {
            tryHost(attempts + 1);
          }
        });

        peerRef.current = peer;
        setPeerId(gameCode);
        setStatus("hosting");
      } catch (err: unknown) {
        console.error("Failed to create peer:", err);
        if (err instanceof Error && err.message.includes("unavailable")) {
          tryHost(attempts + 1);
        } else {
          setStatus("disconnected");
        }
      }
    };

    tryHost();
  }, [generateGameCode, createPeer, setupConnection, clearTimers]);

  // Join a game
  const joinGame = useCallback(async (hostId: string) => {
    // Cleanup existing
    clearTimers();
    if (peerRef.current) {
      peerRef.current.destroy();
    }

    const normalizedHostId = hostId.toUpperCase().trim();
    hostIdRef.current = normalizedHostId;
    
    setStatus("connecting");
    setIsHost(false);
    isHostRef.current = false;
    reconnectAttemptsRef.current = 0;

    try {
      const peer = await createPeer();
      
      peer.on("disconnected", () => {
        console.log("Peer disconnected from server, attempting reconnect...");
        if (!peer.destroyed) {
          peer.reconnect();
        }
      });

      peer.on("error", (err) => {
        console.error("Peer error:", err);
        if (err.type === "peer-unavailable") {
          setStatus("disconnected");
        }
      });

      peerRef.current = peer;
      setPeerId(peer.id);

      // Set connection timeout
      connectionTimeoutRef.current = window.setTimeout(() => {
        if (status === "connecting") {
          console.error("Connection timeout");
          setStatus("disconnected");
        }
      }, CONNECTION_TIMEOUT);

      // Connect to host
      const conn = peer.connect(normalizedHostId, { reliable: true });
      setupConnection(conn);
    } catch (err) {
      console.error("Failed to join:", err);
      setStatus("disconnected");
    }
  }, [createPeer, setupConnection, clearTimers, status]);

  // Send data with error handling
  const sendData = useCallback(<T,>(data: T) => {
    const conn = connectionRef.current;
    if (!conn?.open) {
      console.warn("Cannot send data: connection not open");
      return;
    }

    try {
      conn.send(data);
    } catch (err) {
      console.error("Failed to send data:", err);
      setConnectionQuality("poor");
    }
  }, []);

  // Disconnect and cleanup
  const disconnect = useCallback(() => {
    clearTimers();
    
    if (connectionRef.current) {
      connectionRef.current.close();
      connectionRef.current = null;
    }
    
    if (peerRef.current) {
      peerRef.current.destroy();
      peerRef.current = null;
    }

    hostIdRef.current = null;
    reconnectAttemptsRef.current = 0;
    setPeerId(null);
    setStatus("disconnected");
    setIsHost(false);
    isHostRef.current = false;
    setConnectionQuality("unknown");
    setLastMessage(null);
  }, [clearTimers]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimers();
      peerRef.current?.destroy();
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
