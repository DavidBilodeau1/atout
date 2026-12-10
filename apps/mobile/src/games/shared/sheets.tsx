import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SeatId, SeatMeta } from '@atout/engine';
import { CountUp } from '@/components/Effects';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Txt } from '@/components/ui/Txt';
import { haptic } from '@/feedback';
import type { T } from '@/i18n';
import type { Timer } from '@/room/store';
import { usePalette, type Accent } from '@/theme/surface';
import { radius, space, spring } from '@/theme/tokens';
import { FALLBACK_AVATAR } from './table';

// ───────────────────────────── pick one ─────────────────────────────

export interface Choice<K extends string | number> {
  key: K;
  label: string;
  /** Drawn on the left: an avatar, a suit, a card… */
  lead?: ReactNode;
  detail?: string;
}

/** A sheet that asks one question with a few answers (a suit, whose pile to steal…). */
export function ChoiceSheet<K extends string | number>({
  visible,
  title,
  hint,
  accent = 'gold',
  head,
  choices,
  onPick,
  onDismiss,
}: {
  visible: boolean;
  title: string;
  hint?: string;
  accent?: Accent;
  /** Shown left of the title (the card being played, say). */
  head?: ReactNode;
  choices: Choice<K>[];
  onPick: (key: K) => void;
  /** When given, the sheet can be dismissed without choosing. */
  onDismiss?: () => void;
}) {
  const pal = usePalette();
  return (
    <Sheet visible={visible} tone={accent === 'sky' ? 'frost' : accent} onDismiss={onDismiss}>
      <View style={styles.choiceHead}>
        {head}
        <View style={{ flex: 1, gap: space.xs }}>
          <Txt variant="title">{title}</Txt>
          {hint ? <Txt tone="dim">{hint}</Txt> : null}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        {choices.map((c) => (
          <Pressable
            key={c.key}
            accessibilityRole="button"
            accessibilityLabel={c.label}
            onPress={() => {
              haptic.tap();
              onPick(c.key);
            }}
            style={({ pressed }) => [
              styles.option,
              { backgroundColor: pressed ? pal.fills[accent].tint : pal.panel, borderColor: pressed ? pal.fills[accent].fill : pal.hairline },
            ]}
          >
            {c.lead}
            <View style={{ flex: 1 }}>
              <Txt variant="label">{c.label}</Txt>
              {c.detail ? (
                <Txt variant="caption" tone="faint">
                  {c.detail}
                </Txt>
              ) : null}
            </View>
            <Icon name="chevron" size={18} color={pal.textFaint} />
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

// ───────────────────────────── end of round ─────────────────────────────

/** A bar filling up to `value` (0–1). */
export function Progress({ value, delay }: { value: number; delay: number }) {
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

/** Seconds left on the "continue" timer, capped at what was announced. */
export function useSecondsLeft(timer: Timer | null, stopped: boolean) {
  const [left, setLeft] = useState<{ endsAt: number; seconds: number } | null>(null);
  useEffect(() => {
    if (!timer || stopped) return;
    const cap = Math.ceil(timer.total / 1000);
    const tick = () => setLeft({ endsAt: timer.endsAt, seconds: Math.min(cap, Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000))) });
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 500);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [timer, stopped]);
  return timer && !stopped && left?.endsAt === timer.endsAt ? left.seconds : null;
}

/**
 * Between two rounds: what everyone just scored, the totals racing toward the
 * target, and a "continue" everyone presses.
 */
export function RoundSheet({
  visible,
  title,
  rows,
  target,
  ready,
  you,
  seats,
  timer,
  t,
  onNext,
  pending,
}: {
  visible: boolean;
  title: string;
  /** Best first. `gained` is shown next to the name ("+42"). */
  rows: { seat: SeatId; gained: string; tone?: Accent; total: number }[];
  target: number;
  ready: SeatId[];
  you: SeatId | null;
  seats: SeatMeta[];
  timer: Timer | null;
  t: T;
  onNext: () => void;
  pending: boolean;
}) {
  const pal = usePalette();
  const iAmReady = !!you && ready.includes(you);
  const secondsLeft = useSecondsLeft(timer, iAmReady);
  return (
    <Sheet visible={visible}>
      <Txt variant="title" align="center" style={{ marginBottom: space.lg }}>
        {title}
      </Txt>
      <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: space.md }}>
        {rows.map((r, k) => {
          const meta = seats.find((s) => s.id === r.seat);
          return (
            <Animated.View key={r.seat} entering={FadeInDown.delay(k * 70).duration(280)} style={styles.scoreRow}>
              <Txt variant="label" tone="faint" style={{ width: 18 }}>
                {k + 1}
              </Txt>
              <View>
                <Avatar avatar={meta?.avatar ?? FALLBACK_AVATAR} size={34} />
                {ready.includes(r.seat) && (
                  <Animated.View entering={ZoomIn.springify()} style={[styles.readyBadge, { backgroundColor: pal.fills.mint.fill }]}>
                    <Icon name="check" size={11} color={pal.fills.mint.on} strokeWidth={3} />
                  </Animated.View>
                )}
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Txt variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {r.seat === you ? t('game.you') : meta?.name}
                  </Txt>
                  <Txt variant="label" style={{ color: pal.fills[r.tone ?? 'gold'].ink }}>
                    {r.gained}
                  </Txt>
                </View>
                <Progress value={r.total / target} delay={250 + k * 70} />
              </View>
              <CountUp variant="number" value={r.total} style={{ minWidth: 40, textAlign: 'right' }} />
            </Animated.View>
          );
        })}
      </ScrollView>
      <Button
        style={{ marginTop: space.xl }}
        label={iAmReady ? t('game.waitingOthers') : secondsLeft !== null ? `${t('game.continue')} · ${secondsLeft}` : t('game.continue')}
        icon={iAmReady ? 'hourglass' : 'play'}
        variant={iAmReady ? 'secondary' : 'primary'}
        disabled={iAmReady}
        loading={pending && !iAmReady}
        onPress={onNext}
      />
    </Sheet>
  );
}

// ───────────────────────────── game over ─────────────────────────────

/**
 * The end of a game, over the whole table: the winner big, then everyone in
 * order. `scoreText` writes a score the game's way ("120 pts", "23 cartes").
 */
export function GameOver({
  visible,
  rows,
  you,
  seats,
  isHost,
  t,
  scoreText,
  onRematch,
  onHome,
}: {
  visible: boolean;
  /** Best first. */
  rows: { seat: SeatId; score: number }[];
  you: SeatId | null;
  seats: SeatMeta[];
  isHost: boolean;
  t: T;
  scoreText: (score: number) => string;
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

  const winner = rows[0]?.seat;
  const winnerMeta = seats.find((s) => s.id === winner);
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
        <Txt tone="dim">{scoreText(rows[0]?.score ?? 0)}</Txt>
      </Animated.View>

      <View style={styles.standings}>
        {rows.map((r, k) => {
          const meta = seats.find((s) => s.id === r.seat);
          return (
            <Animated.View
              key={r.seat}
              entering={FadeInDown.delay(550 + k * 80).duration(300)}
              style={[styles.standingRow, { backgroundColor: pal.panel }, pal.mode === 'day' && { borderWidth: 1.5, borderColor: pal.hairline }]}
            >
              <Txt variant="number" tone={k === 0 ? 'gold' : 'faint'} style={{ width: 26 }}>
                {k + 1}
              </Txt>
              <Avatar avatar={meta?.avatar ?? FALLBACK_AVATAR} size={30} />
              <Txt variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {r.seat === you ? t('game.you') : meta?.name}
              </Txt>
              <Txt variant="number" tone={k === 0 ? 'gold' : 'text'}>
                {scoreText(r.score)}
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
  choiceHead: {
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
    borderWidth: 1.5,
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
