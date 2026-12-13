import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowCounterClockwise, ArrowRight, Bus, Crown } from '@phosphor-icons/react';
import type { ComputerLevel } from '../switch/ai/ai';
import type { RandomSource } from '../switch/engine/types';
import { cardIdLabel } from '../switch/engine/cards';
import { matchLabel } from '../switch/formats/series';
import { paceIsHuman } from '../switch/stats/presentation';
import { updateClub } from '../switch/store/clubStore';
import { ensureMe } from '../switch/store/computerLog';
import { applyBusAction, busLegalMoves, createBus } from '../stopbus/rules';
import { bestSuit, handScore } from '../stopbus/score';
import { chooseBusAction, rememberBusAction, type BusMemory } from '../stopbus/ai';
import { matchWinner, nextDealer, type BusMatch } from '../stopbus/match';
import { addBusGame, type BusGame } from '../stopbus/store';
import type { BusAction, BusShowdown, BusState, CardId } from '../stopbus/types';
import { cue } from '../services/feedback';
import { CardImage, CardShower, OpponentPortrait, suitNames } from '../components/ui';
import { BottomSheet } from '../mobile';

export interface BusSetup {
  readonly computers: readonly string[];
  readonly level: ComputerLevel;
  readonly match: BusMatch;
}

type Props = { setup: BusSetup; onExit: () => void; onRules: () => void };

/**
 * Seeded deals for the automated tests (`?busSeed=N`), read only by the dev server and the framed test build, the
 * same way the Switch table reads `?testDeck`. Production builds always shuffle with Math.random.
 */
function testSeed(): number | null {
  if (!(import.meta.env.DEV || import.meta.env.VITE_SWITCH_FRAME === '1')) return null;
  try {
    const raw = new URLSearchParams(window.location.search).get('busSeed');
    const seed = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(seed) ? Math.floor(seed) : null;
  } catch { return null; }
}

function seededRandom(seed: number): RandomSource {
  // Spread neighbouring seeds apart first, so seeds 1, 2, 3 do not deal alike.
  let state = Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function prefersReducedMotion(): boolean {
  try { return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; } catch { return false; }
}

/** How long each part of a computer's turn is shown. A person sees at least two seconds a turn; automated runs go fast. */
type Pace = { think: number; throwGap: number; flight: number; callPause: number; showdown: number };
const HUMAN_PACE: Pace = { think: 1000, throwGap: 1100, flight: 420, callPause: 1600, showdown: 900 };
const TEST_PACE: Pace = { think: 120, throwGap: 120, flight: 90, callPause: 120, showdown: 80 };

/** One game of a match: its own shuffle (seeded in tests), its first deal and when it started. */
type Deal = { number: number; id: string; random: RandomSource; first: BusState; startedAt: number };

function newDeal(number: number, seats: number, dealer: number | null, seed: number | null): Deal {
  const random = seed === null ? Math.random : seededRandom(seed + number * 7919);
  const first = createBus(seats, dealer ?? Math.floor(random() * seats), random);
  return { number, id: `bus-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, random, first, startedAt: Date.now() };
}

const newMatchId = () => `busmatch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "Hearts 24": the suit that counts and its total. */
const scoreText = (cards: readonly CardId[]) => `${capital(suitNames[bestSuit(cards)])} ${handScore(cards)}`;
const label = (card: CardId) => cardIdLabel(card).toLowerCase();
const without = (cards: readonly CardId[], card: CardId) => cards.filter((other) => other !== card);
const listNames = (list: readonly string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

/** A showdown waiting on the sheet, with the seats it was played between and the state it leads to (over, or a play-off). */
type Held = { record: BusShowdown; seats: readonly number[]; next: BusState };
/** A card on the move: drawn from a pile to a seat, or thrown from a seat onto the face-up pile. */
type Motion = { id: number; kind: 'draw' | 'throw'; seat: number; from?: 'deck' | 'faceUp'; card: CardId | 'back' };

export default function BusTable({ setup, onExit, onRules }: Props) {
  const seats = setup.computers.length + 1;
  const names = useMemo(() => ['You', ...setup.computers], [setup.computers]);
  const single = setup.match.games === 1;
  const seed = useMemo(testSeed, []);
  const pace = useMemo<Pace>(() => {
    const base = paceIsHuman() ? HUMAN_PACE : TEST_PACE;
    return prefersReducedMotion() ? { ...base, flight: 0 } : base;
  }, []);

  const [deal, setDeal] = useState<Deal>(() => newDeal(0, seats, null, seed));
  const [game, setGame] = useState<BusState>(() => deal.first);
  const [held, setHeld] = useState<Held | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selected, setSelected] = useState<CardId | null>(null);
  const [line, setLine] = useState('');
  const [motion, setMotion] = useState<Motion | null>(null);
  /** The seat whose card is still in the air. Until it lands, that seat keeps the turn on screen and its card count is the old one. */
  const [landing, setLanding] = useState<{ id: number; seat: number; kind: 'draw' | 'throw' } | null>(null);
  /** Every throw (the starter included) by seat, this game: what the table saw, in order. */
  const [throws, setThrows] = useState<number[]>([]);
  const [wins, setWins] = useState<number[]>(() => Array.from({ length: seats }, () => 0));

  const gameRef = useRef(game);
  const dealRef = useRef(deal);
  dealRef.current = deal;
  const memory = useRef<BusMemory | undefined>(undefined);
  const drawLine = useRef('');
  const pauseNext = useRef(false);
  const motionId = useRef(0);
  const callScore = useRef<number | undefined>(undefined);
  /** The seats dealt in at each showdown, matching `game.showdowns` one for one. */
  const showdownSeats = useRef<number[][]>([]);
  const logged = useRef<string | null>(null);
  const matchId = useRef(newMatchId());
  const sectionRef = useRef<HTMLElement>(null);
  const flyRef = useRef<HTMLSpanElement>(null);
  const topRef = useRef<HTMLSpanElement>(null);

  function commit(state: BusState) {
    gameRef.current = state;
    setGame(state);
  }

  /** Saves the finished game once, under the player who is "me", and counts the win towards the match. */
  function finish(over: BusState) {
    const current = dealRef.current;
    if (logged.current === current.id || over.winner === null) return;
    logged.current = current.id;
    let called = false; let caughtOut = false; let held31 = false; let playoffs = 0;
    over.showdowns.forEach((showdown, index) => {
      const mine = (showdownSeats.current[index] ?? []).indexOf(0);
      if (mine < 0) return;
      if (index > 0) playoffs += 1;
      if (showdown.scores[mine] === 31) held31 = true;
      if (showdown.caller === 0) {
        called = true;
        if (showdown.scores.some((other) => other > showdown.scores[mine])) caughtOut = true;
      }
    });
    const record: Omit<BusGame, 'playerId'> = {
      id: current.id,
      playedAt: new Date().toISOString(),
      opponents: seats - 1,
      level: setup.level,
      won: over.winner === 0,
      ...(single ? {} : { matchId: matchId.current, match: { type: setup.match.type, games: setup.match.games } }),
      called,
      ...(called && callScore.current !== undefined ? { callScore: callScore.current } : {}),
      caughtOut,
      held31,
      playoffs,
      rivals: [...setup.computers],
      seconds: Math.max(0, Math.round((Date.now() - current.startedAt) / 1000)),
      showdowns: over.showdowns.map((showdown, index) => {
        const at = showdownSeats.current[index] ?? [];
        return { names: at.map((seat) => names[seat]), scores: [...showdown.scores], ...(showdown.caller !== null ? { callerName: names[showdown.caller] } : {}) };
      }),
    };
    updateClub((extensions) => {
      const ensured = ensureMe(extensions);
      return addBusGame(ensured.extensions, { ...record, playerId: ensured.me.id });
    });
    const winner = over.winner;
    setWins((current) => current.map((count, seat) => (seat === winner ? count + 1 : count)));
    cue(winner === 0 ? 'win' : 'bad');
  }

  /** Every move goes through here, yours and the computers': remembered for the computers, applied, then shown. */
  function act(action: BusAction) {
    const before = gameRef.current;
    const seat = before.turn;
    const who = names[seat];
    memory.current = rememberBusAction(memory.current, before, action);
    const after = applyBusAction(before, action, dealRef.current.random);
    motionId.current += 1;

    if (action.type === 'draw') {
      const taken = action.from === 'faceUp' ? before.faceUp[before.faceUp.length - 1] : after.hands[seat][after.hands[seat].length - 1];
      drawLine.current = action.from === 'faceUp' ? `${who} took the ${label(taken)}` : seat === 0 ? `You drew the ${label(taken)}` : `${who} drew from the deck`;
      setMotion({ id: motionId.current, kind: 'draw', seat, from: action.from, card: action.from === 'faceUp' ? taken : 'back' });
      if (pace.flight > 0) setLanding({ id: motionId.current, seat, kind: 'draw' });
      setLine(seat === 0 ? `${drawLine.current}.` : `${drawLine.current}…`);
      cue('draw');
      commit(after);
      return;
    }

    setMotion({ id: motionId.current, kind: 'throw', seat, card: action.card });
    if (pace.flight > 0) setLanding({ id: motionId.current, seat, kind: 'throw' });
    setThrows((list) => [...list, seat]);
    const calling = action.type === 'throw' && action.call === true;
    pauseNext.current = calling;
    if (action.type === 'starter') setLine(`${who} put down the ${label(action.card)} to start.`);
    else setLine(`${drawLine.current ? `${drawLine.current} and` : who} threw the ${label(action.card)}${calling ? ', and stopped the bus!' : '.'}`);
    drawLine.current = '';
    if (calling) {
      if (seat === 0) callScore.current = handScore(after.hands[0]);
      cue('good');
    } else cue('play');

    if (after.showdowns.length > before.showdowns.length) {
      // The hand is over: show the table as it stands after this throw, and hold the result (or the play-off deal) for the sheet.
      showdownSeats.current = [...showdownSeats.current, [...before.inHand]];
      const view: BusState = { ...before, hands: before.hands.map((cards, index) => (index === seat ? without(cards, action.card) : cards)), faceUp: [...before.faceUp, action.card], phase: 'showdown', finalTurns: [] };
      commit(view);
      setHeld({ record: after.showdowns[after.showdowns.length - 1], seats: [...before.inHand], next: after });
      if (after.phase === 'over') finish(after);
      return;
    }
    commit(after);
  }

  // The computers take their turns one after another: a pause to choose, the draw, a pause, then the throw.
  useEffect(() => {
    if (held || landing || game.turn === 0) return;
    if (game.phase !== 'starter' && game.phase !== 'draw' && game.phase !== 'throw') return;
    // The dealer's starter is a whole turn (STARTER_IS_A_TURN), so it takes as long as a draw and a throw.
    const delay = game.phase === 'throw' ? pace.throwGap : game.phase === 'starter' ? pace.think + pace.throwGap : pace.think + (pauseNext.current ? pace.callPause : 0);
    const timer = window.setTimeout(() => {
      const now = gameRef.current;
      if (now !== game) return;
      pauseNext.current = false;
      act(chooseBusAction(now, setup.level, dealRef.current.random, memory.current));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [game, held, landing, pace, setup.level]);

  // The next player only takes over once the card in the air has landed.
  useEffect(() => {
    if (!landing) return;
    const timer = window.setTimeout(() => setLanding((current) => (current?.id === landing.id ? null : current)), pace.flight);
    return () => window.clearTimeout(timer);
  }, [landing, pace]);

  // The showdown sheet opens a moment after the last card lands, so the last throw is seen first.
  useEffect(() => {
    if (!held) { setSheetOpen(false); return; }
    const timer = window.setTimeout(() => setSheetOpen(true), pace.showdown);
    return () => window.clearTimeout(timer);
  }, [held, pace]);

  // A card on the move: a drawn card slides from its pile to the seat; a thrown card lands on the face-up pile from its seat.
  useLayoutEffect(() => {
    if (!motion || pace.flight <= 0) return;
    const section = sectionRef.current;
    const seatEl = motion.seat === 0 ? section?.querySelector<HTMLElement>('.bus-hand') : section?.querySelector<HTMLElement>(`[data-seat="${motion.seat}"]`);
    const el = motion.kind === 'draw' ? flyRef.current : topRef.current;
    if (!section || !seatEl || !el) return;
    const card = el.getBoundingClientRect();
    const spot = seatEl.getBoundingClientRect();
    const scale = card.width / (el.offsetWidth || 1) || 1;
    const dx = (spot.left + spot.width / 2 - (card.left + card.width / 2)) / scale;
    const dy = (spot.top + spot.height / 2 - (card.top + card.height / 2)) / scale;
    const frames = motion.kind === 'draw'
      ? [{ transform: 'translate(0, 0) scale(1)', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: 0 }]
      : [{ transform: `translate(${dx}px, ${dy}px) rotate(${motion.seat === 0 ? -8 : 10}deg) scale(.6)`, opacity: 0.9 }, { transform: 'none', opacity: 1 }];
    const animation = el.animate(frames, { duration: pace.flight, easing: 'cubic-bezier(.22,.7,.3,1)', fill: 'both' });
    return () => animation.cancel();
  }, [motion?.id, pace.flight]);

  function startGame(number: number, dealer: number | null) {
    const next = newDeal(number, seats, dealer, seed);
    dealRef.current = next;
    setDeal(next);
    commit(next.first);
    memory.current = undefined;
    drawLine.current = '';
    pauseNext.current = false;
    callScore.current = undefined;
    showdownSeats.current = [];
    setHeld(null); setSelected(null); setLine(''); setMotion(null); setLanding(null); setThrows([]);
  }

  function dealPlayoff() {
    if (!held || held.next.phase === 'over') return;
    // A play-off is a fresh hand: the computers remember nothing from the last one.
    memory.current = undefined;
    drawLine.current = '';
    commit(held.next);
    setHeld(null); setSelected(null); setLine(''); setMotion(null); setLanding(null);
  }

  const nextGame = () => startGame(deal.number + 1, nextDealer(deal.first.dealer, seats));
  const playAgain = () => {
    matchId.current = newMatchId();
    setWins(Array.from({ length: seats }, () => 0));
    startGame(deal.number + 1, null);
  };

  const legal = useMemo(() => busLegalMoves(game), [game]);
  const yourMove = !held && !landing && game.turn === 0 && (game.phase === 'starter' || game.phase === 'draw' || game.phase === 'throw');
  const canDraw = (from: 'deck' | 'faceUp') => yourMove && legal.some((move) => move.type === 'draw' && move.from === from);
  const callable = (card: CardId) => yourMove && legal.some((move) => move.type === 'throw' && move.card === card && move.call === true);
  // Your drawn card joins the hand when it arrives.
  const hand = landing?.kind === 'draw' && landing.seat === 0 ? game.hands[0].slice(0, -1) : game.hands[0];
  const choosing = yourMove && (game.phase === 'starter' || game.phase === 'throw');

  function draw(from: 'deck' | 'faceUp') {
    if (!canDraw(from) || game.phase !== 'draw') return;
    setSelected(null);
    act({ type: 'draw', from });
  }

  function choose(card: CardId) {
    if (!choosing) return;
    setSelected((current) => (current === card ? null : card));
  }

  function putDown() {
    if (!yourMove || game.phase !== 'starter' || !selected || !hand.includes(selected)) return;
    setSelected(null);
    act({ type: 'starter', card: selected });
  }

  function throwSelected(call: boolean) {
    if (!yourMove || game.phase !== 'throw' || !selected || !hand.includes(selected)) return;
    if (call && !callable(selected)) return;
    setSelected(null);
    act({ type: 'throw', card: selected, ...(call ? { call: true } : {}) });
  }

  const active = landing ? landing.seat : game.turn;
  const yourTurnShown = !held && active === 0;
  const caller = game.caller;
  const top = game.faceUp[game.faceUp.length - 1] as CardId | undefined;
  const under = game.faceUp[game.faceUp.length - 2] as CardId | undefined;
  const status = held ? 'SHOWDOWN' : yourTurnShown ? 'YOUR MOVE' : landing ? `${names[active].toUpperCase()} ${landing.kind === 'draw' ? 'DRAWS' : 'THROWS'}` : `${names[active].toUpperCase()} IS CHOOSING`;
  const owedLast = caller !== null && game.finalTurns.includes(0);
  const prompt = game.phase === 'starter' ? 'You deal. Choose a card to put face up and start.'
    : game.phase === 'draw' ? (owedLast ? `Last turn: ${names[caller ?? 0]} stopped the bus. Take the face-up card or draw from the deck.` : 'Take the face-up card or draw from the deck.')
    : selected ? (callable(selected) ? 'Throw it, or throw it and stop the bus.' : 'Throw it and keep the other three.') : 'Choose a card to throw.';
  // On your move the last thing that happened stays in view, followed by what you can do now.
  const notice = yourMove ? (line ? `${line} ${prompt}` : prompt) : line || `${names[game.dealer]} deals.`;
  const kept = hand.length > 3 ? (selected && hand.includes(selected) ? without(hand, selected) : hand.reduce<CardId[]>((best, card) => {
    const rest = without(hand, card);
    return handScore(rest) > handScore(best) ? rest : best;
  }, without(hand, hand[0]))) : hand;
  const keptCaption = hand.length > 3 ? (selected ? 'After this throw' : 'Best three') : 'Your hand';

  const over = held?.next.phase === 'over' ? held.next : null;
  const played = wins.reduce((sum, count) => sum + count, 0);
  const champion = over ? matchWinner(wins, setup.match, played) : null;
  const scoreLine = names.map((name, seat) => `${name} ${wins[seat]}`).join(' · ');

  return <section ref={sectionRef} className="tutorial game-tutorial table-game bus-table" aria-label={`Stop the Bus against ${seats === 2 ? 'the computer' : `${seats - 1} computers`}`}
    data-phase={game.phase} data-turn={game.turn} data-dealer={game.dealer} data-caller={caller ?? ''} data-throws={throws.join(' ')} data-busy={held || landing ? 'yes' : 'no'} data-active={held ? '' : active}>
    <div className={'turn-banner ' + (yourTurnShown ? 'you' : 'computer')}>
      <span className="turn-dot" aria-hidden="true" />
      <span className="turn-status" aria-live="polite" data-testid="turn-status">{status}</span>
      <em className="dealer-chip" aria-label={`Dealer: ${names[game.dealer]}`}>Dealer · {names[game.dealer]}</em>
      <button onClick={onRules}>Rules</button>
      <button onClick={onExit}>Back</button>
    </div>
    {!single && <p className="series-strip bus-match-strip" data-testid="bus-match-strip">Game {deal.number + 1} · {matchLabel(setup.match.type, setup.match.games)} · {scoreLine}</p>}
    <div className={`seat-row seats-${seats - 1}${seats - 1 > 4 ? ' many' : ''}`} role="list" aria-label="Players at the table">
      {names.slice(1).map((name, index) => {
        const seat = index + 1;
        const count = game.hands[seat].length - (landing?.kind === 'draw' && landing.seat === seat ? 1 : 0);
        const playing = game.inHand.includes(seat);
        const turn = !held && active === seat && playing;
        const state = !playing ? 'Sitting out' : caller === seat ? 'Called the bus!' : turn && !landing ? 'Choosing' : caller !== null && game.finalTurns.includes(seat) ? 'Last turn' : '';
        return <div role="listitem" key={name} data-seat={seat} className={'seat bus-seat' + (turn ? ' turn' : '') + (caller === seat ? ' caller' : '') + (playing ? '' : ' out')} aria-label={`${name}${game.dealer === seat ? ', dealer' : ''}${state ? `, ${state.toLowerCase()}` : ''}`}>
          <span className="seat-name"><OpponentPortrait name={name} size="sm" />{name}{game.dealer === seat && <i className="dealer-pip" title="Dealer">D</i>}</span>
          <span className="seat-fan" aria-hidden="true">{Array.from({ length: count }, (_, i) => <CardImage code="back" key={i} />)}</span>
          <span className="seat-state" aria-hidden="true">{turn && state === 'Choosing' ? <><i className="think-dots"><b /><b /><b /></i>Choosing</> : state || ' '}</span>
        </div>;
      })}
    </div>
    <div className="game-table bus-felt">
      <button className={'draw-pile' + (canDraw('deck') && game.phase === 'draw' ? ' bus-can-draw' : '')} data-testid="bus-deck" onClick={() => draw('deck')} disabled={!(canDraw('deck') && game.phase === 'draw')} aria-label={`Draw from the deck, ${game.deck.length} left`}>
        <CardImage code="back" />
        {motion?.kind === 'draw' && motion.from === 'deck' && pace.flight > 0 && <span ref={flyRef} key={`fly-${motion.id}`} className="bus-flier" aria-hidden="true"><CardImage code="back" /></span>}
        <span>Deck · {game.deck.length}</span>
      </button>
      <button className={'discard-pile bus-faceup' + (canDraw('faceUp') && game.phase === 'draw' ? ' bus-can-draw' : '')} data-testid="bus-faceup" data-top={top ?? ''} onClick={() => draw('faceUp')} disabled={!(canDraw('faceUp') && game.phase === 'draw')} aria-label={top ? `Take the ${label(top)}` : 'Face-up pile, empty'}>
        <span className="bus-pile">
          {under && <span className="bus-under" aria-hidden="true"><CardImage code={under} /></span>}
          {top ? <span ref={topRef} key={`top-${game.faceUp.length}-${top}`} className="bus-top"><CardImage code={top} /></span> : <span className="bus-empty" aria-hidden="true" />}
          {motion?.kind === 'draw' && motion.from === 'faceUp' && motion.card !== 'back' && pace.flight > 0 && <span ref={flyRef} key={`fly-${motion.id}`} className="bus-flier" aria-hidden="true"><CardImage code={motion.card} /></span>}
        </span>
        <span>Face up</span>
      </button>
      {caller !== null && <div className="bus-stopped" role="status" data-testid="bus-stopped"><Bus size={16} weight="bold" />Bus stopped by {names[caller]}</div>}
    </div>
    <p className="game-notice" aria-live="polite">{notice}</p>
    <div className={'your-seat bus-your-seat' + (yourTurnShown ? ' turn' : '')} data-seat="0">
      {yourTurnShown && <span className="your-move-tag" aria-hidden="true">Your move</span>}
      {game.inHand.includes(0)
        ? <div className="bus-score" data-testid="bus-score"><span>{keptCaption}</span><strong>{scoreText(kept)}</strong>{caller === 0 && <em>You called</em>}</div>
        : <div className="bus-score" data-testid="bus-score"><span>You are out of this play-off</span></div>}
      {choosing && <div className="bus-actions">
        {game.phase === 'starter'
          ? <button className="primary" onClick={putDown} disabled={!selected}>Put down to start</button>
          : <>
            <button className="primary" onClick={() => throwSelected(false)} disabled={!selected}>Throw</button>
            {selected && callable(selected) && <button className="primary bus-call" onClick={() => throwSelected(true)}><Bus size={18} weight="bold" />Throw and stop the bus</button>}
          </>}
      </div>}
      <div className="player-hand bus-hand" style={{ '--n': hand.length } as CSSProperties} aria-label="Your hand">
        {hand.map((card) => <button key={card} data-card={card} onClick={() => choose(card)} disabled={!choosing} className={selected === card ? 'selected' : ''} aria-pressed={choosing ? selected === card : undefined} aria-label={`${selected === card ? 'Deselect' : 'Select'} the ${label(card)}`}><CardImage code={card} /></button>)}
      </div>
    </div>
    <CardShower trigger={sheetOpen && over?.winner === 0 ? `bus-won-${deal.id}` : null} />
    <BottomSheet open={sheetOpen && !!held} onOpenChange={() => { /* the sheet closes only through its buttons */ }}
      title={over ? (over.winner === 0 ? 'You win the game' : `${names[over.winner ?? 0]} wins the game`) : 'A tie at the top'}
      description={over ? undefined : 'Only the tied players play on.'} snap={0.86}>
      {held && <div className="confirm-sheet bus-sheet" data-testid="bus-showdown">
        <ul className="bus-showdown" aria-label="Every hand">
          {held.seats.map((seat, index) => {
            const cards = held.record.hands[index];
            const topScore = held.record.top.includes(seat);
            return <li key={seat} data-showdown-seat={seat} className={(topScore ? 'top ' : '') + (seat === 0 ? 'me' : '')}>
              <b className="bus-row-name">{topScore && <Crown size={15} weight="fill" aria-label="Top score" />}{names[seat]}{held.record.caller === seat && <em>called</em>}</b>
              <span className="bus-row-cards" aria-label={cards.map(label).join(', ')}>{cards.map((card) => <CardImage key={card} code={card} />)}</span>
              <strong className="bus-row-score">{scoreText(cards)}</strong>
            </li>;
          })}
        </ul>
        {!over && <div className="bus-playoff" data-testid="bus-playoff">
          <strong>Play-off: {listNames(held.record.top.map((seat) => names[seat]))}</strong>
          <p>Tied on {held.record.scores[held.seats.indexOf(held.record.top[0])]}. Only they play one more hand, and the deal moves one seat to the left.</p>
          <button className="primary" onClick={dealPlayoff}>Deal the play-off <ArrowRight size={18} /></button>
        </div>}
        {over && <>
          {!single && <p className="bus-match-score" data-testid="bus-match-score">{champion !== null ? `${champion === 0 ? 'You win' : `${names[champion]} wins`} the match. ` : ''}Match score: {scoreLine}</p>}
          {!single && champion === null
            ? <button className="primary" onClick={nextGame}>Next game <ArrowRight size={18} /></button>
            : <>
              <button className="primary" onClick={playAgain}><ArrowCounterClockwise size={18} />Play again</button>
              <button className="secondary" onClick={onExit}>Back to Play</button>
            </>}
        </>}
      </div>}
    </BottomSheet>
  </section>;
}
