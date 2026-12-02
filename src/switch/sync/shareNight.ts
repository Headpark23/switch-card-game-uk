import type { CupState } from "../formats/cup";
import { roundWins, roundsToWin, type KnockoutState } from "../formats/knockout";
import { rankLeague, type League } from "../formats/leagues";
import { isGameMatch, scoreWinnerId, type ScoreSession } from "../formats/scoring";
import type { SwitchNightRecord } from "../store/history";

export interface NightSnapshot {
  readonly title: string;
  readonly format: string;
  readonly status: string;
  readonly lines: readonly { label: string; value: string; lead?: boolean }[];
  /** Everyone playing, so a friend who joins can say which one they are. */
  readonly players?: readonly string[];
  /** Who is keeping score. Only they can change the scoreboard; everyone else is watching. */
  readonly host?: string;
  /** True once the host has finished the game. It is then over for everyone watching. */
  readonly done?: boolean;
}

export interface SharedNightKeys { readonly code: string; readonly token: string }

/** Turns whatever night is being scored into a small read-only scoreboard that friends can watch. */
function buildBoard(input: { club?: string; host?: string; session: ScoreSession | null; knockout: KnockoutState | null; cup: CupState | null; leagues: readonly League[] }): NightSnapshot | null {
  const title = input.club ? `${input.club} night` : "Switch night";
  const { session, knockout, cup, leagues } = input;
  if (session) {
    const winner = scoreWinnerId(session);
    const darts = session.format === "darts";
    const lines = session.players.map((player) => ({
      label: player.name,
      value: darts ? `${session.darts?.sets[player.id] ?? 0} sets · ${session.darts?.legs[player.id] ?? 0} legs` : `${session.scores[player.id] ?? 0} ${isGameMatch(session) ? "games" : "points"}`,
      lead: winner === player.id,
    }));
    const name = session.format === "domino" ? "Dominoes" : session.format === "darts" ? "Darts" : "One v One";
    return { title, format: session.format, status: winner ? `${session.players.find((p) => p.id === winner)?.name} wins the match` : darts ? `First to ${session.darts?.setsToWin ?? 3} sets` : isGameMatch(session) ? `${name} · first to ${session.target} games` : `${name} · first to ${session.target}`, lines };
  }
  if (knockout) {
    const still = knockout.players.filter((player) => !knockout.eliminatedIds.includes(player.id));
    const target = roundsToWin(knockout);
    const wins = roundWins(knockout);
    const lines = knockout.players.map((player) => ({ label: player.name, value: `${knockout.championId === player.id ? "CHAMPION" : knockout.eliminatedIds.includes(player.id) ? "Out" : "Still in"}${target > 1 ? ` · ${wins[player.id] ?? 0} round win${wins[player.id] === 1 ? "" : "s"}` : ""}`, lead: knockout.championId === player.id }));
    return { title, format: "knockout", status: knockout.championId ? "We have a champion" : target > 1 ? `Round ${(knockout.rounds?.length ?? 0) + 1} · first to ${target} round wins · ${still.length} still playing` : `${still.length} still playing`, lines };
  }
  if (cup) {
    const round = cup.rounds.at(-1);
    const name = (id: string) => cup.players.find((player) => player.id === id)?.name ?? "?";
    const lines = (round?.fixtures ?? []).map((fixture) => ({ label: `${name(fixture.playerIds[0])} v ${name(fixture.playerIds[1])}`, value: fixture.winnerId ? `${name(fixture.winnerId)} won` : "to play", lead: Boolean(fixture.winnerId) }));
    if (round?.byePlayerId) lines.push({ label: name(round.byePlayerId), value: "bye", lead: false });
    return { title, format: "cup", status: cup.championId ? `${name(cup.championId)} is champion` : `Switch Cup · round ${round?.number ?? 1}`, lines };
  }
  const league = leagues[0];
  if (league) {
    const lines = rankLeague(league.results, league.playoffOrder).map((entry) => ({ label: `${entry.rank}. ${entry.player.name}`, value: `${entry.points} points`, lead: entry.rank === 1 }));
    return { title, format: "league", status: league.name, lines };
  }
  return null;
}

export function buildSnapshot(input: Parameters<typeof buildBoard>[0]): NightSnapshot | null {
  const board = buildBoard(input);
  if (!board) return null;
  const players = input.session?.players ?? input.knockout?.players ?? input.cup?.players ?? input.leagues.flatMap((league) => league.results.map((result) => result.player));
  const finished = input.session ? Boolean(scoreWinnerId(input.session)) : input.knockout ? Boolean(input.knockout.championId) : input.cup ? Boolean(input.cup.championId) : false;
  return { ...board, players: players.map((player) => player.name), ...(input.host ? { host: input.host } : {}), ...(finished ? { done: true } : {}) };
}

const KEY = "switchSharedNight";
export function loadKeys(): SharedNightKeys | null {
  try { const raw = JSON.parse(localStorage.getItem(KEY) || "null"); return raw && typeof raw.code === "string" && typeof raw.token === "string" ? raw : null; } catch { return null; }
}
export function saveKeys(keys: SharedNightKeys | null) {
  try { if (keys) localStorage.setItem(KEY, JSON.stringify(keys)); else localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}

export async function createShare(snapshot: NightSnapshot): Promise<SharedNightKeys> {
  const response = await fetch("/api/night", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ snapshot }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Sharing is unavailable right now.");
  return { code: body.code, token: body.token };
}
export async function pushShare(keys: SharedNightKeys, snapshot: NightSnapshot, result?: SwitchNightRecord): Promise<void> {
  const response = await fetch(`/api/night?code=${keys.code}`, { method: "PUT", headers: { "content-type": "application/json", "x-night-token": keys.token }, body: JSON.stringify(result ? { snapshot, result } : { snapshot }) });
  if (!response.ok) {
    const error = new Error("The shared night could not be updated.") as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
}
export interface JoinedPlayer { readonly name: string; readonly at: number }
export async function fetchShare(code: string): Promise<{ snapshot: NightSnapshot; results: SwitchNightRecord[]; joined: JoinedPlayer[]; updatedAt: number }> {
  const response = await fetch(`/api/night?code=${encodeURIComponent(code.trim().toUpperCase())}`, { cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.snapshot) {
    const error = new Error(body.error || "Could not load that night.") as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return { snapshot: body.snapshot, results: Array.isArray(body.results) ? body.results : [], joined: Array.isArray(body.joined) ? body.joined : [], updatedAt: body.updatedAt };
}
/** Friend side: tells the host "I am Martin", so the host can see the invitation worked. Safe to repeat. */
export async function reportJoined(code: string, name: string): Promise<void> {
  const response = await fetch(`/api/night?code=${encodeURIComponent(code.trim().toUpperCase())}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ joined: name }) });
  if (!response.ok) throw new Error("The host could not be told yet.");
}
/** The night's link. With a name, opening it joins as that player straight away, with no question to answer. */
export const shareLink = (code: string, as?: string) => `${window.location.origin}/?night=${code}${as ? `&as=${encodeURIComponent(as)}` : ""}`;

/* ── Host: who each link was sent to, so the host can always see what has gone out and who has arrived. ── */
const INVITES = "switchShareInvites";
export interface SentInvite { readonly code: string; readonly name: string; readonly sentAt: number }
export function loadInvites(code: string): SentInvite[] {
  try { const raw = JSON.parse(localStorage.getItem(INVITES) || "[]"); return Array.isArray(raw) ? raw.filter((item) => item?.code === code && typeof item?.name === "string" && typeof item?.sentAt === "number") : []; } catch { return []; }
}
export function rememberInvite(code: string, name: string): void {
  try {
    const raw = JSON.parse(localStorage.getItem(INVITES) || "[]");
    const rest = (Array.isArray(raw) ? raw : []).filter((item) => !(item?.code === code && String(item?.name).toLowerCase() === name.toLowerCase()));
    localStorage.setItem(INVITES, JSON.stringify([{ code, name, sentAt: Date.now() }, ...rest].slice(0, 30)));
  } catch { /* storage unavailable */ }
}

/* ── Host: saved nights wait here until they have reached the shared code, so a dropped signal never loses a result. ── */
const OUTBOX = "switchShareOutbox";
interface Pending {
  readonly keys: SharedNightKeys;
  readonly snapshot: NightSnapshot;
  readonly result: SwitchNightRecord;
  readonly attempts?: number;
  readonly nextRetryAt?: number;
}
function readOutbox(): Pending[] {
  try { const raw = JSON.parse(localStorage.getItem(OUTBOX) || "[]"); return Array.isArray(raw) ? raw.filter((item) => item?.keys?.code && item?.keys?.token && item?.result?.id && item?.snapshot) : []; } catch { return []; }
}
function writeOutbox(items: readonly Pending[]) {
  try { if (items.length) localStorage.setItem(OUTBOX, JSON.stringify(items.slice(-20))); else localStorage.removeItem(OUTBOX); } catch { /* storage unavailable */ }
}
let flushing = false;
const SETTLE_MS = 2500;
const MAX_ATTEMPTS = 5;
const RETRY_DELAYS_MS = [15_000, 30_000, 60_000, 120_000];
const UNAVAILABLE_DELAY_MS = 10 * 60_000;
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
function recordFailedAttempt(item: Pending, reason?: unknown): void {
  const attempts = (item.attempts ?? 0) + 1;
  const same = (entry: Pending) => entry.result.id === item.result.id;
  if (attempts >= MAX_ATTEMPTS) {
    writeOutbox(readOutbox().filter((entry) => !same(entry)));
    return;
  }
  const status = typeof reason === "object" && reason !== null && "status" in reason ? (reason as { status?: unknown }).status : undefined;
  const unavailable = status === 429 || (typeof status === "number" && status >= 500 && status < 600);
  const delay = unavailable ? UNAVAILABLE_DELAY_MS : RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)];
  writeOutbox(readOutbox().map((entry) => same(entry) ? { ...entry, attempts, nextRetryAt: Date.now() + delay } : entry));
}
/**
 * Sends every waiting result, then reads the code back to be sure it is really there. The server saves a night by
 * reading and rewriting it, so a scoreboard update landing at the same moment can wipe a result that "succeeded".
 * A result only leaves the queue once it has been seen on the server after things settled; otherwise it is sent again.
 */
export async function flushSharedResults(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    for (const item of readOutbox()) {
      if ((item.nextRetryAt ?? 0) > Date.now()) continue;
      try {
        await pushShare(item.keys, item.snapshot, item.result);
        await wait(SETTLE_MS);
        const stored = await fetchShare(item.keys.code);
        if (!stored.results.some((entry) => entry.id === item.result.id)) {
          recordFailedAttempt(item);
          continue;
        }
      } catch (reason) {
        recordFailedAttempt(item, reason);
        continue;
      }
      writeOutbox(readOutbox().filter((entry) => entry.result.id !== item.result.id));
    }
  } finally { flushing = false; }
}
/** Called when the host saves a night while a code is live: every phone that joined gets the result. Returns false when nothing is being shared. */
export function publishResult(snapshot: NightSnapshot | null, result: SwitchNightRecord): boolean {
  const keys = loadKeys();
  if (!keys || !snapshot) return false;
  writeOutbox([...readOutbox().filter((entry) => entry.result.id !== result.id), { keys, snapshot, result }]);
  void flushSharedResults();
  return true;
}
