import { expect, test, type Page } from "@playwright/test";

/*
 * The Stop the Bus table (Task 6). Deals are seeded with the test-only `busSeed` param, and `bus=1` opens the table
 * straight away with a default setup (`busSeats` computers, Medium, single game). Automated browsers play the
 * computers at test speed (paceIsHuman), so a whole game takes seconds.
 */

const table = (page: Page) => page.locator(".bus-table");
const hand = (page: Page) => page.locator(".bus-hand button[data-card]");
const attr = async (page: Page, name: string) => (await table(page).getAttribute(name)) ?? "";

async function openTable(page: Page, query: string) {
  await page.goto(`/?${query}`);
  await expect(table(page)).toBeVisible();
}

/** Waits until it is your move (or the showdown sheet is up). Returns the phase. */
async function yourMove(page: Page): Promise<string> {
  await expect.poll(async () => {
    if (await page.getByTestId("bus-showdown").isVisible()) return "showdown";
    return (await attr(page, "data-turn")) === "0" && (await attr(page, "data-busy")) === "no" ? await attr(page, "data-phase") : "";
  }, { timeout: 15_000 }).toMatch(/starter|draw|throw|showdown/);
  return (await page.getByTestId("bus-showdown").isVisible()) ? "showdown" : attr(page, "data-phase");
}

async function handCards(page: Page): Promise<string[]> {
  return hand(page).evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-card") ?? ""));
}

async function score(page: Page, cards: string[]): Promise<number> {
  return page.evaluate(async (list) => (await import("/src/stopbus/score.ts")).handScore(list), cards);
}

async function savedBusGames(page: Page): Promise<unknown[]> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("switchScoreKeeper") || "{}").extensions?.switchBusGames ?? []);
}

const LAYOUTS = [
  { name: "iPhone", query: "frame=1", device: null, viewport: null },
  { name: "Pixel 10", query: "frame=1", device: "Pixel 10", viewport: null },
  { name: "1280px laptop", query: "web=1", device: null, viewport: { width: 1280, height: 800 } },
] as const;

for (const layout of LAYOUTS) {
  test(`${layout.name}: as dealer you start with 4 cards, put one down, and may throw back the face-up card you took`, async ({ page }) => {
    test.setTimeout(45_000);
    if (layout.viewport) await page.setViewportSize(layout.viewport);
    // Seed 2 with one computer: you deal.
    await openTable(page, `${layout.query}&bus=1&busSeed=2&busSeats=1`);
    if (layout.device) {
      await page.getByRole("button", { name: /Preview device/ }).click();
      await page.getByText(layout.device).click();
    }
    expect(await attr(page, "data-dealer")).toBe("0");
    await expect(hand(page)).toHaveCount(4);
    const putDown = page.getByRole("button", { name: "Put down to start" });
    await expect(putDown).toBeInViewport();

    const [starter] = await handCards(page);
    await hand(page).first().click();
    await putDown.click();
    await expect(hand(page)).toHaveCount(3);
    await expect(page.getByTestId("bus-faceup")).toHaveAttribute("data-top", starter);

    // The computer draws and throws; then you take the face-up card and throw that same card straight back.
    expect(await yourMove(page)).toBe("draw");
    const top = (await page.getByTestId("bus-faceup").getAttribute("data-top")) ?? "";
    expect(top).not.toBe("");
    await page.getByTestId("bus-faceup").click();
    await expect(hand(page)).toHaveCount(4);
    expect(await handCards(page)).toContain(top);
    await page.locator(`.bus-hand button[data-card="${top}"]`).click();
    const throwButton = page.getByRole("button", { name: "Throw", exact: true });
    await expect(throwButton).toBeInViewport();
    await throwButton.click();
    await expect(hand(page)).toHaveCount(3);
    await expect(page.getByTestId("bus-faceup")).toHaveAttribute("data-top", top);
    expect(await handCards(page)).not.toContain(top);
  });
}

test("Throw and stop the bus is absent on your first turn, and absent whenever the throw would leave under 21", async ({ page }) => {
  test.setTimeout(45_000);
  // Seed 23 with three computers: George (seat 3) deals, so you play before seats 1 and 2 have had a turn.
  await openTable(page, "frame=1&bus=1&busSeed=23&busSeats=3");
  expect(await attr(page, "data-dealer")).toBe("3");
  expect(await yourMove(page)).toBe("draw");
  await page.getByTestId("bus-deck").click();
  await expect(hand(page)).toHaveCount(4);
  for (const card of await handCards(page)) {
    await page.locator(`.bus-hand button[data-card="${card}"]`).click();
    await expect(page.getByRole("button", { name: "Throw", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Throw and stop the bus" })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Throw", exact: true }).click();

  // Second turn: everyone has had a turn, so a call is open, but only on a throw that leaves 21 or more.
  expect(await yourMove(page)).toBe("draw");
  expect(await attr(page, "data-caller")).toBe("");
  await page.getByTestId("bus-deck").click();
  await expect(hand(page)).toHaveCount(4);
  const cards = await handCards(page);
  let under = 0;
  for (const card of cards) {
    const left = await score(page, cards.filter((other) => other !== card));
    if (left < 21) under += 1;
    await page.locator(`.bus-hand button[data-card="${card}"]`).click();
    await expect(page.getByRole("button", { name: "Throw", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Throw and stop the bus" })).toHaveCount(left >= 21 ? 1 : 0);
  }
  // The seed gives both kinds of card, so the button is seen both ways.
  expect(under).toBeGreaterThan(0);
  expect(under).toBeLessThan(cards.length);
});

/** Plays your turns greedily and calls as soon as a call is offered. Returns once you have called. */
async function playUntilYouCall(page: Page) {
  for (let turn = 0; turn < 40; turn += 1) {
    const phase = await yourMove(page);
    if (phase === "showdown") throw new Error("The hand ended before you could call: pick another seed");
    if (phase === "starter") {
      await hand(page).first().click();
      await page.getByRole("button", { name: "Put down to start" }).click();
      continue;
    }
    if (phase === "draw") {
      const mine = await handCards(page);
      const top = (await page.getByTestId("bus-faceup").getAttribute("data-top")) ?? "";
      const best = async (cards: string[]) => Math.max(...await Promise.all(cards.map((card) => score(page, cards.filter((other) => other !== card)))));
      const takeTop = top !== "" && (await best([...mine, top])) > (await score(page, mine));
      await page.getByTestId(takeTop ? "bus-faceup" : "bus-deck").click();
      await expect(hand(page)).toHaveCount(4);
    }
    const cards = await handCards(page);
    const left = await Promise.all(cards.map((card) => score(page, cards.filter((other) => other !== card))));
    const throwCard = cards[left.indexOf(Math.max(...left))];
    await page.locator(`.bus-hand button[data-card="${throwCard}"]`).click();
    const call = page.getByRole("button", { name: "Throw and stop the bus" });
    if (await call.count()) {
      await call.click();
      return;
    }
    await page.getByRole("button", { name: "Throw", exact: true }).click();
  }
  throw new Error("You never got to call");
}

test("after you call, each computer takes exactly one more turn, then the showdown lists every hand; a finished game is saved once", async ({ page }) => {
  test.setTimeout(90_000);
  await openTable(page, "frame=1&bus=1&busSeed=3&busSeats=3");
  await playUntilYouCall(page);
  await expect(page.getByTestId("bus-stopped")).toContainText("Bus stopped by You");
  const throwsAtCall = (await attr(page, "data-throws")).split(" ").filter(Boolean).length;

  const sheet = page.getByTestId("bus-showdown");
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  const after = (await attr(page, "data-throws")).split(" ").filter(Boolean).slice(throwsAtCall);
  expect(after).toEqual(["1", "2", "3"]);
  const rows = sheet.locator("[data-showdown-seat]");
  await expect(rows).toHaveCount(4);
  for (let index = 0; index < 4; index += 1) {
    await expect(rows.nth(index).locator(".bus-row-score")).toHaveText(/^(Spades|Hearts|Diamonds|Clubs) \d+$/);
    await expect(rows.nth(index).locator(".playing-card")).toHaveCount(3);
  }

  // Settle any play-off, then the game is over and saved exactly once.
  for (let guard = 0; guard < 6; guard += 1) {
    const playoff = page.getByRole("button", { name: "Deal the play-off" });
    if (!(await playoff.count())) break;
    await playoff.click();
    for (let hands = 0; hands < 40; hands += 1) {
      const phase = await yourMove(page);
      if (phase === "showdown") break;
      if (phase === "starter") { await hand(page).first().click(); await page.getByRole("button", { name: "Put down to start" }).click(); continue; }
      if (phase === "draw") { await page.getByTestId("bus-deck").click(); await expect(hand(page)).toHaveCount(4); }
      await hand(page).first().click();
      await page.getByRole("button", { name: "Throw", exact: true }).click();
    }
  }
  await expect(page.getByRole("button", { name: "Play again" })).toBeVisible();
  const saved = await savedBusGames(page) as { opponents: number; called: boolean; callScore?: number; showdowns: { names: string[]; scores: number[]; callerName?: string }[]; rivals: string[] }[];
  expect(saved).toHaveLength(1);
  expect(saved[0].opponents).toBe(3);
  expect(saved[0].called).toBe(true);
  expect(saved[0].callScore).toBeGreaterThanOrEqual(21);
  expect(saved[0].rivals).toEqual(["John", "Paul", "George"]);
  expect(saved[0].showdowns[0].names).toEqual(["You", "John", "Paul", "George"]);
  expect(saved[0].showdowns[0].callerName).toBe("You");
});

test("leaving mid-game with Back saves nothing", async ({ page }) => {
  await openTable(page, "frame=1&bus=1&busSeed=12&busSeats=3");
  expect(await yourMove(page)).toBe("draw");
  await page.getByTestId("bus-deck").click();
  await hand(page).first().click();
  await page.getByRole("button", { name: "Throw", exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(table(page)).toHaveCount(0);
  expect(await savedBusGames(page)).toEqual([]);
});

test("an 8-player table fits a 375 x 812 phone: 7 seats, both piles and 4 cards, nothing wider than the screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openTable(page, "web=1&bus=1&busSeed=5&busSeats=7");
  const phase = await yourMove(page);
  if (phase === "draw") await page.getByTestId("bus-deck").click();
  await expect(hand(page)).toHaveCount(4);
  await expect(page.locator(".bus-seat")).toHaveCount(7);
  await expect(page.getByTestId("bus-deck")).toBeInViewport();
  await expect(page.getByTestId("bus-faceup")).toBeInViewport();
  for (const card of await hand(page).all()) await expect(card).toBeInViewport();
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll<HTMLElement>(".bus-table, .bus-table *")]
      .filter((element) => element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).overflowX !== "visible")
      .map((element) => element.className);
    const outside = [...document.querySelectorAll<HTMLElement>(".bus-table *")]
      .filter((element) => { const box = element.getBoundingClientRect(); return box.width > 0 && (box.left < -1 || box.right > width + 1); })
      .map((element) => element.className);
    return { page: document.documentElement.scrollWidth <= width, wide, outside };
  });
  expect(overflow).toEqual({ page: true, wide: [], outside: [] });
});

test("in a match the sheet shows the score and Next game, and the next game is dealt one seat to the left", async ({ page }) => {
  test.setTimeout(90_000);
  await openTable(page, "frame=1&bus=1&busSeed=4&busSeats=2&busFirstTo=2");
  await expect(page.getByTestId("bus-match-strip")).toContainText("Game 1 · First to 2 wins");
  const firstDealer = Number(await attr(page, "data-dealer"));
  for (let turn = 0; turn < 80; turn += 1) {
    const phase = await yourMove(page);
    if (phase === "showdown") {
      const playoff = page.getByRole("button", { name: "Deal the play-off" });
      if (await playoff.count()) { await playoff.click(); continue; }
      break;
    }
    if (phase === "starter") { await hand(page).first().click(); await page.getByRole("button", { name: "Put down to start" }).click(); continue; }
    if (phase === "draw") { await page.getByTestId("bus-deck").click(); await expect(hand(page)).toHaveCount(4); }
    await hand(page).first().click();
    await page.getByRole("button", { name: "Throw", exact: true }).click();
  }
  await expect(page.getByTestId("bus-match-score")).toContainText(/Match score: You \d · John \d · Paul \d/);
  await page.getByRole("button", { name: "Next game" }).click();
  await expect(page.getByTestId("bus-match-strip")).toContainText("Game 2");
  expect(Number(await attr(page, "data-dealer"))).toBe((firstDealer + 1) % 3);
  expect(await savedBusGames(page)).toHaveLength(1);
  const [game] = await savedBusGames(page) as { match?: { type: string; games: number }; matchId?: string }[];
  expect(game.match).toEqual({ type: "first", games: 2 });
  expect(game.matchId).toMatch(/^busmatch-/);
});

test.describe("at normal speed", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("switchRealPace", "1"));
  });

  test("a computer dealer's starter is a whole turn: at least 2 seconds", async ({ page }) => {
    // Seed 1 with one computer: John deals.
    await openTable(page, "frame=1&bus=1&busSeed=1&busSeats=1");
    const started = Date.now();
    expect(await attr(page, "data-dealer")).toBe("1");
    expect(await attr(page, "data-phase")).toBe("starter");
    await expect.poll(() => attr(page, "data-phase"), { timeout: 8_000 }).toBe("draw");
    expect(Date.now() - started).toBeGreaterThanOrEqual(2_000);
  });

  test("the turn stays with you until your card lands, and a drawn card joins the hand when it arrives", async ({ page }) => {
    test.setTimeout(45_000);
    // Seed 2 with one computer: you deal.
    await openTable(page, "frame=1&bus=1&busSeed=2&busSeats=1");
    await hand(page).first().click();
    await page.getByRole("button", { name: "Put down to start" }).click();
    // The starter is in the air: you still hold the turn, and John is not lit yet.
    expect(await attr(page, "data-active")).toBe("0");
    expect(await page.locator('.bus-seat[data-seat="1"].turn').count()).toBe(0);
    await expect.poll(() => attr(page, "data-active")).toBe("1");
    await expect(page.locator('.bus-seat[data-seat="1"]')).toHaveClass(/turn/);

    expect(await yourMove(page)).toBe("draw");
    await page.getByTestId("bus-deck").click();
    // The drawn card is still on its way: three cards, until it arrives.
    expect(await hand(page).count()).toBe(3);
    await expect(hand(page)).toHaveCount(4);
  });
});
