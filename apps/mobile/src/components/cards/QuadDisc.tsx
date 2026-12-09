import { memo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { color } from '@/theme/tokens';

/**
 * A disc in four coloured quarters, the sign of a card that changes the suit.
 * With `hole`, an ivory centre (a fraction of the size) leaves room for text.
 */
export const QuadDisc = memo(function QuadDisc({ size, colors, hole = 0 }: { size: number; colors: readonly string[]; hole?: number }) {
  const r = size / 2;
  const pt = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${r + r * Math.cos(a)} ${r + r * Math.sin(a)}`;
  };
  return (
    <Svg width={size} height={size}>
      {colors.map((c, k) => {
        const a0 = -180 + k * 90;
        return (
          <Path key={k} d={`M${r} ${r}L${pt(a0)}A${r} ${r} 0 0 1 ${pt(a0 + 90)}Z`} fill={c} stroke={color.ivory} strokeWidth={Math.max(1, size * 0.045)} />
        );
      })}
      {hole > 0 && <Circle cx={r} cy={r} r={r * hole} fill={color.ivory} />}
    </Svg>
  );
});
