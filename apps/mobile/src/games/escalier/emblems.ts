import { esc } from '@atout/games';
import type { Card } from '@atout/engine';
import type { CardStyle } from '@/components/cards/cardStyle';
import type { Emblem } from '@/components/cards/PlayingCard';
import type { T } from '@/i18n';
import { color } from '@/theme/tokens';

/** Kings and jokers are wild: they carry a star. */
export function escEmblem(card: Card, t: T): Emblem | null {
  if (esc.isWild(card)) return { icon: 'wild', label: t('esc.wild'), tone: 'gold' };
  return null;
}

/** The colour of a step: 1–4, 5–8 and 9–12 each have theirs. */
export function stepColor(value: number) {
  return value <= 4 ? color.stepLow : value <= 8 ? color.stepMid : color.stepHigh;
}

/** No suits on a staircase: just the number, 1 to 12, with a touch of colour. Wild cards show a star. */
export const escCardStyle: CardStyle = {
  numberFace(card) {
    const v = esc.cardValue(card);
    if (v === null) return { label: '★', color: color.goldDeep };
    return { label: String(v), color: stepColor(v) };
  },
};
