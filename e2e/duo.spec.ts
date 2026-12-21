import { expect, test } from "@playwright/test";
import { openPeerGame } from "./helpers/peer";

function projectViewport(name: string) {
  return name === "mobile"
    ? { viewport: { width: 390, height: 844 }, hasTouch: true }
    : { viewport: { width: 1280, height: 800 }, hasTouch: false };
}

test.describe("duo games Pass & Play", () => {
  test("all 6 duo games load and advance in Pass & Play", async ({ page }) => {
    // Tic Tac Toe to win
    await page.goto("/play/tic-tac-toe");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    for (const n of [1, 4, 2, 5, 3]) {
      await page.getByRole("button", { name: new RegExp(`^Cell ${n},`) }).click();
    }
    await expect(page.getByText(/X wins the round/i)).toBeVisible();

    // Connect Four to win
    await page.goto("/play/connect-four");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    for (const col of [1, 2, 1, 2, 1, 2, 1]) {
      await page.getByRole("button", { name: `Drop in column ${col}` }).click();
    }
    await expect(page.getByText(/PLAYER 1 WINS/i)).toBeVisible();

    // Reversi accepts valid moves
    await page.goto("/play/reversi");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    await page.locator('button[aria-label*="valid move"]').first().click();
    await expect(page.getByText(/Player 2/)).toBeVisible();

    // Dots & Boxes accepts a line
    await page.goto("/play/dots-and-boxes");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    await page.locator('[data-line="h-0-0"]').click();
    await expect(page.locator('[data-line="h-0-0"]')).toHaveCount(0);

    // Checkers moves a piece
    await page.goto("/play/checkers");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    await page.locator('button[aria-label*="can move"]').first().click();
    await page.locator('button[aria-label*="move here"]').first().click();
    await expect(page.getByText(/White's turn/i)).toBeVisible();

    // Battleship places both fleets and fires a shot
    await page.goto("/play/battleship");
    await page.getByRole("button", { name: /Pass & Play/ }).click();
    await page.getByRole("button", { name: "Random" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "I'm ready" }).click();
    await page.getByRole("button", { name: "Random" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "I'm ready" }).click();
    await page.locator('[role="grid"][aria-label$="\'s shots"] [data-cell][data-state="empty"]').first().click();
    await expect(page.getByRole("button", { name: "I'm ready" })).toBeVisible();
  });
});

test.describe("duo games online (local PeerServer)", () => {
  test("tic-tac-toe full game, room_full guard, rematch consent, and disconnect", async ({ browser }, testInfo) => {
    const { viewport, hasTouch } = projectViewport(testInfo.project.name);
    const pair = await openPeerGame(browser, "tic-tac-toe", viewport, hasTouch);
    try {
      // Third player refused while host and guest stay connected.
      const thirdCtx = await browser.newContext({ viewport, hasTouch });
      const third = await thirdCtx.newPage();
      await third.goto("http://localhost:4173/play/tic-tac-toe");
      await third.getByRole("button", { name: /^Join Game/ }).click();
      await third.getByLabel("Game code").fill(pair.code);
      await third.getByRole("button", { name: "Join Game", exact: true }).click();
      await expect(third.getByRole("alert")).toContainText(/Room is full/i, { timeout: 20_000 });
      await thirdCtx.close();

      await pair.host.getByRole("button", { name: "Start Game" }).click();
      const cell = (p: typeof pair.host, n: number) => p.getByRole("button", { name: new RegExp(`^Cell ${n},`) });

      await cell(pair.host, 1).click();
      await expect(cell(pair.guest, 1)).toHaveAttribute("aria-label", /, X/);
      await cell(pair.guest, 4).click();
      await expect(cell(pair.host, 4)).toHaveAttribute("aria-label", /, O/);
      await cell(pair.host, 2).click();
      await expect(cell(pair.guest, 2)).toHaveAttribute("aria-label", /, X/);
      await cell(pair.guest, 5).click();
      await expect(cell(pair.host, 5)).toHaveAttribute("aria-label", /, O/);
      await cell(pair.host, 3).click();

      await expect(pair.host.getByText(/You win/i)).toBeVisible();
      await expect(pair.guest.getByText(/You lose/i)).toBeVisible();

      // Rematch needs consent.
      await pair.host.getByRole("button", { name: /Ask for a rematch/i }).click();
      await expect(pair.guest.getByText(/wants a rematch/i)).toBeVisible();
      await pair.guest.getByRole("button", { name: "No thanks" }).click();
      await expect(pair.host.getByText(/passed on a rematch/i)).toBeVisible();
      await pair.host.getByRole("button", { name: "OK" }).click();
      await pair.host.getByRole("button", { name: /Ask for a rematch/i }).click();
      await pair.guest.getByRole("button", { name: "Accept" }).click();
      await expect(cell(pair.host, 1)).toHaveAttribute("aria-label", /, empty/);

      // Guest leaves -> host is notified.
      await pair.guestCtx.close();
      const dialog = pair.host.getByRole("alertdialog");
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      await expect(dialog).toContainText(/Your friend left|Reconnecting|Connection lost/);
    } finally {
      await pair.close();
    }
  });

  test("connect-four plays to a matching win on both peers", async ({ browser }, testInfo) => {
    const { viewport, hasTouch } = projectViewport(testInfo.project.name);
    const pair = await openPeerGame(browser, "connect-four", viewport, hasTouch);
    try {
      await pair.host.getByRole("button", { name: "Start Game" }).click();
      const drop = async (who: typeof pair.host, col: number) => {
        await who.getByRole("button", { name: `Drop in column ${col}` }).click();
      };
      await drop(pair.host, 1);
      await drop(pair.guest, 2);
      await drop(pair.host, 1);
      await drop(pair.guest, 2);
      await drop(pair.host, 1);
      await drop(pair.guest, 2);
      await drop(pair.host, 1);

      await expect(pair.host.getByText(/You win|Player 1 wins/i)).toBeVisible();
      await expect(pair.guest.getByText(/You lose|Player 1 wins/i)).toBeVisible();
    } finally {
      await pair.close();
    }
  });

  test("reversi plays a full online game to a matching result", async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const { viewport, hasTouch } = projectViewport(testInfo.project.name);
    const pair = await openPeerGame(browser, "reversi", viewport, hasTouch);
    try {
      await pair.host.getByRole("button", { name: "Start Game" }).click();
      const overRe = /You win|You lose|It's a draw/;
      for (let i = 0; i < 80; i++) {
        const hOver = overRe.test((await pair.host.locator("body").textContent()) ?? "");
        const gOver = overRe.test((await pair.guest.locator("body").textContent()) ?? "");
        if (hOver && gOver) break;
        const hMove = pair.host.locator('button[aria-label*="valid move"]').first();
        const gMove = pair.guest.locator('button[aria-label*="valid move"]').first();
        if (await hMove.isVisible().catch(() => false)) {
          await hMove.click();
        } else if (await gMove.isVisible().catch(() => false)) {
          await gMove.click();
        }
        await pair.host.waitForTimeout(40);
      }
      await expect(pair.host.locator("body")).toContainText(overRe);
      await expect(pair.guest.locator("body")).toContainText(overRe);
    } finally {
      await pair.close();
    }
  });

  test("dots-and-boxes plays a full online game to a matching result", async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const { viewport, hasTouch } = projectViewport(testInfo.project.name);
    const pair = await openPeerGame(browser, "dots-and-boxes", viewport, hasTouch);
    try {
      await pair.host.getByRole("button", { name: "Start Game" }).click();
      const overRe = /You win|Opponent wins|Tie game!/;
      for (let i = 0; i < 60; i++) {
        const hTxt = (await pair.host.locator("body").textContent()) ?? "";
        const gTxt = (await pair.guest.locator("body").textContent()) ?? "";
        if (overRe.test(hTxt) && overRe.test(gTxt)) break;
        const mover = /Your turn/.test(hTxt) ? pair.host : /Your turn/.test(gTxt) ? pair.guest : null;
        if (!mover) {
          await pair.host.waitForTimeout(50);
          continue;
        }
        const before = await mover.locator("[data-line]").count();
        const line = mover.locator("[data-line]").first();
        await line.click();
        await expect(mover.locator("[data-line]")).toHaveCount(before - 1);
      }
      await expect(pair.host.locator("body")).toContainText(overRe);
      await expect(pair.guest.locator("body")).toContainText(overRe);
    } finally {
      await pair.close();
    }
  });

  test("checkers plays online moves across both peers", async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const { viewport, hasTouch } = projectViewport(testInfo.project.name);
    const pair = await openPeerGame(browser, "checkers", viewport, hasTouch);
    try {
      await pair.host.getByRole("button", { name: "Start Game" }).click();
      let moves = 0;
      for (let i = 0; i < 12; i++) {
        const hTurn = (await pair.host.locator('button[aria-label*="can move"]').count()) > 0;
        const mover = hTurn ? pair.host : pair.guest;
        const piece = mover.locator('button[aria-label*="can move"]').first();
        if (!(await piece.isVisible().catch(() => false))) {
          await pair.host.waitForTimeout(60);
          continue;
        }
        await piece.click();
        const jump = mover.locator('button[aria-label*="jump here"]').first();
        const step = mover.locator('button[aria-label*="move here"]').first();
        if (await jump.isVisible().catch(() => false)) await jump.click();
        else if (await step.isVisible().catch(() => false)) await step.click();
        moves++;
        await pair.host.waitForTimeout(80);
      }
      expect(moves).toBeGreaterThanOrEqual(4);
    } finally {
      await pair.close();
    }
  });

  test("battleship plays a full online game and verifies fair-game verdict", async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const { viewport, hasTouch } = projectViewport(testInfo.project.name);
    const pair = await openPeerGame(browser, "battleship", viewport, hasTouch);
    try {
      await pair.host.getByRole("button", { name: "Start Game" }).click();
      await pair.host.getByRole("button", { name: "Random" }).click();
      await pair.guest.getByRole("button", { name: "Random" }).click();
      await pair.host.getByRole("button", { name: "Lock in fleet" }).click();
      await pair.guest.getByRole("button", { name: "Lock in fleet" }).click();

      await pair.host.getByRole("grid", { name: "Enemy waters" }).waitFor({ timeout: 20_000 });
      await pair.guest.getByRole("grid", { name: "Enemy waters" }).waitFor({ timeout: 20_000 });

      const hostStatus = pair.host.locator('p[role="status"]').first();
      const guestStatus = pair.guest.locator('p[role="status"]').first();
      for (let i = 0; i < 200; i++) {
        const hDone = await pair.host.locator('section[aria-label="Result"]').isVisible();
        const gDone = await pair.guest.locator('section[aria-label="Result"]').isVisible();
        if (hDone && gDone) break;
        const hTxt = (await hostStatus.textContent()) ?? "";
        const gTxt = (await guestStatus.textContent()) ?? "";
        const shooter = /Your turn/.test(hTxt) ? pair.host : /Your turn/.test(gTxt) ? pair.guest : null;
        if (!shooter) {
          await pair.host.waitForTimeout(60);
          continue;
        }
        await shooter.locator('[role="grid"][aria-label="Enemy waters"] [data-cell][data-state="empty"]').first().click();
        const sStatus = shooter.locator('p[role="status"]').first();
        await shooter
          .waitForFunction(
            (el) => !/Your turn/.test(el?.textContent ?? "") || !!document.querySelector('section[aria-label="Result"]'),
            await sStatus.elementHandle(),
            { timeout: 10_000 },
          )
          .catch(() => undefined);
      }

      const fair = "Fair game: their fleet is the one they locked in, and every answer fit it.";
      await expect(pair.host.locator('section[aria-label="Result"]')).toContainText(fair, { timeout: 15_000 });
      await expect(pair.guest.locator('section[aria-label="Result"]')).toContainText(fair, { timeout: 15_000 });
    } finally {
      await pair.close();
    }
  });
});
