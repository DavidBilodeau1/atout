import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardStyleProvider } from '@/components/cards/cardStyle';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { Avatar } from '@/components/ui/Avatar';
import { Button, IconButton } from '@/components/ui/Button';
import { Txt } from '@/components/ui/Txt';
import { GAME_UIS, HOME_FAN } from '@/games/registry';
import { useT } from '@/i18n';
import { usePrefs } from '@/state/prefs';
import { usePalette } from '@/theme/surface';
import { radius, space, spring } from '@/theme/tokens';
import type { PlayMode } from './games';

export default function Home() {
  const t = useT();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  // Small phones (320 pt wide) get narrower margins so the two-button rows keep their labels.
  const narrow = useWindowDimensions().width < 360;
  const { profile } = usePrefs();
  const [heroHeight, setHeroHeight] = useState(0);

  // First launch: pick a name before anything else.
  useEffect(() => {
    if (!profile.name) {
      const id = setTimeout(() => router.push({ pathname: '/profile', params: { welcome: '1' } }), 450);
      return () => clearTimeout(id);
    }
  }, [profile.name]);

  // Each button picks the game on the next page.
  const pick = (mode: PlayMode) => router.push({ pathname: '/games', params: { mode } });

  return (
    <ScrollView
      contentContainerStyle={[
        styles.page,
        { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.lg },
        narrow && { paddingHorizontal: space.lg },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile.title')}
          onPress={() => router.push('/profile')}
          style={[styles.profile, { backgroundColor: p.raised, borderColor: p.rule }]}
        >
          <Avatar avatar={profile.avatar} size={34} />
          <Txt variant="label" numberOfLines={1} style={{ maxWidth: 160 }}>
            {profile.name || t('profile.title')}
          </Txt>
        </Pressable>
        <IconButton icon="sliders" label={t('home.settings')} onPress={() => router.push('/settings')} />
      </View>

      {/* The name on the left, the cards spilling off the right edge. */}
      <View style={styles.hero} onLayout={(e) => setHeroHeight(e.nativeEvent.layout.height)}>
        <Fan space={heroHeight - WORDMARK_HEIGHT} />
        <Animated.View entering={FadeInDown.delay(250).duration(500)} style={styles.wordmark}>
          <Txt variant="hero" size={76} style={{ lineHeight: 78 }}>
            {t('app.name')}
          </Txt>
          <Txt tone="dim" size={16}>
            {t('home.tagline', { n: GAME_UIS.length })}
          </Txt>
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(380).duration(500)} style={styles.actions}>
        {/* Online with anyone, or a private table for friends (code); then joining a code, or solo. */}
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button label={t('home.quick')} icon="globe" style={{ flex: 1 }} tight={narrow} onPress={() => pick('online')} />
          <Button label={t('home.create')} icon="plus" variant="secondary" style={{ flex: 1 }} tight={narrow} onPress={() => pick('create')} />
        </View>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button label={t('home.join')} icon="enter" variant="sky" style={{ flex: 1 }} tight={narrow} onPress={() => router.push('/join')} />
          <Button label={t('home.solo')} icon="bot" variant="mint" style={{ flex: 1 }} tight={narrow} onPress={() => pick('solo')} />
        </View>
      </Animated.View>
    </ScrollView>
  );
}

/** Height of the wordmark under the fan. */
const WORDMARK_HEIGHT = 80;

/** Three cards from three games, fanned out, dealt in on launch, gently breathing. They fill the room above the wordmark. */
function Fan({ space: room }: { space: number }) {
  const t = useT();
  const width = Math.round(Math.max(64, Math.min(140, room * 0.52)));
  const breathe = useSharedValue(0);
  useEffect(() => {
    breathe.set(withRepeat(withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [breathe]);
  return (
    <View style={[styles.fan, { height: Math.max(room, 120), width: width * 2.6 }]}>
      {room > 0 &&
        HOME_FAN.map(({ ui, card }, k) => (
          <FanCard key={card.id} index={k} breathe={breathe} spread={width * 0.62}>
            <CardStyleProvider value={ui.cardStyle}>
              <PlayingCard card={card} width={width} emblem={ui.emblem?.(card, t)} />
            </CardStyleProvider>
          </FanCard>
        ))}
    </View>
  );
}

function FanCard({
  index,
  breathe,
  spread,
  children,
}: {
  index: number;
  breathe: ReturnType<typeof useSharedValue<number>>;
  spread: number;
  children: React.ReactNode;
}) {
  const angle = (index - 1) * 14;
  const dealt = useSharedValue(0);
  useEffect(() => {
    dealt.set(withDelay(120 + index * 110, withSpring(1, spring.card)));
  }, [dealt, index]);
  const style = useAnimatedStyle(() => {
    const d = dealt.get();
    const b = breathe.get();
    return {
      opacity: Math.min(1, d * 2),
      transform: [
        { translateY: (1 - d) * 160 + (index === 1 ? -14 : 0) - b * (index === 1 ? 5 : 3) },
        { translateX: (index - 1) * spread * d },
        { rotate: `${angle * d + (index - 1) * b * 1.5}deg` },
      ],
    };
  });
  return <Animated.View style={[styles.fanCard, { zIndex: index === 1 ? 2 : 1 }, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  page: {
    paddingHorizontal: space.xl,
    gap: space.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingRight: space.md,
    paddingLeft: 5,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  // Takes whatever height is left: the fan grows on tall phones, shrinks on small ones.
  hero: {
    flexGrow: 1,
    minHeight: 150,
    justifyContent: 'flex-end',
  },
  wordmark: {
    gap: 2,
  },
  fan: {
    position: 'absolute',
    top: 0,
    right: -space.xl - 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fanCard: {
    position: 'absolute',
  },
  actions: {
    gap: space.md,
  },
});
