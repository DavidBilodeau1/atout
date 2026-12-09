import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SeatId, SeatMeta } from '@atout/engine';
import { qod } from '@atout/games';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { CountUp } from '@/components/Effects';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Txt } from '@/components/ui/Txt';
import { haptic } from '@/feedback';
import type { T } from '@/i18n';
import type { Timer } from '@/room/store';
import { usePrefs } from '@/state/prefs';
import { usePalette } from '@/theme/surface';
import { color, radius, space, spring } from '@/theme/tokens';
import { emblemFor, roundPoints, type View as QodView } from './model';

const ACTION_TONE = { freeze: 'frost', flip3: 'coral', second: 'mint' } as const;

// ───────────────────────────── choose a target ─────────────────────────────

export function TargetSheet({
  visible,
  view,
  you,
  seats,
  t,
  onPick,
}: {
  visible: boolean;
  view: QodView;
  you: SeatId | null;
  seats: SeatMeta[];
  t: T;
  onPick: (seat: SeatId) => void;
}) {
  const { settings } = usePrefs();
  const pal = usePalette();
  const day = pal.mode === 'day';
  // Keep showing the last choice while the sheet slides away.
  const [shown, setShown] = useState(view.choice);
  if (view.choice && view.choice !== shown) setShown(view.choice);
  const choice = view.choice ?? shown;
  if (!choice) return null;
  const tone = ACTION_TONE[choice.action];

  return (
    <Sheet visible={visible} tone={tone}>
      <View style={styles.targetHead}>
        <PlayingCard card={choice.card} width={64} emblem={emblemFor(choice.card, t)} glow={tone} />
        <View style={{ flex: 1, gap: space.xs }}>
          <Txt variant="title" size={26}>
            {t(`qod.${choice.action}.title`)}
          </Txt>
          <Txt tone="dim">{t(`qod.${choice.action}.hint`)}</Txt>
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        {choice.options.map((seat, k) => {
          const p = view.players.find((x) => x.seat === seat)!;
          const meta = seats.find((s) => s.id === seat);
          const risk = qod.bustChance(view.remaining, p);
          return (
            <Animated.View key={seat} entering={FadeInDown.delay(60 + k * 45).duration(260)}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={meta?.name}
                onPress={() => {
                  haptic.medium();
                  onPick(seat);
                }}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: pal.panel, borderColor: pal.hairline },
                  day && { borderWidth: 1.5, borderBottomWidth: 3.5 },
                  pressed && { backgroundColor: pal.fills.gold.tint, borderColor: day ? pal.fills.gold.lip : pal.fills.gold.fill },
                ]}
              >
                <Avatar avatar={meta?.avatar ?? { emoji: '🙂', color: 0 }} size={38} />
                <View style={{ flex: 1 }}>
                  <Txt variant="bodyStrong" numberOfLines={1}>
                    {seat === you ? `${meta?.name} · ${t('qod.you')}` : meta?.name}
                  </Txt>
                  <Txt variant="caption" tone="faint">
                    {t('qod.numbersOf7', { n: p.numbers.length })} · {t('qod.total')} {p.total}
                    {settings.hints && p.numbers.length > 0 && !p.second ? ` · ${t('qod.risk').toLowerCase()} ${Math.round(risk * 100)} %` : ''}
                  </Txt>
                </View>
                <Txt variant="number" tone="gold">
                  {roundPoints(p)}
                </Txt>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </Sheet>
  );
}

// ───────────────────────────── end of round ─────────────────────────────

function Progress({ value, delay }: { value: number; delay: number }) {
  const pal = usePalette();
  const w = useSharedValue(0);
  useEffect(() => {
    w.set(withDelay(delay, withTiming(Math.min(1, value), { duration: 700 })));
  }, [value, delay, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  return (
    <View style={[styles.progressTrack, { backgroundColor: pal.track }]}>
      <Animated.View style={[styles.progressFill, { backgroundColor: pal.fills.gold.fill }, style]} />
    </View>
  );
}

export function RoundSheet({
  visible,
  view,
  you,
  seats,
  timer,
  t,
  onNext,
  pending,
}: {
  visible: boolean;
  view: QodView;
  you: SeatId | null;
  seats: SeatMeta[];
  timer: Timer | null;
  t: T;
  onNext: () => void;
  pending: boolean;
}) {
  const pal = usePalette();
  const ready = !!you && view.ready.includes(you);
  const [left, setLeft] = useState<{ endsAt: number; seconds: number } | null>(null);
  useEffect(() => {
    if (!timer || ready) return;
    // The deadline also covers the last animations, so never show more than the announced delay.
    const cap = Math.ceil(timer.total / 1000);
    const tick = () => setLeft({ endsAt: timer.endsAt, seconds: Math.min(cap, Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000))) });
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 500);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [timer, ready]);
  const secondsLeft = timer && !ready && left?.endsAt === timer.endsAt ? left.seconds : null;

  const rows = [...view.players].sort((a, b) => b.total - a.total);
  return (
    <Sheet visible={visible}>
      <Txt variant="title" align="center" style={{ marginBottom: space.lg }}>
        {t('qod.roundTitle', { n: view.round })}
      </Txt>
      <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: space.md }}>
        {rows.map((p, k) => {
          const meta = seats.find((s) => s.id === p.seat);
          const score = p.roundScore ?? 0;
          const isReady = view.ready.includes(p.seat);
          return (
            <Animated.View key={p.seat} entering={FadeInDown.delay(k * 70).duration(280)} style={styles.scoreRow}>
              <Txt variant="label" tone="faint" style={{ width: 18 }}>
                {k + 1}
              </Txt>
              <View>
                <Avatar avatar={meta?.avatar ?? { emoji: '🙂', color: 0 }} size={34} />
                {isReady && (
                  <Animated.View entering={ZoomIn.springify()} style={[styles.readyBadge, { backgroundColor: pal.fills.mint.fill }]}>
                    <Icon name="check" size={11} color={pal.fills.mint.on} strokeWidth={3} />
                  </Animated.View>
                )}
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Txt variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {p.seat === you ? t('qod.you') : meta?.name}
                  </Txt>
                  <Txt
                    variant="label"
                    style={{
                      color: p.status === 'busted' ? pal.fills.coral.ink : p.status === 'seven' && pal.mode === 'night' ? color.goldBright : pal.fills.gold.ink,
                    }}
                  >
                    {p.status === 'busted' ? '0' : `+${score}`}
                    {p.status === 'seven' ? ' ★' : ''}
                  </Txt>
                </View>
                <Progress value={p.total / view.config.target} delay={250 + k * 70} />
              </View>
              <CountUp variant="number" value={p.total} style={{ minWidth: 40, textAlign: 'right' }} />
            </Animated.View>
          );
        })}
      </ScrollView>
      <Button
        style={{ marginTop: space.xl }}
        label={ready ? t('game.waitingOthers') : secondsLeft !== null ? `${t('game.continue')} · ${secondsLeft}` : t('game.continue')}
        icon={ready ? 'hourglass' : 'play'}
        variant={ready ? 'secondary' : 'primary'}
        disabled={ready}
        loading={pending && !ready}
        onPress={onNext}
      />
    </Sheet>
  );
}

// ───────────────────────────── game over ─────────────────────────────

export function GameOver({
  visible,
  view,
  you,
  seats,
  isHost,
  t,
  onRematch,
  onHome,
}: {
  visible: boolean;
  view: QodView;
  you: SeatId | null;
  seats: SeatMeta[];
  isHost: boolean;
  t: T;
  onRematch: () => void;
  onHome: () => void;
}) {
  const insets = useSafeAreaInsets();
  const pal = usePalette();
  const scale = useSharedValue(0);
  useEffect(() => {
    if (visible) scale.set(withDelay(150, withSpring(1, spring.bouncy)));
    else scale.set(0);
  }, [visible, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  if (!visible) return null;

  const winner = view.winners[0];
  const winnerMeta = seats.find((s) => s.id === winner);
  const standings = [...view.players].sort((a, b) => b.total - a.total);
  return (
    <Animated.View
      entering={FadeIn.duration(400)}
      style={[
        StyleSheet.absoluteFill,
        styles.over,
        { backgroundColor: pal.overlay, paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl },
      ]}
    >
      <Animated.View style={[{ alignItems: 'center', gap: space.md }, pop]}>
        <Icon name="crown" size={40} color={pal.mode === 'day' ? pal.fills.gold.lip : pal.fills.gold.fill} strokeWidth={1.6} />
        <Avatar avatar={winnerMeta?.avatar ?? { emoji: '🏆', color: 1 }} size={104} active />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(350).duration(400)} style={{ alignItems: 'center', gap: space.xs, marginTop: space.xl }}>
        <Txt variant="display" size={34} align="center">
          {winner === you ? t('game.youWin') : t('game.winner', { name: winnerMeta?.name ?? '?' })}
        </Txt>
        <Txt tone="dim">{t('game.points', { n: standings[0]?.total ?? 0 })}</Txt>
      </Animated.View>

      <View style={styles.standings}>
        {standings.map((p, k) => {
          const meta = seats.find((s) => s.id === p.seat);
          return (
            <Animated.View
              key={p.seat}
              entering={FadeInDown.delay(550 + k * 80).duration(300)}
              style={[styles.standingRow, { backgroundColor: pal.panel }, pal.mode === 'day' && { borderWidth: 1.5, borderColor: pal.hairline }]}
            >
              <Txt variant="number" tone={k === 0 ? 'gold' : 'faint'} style={{ width: 26 }}>
                {k + 1}
              </Txt>
              <Avatar avatar={meta?.avatar ?? { emoji: '🙂', color: 0 }} size={30} />
              <Txt variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {p.seat === you ? t('qod.you') : meta?.name}
              </Txt>
              <Txt variant="number" tone={k === 0 ? 'gold' : 'text'}>
                {p.total}
              </Txt>
            </Animated.View>
          );
        })}
      </View>

      <View style={{ gap: space.md, alignSelf: 'stretch' }}>
        {isHost ? (
          <Button label={t('game.rematch')} icon="play" onPress={onRematch} />
        ) : (
          <Txt variant="caption" tone="faint" align="center">
            {t('game.waitRematch')}
          </Txt>
        )}
        <Button label={t('game.home')} variant="secondary" icon="leave" onPress={onHome} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  targetHead: {
    flexDirection: 'row',
    gap: space.lg,
    alignItems: 'center',
    marginBottom: space.xl,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  readyBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 5,
    borderRadius: 3,
  },
  over: {
    alignItems: 'center',
    paddingHorizontal: space.xl,
  },
  standings: {
    alignSelf: 'stretch',
    flex: 1,
    justifyContent: 'center',
    gap: space.sm,
    marginVertical: space.xl,
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
  },
});
