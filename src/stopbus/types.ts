import type { CardId, Rank, Suit } from "../switch/engine/types";

export type { CardId, Rank, Suit };

/** Lowest score a player may call "Stop the bus" on (ruling 45). */
export const MIN_CALL = 21;

/** Best possible hand: ace, king and queen of one suit (ruling 43). */
export const MAX_SCORE = 31;

/** The dealer putting down the starter counts as the dealer's turn (ruling 45). */
export const STARTER_IS_A_TURN = true;
