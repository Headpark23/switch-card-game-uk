import { roomPhoto, type RoomVibeId } from '../switch/store/cardBack';

export default function RoomBackdrop({ vibe, active }: { vibe: RoomVibeId; active: boolean }) {
  if (!active) return null;
  return (
    <div className="room-backdrop room-photo" aria-hidden="true">
      <img key={vibe} src={roomPhoto(vibe)} alt="" draggable={false} />
    </div>
  );
}
