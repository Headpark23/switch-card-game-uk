// Plays full Stop the Bus games for 2-8 players straight from the WRITTEN rules (docs/RULES-RULINGS.md, items 39-50),
// independent of src/stopbus/rules.ts. tests/e2e/bus-rules-sim.spec.ts proves the engine agrees with it.
// Usage: node scripts/bus-sim.mjs [players] [games] [seed]
import { fileURLToPath } from "node:url";

const SUITS = ["S", "H", "D", "C"];
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const MIN_CALL = 21; // ruling 45
const rankOf = (c) => c.slice(0, -1);
const suitOf = (c) => c.slice(-1);

// Ruling 42: ace 11; king, queen, jack and ten 10; the rest face value.
function valueOf(c) {
  const r = rankOf(c);
  if (r === "A") return 11;
  if (["K", "Q", "J", "10"].includes(r)) return 10;
  return Number(r);
}

// Ruling 43: only one suit counts; the hand scores its best suit.
function scoreOf(hand) {
  const totals = { S: 0, H: 0, D: 0, C: 0 };
  for (const c of hand) totals[suitOf(c)] += valueOf(c);
  return Math.max(...Object.values(totals));
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Next seat to the left of `seat` that is still in this hand.
function leftOf(seat, seats, inHand) {
  for (let step = 1; step <= seats; step += 1) {
    const s = (seat + step) % seats;
    if (inHand.includes(s)) return s;
  }
  return seat;
}

// Rulings 39-41: one deck, 3 cards each, the dealer 4.
function deal(seats, dealer, inHand, playoff, showdowns, random) {
  const deck = shuffle(SUITS.flatMap((s) => RANKS.map((r) => r + s)), random);
  const hands = Array.from({ length: seats }, () => []);
  for (const seat of inHand) {
    const n = seat === dealer ? 4 : 3;
    for (let i = 0; i < n; i += 1) hands[seat].push(deck.pop());
  }
  return {
    seats, hands, deck, faceUp: [], dealer, turn: dealer, phase: "starter", inHand: [...inHand],
    hadTurn: Array.from({ length: seats }, () => false), caller: null, finalTurns: [], playoff, showdowns, winner: null,
  };
}

export function newHand(seats, dealer, random) {
  return deal(seats, dealer, Array.from({ length: seats }, (_, i) => i), 0, [], random);
}

function everyoneHadATurn(s) {
  return s.inHand.every((seat) => s.hadTurn[seat]);
}

export function legalMoves(s) {
  if (s.phase === "over") return [];
  const hand = s.hands[s.turn];
  if (s.phase === "starter") return hand.map((card) => ({ type: "starter", card }));
  if (s.phase === "draw") {
    const moves = [];
    // Ruling 49: with the deck empty the face-up pile is turned over, leaving its top card, so a deck draw needs a card there.
    if (s.deck.length > 0 || s.faceUp.length > 1) moves.push({ type: "draw", from: "deck" });
    if (s.faceUp.length > 0) moves.push({ type: "draw", from: "faceUp" });
    return moves;
  }
  const moves = [];
  for (const card of hand) {
    moves.push({ type: "throw", card, call: false });
    const after = hand.filter((c) => c !== card);
    const mayCall = s.caller === null && everyoneHadATurn(s); // this player's own turn has begun (they have drawn)
    if (mayCall && scoreOf(after) >= MIN_CALL) moves.push({ type: "throw", card, call: true });
  }
  return moves;
}

export function apply(s, m, random) {
  const hands = s.hands.map((h) => [...h]);
  let deck = [...s.deck];
  let faceUp = [...s.faceUp];
  const seat = s.turn;
  if (m.type === "starter") {
    hands[seat].splice(hands[seat].indexOf(m.card), 1);
    faceUp.push(m.card);
    const hadTurn = s.hadTurn.map((h, i) => h || i === seat); // the starter is the dealer's turn
    return { ...s, hands, deck, faceUp, hadTurn, turn: leftOf(seat, s.seats, s.inHand), phase: "draw" };
  }
  if (m.type === "draw") {
    if (m.from === "deck") {
      if (deck.length === 0) {
        const top = faceUp.pop();
        deck = faceUp.reverse(); // turned over: the oldest thrown card is now on top (top = last element)
        faceUp = [top];
      }
      hands[seat].push(deck.pop());
    } else {
      hands[seat].push(faceUp.pop());
    }
    const hadTurn = s.hadTurn.map((h, i) => h || i === seat); // a turn has begun once the player draws
    return { ...s, hands, deck, faceUp, hadTurn, phase: "throw" };
  }
  // throw
  hands[seat].splice(hands[seat].indexOf(m.card), 1);
  faceUp.push(m.card);
  const next = { ...s, hands, deck, faceUp, phase: "draw" };
  if (m.call) {
    // Ruling 46: everyone else gets exactly one more turn, in seat order from the caller's left.
    const finalTurns = [];
    let p = seat;
    for (let i = 1; i < s.inHand.length; i += 1) {
      p = leftOf(p, s.seats, s.inHand);
      finalTurns.push(p);
    }
    return { ...next, caller: seat, finalTurns, turn: finalTurns[0] };
  }
  if (s.caller !== null) {
    const finalTurns = s.finalTurns.slice(1); // finalTurns lists the seats still owed a turn, the current one first
    if (finalTurns.length > 0) return { ...next, finalTurns, turn: finalTurns[0] };
    return settle({ ...next, finalTurns }, random);
  }
  return { ...next, turn: leftOf(seat, s.seats, s.inHand) };
}

// Rules 47-48: highest score wins; a tie goes to a play-off between the tied players only, the deal moving one seat left.
function settle(s, random) {
  const scores = s.inHand.map((seat) => scoreOf(s.hands[seat]));
  const best = Math.max(...scores);
  const top = s.inHand.filter((_, i) => scores[i] === best);
  const record = { scores, top, caller: s.caller, hands: s.inHand.map((seat) => [...s.hands[seat]]) };
  const showdowns = [...s.showdowns, record];
  if (top.length === 1) return { ...s, showdowns, phase: "over", winner: top[0] };
  const dealer = leftOf(s.dealer, s.seats, top);
  return deal(s.seats, dealer, top, s.playoff + 1, showdowns, random);
}

function pick(list, random) {
  return list[Math.floor(random() * list.length)];
}

// One full game. Returns positions: { state, legal, chosen, after }. `state` and `after` are plain data.
export function simulateBus(seats, seed) {
  const random = rng(seed);
  let state = newHand(seats, Math.floor(random() * seats), random);
  const positions = [];
  for (let guard = 0; state.phase !== "over"; guard += 1) {
    if (guard > 5000) throw new Error(`game ${seats}/${seed} did not finish`);
    const legal = legalMoves(state);
    if (legal.length === 0) throw new Error("no legal move in a live position");
    const calls = legal.filter((m) => m.type === "throw" && m.call);
    // Mix of impatient and patient play so calls, final turns, ties and long games all appear.
    const chosen = calls.length && random() < 0.5 ? pick(calls, random) : pick(legal, random);
    const after = apply(state, chosen, random);
    positions.push({ state, legal, chosen, after });
    state = after;
  }
  return positions;
}

// Checks that must always hold, whatever was played.
export function breaksIn(positions, seats) {
  const problems = [];
  for (const { state, after } of positions) {
    const cards = [...after.hands.flat(), ...after.deck, ...after.faceUp];
    if (new Set(cards).size !== 52) problems.push("cards lost or duplicated");
    if (after.phase === "draw" && after.hands[after.turn].length !== 3) problems.push("not 3 cards at draw");
    if (after.phase === "over" && !(after.winner !== null && after.showdowns.at(-1).top.length === 1)) problems.push("game over without one winner");
    if (state.caller === null && after.caller !== null && !state.inHand.every((s) => state.hadTurn[s])) problems.push("called too early");
    if (after.seats !== seats) problems.push("seat count changed");
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const seats = Number(process.argv[2] ?? 4);
  const games = Number(process.argv[3] ?? 500);
  const seed = Number(process.argv[4] ?? 1);
  let positions = 0;
  let breaks = 0;
  let playoffs = 0;
  for (let g = 0; g < games; g += 1) {
    const game = simulateBus(seats, seed * 100003 + g);
    positions += game.length;
    playoffs += game.at(-1).after.playoff;
    breaks += breaksIn(game, seats).length;
  }
  console.log(`${seats} players: ${games} games, ${positions} positions, ${playoffs} play-off hands, ${breaks} rule breaks`);
  if (breaks > 0) process.exit(1);
}
