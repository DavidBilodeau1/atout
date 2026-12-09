import type { Card, Suit } from '@atout/engine';
import type { CardStyle } from '@/components/cards/cardStyle';
import type { Emblem } from '@/components/cards/PlayingCard';
import type { T } from '@/i18n';
import { color } from '@/theme/tokens';

/**
 * The suits are shown as colours, without their symbols: hearts red, diamonds
 * blue, clubs green, spades yellow. A card's colour is its suit.
 *
 * DC_INK writes numbers and symbols on the ivory card; DC_FILL paints dots,
 * discs and backgrounds. They differ only for yellow, too pale to read as text.
 */
export const DC_INK: Record<Suit, string> = {
  hearts: color.suitRed,
  diamonds: color.suitBlue,
  clubs: color.suitGreen,
  spades: color.suitYellowInk,
};

export const DC_FILL: Record<Suit, string> = { ...DC_INK, spades: color.suitYellow };

/** Opaque backgrounds where the faint default would vanish (yellow). */
const DC_TINT: Partial<Record<Suit, string>> = { spades: color.suitYellowTint };

/** The four colours, in quarters, on the cards that change the suit. */
export const DC_QUAD = [DC_FILL.hearts, DC_FILL.diamonds, DC_FILL.clubs, DC_FILL.spades] as const;

/** Numbers in the colour of their suit; the special cards show only their emblem. */
export const dcCardStyle: CardStyle = {
  suitInk: DC_INK,
  numberFace(card) {
    if (card.kind !== 'standard') return { label: '', color: color.ink };
    const special = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K' || card.rank === 'A';
    return { label: special ? '' : card.rank, color: DC_INK[card.suit], tint: DC_TINT[card.suit] };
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
  const tint = DC_TINT[card.suit];
  switch (card.rank) {
    case 'J':
      return { icon: 'skip', label: t('dc.card.skip'), tone: 'frost', ink, tint };
    case 'Q':
      return { icon: 'reverse', label: t('dc.card.reverse'), tone: 'frost', ink, tint };
    case 'K':
      return { text: '+2', label: t('dc.card.draw2'), tone: 'gold', ink, tint };
    case 'A':
      return { label: t('dc.card.wild'), tone: 'mint', quad: DC_QUAD };
    default:
      return null;
  }
}
