import { useState } from 'react';
import { ArrowRight, Bus } from '@phosphor-icons/react';
import { BottomSheet } from '../mobile';
import { summariseBusGames } from '../stopbus/stats';
import type { BusGame } from '../stopbus/store';

const LEVEL_NAMES: Record<string, string> = { relaxed: 'Easy', standard: 'Medium', sharp: 'Hard' };
const percent = (rate: number) => `${Math.round(rate * 100)}%`;
const longDate = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** A small card at the foot of Me: Stop the Bus numbers, kept apart from every Switch number above it. */
export default function BusStatsCard({ games, onHistory }: { games: readonly BusGame[]; onHistory: () => void }) {
  const summary = summariseBusGames(games);
  const tiles: readonly (readonly [string, string, string])[] = [
    ['played', String(summary.played), 'Played'],
    ['won', String(summary.won), 'Won'],
    ['calls', String(summary.calls), 'Stops called'],
    ['callRate', summary.calls ? percent(summary.callWinRate) : '–', 'Call won the game'],
    ['averageStop', summary.calls ? String(summary.averageStop) : '–', 'Average stop'],
    ['perfect', String(summary.perfect31s), 'Perfect 31s'],
    ['caught', String(summary.caughtOut), 'Caught out'],
    ['playoffs', `${summary.playoffsWon} of ${summary.playoffs}`, 'Play-offs won'],
  ];
  return <section className="bus-stats-card" aria-label="Stop the Bus record">
    <h3><Bus size={18} weight="fill" />Stop the Bus</h3>
    <ul className="bus-stats-tiles">{tiles.map(([id, value, label]) => <li key={id} data-bus={id}><b>{value}</b><span>{label}</span></li>)}</ul>
    <button type="button" className="secondary" onClick={onHistory}>All Stop the Bus games<ArrowRight size={16} weight="bold" /></button>
  </section>;
}

/** The full record of one Stop the Bus game: when, who sat down, every showdown's scores and who called. */
export function BusGameSheet({ game, onClose }: { game: BusGame | null; onClose: () => void }) {
  // Kept after closing so the sheet does not go blank while it slides away.
  const [shown, setShown] = useState<BusGame | null>(game);
  if (game && game !== shown) setShown(game);
  const record = shown;
  const players = record ? (record.showdowns[0]?.names ?? ['You', ...record.rivals]) : [];
  const match = record?.match && record.match.games > 1 ? `${record.match.type === 'first' ? 'First to' : 'Best of'} ${record.match.games}` : 'Single game';
  return <BottomSheet open={Boolean(game)} onOpenChange={(next) => { if (!next) onClose(); }} title="Stop the Bus" snap={0.85}>
    {record && <div className="night-detail bus-record">
      <p className={'night-result ' + (record.won ? 'win' : 'loss')}>{record.won ? 'You won' : 'You lost'}</p>
      <ul className="night-facts">
        <li><span>{longDate(record.playedAt)}</span></li>
        <li><span>{players.join(', ')}</span></li>
        <li><span>{LEVEL_NAMES[record.level] ?? record.level} · {match}</span></li>
        <li><span>{record.called ? `You called Stop the Bus${record.callScore !== undefined ? ` on ${record.callScore}` : ''}${record.caughtOut ? ' and were caught out' : ''}` : 'You did not call'}</span></li>
      </ul>
      {record.showdowns.map((showdown, index) => <section key={index} className="night-section">
        <h4>Showdown {index + 1}{showdown.callerName ? ` · ${showdown.callerName} called` : ''}</h4>
        <ol>{showdown.names.map((name, seat) => <li key={name + seat}>{name} · {showdown.scores[seat] ?? '–'}</li>)}</ol>
      </section>)}
    </div>}
    <button className="secondary night-done" onClick={onClose}>Done</button>
  </BottomSheet>;
}
