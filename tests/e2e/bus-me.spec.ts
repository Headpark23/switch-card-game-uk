import { expect, test } from "@playwright/test";

const busGame = (id: string, me: string, over: Record<string, unknown> = {}) => ({
  id, playedAt: "2026-12-05T20:00:00.000Z", playerId: me, opponents: 2, level: "standard", won: false,
  called: false, caughtOut: false, held31: false, playoffs: 0, rivals: ["John", "Paul"], seconds: 120,
  showdowns: [{ names: ["Sam", "John", "Paul"], scores: [20, 25, 18] }], ...over,
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto("/");
  await page.evaluate(async () => {
    const clubStore = await import("/src/switch/store/clubStore.ts");
    const profiles = await import("/src/switch/store/profiles.ts");
    const day = (offset: number) => new Date(Date.now() - offset * 864e5).toISOString();
    clubStore.updateClub((current: Record<string, unknown>) => {
      const ensured = profiles.ensureProfiles(current, ["Sam", "Ali"]);
      const [sam, ali] = ensured.players;
      const nights = [0, 1].map((index) => ({
        version: 1, id: `n${index}`, completedAt: day(index * 9 + 2), title: `Night ${index}`, format: "darts", formatLabel: "Darts",
        players: [{ id: "p1", name: "Sam", profileId: sam.id }, { id: "p2", name: "Ali", profileId: ali.id }],
        winnerIds: ["p1"], outcome: "x", details: [], place: { name: "The Crown", country: "GB" },
      }));
      const games = Array.from({ length: 4 }, (_, index) => ({ id: `g${index}`, playedAt: day(index), playerId: sam.id, opponents: 1, level: "standard", won: index % 2 === 0, place: 1, moves: 20 }));
      return { ...ensured.extensions, switchMe: sam.id, switchNightHistory: nights, switchComputerGames: games };
    });
  });
});

const openMe = async (page: import("@playwright/test").Page) => {
  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Me", exact: true }).click();
};
const tileTexts = async (page: import("@playwright/test").Page) => { await expect(page.locator(".me-tiles button")).toHaveCount(8); return page.locator(".me-tiles button").allInnerTexts(); };

test("with no Stop the Bus games Me offers one quiet link that opens the setup", async ({ page }) => {
  await openMe(page);
  await expect(page.locator(".bus-stats-card")).toHaveCount(0);
  await page.getByRole("button", { name: "Try Stop the Bus" }).click();
  await expect(page.getByTestId("bus-setup")).toBeVisible();
});

test("three Stop the Bus games show on the card and leave the eight Me tiles alone", async ({ page }) => {
  await openMe(page);
  const before = await tileTexts(page);
  expect(before).toHaveLength(8);

  await page.evaluate(async (games) => {
    const clubStore = await import("/src/switch/store/clubStore.ts");
    const me = clubStore.readClub().switchMe as string;
    clubStore.updateClub((current: Record<string, unknown>) => ({
      ...current,
      switchBusGames: games.map((game) => ({ ...game, playerId: me })),
    }));
  }, [
    busGame("b1", "x", { won: true, called: true, callScore: 25, playedAt: "2026-12-05T20:00:00.000Z" }),
    busGame("b2", "x", { won: true, held31: true, playoffs: 1, playedAt: "2026-12-04T20:00:00.000Z" }),
    busGame("b3", "x", { called: true, callScore: 22, caughtOut: true, playedAt: "2026-12-03T20:00:00.000Z", showdowns: [{ names: ["Sam", "John", "Paul"], scores: [22, 27, 18], callerName: "Sam" }] }),
  ]);
  await openMe(page);

  const card = page.locator(".bus-stats-card");
  await expect(card).toBeVisible();
  await expect(card.locator('[data-bus="played"] b')).toHaveText("3");
  await expect(card.locator('[data-bus="won"] b')).toHaveText("2");
  await expect(card.locator('[data-bus="calls"] b')).toHaveText("2");
  await expect(card.locator('[data-bus="callRate"] b')).toHaveText("50%");
  await expect(card.locator('[data-bus="averageStop"] b')).toHaveText("23.5");
  await expect(card.locator('[data-bus="perfect"] b')).toHaveText("1");
  await expect(card.locator('[data-bus="caught"] b')).toHaveText("1");
  await expect(card.locator('[data-bus="playoffs"] b')).toHaveText("1 of 1");

  // None of the Switch numbers moved.
  expect(await tileTexts(page)).toEqual(before);
  await expect(page.locator(".me-tiles")).toHaveCount(1);
});

test("History lists Stop the Bus only under its own filter, and each row opens its full record", async ({ page }) => {
  await page.evaluate(async (games) => {
    const clubStore = await import("/src/switch/store/clubStore.ts");
    const me = clubStore.readClub().switchMe as string;
    clubStore.updateClub((current: Record<string, unknown>) => ({ ...current, switchBusGames: games.map((game) => ({ ...game, playerId: me })) }));
  }, [
    busGame("b1", "x", { won: true, playedAt: "2026-12-05T20:00:00.000Z" }),
    busGame("b2", "x", { won: true, playedAt: "2026-12-04T20:00:00.000Z" }),
    busGame("b3", "x", { called: true, callScore: 22, caughtOut: true, playedAt: "2026-12-03T20:00:00.000Z", showdowns: [{ names: ["Sam", "John", "Paul"], scores: [22, 27, 18], callerName: "Sam" }] }),
  ]);
  await openMe(page);
  await page.getByRole("button", { name: "All Stop the Bus games" }).click();

  const list = page.locator(".hx-list");
  await expect(page.locator('.hx-tabs [data-cat="bus"]')).toHaveClass(/active/);
  await expect(list.locator("li")).toHaveCount(3);
  await expect(list.locator('li:not([data-kind="bus"])')).toHaveCount(0);

  // Newest first, whatever order they were stored in.
  await list.locator("li").nth(2).locator(".hx-row").click();
  await list.locator("li").nth(2).getByRole("button", { name: "Full record" }).click();
  const sheet = page.locator(".bus-record");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("3 December 2026");
  await expect(sheet).toContainText("Sam, John, Paul");
  await expect(sheet).toContainText("Sam called");
  await expect(sheet).toContainText("22");
  await expect(sheet).toContainText("27");
  await expect(sheet).toContainText("Medium");

  await page.keyboard.press("Escape");
  await page.locator('.hx-tabs [data-cat="all"]').click();
  await expect(page.locator('.hx-list li[data-kind="bus"]')).toHaveCount(0);
  await expect(page.locator('.hx-tabs [data-cat="all"] small')).toHaveText("6");
  await expect(page.locator('.hx-tabs [data-cat="bus"] small')).toHaveText("3");
});
