import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '@/theme/surface';
import { duration, ease, radius, space, spring } from '@/theme/tokens';

/**
 * Bottom sheet over a dark scrim. Stays mounted while it animates out.
 * `onDismiss` is called when the scrim is tapped (omit it to make the sheet modal).
 */
export function Sheet({
  visible,
  onDismiss,
  children,
  tone = 'default',
}: {
  visible: boolean;
  onDismiss?: () => void;
  children: ReactNode;
  tone?: 'default' | 'gold' | 'frost' | 'coral' | 'mint';
}) {
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const insets = useSafeAreaInsets();
  const p = usePalette();
  // Mount as soon as we're asked to show; unmount only once the slide-out is done.
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      progress.set(withSpring(1, spring.snappy));
    } else {
      progress.set(
        withTiming(0, { duration: duration.base, easing: ease.in }, (done) => {
          if (done) scheduleOnRN(setMounted, false);
        }),
      );
    }
  }, [visible, progress]);

  const scrim = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.get()) * 420 }],
    opacity: Math.min(1, progress.get() * 2),
  }));

  if (!mounted) return null;
  const accent =
    tone === 'gold'
      ? p.fills.gold.lip
      : tone === 'frost'
        ? p.fills.sky.lip
        : tone === 'coral'
          ? p.fills.coral.lip
          : tone === 'mint'
            ? p.fills.mint.lip
            : p.rule;
  return (
    <Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onDismiss}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: p.scrim }, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} accessibilityLabel="close" disabled={!onDismiss} />
      </Animated.View>
      <View style={styles.anchor} pointerEvents="box-none">
        <Animated.View
          style={[
            styles.panel,
            { paddingBottom: Math.max(insets.bottom, space.lg) + space.sm, borderColor: accent, backgroundColor: p.sheet },
            p.mode === 'day' && { borderWidth: 2, borderBottomWidth: 0 },
            panel,
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: p.rule }]} />
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  anchor: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  panel: {
    borderTopLeftRadius: radius.lg + 6,
    borderTopRightRadius: radius.lg + 6,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: space.lg,
  },
});
