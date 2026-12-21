import { expect, test } from "@playwright/test";

test.describe("hub and solo games", () => {
  test("hub renders 10 tiles and filter chips narrow the list", async ({ page }) => {
    await page.goto("/");
    const tiles = page.locator('section[aria-label="Games"] a');
    await expect(tiles).toHaveCount(10);

    await page.getByRole("button", { name: "2 players" }).click();
    await expect(tiles).toHaveCount(6);

    await page.getByRole("button", { name: "Solo" }).click();
    await expect(tiles).toHaveCount(4);

    await page.getByRole("button", { name: "All 10" }).click();
    await expect(tiles).toHaveCount(10);
  });

  test("mobile 390px large tiles keep tall previews and non-overlapping badges", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile-specific layout assertion");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    for (const title of ["Battleship", "Simon Says"]) {
      const tile = page.locator('section[aria-label="Games"] a', { hasText: title });
      const preview = tile.locator("> div").first();
      const badge = tile.locator("span", { hasText: /2 players|Solo/ }).first();
      const heading = tile.locator("h3");

      const previewBox = await preview.boundingBox();
      const badgeBox = await badge.boundingBox();
      const headingBox = await heading.boundingBox();
      expect(previewBox && previewBox.height).toBeGreaterThan(150);
      expect(badgeBox && headingBox && badgeBox.y + badgeBox.height <= headingBox.y).toBe(true);
    }
  });

  test("solo games start and respond to input", async ({ page }) => {
    await page.goto("/play/minesweeper");
    await page.getByRole("button", { name: "hidden" }).first().click();
    await expect(page.getByRole("button", { name: "hidden" })).not.toHaveCount(81);

    await page.goto("/play/snake");
    await page.getByRole("button", { name: "START", exact: true }).click();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByText("READY?")).toBeHidden();

    await page.goto("/play/simon-says");
    await page.getByRole("button", { name: "START", exact: true }).click();
    await expect(page.getByText("Watching…")).toBeVisible();

    await page.goto("/play/whack-a-mole");
    await page.getByRole("button", { name: "START", exact: true }).click();
    await expect(page.getByRole("button", { name: "mole" }).first()).toBeVisible({ timeout: 5_000 });
  });

  test("joining a missing room shows an alert and switches to Pass & Play", async ({ page }) => {
    await page.goto("/play/tic-tac-toe");
    await page.getByRole("button", { name: /^Join Game/ }).click();
    await page.getByLabel("Game code").fill("ZZZZ");
    await page.getByRole("button", { name: "Join Game", exact: true }).click();

    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible({ timeout: 20_000 });
    await expect(alert).toContainText(/No room with that code/i);

    await page.getByRole("button", { name: /Play on this device instead/i }).click();
    await expect(page.getByRole("button", { name: /^Cell 1,/ })).toBeVisible();
  });

  test("turning Sound Effects off suppresses AudioContext creation", async ({ page }) => {
    await page.addInitScript(() => {
      let created = 0;
      const Orig = window.AudioContext;
      class SpyAudioContext extends Orig {
        constructor(...args: ConstructorParameters<typeof AudioContext>) {
          created += 1;
          super(...args);
        }
      }
      (window as unknown as { __audioCreated: () => number }).__audioCreated = () => created;
      window.AudioContext = SpyAudioContext;
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Open settings" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByLabel("Sound Effects").click();
    await expect(page.getByLabel("Ambient Music")).toHaveAttribute("aria-checked", "false");
    await page.getByRole("button", { name: "Done" }).click();

    await page.locator('section[aria-label="Games"] a', { hasText: "Tic Tac Toe" }).click();
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    await page.getByRole("button", { name: /^Cell 1,/ }).click();
    await page.getByRole("button", { name: /^Cell 5,/ }).click();

    const created = await page.evaluate(() => (window as unknown as { __audioCreated: () => number }).__audioCreated());
    expect(created).toBe(0);
  });
});
