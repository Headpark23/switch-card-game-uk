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
