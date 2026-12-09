import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { haptic } from '@/feedback';
import { usePalette } from '@/theme/surface';
import { radius, space, spring } from '@/theme/tokens';
import { Txt } from './Txt';

/** Segmented control: the chosen option slides under an ink (day) or gold (night) tab. */
export function Segmented<T extends string | number | null>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const x = useSharedValue(0);
  const segment = width / options.length;
  useEffect(() => {
    x.set(withSpring(index * segment, spring.snappy));
  }, [index, segment, x]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View
      style={[styles.segmented, { backgroundColor: p.well, borderColor: p.rule }, disabled && { opacity: 0.55 }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 8)}
      accessibilityRole="radiogroup"
    >
      {width > 0 && <Animated.View style={[styles.indicator, { width: segment, backgroundColor: p.select }, indicator]} />}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            style={styles.segment}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => {
              if (!selected) haptic.tap();
              onChange(o.value);
            }}
          >
            <Txt variant="label" tone="dim" style={selected ? { color: p.onSelect } : null} numberOfLines={1}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** On/off switch. */
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const p = usePalette();
  const on = p.mode === 'day' ? p.fills.mint.lip : p.fills.gold.fill;
  const off = p.mode === 'day' ? p.rule : 'rgba(241,232,216,0.18)';
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    x.set(withSpring(value ? 1 : 0, spring.snappy));
  }, [value, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * 20 }] }));
  const track = useAnimatedStyle(() => ({ backgroundColor: x.get() > 0.5 ? on : off }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={10}
      onPress={() => {
        haptic.tap();
        onChange(!value);
      }}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, { backgroundColor: p.mode === 'day' ? p.raised : '#F7F0E1' }, knob]} />
      </Animated.View>
    </Pressable>
  );
}

/** A labelled settings/options row. */
export function Row({ title, subtitle, right, onPress }: { title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void }) {
  const content = (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        {subtitle ? (
          <Txt variant="caption" tone="faint" style={{ marginTop: 2 }}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right}
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{content}</Pressable> : content;
}

/** A thin line between rows of the same group. */
export function Rule() {
  const p = usePalette();
  return <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: p.rule }} />;
}

/** A group of related controls: an opaque surface lying on the page, on a hard lip (no blur). */
export function Panel({ children, style }: { children: React.ReactNode; style?: object }) {
  const p = usePalette();
  const lip = p.mode === 'day' ? 4 : 0;
  return (
    <View style={{ paddingBottom: lip }}>
      {lip > 0 && <View style={[styles.panelLip, { top: lip, backgroundColor: p.lip }]} />}
      <View style={[styles.panel, { backgroundColor: p.raised, borderColor: p.rule }, style]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  indicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: radius.sm + 2,
  },
  segment: {
    flex: 1,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: space.xs,
  },
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    padding: 3,
  },
  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  panel: {
    borderRadius: radius.md + 2,
    borderWidth: 1.5,
    padding: space.lg,
  },
  panelLip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.md + 2,
  },
});
