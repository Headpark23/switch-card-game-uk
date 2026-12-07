import { ArrowRight, UsersThree } from '@phosphor-icons/react';
import { FeltHeader } from '../components/ui';
import { loadSeat } from '../switch/sync/onlineRoom';
import BusSetupPanel from './BusSetupPanel';
import type { BusSetup } from './BusTable';

type Props = {
  onStart: (setup: BusSetup) => void;
  onRules: () => void;
  onFriends: () => void;
};

/** STOP THE BUS tab: dedicated home for the game, with Play with friends, computer table setup, and rules. */
export default function BusLobby({ onStart, onRules, onFriends }: Props) {
  const kept = loadSeat();
  return <section className="bus-lobby" data-testid="bus-lobby" aria-labelledby="bus-lobby-title">
    <FeltHeader
      compact
      id="bus-lobby-title"
      title="Stop the Bus."
      intro="Three cards, one suit, 31 is perfect. Play against 1 to 7 computers or online with friends — single game or a match."
      cards={['AS', 'KS', 'QS']}
    />
    <button className="friends-entry" onClick={onFriends} data-testid="bus-friends">
      <UsersThree size={24} weight="fill" />
      <span>
        <strong>{kept ? `Back to your table (${kept.code})` : 'Play with friends'}</strong>
        <small>{kept ? 'Your friends and family are waiting.' : 'A private Stop the Bus table for 2 to 8 players, anywhere. Start one or join with a code.'}</small>
      </span>
      <ArrowRight size={16} />
    </button>
    <BusSetupPanel onStart={onStart} onRules={onRules} />
  </section>;
}
