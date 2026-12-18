import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync("index.html", "utf8");

describe("index.html", () => {
  it("links only files that exist in public/", () => {
    const local = [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)]
      .map((m) => m[1])
      .filter((p) => !p.startsWith("/src/"));
    expect(local.length).toBeGreaterThan(0);
    for (const p of local) expect(existsSync(`public${p}`), p).toBe(true);
  });
});
