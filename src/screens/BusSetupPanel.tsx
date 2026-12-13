import { useState } from 'react';
import { BookOpen, Bus, Check, Shuffle } from '@phosphor-icons/react';
import { OpponentPortrait } from '../components/ui';
import { LEVEL_NAMES, type ComputerLevel } from '../switch/ai/ai';
import { chooseComputers, COMPUTER_NAMES_IN_ORDER, MATCH_BEST_OF, MATCH_FIRST_TO, matchCountFor, matchLabel } from '../switch/formats/series';
import type { BusSetup } from './BusTable';

/** The most computers at a Stop the Bus table: you plus seven is eight players, the most one deck deals (ruling 39). */
export const BUS_MAX_COMPUTERS = 7;
const KEY = 'switchBusChoice';
const LEVELS: readonly ComputerLevel[] = ['relaxed', 'standard', 'sharp'];
const LEVEL_NOTES: Readonly<Record<ComputerLevel, string>> = { relaxed: 'Keeps it friendly', standard: 'Plays sensibly', sharp: 'Watches what you take' };

type MatchChoice = 'single' | 'first' | 'best';
export type BusChoice = { computers: number; picks: string[]; level: ComputerLevel; matchType: MatchChoice; games: number };

/** A count for "First to" or "Best of" that the picker offers. One game is the Single game choice, so it is never a count here. */
function countFor(matchType: 'first' | 'best', wanted: number): number {
  const offered = (matchType === 'best' ? MATCH_BEST_OF : MATCH_FIRST_TO) as readonly number[];
  return wanted > 1 && offered.includes(wanted) ? wanted : matchCountFor(matchType, 3);
}

function rememberedLevel(): ComputerLevel {
  try {
    const level = window.localStorage.getItem('switchComputerLevel');
    return LEVELS.find((entry) => entry === level) ?? 'standard';
  } catch { return 'standard'; }
}

/** The last setup chosen, read defensively: anything missing or broken falls back to the defaults. */
export function loadBusChoice(): BusChoice {
  const fallback: BusChoice = { computers: 3, picks: [], level: rememberedLevel(), matchType: 'single', games: 1 };
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || 'null') as Partial<BusChoice> | null;
    if (!saved || typeof saved !== 'object') return fallback;
    const computers = Number.isInteger(saved.computers) && saved.computers! >= 1 && saved.computers! <= BUS_MAX_COMPUTERS ? saved.computers! : fallback.computers;
    const level = LEVELS.find((entry) => entry === saved.level) ?? fallback.level;
    const matchType: MatchChoice = saved.matchType === 'first' || saved.matchType === 'best' ? saved.matchType : 'single';
    const games = matchType === 'single' ? 1 : countFor(matchType, Number(saved.games));
    const picks = Array.isArray(saved.picks) ? saved.picks.filter((name, index, all) => typeof name === 'string' && (COMPUTER_NAMES_IN_ORDER as readonly string[]).includes(name) && all.indexOf(name) === index).slice(0, computers) : [];
    return { computers, picks, level, matchType, games };
  } catch { return fallback; }
}

type Props = { onStart: (setup: BusSetup) => void; onRules: () => void };

/** Stop the Bus setup, shown in a sheet: how many computers, which ones, how good, and how many games. */
export default function BusSetupPanel({ onStart, onRules }: Props) {
  const [choice, setChoice] = useState<BusChoice>(loadBusChoice);
  const set = (next: Partial<BusChoice>) => {
    const merged = { ...choice, ...next };
    merged.picks = merged.picks.slice(0, merged.computers);
    setChoice(merged);
    try { window.localStorage.setItem(KEY, JSON.stringify(merged)); } catch { /* the choice lasts for this visit */ }
  };
  const pickMatch = (matchType: MatchChoice) => set({ matchType, games: matchType === 'single' ? 1 : countFor(matchType, matchCountFor(matchType, choice.games)) });
  const counts = choice.matchType === 'best' ? MATCH_BEST_OF.filter((count) => count > 1) : MATCH_FIRST_TO.filter((count) => count > 1);
  const label = choice.matchType === 'single' ? 'Single game' : matchLabel(choice.matchType, choice.games);
  const start = () => onStart({
    computers: chooseComputers(choice.computers, choice.picks),
    level: choice.level,
    match: choice.matchType === 'single' ? { type: 'best', games: 1 } : { type: choice.matchType, games: choice.games },
  });
  const left = choice.computers - choice.picks.length;

  return <div className="bus-setup" data-testid="bus-setup">
    <div className="lobby-group" role="group" aria-label="Computer opponents">
      <h2>Play against</h2>
      <div className="seg seven">{Array.from({ length: BUS_MAX_COMPUTERS }, (_, index) => index + 1).map((count) => <button key={count} aria-pressed={choice.computers === count} className={choice.computers === count ? 'active' : ''} onClick={() => set({ computers: count })} aria-label={`${count} ${count === 1 ? 'computer' : 'computers'}`}><b>{count}</b></button>)}</div>
      <p className="lobby-note">A table of {choice.computers + 1}. Everyone gets three cards; the dealer gets four.</p>
    </div>

    <div className="lobby-group" role="group" aria-label="Difficulty">
      <h2>How good are they?</h2>
      <div className="seg three">{LEVELS.map((level) => <button key={level} aria-pressed={choice.level === level} className={choice.level === level ? 'active' : ''} onClick={() => set({ level })}><b>{LEVEL_NAMES[level]}</b><small>{LEVEL_NOTES[level]}</small></button>)}</div>
    </div>

    <div className="lobby-group" role="group" aria-label="Number of games">
      <h2>How many games?</h2>
      <div className="seg three compact">{([['single', 'Single game'], ['first', 'First to'], ['best', 'Best of']] as const).map(([id, name]) => <button key={id} aria-pressed={choice.matchType === id} className={choice.matchType === id ? 'active' : ''} onClick={() => pickMatch(id)}><b>{name}</b></button>)}</div>
      {choice.matchType !== 'single' && <div className={`seg compact ${counts.length === 4 ? 'four' : 'five'}`}>{counts.map((count) => <button key={count} aria-pressed={choice.games === count} className={choice.games === count ? 'active' : ''} onClick={() => set({ games: count })} aria-label={`${choice.matchType === 'best' ? 'Best of' : 'First to'} ${count}`}><b>{count}</b></button>)}</div>}
      <p className="lobby-note">{label}. Every game has one winner: a tie at the top is settled by a play-off.</p>
    </div>

    <div className="lobby-group" role="group" aria-label="Who you are playing">
      <h2>Who do you want to play?</h2>
      <p className="lobby-note">{choice.picks.length === 0 ? `Surprise me: ${choice.computers === 1 ? 'a computer is' : `${choice.computers} computers are`} drawn at random.` : left === 0 ? `Your table is set: ${choice.picks.join(', ')}.` : `${choice.picks.join(', ')} picked. ${left} more ${left === 1 ? 'seat is' : 'seats are'} drawn at random.`}</p>
      <div className="pick-actions"><button aria-pressed={choice.picks.length === 0} className={choice.picks.length === 0 ? 'active' : ''} onClick={() => set({ picks: [] })}><Shuffle size={16} weight="bold" />Pick at random</button></div>
      <div className="bus-picks" role="group" aria-label="Choose specific computers">{COMPUTER_NAMES_IN_ORDER.map((name) => {
        const picked = choice.picks.includes(name);
        return <button key={name} aria-pressed={picked} disabled={!picked && left === 0} className={picked ? 'active' : ''} aria-label={`${picked ? 'Remove' : 'Pick'} ${name}`} onClick={() => set({ picks: picked ? choice.picks.filter((entry) => entry !== name) : [...choice.picks, name] })}><OpponentPortrait name={name} size="sm" />{picked && <Check size={13} weight="bold" />}{name}</button>;
      })}</div>
    </div>

    <button className="primary deal-button" onClick={start}><Bus size={20} weight="bold" />Start Stop the Bus · {label}</button>
    <button className="learn-aside" onClick={onRules}><BookOpen size={18} weight="bold" /><span><strong>How to play</strong><small>Three cards, one suit, 31 is perfect. The rules in five minutes.</small></span></button>
  </div>;
}
