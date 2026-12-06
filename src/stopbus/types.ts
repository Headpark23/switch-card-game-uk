import type { CardId, Rank, Suit } from "../switch/engine/types";

export type { CardId, Rank, Suit };

/** Lowest score a player may call "Stop the bus" on (ruling 45). */
export const MIN_CALL = 21;

/** Best possible hand: ace, king and queen of one suit (ruling 43). */
export const MAX_SCORE = 31;

/** The dealer putting down the starter counts as the dealer's turn (ruling 45). */
export const STARTER_IS_A_TURN = true;

export type BusPhase = "starter" | "draw" | "throw" | "showdown" | "over";

export type BusAction =
  | { type: "starter"; card: CardId }
  | { type: "draw"; from: "deck" | "faceUp" }
  | { type: "throw"; card: CardId; call?: boolean };

/**
 * One showdown. `scores` and `hands` are both in that hand's `inHand` order (not indexed by seat):
 * `scores[i]` and `hands[i]` belong to seat `inHand[i]`. `top` lists the seats on the top score.
 */
export interface BusShowdown {
  readonly scores: readonly number[];
  readonly hands: readonly (readonly CardId[])[];
  readonly top: readonly number[];
  readonly caller: number | null;
}

export interface BusState {
  readonly seats: number; // 2..8, seat 0 is you
  readonly hands: readonly (readonly CardId[])[];
  readonly deck: readonly CardId[]; // top = last element
  readonly faceUp: readonly CardId[]; // top = last element
  readonly dealer: number;
  readonly turn: number;
  readonly phase: BusPhase;
  readonly inHand: readonly number[]; // seats dealt in this hand (narrows in play-offs)
  readonly hadTurn: readonly boolean[]; // per seat, this hand
  readonly caller: number | null;
  readonly finalTurns: readonly number[]; // seats still owed a last turn after the call, in order
  readonly playoff: number; // 0 for the first hand
  readonly showdowns: readonly BusShowdown[];
  readonly winner: number | null;
}
