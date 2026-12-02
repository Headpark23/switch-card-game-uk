import test, { after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { handleNight, cleanSnapshot, cleanResult } from "../../api/_night.js";

const memory = () => {
  const rows = new Map();
  let writes = 0;
  return {
    read: async (c) => rows.get(c) ?? null,
    write: async (c, r) => { writes += 1; rows.set(c, r); },
    get writes() { return writes; },
  };
};
const req = (method, path, body, headers = {}) => new Request("https://x.test/api/night" + path, { method, body: body ? JSON.stringify(body) : undefined, headers });
const snap = { title: "Friday", format: "domino", status: "Target 100", lines: [{ label: "Alex", value: "40 points", lead: true }, { label: "Blair", value: "22 points" }] };

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const shareNight = await vite.ssrLoadModule("/src/switch/sync/shareNight.ts");
after(() => vite.close());

const original = {
  fetch: globalThis.fetch,
  window: Object.getOwnPropertyDescriptor(globalThis, "window"),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"),
  dateNow: Date.now,
};
afterEach(() => {
  globalThis.fetch = original.fetch;
  Date.now = original.dateNow;
  if (original.window) Object.defineProperty(globalThis, "window", original.window); else delete globalThis.window;
  if (original.localStorage) Object.defineProperty(globalThis, "localStorage", original.localStorage); else delete globalThis.localStorage;
});

function browserStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, String(value)),
    removeItem: (key) => void values.delete(key),
  };
}

function installOutbox(item, now = 1_000_000) {
  const storage = browserStorage({ switchShareOutbox: JSON.stringify([item]) });
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(globalThis, "window", { value: { setTimeout: (resolve) => { resolve(); return 1; } }, configurable: true, writable: true });
  Date.now = () => now;
  return storage;
}

const pending = {
  keys: { code: "ABCDEF", token: "secret" },
  snapshot: snap,
  result: { id: "night-1" },
};

const outbox = (storage) => JSON.parse(storage.getItem("switchShareOutbox") || "[]");

test("a host creates a code, updates with the token, and friends read it", async () => {
  const store = memory();
  const made = await handleNight(req("POST", "", { snapshot: snap }), store, 1000);
  assert.equal(made.status, 201);
  const { code, token } = await made.json();
  assert.match(code, /^[A-Z2-9]{6}$/);
  const read = await (await handleNight(req("GET", `?code=${code.toLowerCase()}`), store, 2000)).json();
  assert.equal(read.snapshot.lines[0].label, "Alex");
  const next = { ...snap, lines: [{ label: "Alex", value: "70 points", lead: true }] };
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: next }, { "x-night-token": token }), store, 3000)).status, 200);
  assert.equal((await (await handleNight(req("GET", `?code=${code}`), store, 4000)).json()).snapshot.lines[0].value, "70 points");
});

test("only the host can update, and the stored token is hashed", async () => {
  const store = memory();
  const { code, token } = await (await handleNight(req("POST", "", { snapshot: snap }), store, 1)).json();
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap }, { "x-night-token": "wrong" }), store, 2)).status, 403);
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap }), store, 2)).status, 403);
  assert.ok(![...JSON.stringify([...(await store.read(code) ? [await store.read(code)] : [])])].join("").includes(token));
});

test("unchanged host updates keep the stored timestamp and do not write again", async () => {
  const store = memory();
  const { code, token } = await (await handleNight(req("POST", "", { snapshot: snap }), store, 1_000)).json();
  assert.equal(store.writes, 1);

  const unchanged = await handleNight(req("PUT", `?code=${code}`, { snapshot: { ...snap, title: " Friday " } }, { "x-night-token": token }), store, 2_000);
  assert.equal(unchanged.status, 200);
  assert.equal((await unchanged.json()).updatedAt, 1_000);
  assert.equal(store.writes, 1);

  const night = { id: "night-1", completedAt: "2026-11-13T21:00:00.000Z", title: "Friday", format: "head-to-head", players: [{ id: "a", name: "Alex" }], winnerIds: ["a"] };
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap, result: night }, { "x-night-token": token }), store, 3_000)).status, 200);
  assert.equal(store.writes, 2);
  const sameResult = await handleNight(req("PUT", `?code=${code}`, { snapshot: snap, result: night }, { "x-night-token": token }), store, 4_000);
  assert.equal((await sameResult.json()).updatedAt, 3_000);
  assert.equal(store.writes, 2);
});

test("bad codes, oversize bodies, empty scoreboards and expired nights are refused", async () => {
  const store = memory();
  assert.equal((await handleNight(req("GET", "?code=nope"), store)).status, 400);
  assert.equal((await handleNight(req("GET", "?code=ABCDEF"), store)).status, 404);
  assert.equal((await handleNight(req("POST", "", { snapshot: { title: "x", lines: [] } }), store)).status, 400);
  assert.equal((await handleNight(new Request("https://x.test/api/night", { method: "POST", body: "x".repeat(30000) }), store)).status, 413);
  const { code } = await (await handleNight(req("POST", "", { snapshot: snap }), store, 0)).json();
  assert.equal((await handleNight(req("GET", `?code=${code}`), store, 15 * 86_400_000)).status, 404);
});

test("snapshots are trimmed to plain names and scores", () => {
  const clean = cleanSnapshot({ title: "T".repeat(200), lines: Array.from({ length: 40 }, (_, i) => ({ label: "P" + i, value: "v".repeat(200), extra: "<script>" })) });
  assert.equal(clean.title.length, 60);
  assert.equal(clean.lines.length, 24);
  assert.equal(clean.lines[0].value.length, 60);
  assert.equal("extra" in clean.lines[0], false);
});

test("a saved night travels with the code so every phone that joined can add it to its history", async () => {
  const store = memory();
  const { code, token } = await (await handleNight(req("POST", "", { snapshot: { ...snap, players: ["Alex", "Blair"] } }), store, 1)).json();
  const night = { version: 1, id: "night-1", completedAt: "2026-11-13T21:00:00.000Z", title: "Friday", format: "head-to-head", formatLabel: "One v One", players: [{ id: "a", name: "Alex" }, { id: "b", name: "Blair" }], winnerIds: ["b", "stranger"], outcome: "Blair won", details: [{ heading: "Final games", lines: ["Blair — 3 games", "Alex — 1 game"] }], place: { name: "The Crown", country: "GB" }, secret: "dropped" };
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap, result: night }, { "x-night-token": token }), store, 2)).status, 200);
  // A later scoreboard update without a result keeps the saved night, and saving it twice does not double it.
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap }, { "x-night-token": token }), store, 3)).status, 200);
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap, result: night }, { "x-night-token": token }), store, 4)).status, 200);
  const read = await (await handleNight(req("GET", `?code=${code}`), store, 5)).json();
  assert.equal(read.results.length, 1);
  assert.deepEqual(read.results[0].winnerIds, ["b"]);
  assert.equal(read.results[0].place.name, "The Crown");
  assert.equal(read.results[0].secret, undefined);
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap, result: night }, { "x-night-token": "wrong" }), store, 6)).status, 403);
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: snap, result: { id: "x" } }, { "x-night-token": token }), store, 7)).status, 400);
  assert.equal(cleanResult({ ...night, format: "poker" }), null);
});

test("a friend says who they are, the host can read it back, and only names on the scoreboard are accepted", async () => {
  const store = memory();
  const { code, token } = await (await handleNight(req("POST", "", { snapshot: { ...snap, players: ["Alex", "Blair"] } }), store, 1)).json();
  assert.deepEqual((await (await handleNight(req("GET", `?code=${code}`), store, 2)).json()).joined, []);
  const said = await handleNight(req("PATCH", `?code=${code}`, { joined: "  blair " }), store, 3);
  assert.equal(said.status, 200);
  assert.equal((await said.json()).joined[0].name, "Blair");
  // Saying it twice does not list them twice, and a stranger's name is refused.
  await handleNight(req("PATCH", `?code=${code}`, { joined: "Blair" }), store, 4);
  assert.equal((await handleNight(req("PATCH", `?code=${code}`, { joined: "Mallory" }), store, 5)).status, 400);
  assert.equal((await handleNight(req("PATCH", `?code=${code}`, { joined: "" }), store, 5)).status, 400);
  assert.equal((await handleNight(req("PATCH", "?code=ZZZZZZ", { joined: "Blair" }), store, 5)).status, 404);
  // A scoreboard update from the host keeps who has joined.
  assert.equal((await handleNight(req("PUT", `?code=${code}`, { snapshot: { ...snap, players: ["Alex", "Blair"] } }, { "x-night-token": token }), store, 6)).status, 200);
  const read = await (await handleNight(req("GET", `?code=${code}`), store, 7)).json();
  assert.deepEqual(read.joined.map((entry) => entry.name), ["Blair"]);
});

test("a scoreboard says when the game is finished, and who is keeping score", () => {
  const clean = cleanSnapshot({ ...snap, host: "Rebecca", done: true });
  assert.equal(clean.host, "Rebecca");
  assert.equal(clean.done, true);
  assert.equal("done" in cleanSnapshot({ ...snap, done: "yes" }), false);
});

test("push and fetch errors carry the HTTP status", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "Blob is unavailable." }), { status: 503, headers: { "content-type": "application/json" } });
  await assert.rejects(shareNight.pushShare(pending.keys, snap), (error) => error instanceof Error && error.status === 503);
  await assert.rejects(shareNight.fetchShare(pending.keys.code), (error) => error instanceof Error && error.status === 503);
});

test("legacy outbox entries back off progressively and are dropped after five failures", async () => {
  const now = 1_000_000;
  globalThis.fetch = async () => { throw new Error("offline"); };
  const delays = [15_000, 30_000, 60_000, 120_000];
  for (let attempts = 0; attempts < delays.length; attempts += 1) {
    const item = attempts ? { ...pending, attempts } : pending;
    const storage = installOutbox(item, now);
    await shareNight.flushSharedResults();
    assert.equal(outbox(storage)[0].attempts, attempts + 1);
    assert.equal(outbox(storage)[0].nextRetryAt, now + delays[attempts]);
  }

  const storage = installOutbox({ ...pending, attempts: 4 }, now);
  await shareNight.flushSharedResults();
  assert.deepEqual(outbox(storage), []);
});

test("an outbox entry is skipped until its retry time", async () => {
  const now = 1_000_000;
  const item = { ...pending, attempts: 1, nextRetryAt: now + 1 };
  const storage = installOutbox(item, now);
  let requests = 0;
  globalThis.fetch = async () => { requests += 1; throw new Error("should not be called"); };
  await shareNight.flushSharedResults();
  assert.equal(requests, 0);
  assert.deepEqual(outbox(storage), [item]);
});

test("rate limits and server failures wait ten minutes before retrying", async () => {
  const now = 1_000_000;
  for (const status of [429, 503]) {
    const storage = installOutbox(pending, now);
    globalThis.fetch = async () => new Response(null, { status });
    await shareNight.flushSharedResults();
    assert.equal(outbox(storage)[0].attempts, 1);
    assert.equal(outbox(storage)[0].nextRetryAt, now + 10 * 60_000);
  }
});

test("a pushed result that is not seen on verification counts as a failed attempt", async () => {
  const now = 1_000_000;
  const storage = installOutbox(pending, now);
  let requests = 0;
  globalThis.fetch = async (_url, init) => {
    requests += 1;
    if (init?.method === "PUT") return new Response(null, { status: 200 });
    return new Response(JSON.stringify({ snapshot: snap, results: [], joined: [], updatedAt: now }), { status: 200, headers: { "content-type": "application/json" } });
  };
  await shareNight.flushSharedResults();
  assert.equal(requests, 2);
  assert.equal(outbox(storage)[0].attempts, 1);
  assert.equal(outbox(storage)[0].nextRetryAt, now + 15_000);
});
