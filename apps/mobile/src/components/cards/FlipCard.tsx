import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { duration, ease } from '@/theme/tokens';
import { CardBack } from './CardBack';
import { CARD_RATIO, PlayingCard, type PlayingCardProps } from './PlayingCard';

/**
 * A card that can turn face up. With `reveal`, it starts face down and flips
 * after `delay` ms. The two faces turn 90° each, so it looks right on both
 * platforms without 3D contexts.
 */
export function FlipCard({ reveal, delay = 0, ...card }: PlayingCardProps & { reveal?: boolean; delay?: number }) {
  const p = useSharedValue(reveal ? 0 : 1);
  useEffect(() => {
    if (!reveal) return;
    p.set(withDelay(delay, withTiming(1, { duration: duration.flip, easing: ease.inOut })));
    // Safety net: on Android an animation started while a screen is mounting can be
    // dropped, which would leave the card edge-on (invisible). Never stay face down.
    const settle = setTimeout(
      () => {
        if (p.get() < 1) p.set(1);
      },
      delay + duration.flip + 250,
    );
    return () => clearTimeout(settle);
    // Only on mount: a card is revealed once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const back = useAnimatedStyle(() => ({
    opacity: p.get() < 0.5 ? 1 : 0,
    transform: [{ perspective: 600 }, { rotateY: `${interpolate(p.get(), [0, 0.5], [0, 90], 'clamp')}deg` }],
  }));
  const front = useAnimatedStyle(() => ({
    opacity: p.get() >= 0.5 ? 1 : 0,
    transform: [
      { perspective: 600 },
      { rotateY: `${interpolate(p.get(), [0.5, 1], [-90, 0], 'clamp')}deg` },
      { scale: interpolate(p.get(), [0.5, 0.8, 1], [1, 1.06, 1], 'clamp') },
    ],
  }));

  return (
    <View style={{ width: card.width, height: card.width * CARD_RATIO }}>
      <Animated.View style={[StyleSheet.absoluteFill, front]}>
        <PlayingCard {...card} />
      </Animated.View>
      {reveal && (
        <Animated.View style={[StyleSheet.absoluteFill, back]} pointerEvents="none">
          <CardBack width={card.width} />
        </Animated.View>
      )}
    </View>
  );
}
