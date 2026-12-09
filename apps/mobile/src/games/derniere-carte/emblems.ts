import type { Card, Suit } from '@atout/engine';
import type { CardStyle } from '@/components/cards/cardStyle';
import type { Emblem } from '@/components/cards/PlayingCard';
import type { T } from '@/i18n';
import { color } from '@/theme/tokens';

/**
 * The suits are shown as colours, without their symbols: hearts red, diamonds
 * blue, clubs green, spades black. A card's colour is its suit.
 */
export const DC_INK: Record<Suit, string> = {
  hearts: color.suitRed,
  diamonds: color.suitBlue,
  clubs: color.suitGreen,
  spades: color.ink,
};

/** The four colours, in quarters, on the cards that change the suit. */
export const DC_QUAD = [DC_INK.hearts, DC_INK.diamonds, DC_INK.clubs, DC_INK.spades] as const;

/** Numbers in the colour of their suit; the special cards show only their emblem. */
export const dcCardStyle: CardStyle = {
  suitInk: DC_INK,
  numberFace(card) {
    if (card.kind !== 'standard') return { label: '', color: color.ink };
    const special = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K' || card.rank === 'A';
    return { label: special ? '' : card.rank, color: DC_INK[card.suit] };
  },
};

/**
 * Only the faces and the jokers do something; they carry their symbol in the
 * colour of their suit. Aces and jokers, which change the colour, carry all four.
 */
export function dcEmblem(card: Card, t: T): Emblem | null {
  if (card.kind === 'joker') return { text: '+4', label: t('dc.card.draw4'), tone: 'coral', quad: DC_QUAD };
  if (card.kind !== 'standard') return null;
  const ink = DC_INK[card.suit];
  switch (card.rank) {
    case 'J':
      return { icon: 'skip', label: t('dc.card.skip'), tone: 'frost', ink };
    case 'Q':
      return { icon: 'reverse', label: t('dc.card.reverse'), tone: 'frost', ink };
    case 'K':
      return { text: '+2', label: t('dc.card.draw2'), tone: 'gold', ink };
    case 'A':
      return { label: t('dc.card.wild'), tone: 'mint', quad: DC_QUAD };
    default:
      return null;
  }
}
