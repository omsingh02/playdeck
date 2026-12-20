import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAMES } from "@/lib/games";
import { GAME_THEMES } from "@/lib/gameThemes";
import { PREVIEW_BY_ID } from "@/components/hub/previewRegistry";

describe("game registry", () => {
  it("gives every game a theme and a hub preview", () => {
    for (const g of GAMES) {
      expect(GAME_THEMES[g.id], `theme for ${g.id}`).toBeDefined();
      expect(typeof PREVIEW_BY_ID[g.id], `preview for ${g.id}`).toBe("function");
    }
  });

  it("has a game for every theme except the lobby", () => {
    const themed = Object.keys(GAME_THEMES).filter((id) => id !== "lobby").sort();
    expect(GAMES.map((g) => g.id).sort()).toEqual(themed);
  });

  it("uses unique slugs that survive decodeURIComponent in Index", () => {
    const slugs = GAMES.map((g) => g.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(encodeURIComponent(s)).toBe(s);
  });

  it("keeps the counts in index.html equal to the registry", () => {
    const duo = GAMES.filter((g) => !g.solo).length;
    const html = readFileSync("index.html", "utf8");
    expect(html).toContain(`${GAMES.length} classic browser games, ${duo} for two players`);
  });
});
