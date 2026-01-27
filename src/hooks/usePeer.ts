import { useState, useEffect, useCallback, useRef } from "react";
import Peer, { DataConnection } from "peerjs";

type ConnectionStatus = "disconnected" | "connecting" | "hosting" | "connected";

interface UsePeerReturn {
  peerId: string | null;
  status: ConnectionStatus;
  isHost: boolean;
  hostGame: () => void;
  joinGame: (hostId: string) => void;
  sendData: <T>(data: T) => void;
  disconnect: () => void;
  lastMessage: unknown;
}

export function usePeer(onMessage?: (data: unknown) => void): UsePeerReturn {
  const [peerId, setPeerId] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [isHost, setIsHost] = useState(false);
  const [lastMessage, setLastMessage] = useState<unknown>(null);
  
  const peerRef = useRef<Peer | null>(null);
  const connectionRef = useRef<DataConnection | null>(null);

  // Generate a short, readable game code
  const generateGameCode = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  };

  const setupConnection = useCallback((conn: DataConnection) => {
    connectionRef.current = conn;

    conn.on("open", () => {
      setStatus("connected");
    });

    conn.on("data", (data) => {
      setLastMessage(data);
      onMessage?.(data);
    });

    conn.on("close", () => {
      setStatus(isHost ? "hosting" : "disconnected");
      connectionRef.current = null;
    });

    conn.on("error", (err) => {
      console.error("Connection error:", err);
      setStatus("disconnected");
    });
  }, [isHost, onMessage]);

  const hostGame = useCallback(() => {
    if (peerRef.current) {
      peerRef.current.destroy();
    }

    const gameCode = generateGameCode();
    setStatus("connecting");
    setIsHost(true);

    const peer = new Peer(gameCode, {
      debug: 0,
    });

    peer.on("open", (id) => {
      setPeerId(id);
      setStatus("hosting");
    });

    peer.on("connection", (conn) => {
      setupConnection(conn);
    });

    peer.on("error", (err) => {
      console.error("Peer error:", err);
      if (err.type === "unavailable-id") {
        // Try again with a new code
        hostGame();
      } else {
        setStatus("disconnected");
      }
    });

    peerRef.current = peer;
  }, [setupConnection]);

  const joinGame = useCallback((hostId: string) => {
    if (peerRef.current) {
      peerRef.current.destroy();
    }

    setStatus("connecting");
    setIsHost(false);

    const peer = new Peer({
      debug: 0,
    });

    peer.on("open", (id) => {
      setPeerId(id);
      const conn = peer.connect(hostId.toUpperCase(), { reliable: true });
      setupConnection(conn);
    });

    peer.on("error", (err) => {
      console.error("Peer error:", err);
      setStatus("disconnected");
    });

    peerRef.current = peer;
  }, [setupConnection]);

  const sendData = useCallback(<T,>(data: T) => {
    if (connectionRef.current?.open) {
      connectionRef.current.send(data);
    }
  }, []);

  const disconnect = useCallback(() => {
    connectionRef.current?.close();
    peerRef.current?.destroy();
    peerRef.current = null;
    connectionRef.current = null;
    setPeerId(null);
    setStatus("disconnected");
    setIsHost(false);
  }, []);

  useEffect(() => {
    return () => {
      peerRef.current?.destroy();
    };
  }, []);

  return {
    peerId,
    status,
    isHost,
    hostGame,
    joinGame,
    sendData,
    disconnect,
    lastMessage,
  };
}
