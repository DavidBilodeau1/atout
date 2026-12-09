import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { usePalette, type Palette } from '@/theme/surface';
import { color, font, text } from '@/theme/tokens';

type Variant = 'hero' | 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'label' | 'caption' | 'number';

const variants: Record<Variant, TextStyle> = {
  // The wordmark and big scores keep the "printed on cards" serif.
  hero: { fontFamily: font.displayBlack, fontSize: text.hero, lineHeight: text.hero * 1.02, letterSpacing: -1.5 },
  display: { fontFamily: font.displayBold, fontSize: text.display, lineHeight: text.display * 1.05, letterSpacing: -0.8 },
  title: { fontFamily: font.titleHeavy, fontSize: text.xxl, lineHeight: text.xxl * 1.08, letterSpacing: -0.9 },
  heading: { fontFamily: font.title, fontSize: text.xl, lineHeight: text.xl * 1.15, letterSpacing: -0.5 },
  body: { fontFamily: font.body, fontSize: text.md, lineHeight: text.md * 1.45 },
  bodyStrong: { fontFamily: font.bodyBold, fontSize: text.md, lineHeight: text.md * 1.4 },
  label: { fontFamily: font.bodyBold, fontSize: text.sm, lineHeight: text.sm * 1.3, letterSpacing: 0.2 },
  caption: { fontFamily: font.bodyMedium, fontSize: text.xs, lineHeight: text.xs * 1.35, letterSpacing: 0.3 },
  number: { fontFamily: font.displayBold, fontSize: text.lg, fontVariant: ['tabular-nums'] },
};

export interface TxtProps extends TextProps {
  variant?: Variant;
  tone?: 'text' | 'dim' | 'faint' | 'gold' | 'coral' | 'frost' | 'mint' | 'ink' | 'onGold';
  align?: TextStyle['textAlign'];
  size?: number;
}

function toneColor(tone: NonNullable<TxtProps['tone']>, p: Palette): string {
  switch (tone) {
    case 'text':
      return p.text;
    case 'dim':
      return p.textDim;
    case 'faint':
      return p.textFaint;
    case 'gold':
      return p.fills.gold.ink;
    case 'coral':
      return p.fills.coral.ink;
    case 'frost':
      return p.fills.sky.ink;
    case 'mint':
      return p.fills.mint.ink;
    case 'ink':
      return color.ink;
    case 'onGold':
      return p.fills.gold.on;
  }
}

/** All text in the app goes through this, so type stays on the scale. */
export function Txt({ variant = 'body', tone = 'text', align, size, style, ...rest }: TxtProps) {
  const palette = usePalette();
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[
        variants[variant],
        { color: toneColor(tone, palette) },
        align ? { textAlign: align } : null,
        size ? { fontSize: size, lineHeight: Math.round(size * 1.15) } : null,
        style,
      ]}
    />
  );
}

export const textStyles = StyleSheet.create(variants);
