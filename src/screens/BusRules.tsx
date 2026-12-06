import type { ReactNode } from 'react';
import { Bus, CaretLeft } from '@phosphor-icons/react';
import { CardImage, FeltHeader } from '../components/ui';

/** A row of real cards with what they score, as each step's example. */
function Hand({ cards, score, note }: { cards: string[]; score?: string; note?: string }) {
  return <div className="bus-rules-hand">
    <span className="bus-rules-cards">{cards.map((code) => <CardImage key={code} code={code} />)}</span>
    {(score || note) && <span className="bus-rules-score">{score && <strong>{score}</strong>}{note && <small>{note}</small>}</span>}
  </div>;
}

type Step = { title: string; body: ReactNode; example?: ReactNode };

/**
 * The rules of Stop the Bus as a short story, step by step. The wording follows docs/RULES-RULINGS.md rulings 39 to 50
 * and the engine in src/stopbus/; change all three together, and only with the owner's say-so.
 */
const STEPS: readonly Step[] = [
  {
    title: 'The deal',
    body: <><p>Two to eight players and one ordinary 52-card deck, no jokers. Everyone gets three cards. The dealer gets four.</p>
      <p>The dealer puts any one of their four face up to start the face-up pile. The lowest is common, but it is the dealer’s choice, and it counts as the dealer’s turn. The rest of the deck sits face down beside it.</p></>,
    example: <Hand cards={['9C', 'KD', '4S', 'AH']} note="The dealer’s four. Putting down the 4 of spades starts the pile." />,
  },
  {
    title: 'What the cards are worth',
    body: <p>An ace is worth 11. Kings, queens, jacks and tens are worth 10. Two to nine are worth what they say.</p>,
    example: <Hand cards={['AS', 'KH', '10D', '7C']} note="11, 10, 10 and 7" />,
  },
  {
    title: 'Only one suit counts',
    body: <><p>Your hand scores its best single-suit total. Cards in your other suits count for nothing, and three of a kind means nothing either.</p>
      <p>The best hand there is scores 31: an ace and two ten-cards, all in one suit.</p></>,
    example: <div className="bus-rules-examples">
      <Hand cards={['AH', 'KH', '5C']} score="21" note="Ace and king of hearts. The 5 of clubs does not count." />
      <Hand cards={['7S', '7H', '7D']} score="7" note="Three of a kind means nothing." />
      <Hand cards={['AS', 'KS', 'QS']} score="31" note="Perfect." />
    </div>,
  },
  {
    title: 'A turn',
    body: <><p>Play goes round from the dealer’s left. On your turn take either the top face-up card or the top card of the deck, then throw any one card face up, so you hold three again.</p>
      <p>You may throw back the very card you just took. Nobody may look below the top card of either pile.</p></>,
    example: <Hand cards={['AH', 'KH', '5C', '9H']} note="Take the 9 of hearts, throw the 5 of clubs: 30." />,
  },
  {
    title: 'Stop the bus',
    body: <><p>After you draw and throw, you may call “Stop the bus” if your hand scores 21 or more.</p>
      <p>Nobody may call until every player has had at least one turn, and the dealer’s starter card counts as the dealer’s turn. Holding 31 does not win on its own: you still have to call.</p></>,
  },
  {
    title: 'The last turns',
    body: <p>Once the bus is stopped, every other player gets exactly one more turn: draw and throw. The caller does not. Then everyone shows their hand.</p>,
  },
  {
    title: 'The showdown',
    body: <p>The highest score wins the game. A caller who is beaten simply loses; there is no extra penalty.</p>,
    example: <div className="bus-rules-examples">
      <Hand cards={['QD', 'JD', '2D']} score="22" note="The caller stopped the bus on 22." />
      <Hand cards={['AC', '9C', '4C']} score="24" note="Took the 9 of clubs on the last turn, and wins." />
    </div>,
  },
  {
    title: 'Play-offs',
    body: <><p>There are no draws. If two or more players tie for the top score, only those tied play another hand as a play-off, and everyone else is out of that game.</p>
      <p>The deal moves one seat to the left for each play-off hand, and play-offs repeat until one player wins. Only the play-off winner wins the game. This applies with two players too.</p></>,
  },
  {
    title: 'When the deck runs out',
    body: <p>Turn the face-up pile over to make a new deck, leaving the last card thrown face up.</p>,
  },
  {
    title: 'Games and matches',
    body: <p>One hand, plus any play-offs, is one game, and every game has exactly one winner. Play a single game, first to 1 to 5 wins, or best of 1, 3, 5, 7 or 9 games, as in Switch.</p>,
  },
];

type Props = { backLabel: string; onBack: () => void; onPlay?: () => void };

/** The steps alone, so the table can show them in a sheet without leaving the game. */
export function BusRulesSteps() {
  return <ol className="bus-rules-steps">
    {STEPS.map((step, index) => <li key={step.title}>
      <h2><span className="bus-rules-num" aria-hidden="true">{index + 1}</span>{step.title}</h2>
      {step.body}
      {step.example}
    </li>)}
  </ol>;
}

/** STOP THE BUS rules: a small side game in the box, under Home. */
export default function BusRules({ backLabel, onBack, onPlay }: Props) {
  return <section className="bus-rules" data-testid="bus-rules" aria-labelledby="bus-rules-title">
    <button className="text-link back-link" onClick={onBack}><CaretLeft size={15} weight="bold" />{backLabel}</button>
    <FeltHeader compact id="bus-rules-title" title="Stop the Bus" intro="A quick side game in the box: three cards, one suit, and 31 is perfect." cards={['AS', 'KS', 'QS']} />
    <BusRulesSteps />
    {onPlay && <button className="primary bus-rules-play" onClick={onPlay}><Bus size={20} weight="bold" />Play Stop the Bus</button>}
  </section>;
}
