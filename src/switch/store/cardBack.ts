import { useEffect, useState } from 'react';

export type CardBackId = 'mayfair' | 'crimson' | 'deco' | 'bus' | 'classic';

export const CARD_BACKS: readonly { id: CardBackId; name: string; src: string }[] = [
  { id: 'mayfair', name: 'Mayfair Gold', src: '/images/cards/back-mayfair.webp' },
  { id: 'crimson', name: 'Royal Crimson', src: '/images/cards/back-crimson.webp' },
  { id: 'deco', name: 'Art Deco', src: '/images/cards/back-deco.webp' },
  { id: 'bus', name: 'London Bus', src: '/images/cards/back-bus.webp' },
  { id: 'classic', name: 'Classic Club', src: '/images/cards/back.webp' },
];

const KEY = 'switchCardBack';
const EVENT = 'switch-card-back-change';

export function readCardBack(): CardBackId {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw && CARD_BACKS.some((entry) => entry.id === raw)) return raw as CardBackId;
  } catch { /* private mode */ }
  return 'mayfair';
}

export function saveCardBack(id: CardBackId): void {
  try {
    window.localStorage.setItem(KEY, id);
    window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));
  } catch { /* ignore */ }
}

export function cardBackSrc(id: CardBackId = readCardBack()): string {
  return CARD_BACKS.find((entry) => entry.id === id)?.src ?? '/images/cards/back-mayfair.webp';
}

export function useCardBack(): CardBackId {
  const [back, setBack] = useState<CardBackId>(() => readCardBack());
  useEffect(() => {
    const onChange = () => setBack(readCardBack());
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, []);
  return back;
}


export type TableFeltId = 'emerald' | 'burgundy' | 'navy' | 'obsidian';

export const TABLE_FELTS: readonly { id: TableFeltId; name: string; swatch: string }[] = [
  { id: 'emerald', name: 'Mayfair Emerald', swatch: 'radial-gradient(circle at 35% 30%, #1e845d, #063827)' },
  { id: 'burgundy', name: 'Claret Velvet', swatch: 'radial-gradient(circle at 35% 30%, #8c2329, #3b0b10)' },
  { id: 'navy', name: 'Midnight Club', swatch: 'radial-gradient(circle at 35% 30%, #244a75, #0a1b33)' },
  { id: 'obsidian', name: 'Obsidian Gold', swatch: 'radial-gradient(circle at 35% 30%, #3a403d, #121514)' },
];

const FELT_KEY = 'switchTableFelt';
const FELT_EVENT = 'switch-table-felt-change';

export function readTableFelt(): TableFeltId {
  try {
    const raw = window.localStorage.getItem(FELT_KEY);
    if (raw && TABLE_FELTS.some((entry) => entry.id === raw)) return raw as TableFeltId;
  } catch { /* private mode */ }
  return 'emerald';
}

export function saveTableFelt(id: TableFeltId): void {
  try {
    window.localStorage.setItem(FELT_KEY, id);
    window.dispatchEvent(new CustomEvent(FELT_EVENT, { detail: id }));
  } catch { /* ignore */ }
}

export function useTableFelt(): TableFeltId {
  const [felt, setFelt] = useState<TableFeltId>(() => readTableFelt());
  useEffect(() => {
    const onChange = () => setFelt(readTableFelt());
    window.addEventListener(FELT_EVENT, onChange);
    return () => window.removeEventListener(FELT_EVENT, onChange);
  }, []);
  return felt;
}


const photos = [
  ['01-boxing-day', 'Boxing Day'],
  ['02-last-bus-home', 'Last Bus Home'],
  ['03-the-shortcut', 'The Shortcut'],
  ['04-check-in-at-sunset', 'Check-in at Sunset'],
  ['05-ten-pence', 'Ten Pence'],
  ['06-saturday-skate', 'Saturday Skate'],
  ['07-last-orders', 'Last Orders'],
  ['08-drive-in', 'Drive-In'],
  ['09-summer-holiday', 'Summer Holiday'],
  ['10-side-b', 'Side B'],
] as const;

export type RoomVibeId = 'classic' | 'family' | 'party' | 'festive' | 'vice' | typeof photos[number][0];

export function roomPhoto(vibe: RoomVibeId) {
  return photos.some(([id]) => id === vibe) ? `/images/tables/${vibe}.webp` : undefined;
}

export const ROOM_VIBES: readonly { id: RoomVibeId; name: string; swatch: string }[] = [
  { id: 'classic', name: 'Mayfair Club', swatch: 'radial-gradient(circle at 35% 30%, #1a7250, #041c13)' },
  { id: 'family', name: 'Family Night', swatch: 'radial-gradient(circle at 35% 30%, #e09f46, #592e14)' },
  { id: 'party', name: 'Party Night', swatch: 'radial-gradient(circle at 35% 30%, #f05d6c, #2d1445)' },
  { id: 'festive', name: 'Festive Night', swatch: 'radial-gradient(circle at 35% 30%, #d43c32, #0d3a24)' },
  { id: 'vice', name: 'Vice Neon', swatch: 'linear-gradient(140deg, #ff4fb0 0%, #ff8a4c 46%, #18e0ff 100%)' },
  ...photos.map(([id, name]) => ({
    id, name, swatch: `url("/images/tables/${id}-thumb.webp") center top / cover`,
  })),
];

const VIBE_KEY = 'switchRoomVibe';
const VIBE_EVENT = 'switch-room-vibe-change';

export function readRoomVibe(): RoomVibeId {
  try {
    const raw = window.localStorage.getItem(VIBE_KEY);
    if (raw && ROOM_VIBES.some((entry) => entry.id === raw)) return raw as RoomVibeId;
  } catch { /* private mode */ }
  return 'classic';
}

export function saveRoomVibe(id: RoomVibeId): void {
  try {
    window.localStorage.setItem(VIBE_KEY, id);
    window.dispatchEvent(new CustomEvent(VIBE_EVENT, { detail: id }));
  } catch { /* ignore */ }
}

export function useRoomVibe(): RoomVibeId {
  const [vibe, setVibe] = useState<RoomVibeId>(() => readRoomVibe());
  useEffect(() => {
    const onChange = () => setVibe(readRoomVibe());
    window.addEventListener(VIBE_EVENT, onChange);
    return () => window.removeEventListener(VIBE_EVENT, onChange);
  }, []);
  return vibe;
}
