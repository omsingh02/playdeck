import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

export interface PeerPair {
  hostCtx: BrowserContext;
  guestCtx: BrowserContext;
  host: Page;
  guest: Page;
  code: string;
  close: () => Promise<void>;
}

export async function openPeerGame(
  browser: Browser,
  slug: string,
  viewport: { width: number; height: number },
  hasTouch: boolean,
): Promise<PeerPair> {
  const hostCtx = await browser.newContext({ viewport, hasTouch });
  const guestCtx = await browser.newContext({ viewport, hasTouch });
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  const url = `http://localhost:4173/play/${slug}`;
  await host.goto(url);
  await host.getByRole("button", { name: /^Host Game/ }).click();
  const share = host.getByRole("button", { name: /^Share game code/ });
  await share.waitFor({ timeout: 20_000 });
  const code = ((await share.getAttribute("aria-label")) ?? "")
    .replace("Share game code ", "")
    .trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);

  await guest.goto(url);
  await guest.getByRole("button", { name: /^Join Game/ }).click();
  await guest.getByLabel("Game code").fill(code);
  await guest.getByRole("button", { name: "Join Game", exact: true }).click();

  await host.getByRole("heading", { name: "Connected" }).waitFor({ timeout: 20_000 });
  await guest.getByRole("heading", { name: "Connected" }).waitFor({ timeout: 20_000 });

  return {
    hostCtx,
    guestCtx,
    host,
    guest,
    code,
    close: async () => {
      await hostCtx.close().catch(() => undefined);
      await guestCtx.close().catch(() => undefined);
    },
  };
}
