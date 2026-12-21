import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const DUO_SLUGS = [
  "battleship",
  "tic-tac-toe",
  "connect-four",
  "reversi",
  "checkers",
  "dots-and-boxes",
];

const SOLO_SLUGS = ["minesweeper", "snake", "simon-says", "whack-a-mole"];

test.describe("accessibility and keyboard", () => {
  test("hub and settings drawer have no serious or critical axe violations", async ({ page }) => {
    await page.goto("/");
    // Let staggered tile fade-in animations settle so axe measures final colors.
    await page.waitForTimeout(1000);
    const hub = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const hubBad = hub.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(hubBad, JSON.stringify(hubBad, null, 2)).toEqual([]);

    await page.getByRole("button", { name: "Open settings" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    const drawer = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const drawerBad = drawer.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(drawerBad, JSON.stringify(drawerBad, null, 2)).toEqual([]);
  });

  for (const slug of SOLO_SLUGS) {
    test(`axe clean on solo game ${slug}`, async ({ page }) => {
      await page.goto(`/play/${slug}`);
      await page.waitForTimeout(200);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const bad = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
    });
  }

  for (const slug of DUO_SLUGS) {
    test(`axe clean on duo game ${slug} (Pass & Play)`, async ({ page }) => {
      await page.goto(`/play/${slug}`);
      await page.getByRole("button", { name: /Pass & Play/ }).click();
      await page.waitForTimeout(250);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const bad = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
    });
  }

  test("tic-tac-toe and connect-four are playable with keyboard", async ({ page }) => {
    await page.goto("/play/tic-tac-toe");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    const cell1 = page.getByRole("button", { name: /^Cell 1,/ });
    await cell1.focus();
    await expect(cell1).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(cell1).toHaveAttribute("aria-label", /, X/);

    await page.goto("/play/connect-four");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    const col1 = page.getByRole("button", { name: "Drop in column 1" });
    await col1.focus();
    await expect(col1).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByText(/PLAYER 2'S TURN/i)).toBeVisible();
  });
});
