import { expect, test, type BrowserContext } from "@playwright/test";
// @ts-expect-error plain JavaScript module shared with the Vercel function
import { handleRoom, memoryStore } from "../../api/_room.js";

function serve(context: BrowserContext, store: unknown) {
  return context.route("**/api/room**", async (route) => {
    const req = route.request();
    const response: Response = await handleRoom(
      new Request(req.url(), {
        method: req.method(),
        headers: req.headers(),
        body: ["GET", "HEAD"].includes(req.method()) ? undefined : (req.postData() ?? undefined),
      }),
      store,
    );
    await route.fulfill({ status: response.status, contentType: "application/json", body: await response.text() });
  });
}

const phone = { width: 430, height: 932 };

test("two phones play Stop the Bus online: create from Bus tab, join via link, deal, and take turns", async ({ browser }) => {
  test.setTimeout(90_000);
  const store = memoryStore();
  const hostCtx = await browser.newContext({ viewport: phone });
  const friendCtx = await browser.newContext({ viewport: phone });
  await serve(hostCtx, store);
  await serve(friendCtx, store);
  const host = await hostCtx.newPage();
  const friend = await friendCtx.newPage();

  // Host opens the Stop the Bus tab -> Play with friends -> Start a table (2 seats: both humans).
  await host.goto("/?frame=1");
  await host.locator('[data-tab="Bus"]').click();
  await expect(host.getByTestId("bus-lobby")).toBeVisible();
  await host.getByTestId("bus-friends").click();
  await host.getByRole("button", { name: /Start a table/ }).click();
  await host.getByLabel("Your name at the table").fill("Mark");
  await host.getByRole("button", { name: "2 seats" }).click();
  await host.getByRole("button", { name: /Set up the table/ }).click();

  const code = (await host.getByTestId("table-code").textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  await expect(host.getByTestId("table-mode")).toContainText("Stop the Bus");
  await expect(host.getByTestId("start-online")).toBeDisabled();

  // Friend joins via invitation link.
  await friend.goto(`/?frame=1&table=${code}`);
  await expect(friend.getByLabel("Table code")).toHaveValue(code);
  await friend.getByLabel("Your name at the table").fill("Sam");
  await friend.getByRole("button", { name: /Take a seat/ }).click();
  await expect(friend.getByTestId("table-code")).toHaveText(code);

  // Host deals the game.
  await expect(host.getByTestId("start-online")).toBeEnabled();
  await host.getByTestId("start-online").click();

  // Both phones see the live Stop the Bus table with 1 opponent seat + their own hand.
  for (const page of [host, friend]) {
    const table = page.locator(".bus-table");
    await expect(table).toBeVisible({ timeout: 15_000 });
    await expect(table.locator(".bus-seat")).toHaveCount(1);
    await expect(table.locator(".bus-hand button[data-card]")).toHaveCount(
      await table.getAttribute("data-dealer") === "0" && (await table.getAttribute("data-phase")) === "starter" ? 4 : 3,
    );
  }

  // Dealer puts down the starter card; the other phone sees it on top of the face-up pile and takes their turn.
  const dealerPage = (await host.locator(".bus-table").getAttribute("data-dealer")) === "0" ? host : friend;
  const otherPage = dealerPage === host ? friend : host;

  const starterCard = dealerPage.locator(".bus-hand button[data-card]").first();
  const starterId = (await starterCard.getAttribute("data-card"))!;
  await starterCard.click();
  await dealerPage.getByRole("button", { name: "Put down to start" }).click();

  await expect(otherPage.getByTestId("bus-faceup")).toHaveAttribute("data-top", starterId, { timeout: 10_000 });
  await expect(otherPage.locator('.bus-table[data-turn="0"]')).toBeVisible({ timeout: 10_000 });

  // Other player draws from the deck and throws a card; dealer sees the thrown card on top.
  await otherPage.getByTestId("bus-deck").click();
  const throwCard = otherPage.locator(".bus-hand button[data-card]").first();
  const throwId = (await throwCard.getAttribute("data-card"))!;
  await throwCard.click();
  await otherPage.getByRole("button", { name: "Throw", exact: true }).click();
  await expect(dealerPage.getByTestId("bus-faceup")).toHaveAttribute("data-top", throwId, { timeout: 10_000 });

  await hostCtx.close();
  await friendCtx.close();
});
