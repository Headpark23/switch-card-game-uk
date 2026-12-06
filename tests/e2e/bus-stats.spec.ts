import { expect, test } from "@playwright/test";

const game = (id: string, over: Record<string, unknown> = {}) => ({
  id, playedAt: "2026-12-06T10:00:00.000Z", playerId: "you", opponents: 2, level: "standard", won: false,
  called: false, caughtOut: false, held31: false, playoffs: 0, rivals: ["John", "Paul"], seconds: 120,
  showdowns: [{ names: ["You", "John", "Paul"], scores: [20, 25, 18] }], ...over,
});

test.describe("Stop the Bus game log and stats", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("the guard drops malformed entries", async ({ page }) => {
    const kept = await page.evaluate(async (good) => {
      const store = await import("/src/stopbus/store.ts");
      const entries = [
        good, null, "x", { ...good, id: "" }, { ...good, level: "mighty" }, { ...good, opponents: 9 },
        { ...good, playedAt: "not a date" }, { ...good, showdowns: undefined }, { ...good, showdowns: [{ names: ["a"], scores: ["b"] }] },
        { ...good, rivals: [1] }, { ...good, won: "yes" },
      ];
      return { guard: entries.map((entry) => store.isBusGame(entry)), read: store.getBusGames({ switchBusGames: entries }).length };
    }, game("g1"));
    expect(kept.guard).toEqual([true, ...Array(10).fill(false)]);
    expect(kept.read).toBe(1);
  });

  test("addBusGame keeps 2,000, newest first, and replaces a game with the same id", async ({ page }) => {
    const result = await page.evaluate(async (base) => {
      const store = await import("/src/stopbus/store.ts");
      let ext: Record<string, unknown> = {};
      for (let i = 0; i < 2005; i++) ext = store.addBusGame(ext, { ...base, id: `g${i}` } as never);
      const full = store.getBusGames(ext);
      const replaced = store.getBusGames(store.addBusGame(ext, { ...base, id: "g2000", won: true } as never));
      return { count: full.length, first: full[0].id, last: full[1999].id, replacedCount: replaced.length, replacedFirst: replaced[0].id, replacedWon: replaced[0].won };
    }, game("x"));
    expect(result).toEqual({ count: 2000, first: "g2004", last: "g5", replacedCount: 2000, replacedFirst: "g2000", replacedWon: true });
  });

  test("summariseBusGames gives exact numbers for five games", async ({ page }) => {
    const summary = await page.evaluate(async (list) => {
      const stats = await import("/src/stopbus/stats.ts");
      return stats.summariseBusGames(list as never);
    }, [
      game("a", { won: true, called: true, callScore: 25 }),
      game("b", { called: true, callScore: 22, caughtOut: true, playoffs: 2 }),
      game("c", { won: true, held31: true, playoffs: 1 }),
      game("d", { called: true, callScore: 28, held31: true }),
      game("e"),
    ]);
    // d called, was not caught out, but lost the game (tied, then lost the play-off): it is not a won call.
    expect(summary).toEqual({
      played: 5, won: 2, calls: 3, callsWon: 1, callWinRate: 1 / 3, averageStop: 25, perfect31s: 2, caughtOut: 1, playoffs: 2, playoffsWon: 1,
    });
  });

  test("an empty list summarises to zeros", async ({ page }) => {
    const summary = await page.evaluate(async () => (await import("/src/stopbus/stats.ts")).summariseBusGames([]));
    expect(summary).toEqual({ played: 0, won: 0, calls: 0, callsWon: 0, callWinRate: 0, averageStop: 0, perfect31s: 0, caughtOut: 0, playoffs: 0, playoffsWon: 0 });
  });

  test("claimMe moves Stop the Bus games from You to the claimed player", async ({ page }) => {
    const result = await page.evaluate(async (base) => {
      const store = await import("/src/stopbus/store.ts");
      const identity = await import("/src/switch/store/identity.ts");
      const profile = (id: string, name: string) => ({ version: 1, id, name, colour: "forest", createdAt: "2026-11-01T10:00:00.000Z", archived: false });
      let ext: Record<string, unknown> = { switchProfiles: [profile("you", "You"), profile("sam", "Sam")], switchMe: "you" };
      ext = store.addBusGame(ext, { ...base, id: "b1", playerId: "you" } as never);
      ext = store.addBusGame(ext, { ...base, id: "b2", playerId: "other" } as never);
      const claimed = identity.claimMe(ext, "sam");
      return store.getBusGames(claimed).map((entry) => [entry.id, entry.playerId]);
    }, game("x"));
    expect(result).toEqual([["b2", "other"], ["b1", "sam"]]);
  });

  test("Stop the Bus games never change the Switch computer stats", async ({ page }) => {
    const result = await page.evaluate(async (base) => {
      const store = await import("/src/stopbus/store.ts");
      const log = await import("/src/switch/store/computerLog.ts");
      const before: Record<string, unknown> = { switchComputerGames: [{ id: "c1", playedAt: "2026-12-01T10:00:00.000Z", playerId: "you", opponents: 1, level: "standard", won: true, place: 1, moves: 20 }] };
      const after = store.addBusGame(before, base as never);
      return {
        gamesSame: JSON.stringify(log.getComputerGames(before)) === JSON.stringify(log.getComputerGames(after)),
        summarySame: JSON.stringify(log.summariseComputerGames(log.getComputerGames(before))) === JSON.stringify(log.summariseComputerGames(log.getComputerGames(after))),
        count: log.getComputerGames(after).length,
      };
    }, game("x"));
    expect(result).toEqual({ gamesSame: true, summarySame: true, count: 1 });
  });

  test("two devices' Stop the Bus games merge by id", async ({ page }) => {
    const ids = await page.evaluate(async (base) => {
      const sync = await import("/src/switch/sync/sync.ts");
      const doc = (games: unknown[]) => ({ schemaVersion: 1 as const, extensions: { switchBusGames: games } });
      const merged = sync.mergeDocuments(doc([{ ...base, id: "p1" }, { ...base, id: "shared" }]) as never, doc([{ ...base, id: "q1" }, { ...base, id: "shared" }]) as never);
      return (merged.extensions.switchBusGames as { id: string }[]).map((entry) => entry.id).sort();
    }, game("x"));
    expect(ids).toEqual(["p1", "q1", "shared"]);
  });
});
