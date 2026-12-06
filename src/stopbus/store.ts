import type { ComputerLevel } from "../switch/ai/ai";
import type { BusMatch } from "./match";

type Extensions = Readonly<Record<string, unknown>>;

/** One finished Stop the Bus game, kept apart from Switch games so it never touches Switch stats. */
export interface BusGame {
  readonly id: string;
  readonly playedAt: string;
  /** The saved player this game counts for. */
  readonly playerId: string;
  /** How many computer opponents sat at the table (1 to 7). */
  readonly opponents: number;
  readonly level: ComputerLevel;
  readonly won: boolean;
  readonly matchId?: string;
  readonly match?: BusMatch;
  /** You called "Stop the Bus" in this game. */
  readonly called: boolean;
  readonly callScore?: number;
  /** You called and someone scored higher at that showdown. */
  readonly caughtOut: boolean;
  /** You showed 31 at a showdown in this game. */
  readonly held31: boolean;
  /** Play-off hands you were in. */
  readonly playoffs: number;
  readonly rivals: readonly string[];
  readonly seconds: number;
  /** Every showdown of the game, for the full record in History. */
  readonly showdowns: readonly BusShowdown[];
}

export interface BusShowdown {
  readonly names: readonly string[];
  readonly scores: readonly number[];
  readonly callerName?: string;
}

const GAMES_KEY = "switchBusGames";
const LEVELS: readonly string[] = ["relaxed", "standard", "sharp"];
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const isNumbers = (value: unknown): value is number[] => Array.isArray(value) && value.every((item) => typeof item === "number");

function isShowdown(value: unknown): value is BusShowdown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const showdown = value as Record<string, unknown>;
  return isStrings(showdown.names) && isNumbers(showdown.scores) && (showdown.callerName === undefined || typeof showdown.callerName === "string");
}

export function isBusGame(value: unknown): value is BusGame {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const game = value as Record<string, unknown>;
  const match = game.match as Record<string, unknown> | undefined;
  return typeof game.id === "string" && game.id.length > 0 && typeof game.playedAt === "string" && !Number.isNaN(Date.parse(game.playedAt))
    && typeof game.playerId === "string" && typeof game.opponents === "number" && game.opponents >= 1 && game.opponents <= 7
    && typeof game.level === "string" && LEVELS.includes(game.level) && typeof game.won === "boolean"
    && (game.matchId === undefined || typeof game.matchId === "string")
    && (match === undefined || (match !== null && typeof match === "object" && typeof match.type === "string" && typeof match.games === "number"))
    && typeof game.called === "boolean" && (game.callScore === undefined || typeof game.callScore === "number")
    && typeof game.caughtOut === "boolean" && typeof game.held31 === "boolean"
    && typeof game.playoffs === "number" && isStrings(game.rivals) && typeof game.seconds === "number"
    && Array.isArray(game.showdowns) && game.showdowns.every(isShowdown);
}

/** Newest first. */
export function getBusGames(extensions: Extensions): BusGame[] {
  const source = extensions[GAMES_KEY];
  return Array.isArray(source) ? source.filter(isBusGame).map((game) => ({ ...game })) : [];
}

/** Adds a game at the front, replacing any with the same id, and keeps the newest 2,000. */
export function addBusGame(extensions: Extensions, game: BusGame): Record<string, unknown> {
  const rest = getBusGames(extensions).filter((entry) => entry.id !== game.id);
  return { ...extensions, [GAMES_KEY]: [{ ...game }, ...rest].slice(0, 2000) };
}
