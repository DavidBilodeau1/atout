import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getGame } from '@atout/games';
import { CardStyleProvider } from '@/components/cards/cardStyle';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { QuadDisc } from '@/components/cards/QuadDisc';
import { Avatar } from '@/components/ui/Avatar';
import { Button, IconButton } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { haptic } from '@/feedback';
import { GAME_UIS } from '@/games/registry';
import type { GameUI } from '@/games/types';
import { useT } from '@/i18n';
import { createRoom, quickMatch } from '@/net/server';
import { usePrefs } from '@/state/prefs';
import { usePalette } from '@/theme/surface';
import { color, radius, space, spring } from '@/theme/tokens';

export default function Home() {
  const t = useT();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  // Small phones (320 pt wide) get narrower margins so the two-button rows keep their labels.
  const narrow = useWindowDimensions().width < 360;
  const { profile } = usePrefs();
  const [gameId, setGameId] = useState(GAME_UIS[0].id);
  const [creating, setCreating] = useState(false);
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroHeight, setHeroHeight] = useState(0);
  const game = GAME_UIS.find((g) => g.id === gameId)!;

  // First launch: pick a name before anything else.
  useEffect(() => {
    if (!profile.name) {
      const id = setTimeout(() => router.push({ pathname: '/profile', params: { welcome: '1' } }), 450);
      return () => clearTimeout(id);
    }
  }, [profile.name]);

  const create = async () => {
    setError(null);
    setCreating(true);
    try {
      const code = await createRoom(gameId);
      router.push({ pathname: '/room/[code]', params: { code } });
    } catch {
      haptic.error();
      setError(t('home.unreachable'));
    } finally {
      setCreating(false);
    }
  };

  const online = async () => {
    setError(null);
    setMatching(true);
    try {
      const code = await quickMatch(gameId);
      router.push({ pathname: '/room/[code]', params: { code, quick: gameId } });
    } catch {
      haptic.error();
      setError(t('home.unreachable'));
    } finally {
      setMatching(false);
    }
  };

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
        <Fan game={game} space={heroHeight - WORDMARK_HEIGHT} />
        <Animated.View entering={FadeInDown.delay(250).duration(500)} style={styles.wordmark}>
          <Txt variant="hero" size={76} style={{ lineHeight: 78 }}>
            {t('app.name')}
          </Txt>
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(380).duration(500)} style={styles.games}>
        {GAME_UIS.map((g) => (
          <GameCard key={g.id} game={g} selected={g.id === gameId} onPress={() => setGameId(g.id)} />
        ))}
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(480).duration(500)} style={styles.actions}>
        {/* Online with anyone, or a private table for friends (code); then joining a code, or solo. */}
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button label={t('home.quick')} icon="globe" loading={matching} disabled={creating} style={{ flex: 1 }} tight={narrow} onPress={online} />
          <Button
            label={t('home.create')}
            icon="plus"
            variant="secondary"
            loading={creating}
            disabled={matching}
            style={{ flex: 1 }}
            tight={narrow}
            onPress={create}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button label={t('home.join')} icon="enter" variant="sky" style={{ flex: 1 }} tight={narrow} onPress={() => router.push('/join')} />
          <Button
            label={t('home.solo')}
            icon="bot"
            variant="mint"
            style={{ flex: 1 }}
            tight={narrow}
            onPress={() => router.push({ pathname: '/solo', params: { game: gameId } })}
          />
        </View>
        {error && (
          <Animated.View entering={FadeIn} style={[styles.error, { borderColor: p.fills.coral.lip }]}>
            <Icon name="wifiOff" size={16} color={p.fills.coral.ink} />
            <Txt variant="caption" tone="coral" style={{ flex: 1 }}>
              {error}
            </Txt>
          </Animated.View>
        )}
      </Animated.View>
    </ScrollView>
  );
}

/** Height of the wordmark under the fan. */
const WORDMARK_HEIGHT = 80;

/** Three cards fanned out, dealt in on launch, gently breathing. They fill the room above the wordmark. */
function Fan({ game, space: room }: { game: GameUI; space: number }) {
  const t = useT();
  const width = Math.round(Math.max(64, Math.min(124, room * 0.5)));
  const breathe = useSharedValue(0);
  useEffect(() => {
    breathe.set(withRepeat(withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [breathe]);
  return (
    <View style={[styles.fan, { height: Math.max(room, 120), width: width * 2.6 }]}>
      <CardStyleProvider value={game.cardStyle}>
        {room > 0 &&
          game.showcase.map((card, k) => (
            <FanCard key={card.id} index={k} breathe={breathe} spread={width * 0.62}>
              <PlayingCard card={card} width={width} emblem={game.emblem?.(card, t)} />
            </FanCard>
          ))}
      </CardStyleProvider>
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

/** The game's special cards, as coloured tokens: they are the app's palette. */
function Tokens({ game }: { game: GameUI }) {
  const p = usePalette();
  const tokens = game.tokens ?? [];
  return (
    <View style={styles.tokens}>
      {tokens.map((tk, k) => {
        const f = p.fills[tk.accent];
        return (
          <View
            key={k}
            style={[styles.token, { backgroundColor: tk.quad ? p.raised : f.fill, borderColor: p.raised, marginLeft: k ? -7 : 0, zIndex: tokens.length - k }]}
          >
            {tk.quad ? (
              <View style={styles.quad}>
                <QuadDisc size={24} colors={tk.quad} hole={tk.text ? 0.66 : 0} />
                {tk.text ? (
                  <Txt variant="label" size={8} style={styles.quadText}>
                    {tk.text}
                  </Txt>
                ) : null}
              </View>
            ) : tk.icon ? (
              <Icon name={tk.icon} size={13} color={f.on} strokeWidth={2.6} />
            ) : (
              <Txt variant="label" size={11} style={{ color: f.on }}>
                {tk.text}
              </Txt>
            )}
          </View>
        );
      })}
    </View>
  );
}

/**
 * One game in the list. Every game shows its name and tokens; the picked one
 * opens to its tagline, player count and rules.
 */
function GameCard({ game, selected, onPress }: { game: GameUI; selected: boolean; onPress: () => void }) {
  const t = useT();
  const p = usePalette();
  const def = getGame(game.id);
  return (
    <Animated.View layout={LinearTransition.duration(220)} style={{ paddingBottom: 4 }}>
      <View style={[styles.cardLip, { backgroundColor: selected ? p.select : p.lip }]} />
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={onPress}
        style={[styles.card, { backgroundColor: p.raised, borderColor: selected ? p.select : p.rule }, !selected && styles.cardClosed]}
      >
        <View style={styles.cardHead}>
          <Txt
            variant="title"
            size={selected ? 24 : 19}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={{ flex: 1, lineHeight: selected ? 27 : 22 }}
          >
            {t(game.name)}
          </Txt>
          <Tokens game={game} />
        </View>
        {selected && (
          <Animated.View entering={FadeIn.duration(220)} style={{ gap: space.sm }}>
            <Txt tone="dim" size={15} style={{ lineHeight: 21 }}>
              {t(game.tagline)}
            </Txt>
            <View style={styles.cardFoot}>
              <View style={styles.meta}>
                <Icon name="user" size={14} color={p.textFaint} />
                <Txt variant="caption" tone="faint">
                  {t('home.players', { min: def?.minPlayers ?? 2, max: def?.maxPlayers ?? 8 })}
                </Txt>
              </View>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => router.push({ pathname: '/rules', params: { game: game.id } })}
                style={styles.meta}
              >
                <Icon name="book" size={14} color={p.fills.sky.ink} />
                <Txt variant="label" size={13} tone="frost">
                  {t('home.rules')}
                </Txt>
              </Pressable>
            </View>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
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
  wordmark: {},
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
  card: {
    padding: space.lg,
    gap: space.sm,
    borderRadius: radius.md + 2,
    borderWidth: 2,
  },
  cardClosed: {
    paddingVertical: 11,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  cardLip: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 4,
    bottom: 0,
    borderRadius: radius.md + 2,
  },
  tokens: {
    flexDirection: 'row',
  },
  quad: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quadText: {
    position: 'absolute',
    color: color.ink,
  },
  token: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  games: {
    gap: space.sm,
  },
  actions: {
    gap: space.md,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
});
