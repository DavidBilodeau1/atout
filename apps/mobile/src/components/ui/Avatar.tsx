import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import type { Avatar as AvatarData } from '@atout/engine';
import { usePalette, type Accent } from '@/theme/surface';
import { avatarColors, color } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface AvatarProps {
  avatar: AvatarData;
  size?: number;
  /** Gold pulsing ring: it's this player's turn. */
  active?: boolean;
  /** Countdown ring: fraction of time left, 0–1, ending at `endsAt`. */
  countdown?: { endsAt: number; total: number } | null;
  dimmed?: boolean;
  bot?: boolean;
  offline?: boolean;
  /** Small icon on the top right, e.g. the player's state in the game. */
  badge?: { icon: IconName; tone: Accent } | null;
}

export function Avatar({ avatar, size = 44, active, countdown, dimmed, bot, offline, badge }: AvatarProps) {
  const p = usePalette();
  const day = p.mode === 'day';
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (active) pulse.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true));
    else {
      cancelAnimation(pulse);
      pulse.set(withTiming(0, { duration: 200 }));
    }
  }, [active, pulse]);

  const ring = useAnimatedStyle(() => ({
    opacity: active ? 0.55 + pulse.get() * 0.45 : 0,
    transform: [{ scale: 1 + pulse.get() * 0.06 }],
  }));

  const bg = avatarColors[avatar.color % avatarColors.length];
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { borderRadius: size, margin: -4, borderColor: day ? p.fills.gold.lip : p.fills.gold.fill }, ring]}
      />
      <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, opacity: dimmed ? 0.45 : 1 }]}>
        <Text style={{ fontSize: size * 0.56, lineHeight: size * 0.72, textAlign: 'center' }} allowFontScaling={false}>
          {avatar.emoji}
        </Text>
      </View>
      {countdown && (
        <CountdownRing size={size + 8} {...countdown} calm={day ? p.fills.gold.lip : p.fills.gold.fill} hurry={day ? p.fills.coral.lip : p.fills.coral.fill} />
      )}
      {(bot || offline) && (
        <View
          style={[
            styles.badge,
            { right: -3, bottom: -3 },
            day ? { backgroundColor: p.text, borderColor: p.raised } : { backgroundColor: color.felt, borderColor: color.night },
            offline && { backgroundColor: day ? p.fills.coral.lip : color.coralDeep },
          ]}
        >
          <Icon name={offline ? 'wifiOff' : 'bot'} size={11} color={day ? p.raised : color.text} strokeWidth={2.4} />
        </View>
      )}
      {badge && (
        <View
          style={[
            styles.badge,
            { right: -5, top: -5, width: 17, height: 17 },
            // By day a filled dot in the state's colour, at night an outline on the dark.
            day
              ? { backgroundColor: p.fills[badge.tone].fill, borderColor: p.raised }
              : { backgroundColor: color.night, borderColor: p.fills[badge.tone].fill },
          ]}
        >
          <Icon name={badge.icon} size={10} color={day ? p.fills[badge.tone].on : p.fills[badge.tone].fill} strokeWidth={2.8} />
        </View>
      )}
    </View>
  );
}

function CountdownRing({ size, endsAt, total, calm, hurry }: { size: number; endsAt: number; total: number; calm: string; hurry: string }) {
  const progress = useSharedValue(1);
  useEffect(() => {
    const left = Math.max(0, endsAt - Date.now());
    const startFraction = Math.min(1, left / Math.max(total, 1));
    progress.set(startFraction);
    progress.set(withTiming(0, { duration: left, easing: Easing.linear }));
    return () => cancelAnimation(progress);
  }, [endsAt, total, progress]);

  const r = size / 2 - 2;
  const c = 2 * Math.PI * r;
  const props = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - progress.get()),
    stroke: progress.get() < 0.25 ? hurry : calm,
  }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { margin: -4 }]}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          animatedProps={props}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2.5,
  },
  disc: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  badge: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
