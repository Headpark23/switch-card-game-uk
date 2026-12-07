import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowCounterClockwise, ArrowRight, Bus, Crown, Smiley } from '@phosphor-icons/react';
import { cardIdLabel } from '../switch/engine/cards';
import { matchLabel } from '../switch/formats/series';
import { updateClub } from '../switch/store/clubStore';
import { ensureMe } from '../switch/store/computerLog';
import { busLegalMoves } from '../stopbus/rules';
import { bestSuit, handScore } from '../stopbus/score';
import { addBusGame } from '../stopbus/store';
import type { BusAction, CardId } from '../stopbus/types';
import { cue } from '../services/feedback';
import { CardImage, CardShower, suitNames } from '../components/ui';
import { Bubble, ReactionSheet, useBubbles } from '../components/tableTalk';
import { type BusRoomMove, type RoomView, type useRoom } from '../switch/sync/onlineRoom';
import { BottomSheet } from '../mobile';
import { BusRulesSteps } from './BusRules';

type Room = ReturnType<typeof useRoom>;

const label = (card: CardId) => cardIdLabel(card).toLowerCase();
const without = (hand: readonly CardId[], card: CardId) => hand.filter((entry) => entry !== card);
const scoreText = (hand: readonly CardId[]) => (hand.length ? `${handScore(hand)} in ${suitNames[bestSuit(hand)]}` : '0');
const listNames = (names: readonly string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

function describeMove(move: BusRoomMove, names: readonly string[]): string {
  const who = names[move.seat] ?? 'Someone';
  if (move.type === 'starter') return `${who} put down the ${move.card ? label(move.card) : 'starter'} to start.`;
  if (move.type === 'draw') return move.from === 'faceUp' && move.card ? `${who} took the ${label(move.card)}.` : `${who} drew from the deck.`;
  return `${who} threw the ${move.card ? label(move.card) : 'card'}${move.call ? ', and stopped the bus!' : '.'}`;
}

type Props = {
  view: RoomView;
  room: Room;
  onExit: () => void;
  onLeave: () => void;
};

/** Online Stop the Bus table: server owns the cards, every seat gets a masked view, up to 8 players. */
export default function OnlineBusTable({ view, room, onExit, onLeave }: Props) {
  const game = view.busGame!;
  const match = view.busMatch ?? null;
  const names = useMemo(() => view.seats.map((entry) => (entry.you ? 'You' : entry.name)), [view.seats]);
  const seats = view.seats.length;
  const single = !match || match.games <= 1;

  const [selected, setSelected] = useState<CardId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);
  const [dismissedShowdown, setDismissedShowdown] = useState(0);
  const [, setTick] = useState(0);
  const { bubbles, say: sayBubble } = useBubbles();

  const seenReaction = useRef(Math.max(0, ...(view.reactions ?? []).map((entry) => entry.n)));
  const seenMove = useRef(Math.max(0, ...(view.busMoves ?? []).map((entry) => entry.n)));
  const loggedGames = useRef(new Set<string>());

  // Save every finished online Stop the Bus game under `switchBusGames` (never Switch stats).
  useEffect(() => {
    for (const entry of view.busHistory ?? []) {
      if (loggedGames.current.has(entry.id)) continue;
      loggedGames.current.add(entry.id);
      updateClub((extensions) => {
        const ensured = ensureMe(extensions);
        return addBusGame(ensured.extensions, { ...entry, playerId: ensured.me.id });
      });
    }
  }, [view.busHistory?.length, view.busHistory?.at(-1)?.id]);

  // Reset local selection when a new game starts or turn/phase changes.
  useEffect(() => { setSelected(null); }, [view.gameNo, game.phase, game.turn]);

  // Audio cues for incoming moves.
  useEffect(() => {
    const fresh = (view.busMoves ?? []).filter((move) => move.n > seenMove.current);
    if (!fresh.length) return;
    seenMove.current = fresh[fresh.length - 1].n;
    const last = fresh[fresh.length - 1];
    if (last.call) cue('good');
    else if (last.type === 'draw') cue('draw');
    else cue('play');
  }, [view.busMoves?.at(-1)?.n]);

  // Incoming reactions & banter bubbles.
  useEffect(() => {
    const fresh = (view.reactions ?? []).filter((entry) => entry.n > seenReaction.current);
    if (!fresh.length) return;
    seenReaction.current = fresh[fresh.length - 1].n;
    for (const entry of fresh) {
      if (entry.seat !== null) sayBubble(entry.seat, entry.id);
    }
  }, [view.reactions?.at(-1)?.n, sayBubble]);

  // Tick once a second while a human countdown is active.
  useEffect(() => {
    if (!view.clock || view.clock.computer) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [view.clock?.seat, view.clock?.computer]);

  // Sound cue when a game finishes.
  useEffect(() => {
    if (game.phase === 'over') cue(game.winner === 0 ? 'win' : 'bad');
  }, [game.phase, game.winner]);

  const legal = useMemo(() => (game.turn === 0 && game.phase !== 'over' ? busLegalMoves(game) : []), [game]);
  const yourMove = !busy && !view.you.watching && game.turn === 0 && (game.phase === 'starter' || game.phase === 'draw' || game.phase === 'throw');
  const canDraw = (from: 'deck' | 'faceUp') => yourMove && legal.some((move) => move.type === 'draw' && move.from === from);
  const callable = (card: CardId) => yourMove && legal.some((move) => move.type === 'throw' && move.card === card && move.call === true);
  const hand = game.hands[0] ?? [];
  const choosing = yourMove && (game.phase === 'starter' || game.phase === 'throw');

  async function sendMove(action: BusAction) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await room.send('move', { action, expect: view.seq });
      setSelected(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not send that move.');
    } finally {
      setBusy(false);
    }
  }

  async function sendAgain() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await room.send('again');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not deal the next game.');
    } finally {
      setBusy(false);
    }
  }

  async function sendReaction(id: string) {
    setReactOpen(false);
    try { await room.send('react', { id }); } catch { /* rate limited */ }
  }

  const latestShowdown = game.showdowns.length > 0 ? game.showdowns[game.showdowns.length - 1] : null;
  const showSheet = Boolean(latestShowdown) && (game.phase === 'over' || game.showdowns.length > dismissedShowdown);

  const caller = game.caller;
  const top = game.faceUp[game.faceUp.length - 1] as CardId | undefined;
  const under = game.faceUp[game.faceUp.length - 2] as CardId | undefined;
  const yourTurnShown = game.phase !== 'over' && game.turn === 0;
  const status = game.phase === 'over' ? 'SHOWDOWN' : yourTurnShown ? 'YOUR MOVE' : `${(names[game.turn] ?? 'PLAYER').toUpperCase()} IS CHOOSING`;
  const owedLast = caller !== null && game.finalTurns.includes(0);
  const prompt = game.phase === 'starter' ? 'You deal. Choose a card to put face up and start.'
    : game.phase === 'draw' ? (owedLast ? `Last turn: ${names[caller ?? 0]} stopped the bus. Take the face-up card or draw from the deck.` : 'Take the face-up card or draw from the deck.')
    : selected ? (callable(selected) ? 'Throw it, or throw it and stop the bus.' : 'Throw it and keep the other three.') : 'Choose a card to throw.';
  const lastMove = view.busMoves?.at(-1);
  const lastLine = lastMove ? describeMove(lastMove, names) : '';
  const notice = error || (yourMove ? (lastLine ? `${lastLine} ${prompt}` : prompt) : lastLine || `${names[game.dealer]} deals.`);

  // Absent-player countdown banner (30s warning -> 40s computer plays).
  const now = room.serverNow();
  const clockLeft = view.clock && !view.clock.computer && view.clock.autoAt && view.clock.nudgeAt && now >= view.clock.nudgeAt
    ? Math.max(0, Math.ceil((view.clock.autoAt - now) / 1000))
    : null;

  const kept = hand.length > 3 ? (selected && hand.includes(selected) ? without(hand, selected) : hand.reduce<CardId[]>((best, card) => {
    const rest = without(hand, card);
    return handScore(rest) > handScore(best) ? rest : best;
  }, without(hand, hand[0]))) : hand;
  const keptCaption = hand.length > 3 ? (selected ? 'After this throw' : 'Best three') : 'Your hand';
  const scoreLine = match ? names.map((name, seat) => `${name} ${match.wins[seat] ?? 0}`).join(' · ') : '';

  return <section className="tutorial game-tutorial table-game bus-table" aria-label={`Online Stop the Bus table ${view.code}`}
    data-phase={game.phase} data-turn={game.turn} data-dealer={game.dealer} data-caller={caller ?? ''}>
    <div className={'turn-banner ' + (yourTurnShown ? 'you' : 'computer')}>
      <span className="turn-dot" aria-hidden="true" />
      <span className="turn-status" aria-live="polite" data-testid="turn-status">{status}</span>
      <em className="dealer-chip" aria-label={`Dealer: ${names[game.dealer]}`}>Dealer · {names[game.dealer]}</em>
      <button onClick={() => setReactOpen(true)} aria-label="Say something"><Smiley size={16} weight="bold" /></button>
      <button onClick={() => setRulesOpen(true)}>Rules</button>
      <button onClick={onExit}>Back</button>
    </div>
    {!single && match && <p className="series-strip bus-match-strip" data-testid="bus-match-strip">Game {match.played + (game.phase === 'over' ? 0 : 1)} · {matchLabel(match.type, match.games)} · {scoreLine}</p>}
    {clockLeft !== null && view.clock && <p className="clock-warning" role="status" data-testid="bus-clock">{view.clock.seat === 0 ? `Your move: the computer plays for you in ${clockLeft}s.` : `Waiting for ${names[view.clock.seat]}: the computer plays in ${clockLeft}s.`}</p>}
    <div className={`seat-row seats-${seats - 1}${seats - 1 > 4 ? ' many' : ''}`} role="list" aria-label="Players at the table">
      {names.slice(1).map((name, index) => {
        const seat = index + 1;
        const count = game.hands[seat]?.length ?? 0;
        const playing = game.inHand.includes(seat);
        const turn = game.phase !== 'over' && game.turn === seat && playing;
        const seatInfo = view.seats[seat];
        const state = !playing ? 'Sitting out' : caller === seat ? 'Called the bus!' : seatInfo?.away ? 'Away' : turn ? 'Choosing' : caller !== null && game.finalTurns.includes(seat) ? 'Last turn' : '';
        const bubble = bubbles[seat];
        return <div role="listitem" key={`${name}-${seat}`} data-seat={seat} className={'seat bus-seat' + (turn ? ' turn' : '') + (caller === seat ? ' caller' : '') + (playing ? '' : ' out')} aria-label={`${name}${game.dealer === seat ? ', dealer' : ''}${state ? `, ${state.toLowerCase()}` : ''}`}>
          {bubble && <Bubble id={bubble.id} name={name} n={bubble.n} leaving={bubble.leaving} />}
          <span className="seat-name">{name}{game.dealer === seat && <i className="dealer-pip" title="Dealer">D</i>}</span>
          <span className="seat-fan" aria-hidden="true">{Array.from({ length: count }, (_, i) => <CardImage code="back" key={i} />)}</span>
          <span className="seat-state" aria-hidden="true">{turn && state === 'Choosing' ? <><i className="think-dots"><b /><b /><b /></i>Choosing</> : state || ' '}</span>
        </div>;
      })}
    </div>
    <div className="game-table bus-felt">
      <button className={'draw-pile' + (canDraw('deck') && game.phase === 'draw' ? ' bus-can-draw' : '')} data-testid="bus-deck" onClick={() => void sendMove({ type: 'draw', from: 'deck' })} disabled={!(canDraw('deck') && game.phase === 'draw')} aria-label={`Draw from the deck, ${game.deck.length} left`}>
        <CardImage code="back" />
        <span>Deck · {game.deck.length}</span>
      </button>
      <button className={'discard-pile bus-faceup' + (canDraw('faceUp') && game.phase === 'draw' ? ' bus-can-draw' : '')} data-testid="bus-faceup" data-top={top ?? ''} onClick={() => void sendMove({ type: 'draw', from: 'faceUp' })} disabled={!(canDraw('faceUp') && game.phase === 'draw')} aria-label={top ? `Take the ${label(top)}` : 'Face-up pile, empty'}>
        <span className="bus-pile">
          {under && <span className="bus-under" aria-hidden="true"><CardImage code={under} /></span>}
          {top ? <span key={`top-${game.faceUp.length}-${top}`} className="bus-top"><CardImage code={top} /></span> : <span className="bus-empty" aria-hidden="true" />}
        </span>
        <span>Face up</span>
      </button>
      {caller !== null && <div className="bus-stopped" role="status" data-testid="bus-stopped"><Bus size={16} weight="bold" />Bus stopped by {names[caller]}</div>}
    </div>
    <p className="game-notice" aria-live="polite">{notice}</p>
    <div className={'your-seat bus-your-seat' + (yourTurnShown ? ' turn' : '')} data-seat="0">
      {bubbles[0] && <Bubble id={bubbles[0].id} name="You" n={bubbles[0].n} leaving={bubbles[0].leaving} />}
      {yourTurnShown && <span className="your-move-tag" aria-hidden="true">Your move</span>}
      {game.inHand.includes(0)
        ? <div className="bus-score" data-testid="bus-score"><span>{keptCaption}</span><strong>{scoreText(kept)}</strong>{caller === 0 && <em>You called</em>}</div>
        : <div className="bus-score" data-testid="bus-score"><span>You are out of this play-off</span></div>}
      {choosing && <div className="bus-actions">
        {game.phase === 'starter'
          ? <button className="primary" onClick={() => selected && void sendMove({ type: 'starter', card: selected })} disabled={!selected || busy}>Put down to start</button>
          : <>
            <button className="primary" onClick={() => selected && void sendMove({ type: 'throw', card: selected })} disabled={!selected || busy}>Throw</button>
            {selected && callable(selected) && <button className="primary bus-call" onClick={() => void sendMove({ type: 'throw', card: selected, call: true })} disabled={busy}><Bus size={18} weight="bold" />Throw and stop the bus</button>}
          </>}
      </div>}
      <div className="player-hand bus-hand" style={{ '--n': hand.length } as CSSProperties} aria-label="Your hand">
        {hand.map((card) => <button key={card} data-card={card} onClick={() => choosing && setSelected((current) => (current === card ? null : card))} disabled={!choosing} className={selected === card ? 'selected' : ''} aria-pressed={choosing ? selected === card : undefined} aria-label={`${selected === card ? 'Deselect' : 'Select'} the ${label(card)}`}><CardImage code={card} /></button>)}
      </div>
    </div>

    <CardShower trigger={game.phase === 'over' && game.winner === 0 ? `bus-online-won-${view.code}-${view.gameNo}` : null} />

    <BottomSheet open={showSheet} onOpenChange={(next) => { if (!next && game.phase !== 'over') setDismissedShowdown(game.showdowns.length); }}
      title={game.phase === 'over' ? (game.winner === 0 ? 'You win the game' : `${names[game.winner ?? 0]} wins the game`) : 'A tie at the top'}
      description={game.phase === 'over' ? undefined : 'Only the tied players play on.'} snap={0.86}>
      {latestShowdown && <div className="confirm-sheet bus-sheet" data-testid="bus-showdown">
        <ul className="bus-showdown" aria-label="Every hand">
          {latestShowdown.seats.map((seat, index) => {
            const cards = latestShowdown.hands[index] ?? [];
            const topScore = latestShowdown.top.includes(seat);
            return <li key={`${seat}-${index}`} data-showdown-seat={seat} className={(topScore ? 'top ' : '') + (seat === 0 ? 'me' : '')}>
              <b className="bus-row-name">{topScore && <Crown size={15} weight="fill" aria-label="Top score" />}{names[seat]}{latestShowdown.caller === seat && <em>called</em>}</b>
              <span className="bus-row-cards" aria-label={cards.map(label).join(', ')}>{cards.map((card) => <CardImage key={card} code={card} />)}</span>
              <strong className="bus-row-score">{scoreText(cards)}</strong>
            </li>;
          })}
        </ul>
        {game.phase !== 'over' && <div className="bus-playoff" data-testid="bus-playoff">
          <strong>Play-off: {listNames(latestShowdown.top.map((seat) => names[seat]))}</strong>
          <p>Tied on {latestShowdown.scores[latestShowdown.seats.indexOf(latestShowdown.top[0])]}. Only they play one more hand, and the deal moves one seat to the left.</p>
          <button className="primary" onClick={() => setDismissedShowdown(game.showdowns.length)}>Continue to play-off <ArrowRight size={18} /></button>
        </div>}
        {game.phase === 'over' && <>
          {!single && match && <p className="bus-match-score" data-testid="bus-match-score">{match.winner !== null ? `${match.winner === 0 ? 'You win' : `${names[match.winner]} wins`} the match. ` : ''}Match score: {scoreLine}</p>}
          {view.you.host
            ? (!single && match && match.winner === null
              ? <button className="primary" disabled={busy} onClick={() => void sendAgain()}>Next game <ArrowRight size={18} /></button>
              : <button className="primary" disabled={busy} onClick={() => void sendAgain()}><ArrowCounterClockwise size={18} />Play again</button>)
            : <p className="lobby-note center" role="status">Waiting for the host to deal the next game…</p>}
          <button className="secondary" onClick={onLeave}>Leave table</button>
        </>}
      </div>}
    </BottomSheet>

    <BottomSheet open={rulesOpen} onOpenChange={setRulesOpen} title="Stop the Bus rules" description="Your game waits while you read." snap={0.86}>
      {rulesOpen && <div className="bus-rules in-sheet"><BusRulesSteps /><button className="primary" onClick={() => setRulesOpen(false)}>Back to the table</button></div>}
    </BottomSheet>

    <ReactionSheet open={reactOpen} onOpenChange={setReactOpen} onPick={(id) => void sendReaction(id)} />
  </section>;
}
