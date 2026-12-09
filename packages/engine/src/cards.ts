/**
 * Classic playing cards: A–K in four suits, jokers, plus game-specific
 * "bonus" cards. A game builds its deck from a DeckSpec, so it can keep only
 * some ranks or add its own bonus cards.
 */

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Rank = (typeof RANKS)[number];

export interface StandardCard {
  id: string;
  kind: 'standard';
  rank: Rank;
  suit: Suit;
}

export interface JokerCard {
  id: string;
  kind: 'joker';
  color: 'red' | 'black';
}

/** A card that only exists in one game (e.g. "+5", "steal"). `bonus` is a game-defined key. */
export interface BonusCard {
  id: string;
  kind: 'bonus';
  bonus: string;
}

export type Card = StandardCard | JokerCard | BonusCard;

export interface DeckSpec {
  /** How many copies of the base deck to shuffle together. Default 1. */
  decks?: number;
  /** Ranks to keep. Default: all 13. */
  ranks?: readonly Rank[];
  /** Suits to keep. Default: all 4. */
  suits?: readonly Suit[];
  /**
   * How many cards of each rank, instead of one per suit and deck copy
   * (e.g. one Ace, two 2s, three 3s…). Suits take turns: ♠ ♥ ♦ ♣ ♠ ♥…
   * Ranks left out are not in the deck. `decks` and `ranks` are then ignored.
   */
  counts?: Partial<Record<Rank, number>>;
  /** Jokers per deck copy. Default 0. */
  jokers?: number;
  /** Extra game-specific cards, added once (not per deck copy). */
  bonus?: readonly { bonus: string; count: number }[];
}

const SUIT_LETTER: Record<Suit, string> = { spades: 'S', hearts: 'H', diamonds: 'D', clubs: 'C' };

/** Builds an unshuffled deck. Card ids are unique and stable, e.g. "10H", "QS.1", "JK0", "B:x2.0". */
export function buildDeck(spec: DeckSpec = {}): Card[] {
  const decks = spec.decks ?? 1;
  const ranks = spec.ranks ?? RANKS;
  const suits = spec.suits ?? SUITS;
  const jokers = spec.jokers ?? 0;
  const cards: Card[] = [];
  if (spec.counts) {
    for (const rank of RANKS) {
      const count = spec.counts[rank] ?? 0;
      for (let k = 0; k < count; k++) {
        const suit = suits[k % suits.length];
        const copy = Math.floor(k / suits.length);
        cards.push({ id: `${rank}${SUIT_LETTER[suit]}${copy ? `.${copy}` : ''}`, kind: 'standard', rank, suit });
      }
    }
  }
  for (let d = 0; d < decks; d++) {
    const copy = decks > 1 ? `.${d}` : '';
    if (!spec.counts) {
      for (const suit of suits) {
        for (const rank of ranks) {
          cards.push({ id: `${rank}${SUIT_LETTER[suit]}${copy}`, kind: 'standard', rank, suit });
        }
      }
    }
    for (let j = 0; j < jokers; j++) {
      cards.push({ id: `JK${d * jokers + j}`, kind: 'joker', color: j % 2 === 0 ? 'red' : 'black' });
    }
  }
  for (const { bonus, count } of spec.bonus ?? []) {
    for (let i = 0; i < count; i++) cards.push({ id: `B:${bonus}.${i}`, kind: 'bonus', bonus });
  }
  return cards;
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

/** Numeric value of a rank: A=1 (or 14 when aceHigh), J=11, Q=12, K=13. */
export function rankValue(rank: Rank, aceHigh = false): number {
  switch (rank) {
    case 'A':
      return aceHigh ? 14 : 1;
    case 'J':
      return 11;
    case 'Q':
      return 12;
    case 'K':
      return 13;
    default:
      return Number(rank);
  }
}

export function isStandard(card: Card): card is StandardCard {
  return card.kind === 'standard';
}
