import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAME_THEMES } from "@/lib/gameThemes";
import { SITE_URL } from "@/lib/games";

const html = readFileSync("index.html", "utf8");

describe("index.html", () => {
  it("links only files that exist in public/", () => {
    const local = [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)]
      .map((m) => m[1])
      .filter((p) => !p.startsWith("/src/"));
    expect(local.length).toBeGreaterThan(0);
    for (const p of local) expect(existsSync(`public${p}`), p).toBe(true);
  });

  it("loads every font family the themes name", () => {
    const families = new Set(
      Object.values(GAME_THEMES)
        .flatMap((t) => [t.headingFont, t.bodyFont])
        .map((f) => /'([^']+)'/.exec(f)?.[1]),
    );
    families.delete(undefined);
    expect(families.size).toBeGreaterThan(0);
    for (const f of families) expect(html, f).toContain(`family=${f!.replace(/ /g, "+")}`);
  });

  it("names SITE_URL in every absolute site URL", () => {
    const urls = [...html.matchAll(/(?:href|content|"url")(?:=|: )"(https:\/\/[^"]*)"/g)]
      .map((m) => m[1])
      .filter((u) => !/fonts\.g/.test(u) && !u.includes("schema.org"));
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(u.startsWith(`${SITE_URL}/`), u).toBe(true);
  });

  it("serves every image it names from public/", () => {
    const files = [...html.matchAll(new RegExp(`content="${SITE_URL}(/[^"]+\\.png)"`, "g"))].map((m) => m[1]);
    expect(files).toContain("/og.png");
    for (const f of files) expect(existsSync(`public${f}`), f).toBe(true);
  });
});
