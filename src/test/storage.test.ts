import { afterEach, describe, expect, it, vi } from "vitest";
import { safeGet, safeGetNumber, safeSet } from "@/lib/storage";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

const blocked = {
  getItem: () => {
    throw new DOMException("blocked", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("full", "QuotaExceededError");
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("storage when localStorage throws", () => {
  it("safeGet returns null instead of throwing", () => {
    vi.stubGlobal("localStorage", blocked);
    expect(safeGet("k")).toBeNull();
  });

  it("safeSet returns false instead of throwing", () => {
    vi.stubGlobal("localStorage", blocked);
    expect(safeSet("k", "v")).toBe(false);
  });

  it("safeGetNumber returns the fallback", () => {
    vi.stubGlobal("localStorage", blocked);
    expect(safeGetNumber("k")).toBe(0);
    expect(safeGetNumber("k", 7)).toBe(7);
  });

  it("works when the localStorage global does not exist at all", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(safeGet("k")).toBeNull();
    expect(safeSet("k", "v")).toBe(false);
  });
});

describe("safeGetNumber rejects bad stored values", () => {
  it.each(["", "abc", "-5", "12abc", "1.5", "NaN", "Infinity", " 3", "99999999999999999999"])(
    "%j gives the fallback",
    (raw) => {
      vi.stubGlobal("localStorage", fakeStorage({ score: raw }));
      // Non-zero fallback so that a value wrongly parsed as 0 (e.g. "") is caught.
      expect(safeGetNumber("score", 5)).toBe(5);
    },
  );

  it("returns the fallback for a missing key", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    expect(safeGetNumber("score", 3)).toBe(3);
  });
});

describe("storage happy path", () => {
  it("round-trips a value", () => {
    const s = fakeStorage();
    vi.stubGlobal("localStorage", s);
    expect(safeSet("k", "v")).toBe(true);
    expect(s.data.get("k")).toBe("v");
    expect(safeGet("k")).toBe("v");
  });

  it("reads a stored integer, including zero", () => {
    vi.stubGlobal("localStorage", fakeStorage({ a: "42", b: "0" }));
    expect(safeGetNumber("a")).toBe(42);
    expect(safeGetNumber("b", 9)).toBe(0);
  });
});
