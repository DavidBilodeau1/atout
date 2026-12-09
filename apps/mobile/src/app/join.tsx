import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { ROOM_CODE_LENGTH, isValidRoomCode, normalizeRoomCode } from '@atout/engine';
import { Button } from '@/components/ui/Button';
import { ModalScreen } from '@/components/ui/ModalScreen';
import { Txt } from '@/components/ui/Txt';
import { haptic } from '@/feedback';
import { useT } from '@/i18n';
import { ServerUnreachable, roomInfo } from '@/net/server';
import { usePalette } from '@/theme/surface';
import { font, space } from '@/theme/tokens';

export default function Join() {
  const t = useT();
  const p = usePalette();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  const fail = (msg: string) => {
    setError(msg);
    haptic.error();
    shake.set(
      withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 70 }), withTiming(-6, { duration: 60 }), withTiming(0, { duration: 50 })),
    );
  };

  const submit = async (value: string) => {
    if (!isValidRoomCode(value) || checking) return fail(t('join.notFound'));
    setChecking(true);
    setError(null);
    try {
      const info = await roomInfo(value);
      if (!info) return fail(t('join.notFound'));
      haptic.success();
      router.replace({ pathname: '/room/[code]', params: { code: value } });
    } catch (e) {
      fail(e instanceof ServerUnreachable ? t('home.unreachable') : t('join.notFound'));
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const id = setTimeout(() => input.current?.focus(), 350);
    return () => clearTimeout(id);
  }, []);

  return (
    <ModalScreen
      title={t('join.title')}
      footer={
        <Button
          label={checking ? t('join.checking') : t('join.go')}
          icon="enter"
          variant="sky"
          loading={checking}
          disabled={code.length < ROOM_CODE_LENGTH}
          onPress={() => submit(code)}
        />
      }
    >
      <Txt tone="dim">{t('join.hint')}</Txt>
      <Pressable onPress={() => input.current?.focus()} accessibilityLabel={t('lobby.code')}>
        <Animated.View style={[styles.boxes, shakeStyle]}>
          {Array.from({ length: ROOM_CODE_LENGTH }, (_, k) => {
            const ch = code[k];
            const focused = k === code.length;
            return (
              <View
                key={k}
                style={[
                  styles.box,
                  { backgroundColor: ch ? p.raised : p.well, borderColor: p.rule },
                  focused && { borderColor: p.fills.sky.lip, borderWidth: 2.5 },
                  error ? { borderColor: p.fills.coral.lip } : null,
                ]}
              >
                {ch ? (
                  <Animated.Text entering={FadeIn.duration(120)} style={[styles.letter, { color: p.text }]}>
                    {ch}
                  </Animated.Text>
                ) : null}
              </View>
            );
          })}
        </Animated.View>
      </Pressable>
      <TextInput
        ref={input}
        value={code}
        onChangeText={(raw) => {
          const next = normalizeRoomCode(raw).slice(0, ROOM_CODE_LENGTH);
          setError(null);
          if (next.length > code.length) haptic.tap();
          setCode(next);
          if (next.length === ROOM_CODE_LENGTH) submit(next);
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        maxLength={ROOM_CODE_LENGTH + 2}
        style={styles.hidden}
        caretHidden
        accessibilityLabel={t('lobby.code')}
      />
      {error && (
        <Animated.View entering={FadeIn}>
          <Txt tone="coral" align="center">
            {error}
          </Txt>
        </Animated.View>
      )}
    </ModalScreen>
  );
}

const styles = StyleSheet.create({
  boxes: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.md,
  },
  box: {
    width: 64,
    height: 86,
    borderRadius: 10,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  letter: {
    fontFamily: font.displayBold,
    fontSize: 42,
  },
  hidden: {
    position: 'absolute',
    opacity: 0,
    width: 1,
    height: 1,
  },
});
