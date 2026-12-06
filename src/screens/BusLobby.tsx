import { FeltHeader } from '../components/ui';
import BusSetupPanel from './BusSetupPanel';
import type { BusSetup } from './BusTable';

type Props = {
  onStart: (setup: BusSetup) => void;
  onRules: () => void;
};

/** STOP THE BUS tab: dedicated home for the game, with table setup and rules right on the page. */
export default function BusLobby({ onStart, onRules }: Props) {
  return <section className="bus-lobby" data-testid="bus-lobby" aria-labelledby="bus-lobby-title">
    <FeltHeader
      compact
      id="bus-lobby-title"
      title="Stop the Bus."
      intro="Three cards, one suit, 31 is perfect. Play against 1 to 7 computers — single game or a match. Kept separate from your Switch record."
      cards={['AS', 'KS', 'QS']}
    />
    <BusSetupPanel onStart={onStart} onRules={onRules} />
  </section>;
}
