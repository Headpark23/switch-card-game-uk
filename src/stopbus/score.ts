import type { CardId, Suit } from "./types";

const SUITS: readonly Suit[] = ["S", "H", "D", "C"];

function rankOf(card: CardId): string {
  return card.replace(/'$/, "").slice(0, -1);
}

function suitOf(card: CardId): Suit {
  return card.replace(/'$/, "").slice(-1) as Suit;
}

/** Ace 11; 10, J, Q, K are 10; 2 to 9 are face value (ruling 42). */
export function busCardValue(card: CardId): number {
  const rank = rankOf(card);
  if (rank === "A") return 11;
  if (rank === "10" || rank === "J" || rank === "Q" || rank === "K") return 10;
  return Number(rank);
}

function suitTotal(hand: readonly CardId[], suit: Suit): number {
  return hand.reduce((sum, card) => (suitOf(card) === suit ? sum + busCardValue(card) : sum), 0);
}

/** Only one suit counts: the hand scores its best single-suit total (ruling 43). */
export function handScore(hand: readonly CardId[]): number {
  return Math.max(0, ...SUITS.map((suit) => suitTotal(hand, suit)));
}

/** The suit that gives the hand its score; ties go to the first of S, H, D, C. */
export function bestSuit(hand: readonly CardId[]): Suit {
  return SUITS.reduce((best, suit) => (suitTotal(hand, suit) > suitTotal(hand, best) ? suit : best), SUITS[0]);
}
