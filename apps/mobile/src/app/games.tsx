import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getGame } from '@atout/games';
import { QuadDisc } from '@/components/cards/QuadDisc';
import { IconButton } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { haptic } from '@/feedback';
import { GAME_UIS } from '@/games/registry';
import type { GameUI } from '@/games/types';
import { useT, type TKey } from '@/i18n';
import { createRoom, quickMatch } from '@/net/server';
import { quickParam } from '@/room/RoomScreen';
import { usePalette, type Accent } from '@/theme/surface';
import { color, radius, space } from '@/theme/tokens';

export type PlayMode = 'online' | 'create' | 'solo';

/** What each home button leads to: its colour (design.md, rule 1), icon and words. */
const MODES: Record<PlayMode, { accent: Accent | null; icon: IconName; title: TKey; hint: TKey }> = {
  online: { accent: 'gold', icon: 'globe', title: 'games.online', hint: 'games.onlineHint' },
  create: { accent: null, icon: 'plus', title: 'games.create', hint: 'games.createHint' },
  solo: { accent: 'mint', icon: 'bot', title: 'games.solo', hint: 'games.soloHint' },
};

/**
 * The second step after a home button: which game. Tapping a game goes
 * straight on: a public table (online), a private one (create) or the solo lobby.
 * Online also offers a quick game first: the open table that has waited
 * longest, whatever its game.
 */
export default function Games() {
  const t = useT();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: PlayMode = params.mode === 'online' || params.mode === 'solo' ? params.mode : 'create';
  const m = MODES[mode];
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** `gameId` null: a quick game, any game (online only). */
  const go = async (gameId: string | null) => {
    if (busy) return;
    setError(null);
    if (mode === 'solo' && gameId) {
      router.push({ pathname: '/solo', params: { game: gameId } });
      return;
    }
    setBusy(gameId ?? ANY);
    try {
      if (mode === 'online' || !gameId) {
        const code = await quickMatch(gameId);
        router.push({ pathname: '/room/[code]', params: { code, quick: quickParam(gameId) } });
      } else {
        const code = await createRoom(gameId);
        router.push({ pathname: '/room/[code]', params: { code } });
      }
    } catch {
      haptic.error();
      setError(t('home.unreachable'));
    } finally {
      setBusy(null);
    }
  };

  const chip = m.accent ? p.fills[m.accent] : null;
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <IconButton icon="back" label={t('games.back')} onPress={() => router.back()} size={40} />
        <View style={[styles.modeChip, chip ? { backgroundColor: chip.fill, borderColor: chip.lip } : { backgroundColor: p.raised, borderColor: p.rule }]}>
          <Icon name={m.icon} size={15} color={chip ? chip.on : p.text} strokeWidth={2.4} />
          <Txt variant="label" size={14} style={{ color: chip ? chip.on : p.text }}>
            {t(m.title)}
          </Txt>
        </View>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space.xl }]} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInDown.duration(380)} style={{ gap: space.xs }}>
          <Txt variant="title" size={30} style={{ lineHeight: 34 }}>
            {t('home.chooseGame')}
          </Txt>
          <Txt tone="dim">{t(m.hint)}</Txt>
        </Animated.View>
        {error && (
          <Animated.View entering={FadeIn} style={[styles.error, { borderColor: p.fills.coral.lip }]}>
            <Icon name="wifiOff" size={16} color={p.fills.coral.ink} />
            <Txt variant="caption" tone="coral" style={{ flex: 1 }}>
              {error}
            </Txt>
          </Animated.View>
        )}
        <View style={{ gap: space.md }}>
          {mode === 'online' && (
            <Animated.View entering={FadeInDown.delay(30).duration(380)}>
              <QuickGameCard busy={busy === ANY} disabled={!!busy && busy !== ANY} onPress={() => go(null)} />
            </Animated.View>
          )}
          {GAME_UIS.map((g, k) => (
            <Animated.View key={g.id} entering={FadeInDown.delay(60 + k * 45).duration(380)}>
              <GameCard game={g} busy={busy === g.id} disabled={!!busy && busy !== g.id} onPress={() => go(g.id)} />
            </Animated.View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** `busy` while a quick game (any game) is being found. */
const ANY = '*';

/** Online's first choice: the open table that has waited longest, whatever the game (a random one opens if none). Gold, like the Online button. */
function QuickGameCard({ busy, disabled, onPress }: { busy: boolean; disabled: boolean; onPress: () => void }) {
  const t = useT();
  const gold = usePalette().fills.gold;
  const [pressed, setPressed] = useState(false);
  return (
    <View style={{ paddingBottom: 4, opacity: disabled ? 0.55 : 1 }}>
      <View style={[styles.cardLip, { backgroundColor: gold.lip }]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('games.quick')}. ${t('games.quickHint')}`}
        accessibilityState={{ busy, disabled }}
        disabled={disabled}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onPress={() => {
          haptic.tap();
          onPress();
        }}
        style={[styles.card, styles.quick, { backgroundColor: gold.fill, borderColor: gold.lip }, pressed && styles.cardPressed]}
      >
        <View style={[styles.quickIcon, { borderColor: gold.on }]}>
          <Icon name="bolt" size={20} color={gold.on} strokeWidth={2.4} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="title" size={22} style={{ lineHeight: 26, color: gold.on }}>
            {t('games.quick')}
          </Txt>
          <Txt size={15} style={{ lineHeight: 20, color: gold.on, opacity: 0.85 }}>
            {t('games.quickHint')}
          </Txt>
        </View>
        {busy ? <ActivityIndicator color={gold.on} /> : <Icon name="chevron" size={20} color={gold.on} />}
      </Pressable>
    </View>
  );
}

/** The game's special cards, as coloured tokens: they are the app's palette. */
export function Tokens({ game }: { game: GameUI }) {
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

/** One game: name, tokens, what it's about, how many play, its rules. The whole card is the button. */
function GameCard({ game, busy, disabled, onPress }: { game: GameUI; busy: boolean; disabled: boolean; onPress: () => void }) {
  const t = useT();
  const p = usePalette();
  const def = getGame(game.id);
  const [pressed, setPressed] = useState(false);
  // The whole card is one button, laid under its content: the "Rules" link sits on top (never a button inside a button).
  return (
    <View style={{ paddingBottom: 4, opacity: disabled ? 0.55 : 1 }}>
      <View style={[styles.cardLip, { backgroundColor: p.lip }]} />
      <View style={[styles.card, { backgroundColor: p.raised, borderColor: p.rule }, pressed && styles.cardPressed]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t(game.name)}. ${t(game.tagline)}`}
          accessibilityState={{ busy, disabled }}
          disabled={disabled}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          onPress={() => {
            haptic.tap();
            onPress();
          }}
          style={StyleSheet.absoluteFill}
        />
        <View pointerEvents="box-none" style={{ gap: space.sm }}>
          <View pointerEvents="none" style={styles.cardHead}>
            <Txt variant="title" size={22} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, lineHeight: 26 }}>
              {t(game.name)}
            </Txt>
            <Tokens game={game} />
          </View>
          <View pointerEvents="none">
            <Txt tone="dim" size={15} style={{ lineHeight: 21 }}>
              {t(game.tagline)}
            </Txt>
          </View>
          <View pointerEvents="box-none" style={styles.cardFoot}>
            <View pointerEvents="none" style={styles.meta}>
              <Icon name="user" size={14} color={p.textFaint} />
              <Txt variant="caption" tone="faint">
                {t('home.players', { min: def?.minPlayers ?? 2, max: def?.maxPlayers ?? 8 })}
              </Txt>
            </View>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${t('home.rules')} · ${t(game.name)}`}
              hitSlop={10}
              onPress={() => router.push({ pathname: '/rules', params: { game: game.id } })}
              style={styles.meta}
            >
              <Icon name="book" size={14} color={p.fills.sky.ink} />
              <Txt variant="label" size={13} tone="frost">
                {t('home.rules')}
              </Txt>
            </Pressable>
            <View pointerEvents="none" style={{ flex: 1, alignItems: 'flex-end' }}>
              {busy ? <ActivityIndicator color={p.text} /> : <Icon name="chevron" size={20} color={p.textDim} />}
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderBottomWidth: 3,
  },
  page: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    gap: space.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    padding: space.lg,
    borderRadius: radius.md + 2,
    borderWidth: 1.5,
  },
  cardPressed: {
    transform: [{ translateY: 3 }],
  },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardLip: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 4,
    bottom: 0,
    borderRadius: radius.md + 2,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    marginTop: 2,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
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
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
});
