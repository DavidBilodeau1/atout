import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { AVATAR_EMOJIS, NAME_MAX_LENGTH, cleanName } from '@atout/engine';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ModalScreen } from '@/components/ui/ModalScreen';
import { Txt } from '@/components/ui/Txt';
import { haptic } from '@/feedback';
import { useT } from '@/i18n';
import { usePrefs } from '@/state/prefs';
import { usePalette } from '@/theme/surface';
import { avatarColors, font, radius, space } from '@/theme/tokens';

const COLUMNS = 6;

export default function ProfileScreen() {
  const t = useT();
  const p = usePalette();
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const { profile, saveProfile } = usePrefs();
  const [name, setName] = useState(profile.name);
  const [avatar, setAvatar] = useState(profile.avatar);
  const clean = cleanName(name);
  // Cell sizes come from the measured width (percent widths + aspectRatio in wrapping rows
  // confuse the layout engine). Six animals to a row, all ten colours on one row.
  const { width: windowWidth } = useWindowDimensions();
  const [rowWidth, setRowWidth] = useState(Math.min(windowWidth, 560) - space.xl * 2);
  const cell = Math.floor((rowWidth - (COLUMNS - 1) * space.sm) / COLUMNS);
  const swatch = Math.min(36, Math.floor((rowWidth - (avatarColors.length - 1) * space.sm) / avatarColors.length));

  const save = () => {
    if (!clean) return;
    haptic.success();
    saveProfile({ name: clean, avatar });
    router.back();
  };

  return (
    <ModalScreen
      title={welcome ? t('profile.welcome') : t('profile.title')}
      closable={!welcome || !!profile.name}
      footer={<Button label={t('profile.save')} icon="check" disabled={!clean} onPress={save} />}
    >
      {welcome ? <Txt tone="dim">{t('profile.welcomeHint')}</Txt> : null}

      <View style={styles.identity}>
        <Animated.View key={`${avatar.emoji}${avatar.color}`} entering={ZoomIn.springify().damping(12)}>
          <Avatar avatar={avatar} size={76} />
        </Animated.View>
        <View style={{ flex: 1, gap: space.sm }}>
          <Txt variant="label" tone="dim">
            {t('profile.name')}
          </Txt>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t('profile.namePlaceholder')}
            placeholderTextColor={p.textFaint}
            maxLength={NAME_MAX_LENGTH}
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={save}
            style={[styles.input, { backgroundColor: p.well, borderColor: p.rule, color: p.text }]}
            selectionColor={p.fills.sky.lip}
          />
        </View>
      </View>

      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="dim">
          {t('profile.avatar')}
        </Txt>
        <View style={styles.grid} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
          {AVATAR_EMOJIS.map((emoji) => {
            const selected = emoji === avatar.emoji;
            return (
              <Pressable
                key={emoji}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  haptic.tap();
                  setAvatar({ ...avatar, emoji });
                }}
                style={[
                  styles.emojiCell,
                  { width: cell, height: cell, backgroundColor: p.raised, borderColor: p.rule },
                  // The chosen animal sits on the chosen colour, as it will at the table.
                  selected && { borderColor: p.select, borderWidth: 2.5, backgroundColor: avatarColors[avatar.color % avatarColors.length] },
                ]}
              >
                <Text style={{ fontSize: Math.round(cell * 0.5) }} allowFontScaling={false}>
                  {emoji}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="dim">
          {t('profile.color')}
        </Txt>
        <View style={styles.colors}>
          {avatarColors.map((c, k) => {
            const selected = k === avatar.color;
            return (
              <Pressable
                key={c}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${t('profile.color')} ${k + 1}`}
                onPress={() => {
                  haptic.tap();
                  setAvatar({ ...avatar, color: k });
                }}
                hitSlop={{ top: 10, bottom: 10, left: 3, right: 3 }}
                style={[
                  styles.swatch,
                  { width: swatch, height: swatch, backgroundColor: c },
                  selected && { borderColor: p.select, borderWidth: 3, transform: [{ scale: 1.12 }] },
                ]}
              />
            );
          })}
        </View>
      </View>
    </ModalScreen>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.lg,
  },
  input: {
    height: 54,
    borderRadius: radius.sm + 4,
    paddingHorizontal: space.lg,
    borderWidth: 1.5,
    fontFamily: font.bodyMedium,
    fontSize: 18,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  emojiCell: {
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  colors: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
  },
  // The touch area (hitSlop) is taller than the dot.
  swatch: {
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'rgba(12,37,46,0.12)',
  },
});
