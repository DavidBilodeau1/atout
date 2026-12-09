import { memo } from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { Suit as SuitName } from '@atout/engine';

/** Suit symbols drawn on a 100×100 grid, so they render the same on every platform. */
export const Suit = memo(function Suit({ suit, size, color }: { suit: SuitName; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <G fill={color}>
        {suit === 'hearts' && <Path d="M50 90C22 68 4 51 4 31 4 15 16 5 30 5c9 0 16 5 20 13 4-8 11-13 20-13 14 0 26 10 26 26 0 20-18 37-46 59z" />}
        {suit === 'diamonds' && <Path d="M50 3Q67 29 89 50 67 71 50 97 33 71 11 50 33 29 50 3z" />}
        {suit === 'spades' && (
          <Path d="M50 4C30 28 5 42 5 61c0 13 10 22 23 22 8 0 15-4 19-11-1 10-5 17-13 23h32c-8-6-12-13-13-23 4 7 11 11 19 11 13 0 23-9 23-22 0-19-25-33-45-57z" />
        )}
        {suit === 'clubs' && (
          <>
            <Circle cx={50} cy={27} r={21} />
            <Circle cx={27} cy={58} r={21} />
            <Circle cx={73} cy={58} r={21} />
            <Path d="M44 45h12v10c1 16 5 29 15 40H29c10-11 14-24 15-40z" />
          </>
        )}
      </G>
    </Svg>
  );
});
