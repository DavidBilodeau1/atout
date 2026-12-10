import { rm } from '@atout/games';
import type { Card } from '@atout/engine';
import type { Emblem } from '@/components/cards/PlayingCard';
import type { T } from '@/i18n';

/** 2s are wild, like the jokers: they carry a star so nobody forgets. */
export function rmEmblem(card: Card, t: T): Emblem | null {
  if (card.kind === 'standard' && rm.isWild(card)) return { icon: 'wild', label: t('rm.wild'), tone: 'gold' };
  return null;
}
