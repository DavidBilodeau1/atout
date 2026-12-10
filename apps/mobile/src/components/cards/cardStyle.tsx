import { createContext, useContext, type ReactNode } from 'react';
import type { Card, Suit } from '@atout/engine';

/** A card drawn as a big number with a touch of colour, without suits. */
export interface NumberFace {
  label: string;
  color: string;
  /** Background of the number, opaque; default: `color`, faint. */
  tint?: string;
}

/**
 * How a game wants its cards drawn. The default is a classic two-colour deck;
 * a game can colour each suit (a four-colour deck) or drop the suits and show
 * only numbers. Provided around a game's table, rules and home-screen cards.
 */
export interface CardStyle {
  /** Ink of each suit. */
  suitInk?: Record<Suit, string>;
  /** Draws a card as a number instead of rank and suit; null keeps the classic face. */
  numberFace?: (card: Card) => NumberFace | null;
  /**
   * Draws the whole face of a card the game invented (an illustrated card),
   * inside the usual ivory frame; null keeps the other styles.
   */
  face?: (card: Card, width: number) => ReactNode | null;
}

const CardStyleContext = createContext<CardStyle>({});

export function CardStyleProvider({ value, children }: { value: CardStyle | undefined; children: ReactNode }) {
  return <CardStyleContext.Provider value={value ?? {}}>{children}</CardStyleContext.Provider>;
}

export function useCardStyle() {
  return useContext(CardStyleContext);
}
