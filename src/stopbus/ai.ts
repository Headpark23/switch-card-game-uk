import type { ComputerLevel } from "../switch/ai/ai";
import { createShoe } from "../switch/engine/cards";
import type { RandomSource } from "../switch/engine/types";
import { busLegalMoves } from "./rules";
import { busCardValue } from "./score";
import { MIN_CALL } from "./types";
import type { BusAction, BusState, CardId, Suit } from "./types";

/**
 * Computer players for Stop the Bus.
 *
 * Easy (relaxed):   keeps its best-suit cards greedily, takes the face-up card only if it raises its score and calls
 *                   as soon as it may, on 21 or more.
 * Medium (standard): greedy, weighing the face-up card against what the deck is likely to give, and calls on a score
 *                   that rises with the number of players (`busCallThreshold`: 21 at 2 players up to 23 at 8).
 * Hard (sharp):     Medium, plus it will not throw a card that completes or raises the next player's likely suit
 *                   (tracked from what they took from the face-up pile), calls earlier when a rival has just taken
 *                   a high card in its suit, and plays its last turn after a call to beat the caller.
 *
 * Fair play: a computer sees only what a player at the table would see. Every decision below reasons from a
 * `BusView` built by `viewOf`: its own hand, the face-up pile (every card thrown so far and not taken back, all of
 * which were seen face up), the size of the deck, and, from `BusMemory`, which pile each player drew from and which
 * face-up cards they took and threw. Other players' hands and the order of the deck are never read from the state.
 */

/** What the table has seen this hand, kept by the caller with `rememberBusAction` after every action. */
export interface BusMemory {
  /** Per seat: face-up cards seen taken and not yet thrown away again. */
  readonly holds: readonly (readonly CardId[])[];
  /** Per seat: every card thrown this hand (the dealer's starter included). */
  readonly threw: readonly (readonly CardId[])[];
  /** Per seat: the face-up card taken on its latest turn, or null when it drew from the deck. */
  readonly lastTaken: readonly (CardId | null)[];
}

const SUITS: readonly Suit[] = ["S", "H", "D", "C"];
const SHOE: readonly CardId[] = createShoe(1);

function freshMemory(seats: number): BusMemory {
  return {
    holds: Array.from({ length: seats }, () => []),
    threw: Array.from({ length: seats }, () => []),
    lastTaken: Array.from({ length: seats }, () => null),
  };
}

function setAt<T>(list: readonly T[], seat: number, value: T): T[] {
  return list.map((item, index) => (index === seat ? value : item));
}

/** Records one action as every player at the table saw it. A new deal (the starter) starts a fresh memory. */
export function rememberBusAction(memory: BusMemory | undefined, before: BusState, action: BusAction): BusMemory {
  const seat = before.turn;
  let seen = memory && memory.holds.length === before.seats ? memory : freshMemory(before.seats);
  if (action.type === "starter") seen = freshMemory(before.seats);
  if (action.type === "draw") {
    if (action.from === "faceUp" && before.faceUp.length > 0) {
      const card = before.faceUp[before.faceUp.length - 1];
      return { ...seen, holds: setAt(seen.holds, seat, [...seen.holds[seat], card]), lastTaken: setAt(seen.lastTaken, seat, card) };
    }
    return { ...seen, lastTaken: setAt(seen.lastTaken, seat, null) };
  }
  return {
    ...seen,
    holds: setAt(seen.holds, seat, seen.holds[seat].filter((card) => card !== action.card)),
    threw: setAt(seen.threw, seat, [...seen.threw[seat], action.card]),
  };
}

// ---- Fast scoring (the same values and best-suit rule as score.ts) ----

const VALUE = new Map<CardId, number>();
const SUIT = new Map<CardId, Suit>();
for (const card of SHOE) {
  VALUE.set(card, busCardValue(card));
  SUIT.set(card, card.slice(-1) as Suit);
}
const valueOf = (card: CardId): number => VALUE.get(card) ?? busCardValue(card);
const suitOf = (card: CardId): Suit => SUIT.get(card) ?? (card.replace(/'$/, "").slice(-1) as Suit);

function scoreOf(cards: readonly CardId[]): number {
  let s = 0, h = 0, d = 0, c = 0;
  for (const card of cards) {
    const value = valueOf(card);
    switch (suitOf(card)) {
      case "S": s += value; break;
      case "H": h += value; break;
      case "D": d += value; break;
      default: c += value;
    }
  }
  return Math.max(s, h, d, c);
}

function without(cards: readonly CardId[], card: CardId): CardId[] {
  const index = cards.indexOf(card);
  return index < 0 ? [...cards] : [...cards.slice(0, index), ...cards.slice(index + 1)];
}

/** The best score keepable from these cards after throwing one. */
function bestKeepScore(cards: readonly CardId[]): number {
  let best = 0;
  for (const card of cards) best = Math.max(best, scoreOf(without(cards, card)));
  return best;
}

/** The average best score after one more draw from `pool` (and the best throw). */
function drawOutlook(hand: readonly CardId[], pool: readonly CardId[]): number {
  if (!pool.length) return scoreOf(hand);
  let total = 0;
  for (const card of pool) total += bestKeepScore([...hand, card]);
  return total / pool.length;
}

// ---- What a player at the table can see ----

interface Rival {
  readonly seat: number;
  readonly holds: readonly CardId[];
  readonly threw: readonly CardId[];
  readonly lastTaken: CardId | null;
}

interface BusView {
  readonly seat: number;
  readonly players: number;
  readonly phase: BusState["phase"];
  readonly hand: readonly CardId[];
  readonly top: CardId | null;
  readonly finalTurn: boolean;
  /** Cards this player cannot see anywhere: in the deck or in other hands. */
  readonly unseen: readonly CardId[];
  /** The player who moves next after this throw, if anyone does. */
  readonly next: Rival | null;
  readonly rivals: readonly Rival[];
  /** Turns this player has had this hand (its throws, the starter included). */
  readonly turns: number;
  /** After a call: the least the caller can hold (21, or more if the face-up cards it took say so). */
  readonly toBeat: number | null;
}

function viewOf(state: BusState, memory: BusMemory | undefined): BusView {
  const seat = state.turn;
  const seen = memory && memory.holds.length === state.seats ? memory : freshMemory(state.seats);
  const hand = state.hands[seat];
  const rivals: Rival[] = state.inHand
    .filter((other) => other !== seat)
    .map((other) => ({ seat: other, holds: seen.holds[other], threw: seen.threw[other], lastTaken: seen.lastTaken[other] }));
  const visible = new Set<CardId>([...hand, ...state.faceUp, ...rivals.flatMap((rival) => rival.holds)]);
  let nextSeat: number | null;
  if (state.caller !== null) {
    nextSeat = state.finalTurns.find((owed) => owed !== seat) ?? null;
  } else {
    const order = state.inHand;
    nextSeat = order[(order.indexOf(seat) + 1) % order.length];
  }
  return {
    seat,
    players: state.inHand.length,
    phase: state.phase,
    hand,
    top: state.faceUp.length ? state.faceUp[state.faceUp.length - 1] : null,
    finalTurn: state.caller !== null,
    unseen: SHOE.filter((card) => !visible.has(card)),
    next: rivals.find((rival) => rival.seat === nextSeat) ?? null,
    rivals,
    turns: seen.threw[seat].length,
    toBeat: state.caller === null ? null : Math.max(MIN_CALL, scoreOf(seen.holds[state.caller])),
  };
}

// ---- Choosing ----

/**
 * Medium and Hard call on this score or better: 21 at 2 or 3 players, 22 at 4 to 6, 23 at 7 or 8 (more players means
 * more last turns to beat you). Self-play (`node scripts/bus-selfplay.mjs`) showed a higher bar loses to Easy's
 * call-at-21: waiting for 26 at 2 players won only 46% against it.
 */
export function busCallThreshold(players: number): number {
  return MIN_CALL + Math.round((Math.max(2, players) - 2) / 3);
}

/** A hand that drags on lowers Medium's and Hard's bar by one point every this many turns, so every hand finishes. */
const PATIENCE_TURNS = 4;
/** Hard: how many points sooner it calls when a rival has just taken a high card in its suit. */
const THREAT_DROP = 4;
/** Hard's throw: how much a card's help to the next player counts, and how much the next draw's outlook counts. */
const GIFT_WEIGHT = 0.6;
const OUTLOOK_WEIGHT = 0.5;

/** The suit a rival is most likely collecting, from the face-up cards it took and still holds, and how sure. */
function likelySuit(rival: Rival): { suit: Suit; weight: number } | null {
  if (!rival.holds.length) return null;
  const totals = new Map<Suit, number>();
  for (const card of rival.holds) totals.set(suitOf(card), (totals.get(suitOf(card)) ?? 0) + valueOf(card));
  let best: Suit = SUITS[0];
  for (const suit of SUITS) if ((totals.get(suit) ?? 0) > (totals.get(best) ?? 0)) best = suit;
  return { suit: best, weight: totals.get(best) ?? 0 };
}

/** How much throwing `card` would help the next player, as far as this player can tell (Hard only). */
function giftTo(next: Rival | null, card: CardId): number {
  if (!next) return 0;
  const likely = likelySuit(next);
  const suit = suitOf(card);
  if (likely && likely.suit === suit) return valueOf(card);
  // A suit the next player has been throwing away is one it is not collecting.
  if (next.threw.some((thrown) => suitOf(thrown) === suit)) return 0;
  return valueOf(card) >= 10 ? 1 : 0;
}

/** After a call, the chance a kept hand beats the caller: 1 above, a half for a tie (a play-off), else 0. */
function beats(score: number, toBeat: number): number {
  return score > toBeat ? 1 : score === toBeat ? 0.5 : 0;
}

function bestKeepChance(cards: readonly CardId[], toBeat: number): number {
  let best = 0;
  for (const card of cards) best = Math.max(best, beats(scoreOf(without(cards, card)), toBeat));
  return best;
}

interface ThrowChoice {
  readonly card: CardId;
  readonly score: number;
}

function compareRank(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/** Which card to throw (or put down as the starter): ranked by level, best first. */
function chooseThrow(view: BusView, level: ComputerLevel, cards: readonly CardId[]): ThrowChoice {
  let best: { card: CardId; score: number; rank: number[] } | null = null;
  for (const card of cards) {
    const keep = without(cards, card);
    const score = scoreOf(keep);
    let rank: number[];
    if (level === "relaxed") {
      rank = [score, -valueOf(card)];
    } else if (view.finalTurn) {
      // Last turn after a call: nothing more to draw, so only the score counts (and, for Hard, beating the caller).
      const gift = level === "sharp" ? giftTo(view.next, card) : 0;
      rank = level === "sharp" && view.toBeat !== null ? [beats(score, view.toBeat), score, -gift, -valueOf(card)] : [score, -valueOf(card)];
    } else {
      const outlook = drawOutlook(keep, view.unseen);
      if (level === "standard") {
        rank = [score, outlook, -valueOf(card)];
      } else {
        const gift = giftTo(view.next, card);
        rank = [score - gift * GIFT_WEIGHT + (outlook - score) * OUTLOOK_WEIGHT, score, -valueOf(card)];
      }
    }
    if (!best || compareRank(rank, best.rank) > 0) best = { card, score, rank };
  }
  if (!best) throw new Error("No card to throw");
  return { card: best.card, score: best.score };
}

function callThreshold(view: BusView, level: ComputerLevel): number {
  if (level === "relaxed") return MIN_CALL;
  const base = busCallThreshold(view.players) - Math.floor(view.turns / PATIENCE_TURNS);
  if (level === "standard") return Math.max(MIN_CALL, base);
  // Hard: a rival that has just taken a high card in the suit it is collecting is close; stop the bus sooner.
  const threatened = view.rivals.some((rival) => {
    const taken = rival.lastTaken;
    const likely = likelySuit(rival);
    return taken !== null && valueOf(taken) >= 10 && likely !== null && likely.suit === suitOf(taken);
  });
  return Math.max(MIN_CALL, threatened ? base - THREAT_DROP : base);
}

function chooseDraw(view: BusView, level: ComputerLevel, moves: readonly BusAction[]): BusAction {
  const canDeck = moves.some((move) => move.type === "draw" && move.from === "deck");
  const canFaceUp = moves.some((move) => move.type === "draw" && move.from === "faceUp");
  if (!canFaceUp || view.top === null) return { type: "draw", from: "deck" };
  if (!canDeck) return { type: "draw", from: "faceUp" };
  const withTop = [...view.hand, view.top];
  if (level === "relaxed") return { type: "draw", from: bestKeepScore(withTop) > scoreOf(view.hand) ? "faceUp" : "deck" };
  if (level === "sharp" && view.toBeat !== null) {
    // Hard's last turn: whichever pile gives the better chance of beating the caller.
    const toBeat = view.toBeat;
    const fromTop = bestKeepChance(withTop, toBeat);
    const fromDeck = view.unseen.length ? view.unseen.reduce((sum, card) => sum + bestKeepChance([...view.hand, card], toBeat), 0) / view.unseen.length : 0;
    if (fromTop !== fromDeck) return { type: "draw", from: fromTop > fromDeck ? "faceUp" : "deck" };
  }
  return { type: "draw", from: bestKeepScore(withTop) >= drawOutlook(view.hand, view.unseen) ? "faceUp" : "deck" };
}

/** The computer's move for the player to act. Always one of `busLegalMoves(state)`. */
export function chooseBusAction(state: BusState, level: ComputerLevel, random: RandomSource, memory?: BusMemory): BusAction {
  void random; // every level plays deterministically from what it can see; kept for the shared computer interface
  const moves = busLegalMoves(state);
  if (!moves.length) throw new Error("There is no move to make");
  const view = viewOf(state, memory);

  if (view.phase === "starter") return { type: "starter", card: chooseThrow(view, level, view.hand).card };
  if (view.phase === "draw") return chooseDraw(view, level, moves);

  const choice = chooseThrow(view, level, view.hand);
  const mayCall = moves.some((move) => move.type === "throw" && move.card === choice.card && move.call);
  if (mayCall && choice.score >= callThreshold(view, level)) return { type: "throw", card: choice.card, call: true };
  return { type: "throw", card: choice.card };
}
