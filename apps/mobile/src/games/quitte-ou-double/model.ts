import type { Card, SeatId } from '@atout/engine';
import { qod } from '@atout/games';
import type { CardStyle } from '@/components/cards/cardStyle';
import type { Emblem } from '@/components/cards/PlayingCard';
import type { T } from '@/i18n';
import { color } from '@/theme/tokens';

export type View = qod.QodView;
export type Player = qod.QodPlayer;
export type Event = qod.QodEvent;

/** What the game prints on its special cards. */
/**
 * No suits: number cards show their value, 1 to 10, each in its own colour.
 * Special cards show only their emblem.
 */
export const qodCardStyle: CardStyle = {
  numberFace(card) {
    const v = qod.numberValue(card);
    return v ? { label: String(v), color: color.values[v - 1] ?? color.ink } : { label: '', color: color.ink };
  },
};

export function emblemFor(card: Card, t: T): Emblem | null {
  const role = qod.cardRole(card);
  if (role.type === 'multiplier') return { text: '×2', label: t('qod.card.double'), tone: 'gold' };
  if (role.type !== 'action') return null;
  switch (role.action) {
    case 'flip3':
      return { icon: 'bolt', label: t('qod.card.flip3'), tone: 'coral' };
    case 'freeze':
      return { icon: 'snowflake', label: t('qod.card.freeze'), tone: 'frost' };
    case 'second':
      return { icon: 'shield', label: t('qod.card.second'), tone: 'mint' };
  }
}

export type Slot = 'number' | 'joker' | 'second' | 'hit' | 'held' | 'duplicate';

/** A player's cards in display order: numbers (sorted), then bonuses, then the duplicate. */
export function playerCards(p: Player): { card: Card; slot: Slot }[] {
  const numbers = [...p.numbers].sort((a, b) => (qod.numberValue(a) ?? 0) - (qod.numberValue(b) ?? 0));
  return [
    ...numbers.map((card) => ({ card, slot: 'number' as const })),
    ...p.jokers.map((card) => ({ card, slot: 'joker' as const })),
    ...(p.second ? [{ card: p.second, slot: 'second' as const }] : []),
    ...p.hit.map((card) => ({ card, slot: 'hit' as const })),
    ...p.held.map((card) => ({ card, slot: 'held' as const })),
    ...(p.duplicate ? [{ card: p.duplicate, slot: 'duplicate' as const }] : []),
  ];
}

/** Which seat each card on the table sits in front of. */
export function cardSeats(view: View | null): Map<string, SeatId> {
  const out = new Map<string, SeatId>();
  if (!view) return out;
  for (const p of view.players) for (const { card } of playerCards(p)) out.set(card.id, p.seat);
  return out;
}

/** Points the player would score if the round ended now. */
export function roundPoints(p: Player): number {
  return p.status === 'busted' ? 0 : qod.handScore(p);
}

export function findPlayer(view: View, seat: SeatId | null) {
  return view.players.find((p) => p.seat === seat) ?? null;
}
