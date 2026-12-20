import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PeerSession, type PeerSnapshot } from "@/lib/net/session";

export type { ConnectionQuality, ConnectionStatus, PeerSnapshot } from "@/lib/net/session";
export type { ConnectionError, ConnectionErrorReason } from "@/lib/net/errors";

export interface UsePeerOptions {
  /** The game being played. Both players must have picked the same one. */
  game?: string;
}

export interface UsePeerReturn extends PeerSnapshot {
  hostGame: () => void;
  joinGame: (code: string) => void;
  sendData: (data: unknown) => void;
  disconnect: () => void;
  /**
   * Every message from the other player, in order, exactly once. Prefer this to
   * `lastMessage`, which only mirrors the newest message and can skip a burst.
   */
  subscribe: (handler: (data: unknown) => void) => () => void;
  /**
   * For a game board. Same stream as `subscribe`, but anything that arrived
   * before the board mounted is replayed first, so an early first move is not lost.
   */
  attach: (handler: (data: unknown) => void) => () => void;
}

/**
 * React's view of one PeerSession. The session owns all networking and timers;
 * this hook only subscribes to it and tears it down when the component goes away.
 */
export function usePeer(onMessage?: (data: unknown) => void, options: UsePeerOptions = {}): UsePeerReturn {
  const gameRef = useRef(options.game);
  const onMessageRef = useRef(onMessage);
  const [session] = useState(() => new PeerSession({ game: () => gameRef.current }));

  useEffect(() => {
    gameRef.current = options.game;
  }, [options.game]);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  // PeerSession can be used again after dispose, so StrictMode's extra
  // mount, unmount, mount cycle is harmless.
  useEffect(() => {
    const stop = session.subscribe((data) => onMessageRef.current?.(data));
    return () => {
      stop();
      session.dispose();
    };
  }, [session]);

  // Fire and forget: the session reports every outcome through its snapshot, so
  // callers get a plain `void` and never a promise they would have to handle.
  const commands = useMemo(
    () => ({
      hostGame: () => {
        void session.hostGame();
      },
      joinGame: (code: string) => {
        void session.joinGame(code);
      },
      sendData: session.sendData,
      disconnect: session.disconnect,
      subscribe: session.subscribe,
      attach: session.attach,
    }),
    [session],
  );

  const snapshot = useSyncExternalStore(session.onChange, session.getSnapshot, session.getSnapshot);

  return useMemo(() => ({ ...snapshot, ...commands }), [snapshot, commands]);
}
