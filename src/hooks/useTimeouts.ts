import { useEffect, useMemo, useRef } from "react";

export interface TimeoutHandle {
  set: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clear: (id: ReturnType<typeof setTimeout> | null | undefined) => void;
  clearAll: () => void;
}

/**
 * Tracks every timeout scheduled through `set` so callers can cancel them on
 * round end or restart, and guarantees none outlive the component.
 */
export function useTimeouts(): TimeoutHandle {
  const pendingRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const api = useMemo<TimeoutHandle>(
    () => ({
      set(fn, ms) {
        const id = setTimeout(() => {
          pendingRef.current.delete(id);
          fn();
        }, ms);
        pendingRef.current.add(id);
        return id;
      },
      clear(id) {
        if (id == null) return;
        clearTimeout(id);
        pendingRef.current.delete(id);
      },
      clearAll() {
        for (const id of pendingRef.current) clearTimeout(id);
        pendingRef.current.clear();
      },
    }),
    [],
  );

  useEffect(() => () => api.clearAll(), [api]);

  return api;
}
