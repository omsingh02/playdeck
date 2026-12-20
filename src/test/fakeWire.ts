import { act } from "@testing-library/react";

export type Handler = (data: unknown) => void;

/**
 * Stands in for `usePeer` on one side of a two-player game: it records what the board
 * sends (as JSON would carry it) and lets a test play the part of the other player.
 */
export function fakeWire() {
  let handler: Handler | undefined;
  const sent: unknown[] = [];
  return {
    sent,
    sendData: (data: unknown) => {
      sent.push(JSON.parse(JSON.stringify(data)));
    },
    attach: (next: Handler) => {
      handler = next;
      return () => {
        if (handler === next) handler = undefined;
      };
    },
    /** Hand the board a message as if the other player's browser had sent it. */
    receive: (data: unknown) => {
      act(() => {
        handler?.(data);
      });
    },
  };
}

export type FakeWire = ReturnType<typeof fakeWire>;
