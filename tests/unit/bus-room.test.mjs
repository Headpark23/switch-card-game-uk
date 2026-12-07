import test from "node:test";
import assert from "node:assert/strict";
import { handleRoom, memoryStore, TIMING } from "../../api/_room.js";

function makeReq(method, query = "", { token, body } = {}) {
  const url = `https://switch.test/api/room${query ? `?${query}` : ""}`;
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", ...(token ? { "x-seat-token": token } : {}) },
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
  });
}

function seededRandom(seed) {
  let state = Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("Stop the Bus online: validates capacity 2..8 and match settings", async () => {
  const store = memoryStore();
  const tooMany = await handleRoom(makeReq("POST", "", { body: { name: "Alice", seats: 9, level: "standard", mode: "bus", games: 1 } }), store, 1000);
  assert.equal(tooMany.status, 400);

  const badMatch = await handleRoom(makeReq("POST", "", { body: { name: "Alice", seats: 4, level: "standard", mode: "bus", matchType: "best", games: 4 } }), store, 1000);
  assert.equal(badMatch.status, 400);

  const ok = await handleRoom(makeReq("POST", "", { body: { name: "Alice", seats: 8, level: "sharp", mode: "bus", matchType: "first", games: 3 } }), store, 1000);
  assert.equal(ok.status, 201);
  const data = await ok.json();
  assert.equal(data.view.mode, "bus");
  assert.equal(data.view.capacity, 8);
});

test("Stop the Bus online: masks other hands and deck, never leaks deck draws, and finishes a match game", async () => {
  const store = memoryStore();
  const rand = seededRandom(42);
  let now = 10_000;

  const created = await (await handleRoom(makeReq("POST", "", { body: { name: "Alice", seats: 4, level: "standard", mode: "bus", matchType: "first", games: 2 } }), store, now, rand)).json();
  const code = created.code;
  const aliceToken = created.token;

  const joined = await (await handleRoom(makeReq("POST", `code=${code}&op=join`, { body: { name: "Bob" } }), store, now, rand)).json();
  const bobToken = joined.token;

  const startedRes = await handleRoom(makeReq("POST", `code=${code}&op=start`, { token: aliceToken }), store, now, rand);
  assert.equal(startedRes.status, 200);
  const aliceView = await startedRes.json();

  assert.equal(aliceView.mode, "bus");
  assert.equal(aliceView.seats.length, 4);
  assert.ok(aliceView.busGame);
  // Masking: seat 0 (Alice) has real cards; every other seat and the deck are strictly "back".
  assert.ok(aliceView.busGame.hands[0].every((card) => card !== "back"));
  for (let s = 1; s < 4; s += 1) {
    assert.ok(aliceView.busGame.hands[s].every((card) => card === "back"));
  }
  assert.ok(aliceView.busGame.deck.every((card) => card === "back"));

  // Bob gets his own masked view rotated to seat 0.
  const bobView = await (await handleRoom(makeReq("GET", `code=${code}`, { token: bobToken }), store, now, rand)).json();
  assert.ok(bobView.busGame.hands[0].every((card) => card !== "back"));
  assert.notDeepEqual(bobView.busGame.hands[0], aliceView.busGame.hands[0]);
  for (let s = 1; s < 4; s += 1) {
    assert.ok(bobView.busGame.hands[s].every((card) => card === "back"));
  }

  // Play the game to completion using human moves for Alice/Bob and server ticks for computers.
  let view = aliceView;
  let guard = 0;
  while (view.busGame.phase !== "over" && guard < 200) {
    guard += 1;
    const aV = await (await handleRoom(makeReq("GET", `code=${code}`, { token: aliceToken }), store, now, rand)).json();
    if (aV.busGame.phase === "over") { view = aV; break; }
    const bV = await (await handleRoom(makeReq("GET", `code=${code}`, { token: bobToken }), store, now, rand)).json();
    if (bV.busGame.phase === "over") { view = bV; break; }

    if (aV.busGame.turn === 0) {
      const action = aV.busGame.phase === "starter"
        ? { type: "starter", card: aV.busGame.hands[0][0] }
        : aV.busGame.phase === "draw"
          ? { type: "draw", from: "deck" }
          : { type: "throw", card: aV.busGame.hands[0][0] };
      const res = await handleRoom(makeReq("POST", `code=${code}&op=move`, { token: aliceToken, body: { action, expect: aV.seq } }), store, now, rand);
      assert.equal(res.status, 200);
      view = await res.json();
      // Deck draw must never expose a card in public busMoves.
      if (action.type === "draw") {
        const lastMove = view.busMoves.at(-1);
        assert.equal(lastMove.card, undefined);
      }
      now += 500;
    } else if (bV.busGame.turn === 0) {
      const action = bV.busGame.phase === "starter"
        ? { type: "starter", card: bV.busGame.hands[0][0] }
        : bV.busGame.phase === "draw"
          ? { type: "draw", from: "deck" }
          : { type: "throw", card: bV.busGame.hands[0][0] };
      const res = await handleRoom(makeReq("POST", `code=${code}&op=move`, { token: bobToken, body: { action, expect: bV.seq } }), store, now, rand);
      assert.equal(res.status, 200);
      view = await res.json();
      now += 500;
    } else {
      // Advance clock so computers play their turns.
      now += TIMING.computerMs + 500;
      view = await (await handleRoom(makeReq("GET", `code=${code}`, { token: aliceToken }), store, now, rand)).json();
    }
  }

  assert.equal(view.busGame.phase, "over");
  assert.ok(view.busGame.winner !== null);
  assert.equal(view.busHistory.length, 1);
  assert.equal(view.busMatch.played, 1);

  // Host deals the next game in the match.
  const nextRes = await handleRoom(makeReq("POST", `code=${code}&op=again`, { token: aliceToken }), store, now + 1000, rand);
  assert.equal(nextRes.status, 200);
  const nextView = await nextRes.json();
  assert.equal(nextView.gameNo, 2);
  assert.equal(nextView.busGame.phase, "starter");
});

test("Stop the Bus online: absent human gets auto-played after graceMs + autoMs", async () => {
  const store = memoryStore();
  const rand = seededRandom(7);
  let now = 50_000;

  const created = await (await handleRoom(makeReq("POST", "", { body: { name: "Alice", seats: 2, level: "standard", mode: "bus", games: 1 } }), store, now, rand)).json();
  const code = created.code;
  const aliceToken = created.token;
  await handleRoom(makeReq("POST", `code=${code}&op=join`, { body: { name: "Bob" } }), store, now, rand);

  const started = await (await handleRoom(makeReq("POST", `code=${code}&op=start`, { token: aliceToken }), store, now, rand)).json();
  assert.equal(started.busGame.phase, "starter");
  const seqBefore = started.seq;

  // Keep Alice polling so the room stays active, while advancing past the turn deadline.
  now += 15_000;
  await handleRoom(makeReq("GET", `code=${code}`, { token: aliceToken }), store, now, rand);
  now += 15_000;
  await handleRoom(makeReq("GET", `code=${code}`, { token: aliceToken }), store, now, rand);
  now += TIMING.graceMs + TIMING.autoMs - 30_000 + 500;
  const after = await (await handleRoom(makeReq("GET", `code=${code}`, { token: aliceToken }), store, now, rand)).json();

  assert.ok(after.seq > seqBefore, "server should have auto-played the absent player's turn");
  assert.equal(after.busMoves[0].auto, true);
});
