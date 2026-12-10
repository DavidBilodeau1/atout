import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { color as palette } from '@/theme/tokens';

/** Hand-drawn 24×24 stroke icons, so the whole UI shares one line weight. */
const ICONS = {
  back: <Path d="M15 18l-6-6 6-6" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  check: <Path d="M4.5 12.5l5 5 10-11" />,
  share: <Path d="M12 3v12M8 7l4-4 4 4M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12" />,
  copy: (
    <>
      <Rect x={9} y={9} width={12} height={12} rx={2.5} />
      <Path d="M5 15H4.5A2.5 2.5 0 0 1 2 12.5v-8A2.5 2.5 0 0 1 4.5 2h8A2.5 2.5 0 0 1 15 4.5V5" />
    </>
  ),
  sliders: (
    <>
      <Path d="M4 6h9M19 6h1M4 12h3M13 12h7M4 18h11M21 18h-1" />
      <Circle cx={16} cy={6} r={2.5} />
      <Circle cx={10} cy={12} r={2.5} />
      <Circle cx={17.5} cy={18} r={2.5} />
    </>
  ),
  user: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </>
  ),
  bot: (
    <>
      <Rect x={4} y={8} width={16} height={12} rx={3.5} />
      <Path d="M12 4.5V8M9 13.5v1M15 13.5v1M2 13v3M22 13v3" />
      <Circle cx={12} cy={3.5} r={1} />
    </>
  ),
  crown: <Path d="M3 8l4.5 4.5L12 5l4.5 7.5L21 8l-2 11H5z" />,
  book: <Path d="M2 5.5c3.3-1.3 6.7-1.2 10 1 3.3-2.2 6.7-2.3 10-1v14c-3.3-1.3-6.7-1.2-10 1-3.3-2.2-6.7-2.3-10-1zM12 6.5v14" />,
  play: <Path d="M7 4.5l12.5 7.5L7 19.5z" />,
  leave: <Path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14M9.5 16.5L5 12l4.5-4.5M5 12h11" />,
  enter: <Path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14M10 16.5l4.5-4.5L10 7.5M14.5 12h-11" />,
  smile: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M8 14.5s1.5 2 4 2 4-2 4-2M9 9.5v.5M15 9.5v.5" />
    </>
  ),
  snowflake: (
    <Path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3 10.5l3.5-1L5.5 6M21 13.5l-3.5 1 1 3.5M3 13.5l3.5 1-1 3.5M21 10.5l-3.5-1 1-3.5" />
  ),
  bolt: <Path d="M13 2L4.5 13.5H11L10 22l9.5-12H13z" />,
  shield: <Path d="M12 2.5l8 3v6.2c0 5-3.4 8.4-8 9.8-4.6-1.4-8-4.8-8-9.8V5.5zM8.5 12l2.5 2.5 4.5-5" />,
  lock: (
    <>
      <Rect x={5} y={11} width={14} height={10} rx={2.5} />
      <Path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </>
  ),
  cards: (
    <>
      <Rect x={3} y={5} width={11} height={15} rx={2} />
      <Path d="M16 4.6l3.6 1a2 2 0 0 1 1.4 2.4l-3 11.2a2 2 0 0 1-2.4 1.4" />
    </>
  ),
  trophy: <Path d="M8 3h8v6a4 4 0 0 1-8 0zM8 5H4.5v1.5A3.5 3.5 0 0 0 8 10M16 5h3.5v1.5A3.5 3.5 0 0 1 16 10M12 13v4M8 21h8M9.5 21v-4h5v4" />,
  sound: <Path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />,
  vibrate: (
    <>
      <Rect x={7} y={3} width={10} height={18} rx={2.5} />
      <Path d="M3 8.5v7M21 8.5v7" />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" />
    </>
  ),
  eye: (
    <>
      <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  wifiOff: (
    <Path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-2.4-1.7M2 9.5a15 15 0 0 1 4.2-2.6M22 9.5A15 15 0 0 0 11 5.1M12 20h.01" />
  ),
  list: <Path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  hourglass: <Path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" />,
  chevron: <Path d="M9 5.5l6.5 6.5L9 18.5" />,
  around: <Path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v3.7h-3.7" />,
  // Card emblems of the other games.
  skip: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Path d="M6 18L18 6" />
    </>
  ),
  reverse: <Path d="M4 8.5h14M14.5 5l3.5 3.5-3.5 3.5M20 15.5H6M9.5 12L6 15.5 9.5 19" />,
  suitChange: <Path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v3.7h-3.7M12 8.8l2.6 3.2-2.6 3.2-2.6-3.2z" />,
  wild: <Path d="M12 2.5l2.4 7.1 7.1 2.4-7.1 2.4-2.4 7.1-2.4-7.1L2.5 12l7.1-2.4z" />,
  steal: <Path d="M4 13h10M10.5 9.5L14 13l-3.5 3.5M17 5.5h3v15h-3" />,
  // La Grande Route and Rami Mission.
  car: (
    <>
      <Path d="M3.5 16.5v-3.2l1.8-4.6A2 2 0 0 1 7.2 7.5h9.6a2 2 0 0 1 1.9 1.2l1.8 4.6v3.2zM3.5 13.3h17" />
      <Circle cx={7.5} cy={16.8} r={1.9} />
      <Circle cx={16.5} cy={16.8} r={1.9} />
    </>
  ),
  wrench: <Path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 1-2-2zM15.5 3.6a4 4 0 0 0-1 2.9l3 3a4 4 0 0 0 2.9-1l-2-2z" />,
  hazard: <Path d="M12 3.5l9 16H3zM12 10v4.5M12 17.2v.1" />,
  flag: <Path d="M5 21V4M5 4.5c4-2 7 2 11 0v8.5c-4 2-7-2-11 0" />,
  target: (
    <>
      <Circle cx={12} cy={12} r={8.5} />
      <Circle cx={12} cy={12} r={4.5} />
      <Circle cx={12} cy={12} r={0.8} />
    </>
  ),
  layers: <Path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8zM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" />,
} as const;

export type IconName = keyof typeof ICONS;

const FILLED: Partial<Record<IconName, true>> = { play: true, bolt: true, wild: true };

export function Icon({ name, size = 22, color = palette.text, strokeWidth = 1.9 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={FILLED[name] ? color : 'none'}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </Svg>
  );
}
