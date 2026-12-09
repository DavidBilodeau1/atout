import { createContext, useContext } from 'react';
import type { ComponentRef } from 'react';
import type { View as RNView } from 'react-native';
import { makeMutable, type SharedValue } from 'react-native-reanimated';

export interface Point {
  x: number;
  y: number;
}

/**
 * Where things are on screen (window coordinates), so cards can fly from the
 * deck to a player, from one player to another, and back to the discard pile.
 */
export interface TablePositions {
  deck: SharedValue<Point>;
  discard: SharedValue<Point>;
  seats: Record<string, Point>;
  /** Other places a game names itself (a building pile, the middle…). */
  spots: Record<string, Point>;
}

export function createPositions(): TablePositions {
  return {
    deck: makeMutable({ x: 0, y: 0 }),
    discard: makeMutable({ x: 0, y: 0 }),
    seats: {},
    spots: {},
  };
}

export const PositionsContext = createContext<TablePositions | null>(null);

export function usePositions(): TablePositions {
  const p = useContext(PositionsContext);
  if (!p) throw new Error('usePositions outside a table');
  return p;
}

/** Measures the centre of `ref` in window coordinates. */
export type ViewRef = ComponentRef<typeof RNView>;

export function measureCenter(ref: ViewRef | null, done: (p: Point) => void) {
  ref?.measureInWindow((x: number, y: number, w: number, h: number) => {
    if (w || h) done({ x: x + w / 2, y: y + h / 2 });
  });
}
