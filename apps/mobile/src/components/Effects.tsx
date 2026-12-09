import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { seededRandom } from '@atout/engine';
import { usePalette } from '@/theme/surface';
import { color, font, spring } from '@/theme/tokens';
import { Txt, type TxtProps } from './ui/Txt';

const CONFETTI_COLORS = [color.gold, color.goldBright, color.ivory, color.coral, color.frost, color.mint];

/** A burst of confetti from the top centre. Re-fires every time `burst` changes. */
export function Confetti({ burst, count = 46 }: { burst: number; count?: number }) {
  const { width, height } = useWindowDimensions();
  // A different (but render-stable) scatter for each burst.
  const pieces = useMemo(() => {
    const random = seededRandom(burst * 7919 + 17);
    return Array.from({ length: count }, (_, k) => ({
      k,
      x: (random() - 0.5) * width * 1.1,
      y: height * (0.45 + random() * 0.55),
      rot: (random() - 0.5) * 900,
      delay: random() * 180,
      w: 6 + random() * 6,
      h: 9 + random() * 9,
      color: CONFETTI_COLORS[k % CONFETTI_COLORS.length],
      round: random() > 0.7,
    }));
  }, [burst, width, height, count]);
  if (!burst) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center' }]}>
      {pieces.map((p) => (
        <Piece key={`${burst}-${p.k}`} {...p} />
      ))}
    </View>
  );
}

function Piece({
  x,
  y,
  rot,
  delay,
  w,
  h,
  color: fill,
  round,
}: {
  x: number;
  y: number;
  rot: number;
  delay: number;
  w: number;
  h: number;
  color: string;
  round: boolean;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 1700, easing: Easing.out(Easing.quad) })));
  }, [t, delay]);
  const style = useAnimatedStyle(() => {
    const p = t.get();
    // Shoot up and out, then fall with gravity.
    const up = -140 * Math.sin(Math.min(1, p * 2.2) * (Math.PI / 2));
    return {
      opacity: p < 0.85 ? 1 : (1 - p) / 0.15,
      transform: [{ translateX: x * p }, { translateY: up + y * p * p }, { rotate: `${rot * p}deg` }, { scaleX: Math.cos(p * 12) }],
    };
  });
  return <Animated.View style={[styles.piece, { width: w, height: h, backgroundColor: fill, borderRadius: round ? w : 2 }, style]} />;
}

/** A number that counts to its new value. `delay` lets a card finish turning over first. */
export function CountUp({ value, delay = 0, prefix = '', ...txt }: { value: number; delay?: number; prefix?: string } & TxtProps) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const ms = Math.min(900, 120 + Math.abs(value - start) * 18);
    let t0 = 0;
    let frame: ReturnType<typeof requestAnimationFrame> | undefined;
    const step = () => {
      const p = Math.min(1, (Date.now() - t0) / ms);
      const eased = 1 - (1 - p) ** 3;
      setShown(Math.round(start + (value - start) * eased));
      if (p < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    const wait = setTimeout(() => {
      t0 = Date.now();
      frame = requestAnimationFrame(step);
    }, delay);
    return () => {
      clearTimeout(wait);
      if (frame !== undefined) cancelAnimationFrame(frame);
      from.current = value;
    };
  }, [value, delay]);
  return (
    <Txt {...txt}>
      {prefix}
      {shown}
    </Txt>
  );
}

/** A rubber-stamp word that slams in and fades ("Bust!", "Frozen"). */
export function Stamp({ text, tone, size = 30, id }: { text: string; tone: string; size?: number; id: number }) {
  const p = usePalette();
  const s = useSharedValue(0);
  useEffect(() => {
    s.set(0);
    s.set(withSequence(withSpring(1, spring.bouncy), withDelay(900, withTiming(2, { duration: 380 }))));
  }, [id, s]);
  const style = useAnimatedStyle(() => {
    const v = s.get();
    return {
      opacity: v <= 1 ? Math.min(1, v * 1.5) : 2 - v,
      transform: [{ scale: v <= 1 ? 1.9 - 0.9 * v : 1 + (v - 1) * 0.08 }, { rotate: '-9deg' }],
    };
  });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, styles.above]}>
      <Animated.View style={[styles.stamp, { borderColor: tone, backgroundColor: p.stamp }, style]}>
        <Text style={[styles.stampText, { color: tone, fontSize: size }]} allowFontScaling={false}>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

/** Full-screen colour flash. */
export function Flash({ id, tint }: { id: number; tint: string }) {
  const o = useSharedValue(0);
  useEffect(() => {
    if (!id) return;
    o.set(withSequence(withTiming(1, { duration: 60 }), withTiming(0, { duration: 520 })));
  }, [id, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint }, style]} />;
}

/** An emoji floating up and away from a point. */
export function FloatingEmoji({ emoji, x, y }: { emoji: string; x: number; y: number }) {
  const t = useSharedValue(0);
  const drift = useSharedValue(0);
  useEffect(() => {
    drift.set((Math.random() - 0.5) * 50);
    t.set(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }));
  }, [t, drift]);
  const style = useAnimatedStyle(() => {
    const p = t.get();
    return {
      opacity: p < 0.1 ? p * 10 : p > 0.75 ? (1 - p) / 0.25 : 1,
      transform: [{ translateX: drift.get() * p }, { translateY: -110 * p }, { scale: p < 0.12 ? 0.4 + p * 6 : 1.12 - p * 0.12 }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.emoji, { left: x - 22, top: y - 22 }, style]}>
      <Text style={{ fontSize: 34 }} allowFontScaling={false}>
        {emoji}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  piece: {
    position: 'absolute',
    top: -20,
  },
  center: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  /**
   * Over every card. Cards in a hand carry their own zIndex, and on native the
   * views around them can be flattened away, which makes them siblings of an
   * overlay drawn after them: without this they would cover it.
   * (elevation does the same on Android, where cards have elevation 4.)
   */
  above: {
    zIndex: 1000,
    elevation: 50,
  },
  stamp: {
    borderWidth: 3,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 2,
  },
  stampText: {
    fontFamily: font.displayBlack,
    letterSpacing: 1,
  },
  emoji: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
