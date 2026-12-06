import { expect, test, type Locator, type Page } from "@playwright/test";

/*
 * Stop the Bus dedicated tab and entry points (owner decision, 6 Dec 2026).
 * Stop the Bus has its own dedicated tab with a "New" indicator, its own lobby page,
 * a small Home card, and its own rules page under the Bus tab.
 */

/** True when `a` comes before `b` in the page. */
const before = async (a: Locator, b: Locator) => a.evaluate((first, second) => !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING), await b.elementHandle());
const litTab = (page: Page) => page.locator('nav[aria-label="Main navigation"] button[aria-current="page"]');

async function openBusTab(page: Page) {
  await page.goto("/?frame=1");
  await page.locator('[data-tab="Bus"]').click();
  await expect(page.getByTestId("bus-lobby")).toBeVisible();
}

test("Stop the Bus has its own dedicated tab with a New indicator and opens its lobby", async ({ page }) => {
  await page.goto("/?frame=1");
  const busTab = page.locator('[data-tab="Bus"]');
  await expect(busTab).toBeVisible();
  await expect(busTab.locator(".tab-new-dot")).toBeVisible();
  await expect(busTab.locator(".tab-new-dot")).toHaveText("New");

  await busTab.click();
  await expect(litTab(page)).toHaveAttribute("data-tab", "Bus");
  await expect(page.getByTestId("bus-lobby")).toBeVisible();
  await expect(page.getByTestId("bus-setup")).toBeVisible();
});

test("on Home the Stop the Bus card sits below the launch tiles and Recent, with a New badge, and opens the Bus tab", async ({ page }) => {
  // One finished Switch game, so Home shows Recent rather than the welcome card.
  await page.addInitScript(() => localStorage.setItem("switchScoreKeeper", JSON.stringify({ schemaVersion: 1, players: [], extensions: { switchComputerGames: [{ id: "c1", playedAt: new Date().toISOString(), playerId: "you", opponents: 1, level: "standard", won: true, place: 1, moves: 20 }] } })));
  await page.goto("/?frame=1");
  await expect(page.locator(".home-recent")).toBeVisible();
  const card = page.getByTestId("home-bus");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Also in the box: Stop the Bus");
  await expect(card.locator(".bus-new-badge")).toHaveText("New");
  await expect(card.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Rules" })).toBeVisible();
  // Not one of the four launch tiles, and inside the lower section.
  await expect(page.locator(".home-tile")).toHaveCount(4);
  expect(await card.evaluate((el) => el.closest(".home-tile") === null && !el.classList.contains("home-tile"))).toBe(true);
  expect(await card.evaluate((el) => !!el.closest(".home-lower"))).toBe(true);
  // After the tiles and after Recent, and lower on screen than both.
  expect(await before(page.locator(".home-tiles.v2"), card)).toBe(true);
  expect(await before(page.locator(".home-recent"), card)).toBe(true);
  const recent = await page.locator(".home-recent").boundingBox();
  const tiles = await page.locator(".home-tiles.v2").boundingBox();
  const box = await card.boundingBox();
  expect(box!.y).toBeGreaterThan(tiles!.y + tiles!.height);
  expect(box!.y).toBeGreaterThanOrEqual(recent!.y + recent!.height);

  await card.getByRole("button", { name: "Play" }).click();
  await expect(page.getByTestId("bus-lobby")).toBeVisible();
  await expect(litTab(page)).toHaveAttribute("data-tab", "Bus");
});

test("setup with 7 computers and Best of 3 starts a table with 8 seats, with Bus lit", async ({ page }) => {
  test.setTimeout(30_000);
  await openBusTab(page);
  const setup = page.getByTestId("bus-setup");
  await expect(setup).toBeVisible();
  await setup.getByRole("button", { name: "7 computers" }).click();
  await setup.getByRole("button", { name: "Best of", exact: true }).click();
  await setup.getByRole("button", { name: "Best of 3", exact: true }).click();
  await setup.getByRole("button", { name: /Start Stop the Bus/ }).click();
  const table = page.locator(".bus-table");
  await expect(table).toBeVisible();
  await expect(table.locator(".bus-seat")).toHaveCount(7);
  await expect(table.locator('.bus-your-seat[data-seat="0"]')).toHaveCount(1);
  await expect(page.getByTestId("bus-match-strip")).toContainText("Best of 3 games");
  await expect(litTab(page)).toHaveAttribute("data-tab", "Bus");
  // The choice is remembered for next time.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("switchBusChoice") || "null"));
  expect(saved).toMatchObject({ computers: 7, matchType: "best", games: 3 });
});

test("the rules page has Bus lit, teaches 31, 21 and the play-off, and ends with Play Stop the Bus", async ({ page }) => {
  await page.goto("/?frame=1");
  await page.getByTestId("home-bus").getByRole("button", { name: "Rules" }).click();
  const rules = page.getByTestId("bus-rules");
  await expect(rules).toBeVisible();
  await expect(litTab(page)).toHaveAttribute("data-tab", "Bus");
  await expect(rules).toContainText("31");
  await expect(rules).toContainText("21");
  await expect(rules).toContainText("play-off");
  await rules.getByRole("button", { name: "Play Stop the Bus" }).click();
  await expect(page.getByTestId("bus-lobby")).toBeVisible();
  await expect(page.getByTestId("bus-setup")).toBeVisible();
});

test("a broken saved choice is ignored and the defaults are used", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("switchBusChoice", "{not json"));
  await openBusTab(page);
  const setup = page.getByTestId("bus-setup");
  await expect(setup.getByRole("button", { name: "3 computers" })).toHaveAttribute("aria-pressed", "true");
  await expect(setup.getByRole("button", { name: "Single game", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Rules at the table opens the Stop the Bus rules over the game, and the game is still there afterwards", async ({ page }) => {
  await page.goto("/?frame=1&bus=1&busSeed=2&busSeats=1");
  const table = page.locator(".bus-table");
  await expect(table).toBeVisible();
  const hand = await table.locator(".bus-hand button[data-card]").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-card")));
  await table.getByRole("button", { name: "Rules", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Play-offs/ })).toBeVisible();
  await page.getByRole("button", { name: "Back to the table" }).click();
  await expect(table).toBeVisible();
  expect(await table.locator(".bus-hand button[data-card]").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-card")))).toEqual(hand);
  await expect(litTab(page)).toHaveAttribute("data-tab", "Bus");
});
