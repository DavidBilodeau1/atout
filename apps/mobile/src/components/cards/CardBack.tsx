import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Path, Pattern, Rect } from 'react-native-svg';
import { color } from '@/theme/tokens';
import { CARD_RATIO } from './PlayingCard';

/** Deep teal back with a fine gold lattice and a small emblem. */
export const CardBack = memo(function CardBack({ width: w, style }: { width: number; style?: StyleProp<ViewStyle> }) {
  const h = w * CARD_RATIO;
  const inset = w * 0.08;
  const id = `back${Math.round(w)}`;
  return (
    <View style={[styles.card, { width: w, height: h, borderRadius: w * 0.11 }, style]}>
      <Svg width={w - 3} height={h - 3}>
        <Defs>
          <Pattern id={id} width={w * 0.14} height={w * 0.14} patternUnits="userSpaceOnUse">
            <Path
              d={`M0 ${w * 0.07}L${w * 0.07} 0L${w * 0.14} ${w * 0.07}L${w * 0.07} ${w * 0.14}Z`}
              stroke={color.backLine}
              strokeWidth={Math.max(0.6, w * 0.008)}
              fill="none"
            />
          </Pattern>
          <ClipPath id={`${id}c`}>
            <Rect x={inset} y={inset} width={w - 3 - inset * 2} height={h - 3 - inset * 2} rx={w * 0.05} />
          </ClipPath>
        </Defs>
        <Rect width="100%" height="100%" rx={w * 0.1} fill={color.backDeep} />
        <G clipPath={`url(#${id}c)`}>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </G>
        <Rect
          x={inset}
          y={inset}
          width={w - 3 - inset * 2}
          height={h - 3 - inset * 2}
          rx={w * 0.05}
          fill="none"
          stroke={color.gold}
          strokeOpacity={0.7}
          strokeWidth={Math.max(0.8, w * 0.012)}
        />
        {w >= 40 && (
          <G>
            <Circle cx={(w - 3) / 2} cy={(h - 3) / 2} r={w * 0.16} fill={color.backDeep} stroke={color.gold} strokeWidth={w * 0.012} />
            <Path
              transform={`translate(${(w - 3) / 2 - w * 0.08} ${(h - 3) / 2 - w * 0.085}) scale(${w * 0.0016})`}
              d="M50 4C30 28 5 42 5 61c0 13 10 22 23 22 8 0 15-4 19-11-1 10-5 17-13 23h32c-8-6-12-13-13-23 4 7 11 11 19 11 13 0 23-9 23-22 0-19-25-33-45-57z"
              fill={color.gold}
            />
          </G>
        )}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0A2C30',
    padding: 1.5,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
    borderWidth: 1,
    borderColor: 'rgba(227,181,98,0.35)',
  },
});
