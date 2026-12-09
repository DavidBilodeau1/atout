import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { haptic } from '@/feedback';
import { usePalette, type Accent, type Palette } from '@/theme/surface';
import { ease, radius, space } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Txt } from './Txt';

/**
 * primary = gold (the main action), sky = joining, mint = solo / ready,
 * danger = coral. frost is the night name for sky. See design.md.
 */
type Variant = 'primary' | 'sky' | 'mint' | 'danger' | 'frost' | 'secondary' | 'ghost';
type Size = 'lg' | 'md' | 'sm';

const HEIGHT: Record<Size, number> = { lg: 58, md: 48, sm: 38 };
/** The hard shadow under a button: it presses down into it. */
const LIP: Record<Size, number> = { lg: 4, md: 4, sm: 3 };

const ACCENT: Partial<Record<Variant, Accent>> = { primary: 'gold', sky: 'sky', frost: 'sky', mint: 'mint', danger: 'coral' };

function looks(variant: Variant, p: Palette) {
  const accent = ACCENT[variant];
  if (accent) {
    const f = p.fills[accent];
    return { face: f.fill, lip: f.lip, fg: f.on, border: 'transparent' };
  }
  if (variant === 'secondary') return { face: p.raised, lip: p.lip, fg: p.text, border: p.rule };
  return { face: 'transparent', lip: 'transparent', fg: p.textDim, border: 'transparent' };
}

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Shown after the label, e.g. a countdown ring. */
  trailing?: ReactNode;
  accessibilityHint?: string;
  /** Less side padding, for buttons sharing a row on small phones. */
  tight?: boolean;
}

export function Button({ label, onPress, variant = 'primary', size = 'lg', icon, disabled, loading, style, trailing, accessibilityHint, tight }: ButtonProps) {
  const palette = usePalette();
  const press = useSharedValue(0);
  const inactive = disabled || loading;
  const { face, lip, fg, border } = looks(variant, palette);
  const ghost = variant === 'ghost';
  const lipH = ghost ? 0 : LIP[size];
  const r = size === 'sm' ? radius.sm + 2 : radius.md;
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: press.get() * lipH * 0.75 }] }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPressIn={() => press.set(withTiming(1, { duration: 90, easing: ease.out }))}
      onPressOut={() => press.set(withTiming(0, { duration: 140, easing: ease.out }))}
      onPress={() => {
        haptic.tap();
        onPress?.();
      }}
      style={style}
    >
      <View style={{ height: HEIGHT[size] + lipH, opacity: disabled ? 0.45 : 1 }}>
        {lipH > 0 && <View style={[styles.lip, { top: lipH, borderRadius: r, backgroundColor: lip }]} />}
        <Animated.View
          style={[
            styles.face,
            { height: HEIGHT[size], borderRadius: r, backgroundColor: face, borderColor: border, borderWidth: variant === 'secondary' ? 1.5 : 0 },
            tight && { paddingHorizontal: space.sm },
            faceStyle,
          ]}
        >
          {loading ? (
            <ActivityIndicator color={fg} />
          ) : (
            <>
              {icon && <Icon name={icon} size={size === 'sm' ? 18 : 21} color={fg} strokeWidth={2.2} />}
              <Txt
                variant="label"
                size={size === 'lg' ? 17 : size === 'md' ? 15 : 14}
                style={{ color: fg, flexShrink: 1 }}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {label}
              </Txt>
              {trailing}
            </>
          )}
        </Animated.View>
      </View>
    </Pressable>
  );
}

/** A round icon-only button, for toolbars. */
export function IconButton({
  icon,
  onPress,
  label,
  size = 44,
  tone = 'panel',
  disabled,
}: {
  icon: IconName;
  onPress?: () => void;
  label: string;
  size?: number;
  tone?: 'panel' | 'clear' | 'gold';
  disabled?: boolean;
}) {
  const p = usePalette();
  const press = useSharedValue(0);
  const lipH = tone === 'clear' ? 0 : 3;
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: press.get() * lipH * 0.75 }] }));
  const face = tone === 'gold' ? p.fills.gold.fill : tone === 'panel' ? p.raised : 'transparent';
  const lip = tone === 'gold' ? p.fills.gold.lip : p.lip;
  const fg = tone === 'gold' ? p.fills.gold.on : p.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      disabled={disabled}
      onPressIn={() => press.set(withTiming(1, { duration: 90, easing: ease.out }))}
      onPressOut={() => press.set(withTiming(0, { duration: 140, easing: ease.out }))}
      onPress={() => {
        haptic.tap();
        onPress?.();
      }}
    >
      <View style={{ width: size, height: size + lipH, opacity: disabled ? 0.4 : 1 }}>
        {lipH > 0 && <View style={[styles.lip, { top: lipH, borderRadius: size / 2, backgroundColor: lip }]} />}
        <Animated.View
          style={[
            styles.iconFace,
            { width: size, height: size, borderRadius: size / 2, backgroundColor: face },
            tone === 'panel' && { borderWidth: 1.5, borderColor: p.rule },
            faceStyle,
          ]}
        >
          <Icon name={icon} size={size * 0.46} color={fg} />
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  face: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl,
    overflow: 'hidden',
  },
  iconFace: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
