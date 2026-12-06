import type { MatchType } from "../switch/formats/series";

/**
 * A Stop the Bus match (ruling 50): "First to N wins" or "Best of N" games, as in Switch.
 * A single game is `{ type: "best", games: 1 }`. Every game has exactly one winner, so a match never draws.
 */
export interface BusMatch {
  readonly type: MatchType;
  readonly games: number;
}

/**
 * The seat that has won the match, or null to keep dealing. `wins` is indexed by seat; `played` is games played.
 * First to N: the first to reach N wins. Best of N: a player wins once nobody can catch the leader, or after N games
 * if exactly one player leads; if several are level after N games, keep dealing until someone leads.
 */
export function matchWinner(wins: readonly number[], match: BusMatch, played: number): number | null {
  if (!wins.length) return null;
  const most = Math.max(...wins);
  const leader = wins.indexOf(most);
  if (match.type === "first") return most >= match.games ? leader : null;
  const runnerUp = Math.max(0, ...wins.filter((_, seat) => seat !== leader));
  const left = Math.max(0, match.games - played);
  return most - runnerUp > left ? leader : null;
}

/** The next game is dealt by the player one seat to the left. */
export function nextDealer(dealer: number, seats: number): number {
  return (dealer + 1) % seats;
}
