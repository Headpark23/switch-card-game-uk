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
