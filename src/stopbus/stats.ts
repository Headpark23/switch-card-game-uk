import type { BusGame } from "./store";

export interface BusSummary {
  readonly played: number;
  readonly won: number;
  /** Games in which you called. */
  readonly calls: number;
  /** Calls that held up: you called and nobody scored higher. */
  readonly callsWon: number;
  /** callsWon as a whole percentage of calls (0 when you never called). */
  readonly callWinRate: number;
  /** Mean score you called on, one decimal (0 when you never called). */
  readonly averageStop: number;
  readonly perfect31s: number;
  readonly caughtOut: number;
  readonly playoffs: number;
  readonly playoffsWon: number;
}

export function summariseBusGames(games: readonly BusGame[]): BusSummary {
  const called = games.filter((game) => game.called);
  const callsWon = called.filter((game) => !game.caughtOut).length;
  const scores = called.map((game) => game.callScore).filter((score): score is number => typeof score === "number");
  const playoffGames = games.filter((game) => game.playoffs > 0);
  return {
    played: games.length,
    won: games.filter((game) => game.won).length,
    calls: called.length,
    callsWon,
    callWinRate: called.length ? Math.round((callsWon / called.length) * 100) : 0,
    averageStop: scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : 0,
    perfect31s: games.filter((game) => game.held31).length,
    caughtOut: games.filter((game) => game.caughtOut).length,
    playoffs: playoffGames.length,
    playoffsWon: playoffGames.filter((game) => game.won).length,
  };
}
