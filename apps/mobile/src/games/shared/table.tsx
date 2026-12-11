import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect as SvgRect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Avatar as AvatarData, Card, SeatId, SeatMeta } from '@atout/engine';
import { EMOTES } from '@atout/engine';
import { CardBack } from '@/components/cards/CardBack';
import { CARD_RATIO, PlayingCard, type Emblem } from '@/components/cards/PlayingCard';
import { Confetti, Flash, FloatingEmoji } from '@/components/Effects';
import { Avatar } from '@/components/ui/Avatar';
import { Button, IconButton } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { useT, type T } from '@/i18n';
import type { Timer } from '@/room/store';
import { usePalette, type Accent, type Palette } from '@/theme/surface';
import { color, radius, space } from '@/theme/tokens';
import { FlightLayer, FlyIn } from './fly';
import { SEAT_HEAD, SEAT_HEAD_GAP, SEAT_PAD, type Rect } from './layout';
import { PositionsContext, createPositions, measureCenter, usePositions, type Point, type ViewRef } from './positions';

/**
 * The parts every game's table shares: the room around it (top bar, leaving,
 * emotes, flashes), the felt, the seats, the piles, the messages in the middle
 * and the frame of your own area. A game composes them and fills in its cards.
 */

export type IconTone = 'gold' | 'frost' | 'coral' | 'mint';
export const ACCENT: Record<IconTone, Accent> = { gold: 'gold', frost: 'sky', coral: 'coral', mint: 'mint' };

/** A message that shows in the middle of the table for a moment. */
export type Banner = { text: string; tone: IconTone; icon?: IconName; id: number };

/** The current banner, and a function to show a new one (it clears itself). */
export function useBanner() {
  const [banner, setBanner] = useState<Banner | null>(null);
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 1900);
    return () => clearTimeout(timer);
  }, [banner]);
  return [banner, setBanner] as const;
}

/** Stamps print in the colour's deep shade by day, its bright shade at night. */
export function stampTone(p: Palette, a: Accent) {
  return p.mode === 'day' ? p.fills[a].ink : a === 'gold' ? color.goldBright : p.fills[a].fill;
}

/** A quick shake when `key` changes to a new non-null value (a bust, a steal…). */
export function useShake(key: number | null) {
  const x = useSharedValue(0);
  useEffect(() => {
    if (key === null) return;
    x.set(
      withSequence(
        withTiming(-9, { duration: 45 }),
        withTiming(9, { duration: 70 }),
        withTiming(-6, { duration: 60 }),
        withTiming(5, { duration: 55 }),
        withTiming(0, { duration: 50 }),
      ),
    );
  }, [key, x]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
}

// ───────────────────────────── the room ─────────────────────────────

export function TableShell({
  title,
  subtitle,
  reconnecting,
  solo,
  onLeave,
  flash,
  emotes,
  confetti,
  sheets,
  children,
}: {
  title: string;
  subtitle?: string;
  reconnecting: boolean;
  solo: boolean;
  /** Leave for good (after confirming). */
  onLeave: () => void;
  flash?: { id: number; tint: string };
  emotes: { id: number; seat: SeatId; emoji: string }[];
  confetti?: number;
  /** Sheets and overlays, drawn above the table. */
  sheets?: ReactNode;
  children: ReactNode;
}) {
  useKeepAwake();
  const t = useT();
  const insets = useSafeAreaInsets();
  const positions = useMemo(() => createPositions(), []);
  const [confirmLeave, setConfirmLeave] = useState(false);
  useHardwareBack(() => setConfirmLeave(true));
  return (
    <PositionsContext.Provider value={positions}>
      <View style={[styles.root, { paddingTop: insets.top + space.xs }]}>
        <TopBar title={title} subtitle={subtitle} t={t} onLeave={() => setConfirmLeave(true)} reconnecting={reconnecting} />
        <FlightLayer>{children}</FlightLayer>
        {flash && <Flash id={flash.id} tint={flash.tint} />}
        <Emotes emotes={emotes} />
        <Confetti burst={confetti ?? 0} />
        {sheets}
        <LeaveSheet visible={confirmLeave} solo={solo} t={t} onCancel={() => setConfirmLeave(false)} onLeave={onLeave} />
      </View>
    </PositionsContext.Provider>
  );
}

function TopBar({ title, subtitle, t, onLeave, reconnecting }: { title: string; subtitle?: string; t: T; onLeave: () => void; reconnecting: boolean }) {
  const p = usePalette();
  return (
    <View>
      <View style={styles.topBar}>
        <IconButton icon="close" label={t('game.leaveConfirm')} onPress={onLeave} size={40} />
        <View style={{ alignItems: 'center' }}>
          <Txt variant="heading" size={20}>
            {title}
          </Txt>
          {subtitle ? (
            <Txt variant="caption" tone="faint">
              {subtitle}
            </Txt>
          ) : null}
        </View>
        <View style={{ width: 40 }} />
      </View>
      {reconnecting && (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={[styles.reconnect, { backgroundColor: p.fills.coral.tint }]}>
          <Icon name="wifiOff" size={15} color={p.fills.coral.ink} />
          <Txt variant="caption" tone="coral">
            {t('room.reconnecting')}
          </Txt>
        </Animated.View>
      )}
    </View>
  );
}

function Emotes({ emotes }: { emotes: { id: number; seat: SeatId; emoji: string }[] }) {
  const pos = usePositions();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 50 }]}>
      {emotes.map((e) => {
        const p = pos.seats[e.seat];
        return p ? <FloatingEmoji key={e.id} emoji={e.emoji} x={p.x} y={p.y} /> : null;
      })}
    </View>
  );
}

function LeaveSheet({ visible, solo, t, onCancel, onLeave }: { visible: boolean; solo: boolean; t: T; onCancel: () => void; onLeave: () => void }) {
  return (
    <Sheet visible={visible} onDismiss={onCancel}>
      <Txt variant="title" style={{ marginBottom: space.sm }}>
        {t('game.leaveTitle')}
      </Txt>
      <Txt tone="dim" style={{ marginBottom: space.xl }}>
        {solo ? t('game.leaveSolo') : t('game.leaveBody')}
      </Txt>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Button label={t('game.cancel')} variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
        <Button label={t('game.leaveConfirm')} variant="danger" icon="leave" onPress={onLeave} style={{ flex: 1 }} />
      </View>
    </Sheet>
  );
}

// ───────────────────────────── the table ─────────────────────────────

/** Measures the area the table may use, so the layout can place the seats. */
export function useTableSize() {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setSize((old) => (old && old.w === w && old.h === h ? old : { w, h }));
  };
  return [size, onLayout] as const;
}

const FELT_STOPS = [0, 0.65, 1];

/** The green baize, with a thin line printed along its edge: lit by a lamp at night, a flat bright cloth by day. */
export function Felt({ rect }: { rect: Rect }) {
  const tp = usePalette().table;
  const flat = tp.felt.length === 1;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.felt,
        { left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderColor: tp.feltBorder, borderBottomWidth: tp.feltLip },
        flat && { backgroundColor: tp.felt[0] },
        tp.feltShadow && styles.feltShadow,
      ]}
    >
      {!flat && (
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="baize" cx="50%" cy="42%" rx="70%" ry="62%">
              {tp.felt.map((c, k) => (
                <Stop key={k} offset={FELT_STOPS[k] ?? 1} stopColor={c} />
              ))}
            </RadialGradient>
          </Defs>
          <SvgRect x="0" y="0" width="100%" height="100%" fill="url(#baize)" />
        </Svg>
      )}
      <View style={[styles.feltLine, { borderColor: tp.feltLine }]} />
    </View>
  );
}

/** An opponent's box on the rim of the table. */
export function SeatFrame({
  rect,
  active,
  frozen,
  dimmed,
  shake,
  label,
  children,
}: {
  rect: Rect;
  active: boolean;
  frozen?: boolean;
  dimmed?: boolean;
  shake?: ReturnType<typeof useShake>;
  label: string;
  children: ReactNode;
}) {
  const tp = usePalette().table;
  return (
    <Animated.View
      accessibilityLabel={label}
      style={[
        styles.seat,
        { left: rect.x, top: rect.y, width: rect.w, height: rect.h, backgroundColor: tp.seat, borderColor: tp.seatBorder },
        // A hard lip by day; the padding gives back what the thicker borders take.
        tp.seatLip && { borderWidth: 1.5, borderBottomWidth: 4, borderBottomColor: tp.seatLip, paddingTop: SEAT_PAD - 0.5, paddingBottom: SEAT_PAD - 3 },
        active && { backgroundColor: tp.seatActive, borderColor: tp.seatActiveBorder },
        active && tp.seatLip && { borderBottomColor: tp.seatActiveBorder },
        active && tp.seatGlow && styles.seatGlow,
        frozen && { backgroundColor: tp.frozen, borderColor: tp.frozenBorder },
        frozen && tp.seatLip && { borderBottomColor: tp.frozenBorder },
        dimmed && styles.seatDimmed,
        shake,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Avatar, name and a second line of the game's choosing. The avatar's position
 * is where cards fly to and from this player.
 */
export function SeatHead({
  seat,
  rect,
  meta,
  active,
  timer,
  dimmed,
  badge,
  dealer,
  children,
}: {
  seat: SeatId;
  rect: Rect;
  meta: SeatMeta | undefined;
  active: boolean;
  timer: Timer | null;
  dimmed?: boolean;
  badge?: { icon: IconName; tone: Accent } | null;
  dealer?: boolean;
  /** The second line, beside the avatar under the name. */
  children?: ReactNode;
}) {
  const pos = usePositions();
  const ref = useRef<ViewRef>(null);
  const measure = () => measureCenter(ref.current, (p) => (pos.seats[seat] = p));
  // The seat moves when players join or the screen turns: cards must still fly to the right place.
  useEffect(() => {
    const id = setTimeout(measure, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rect.x, rect.y]);
  return (
    <View style={styles.seatHead}>
      <View ref={ref} onLayout={measure}>
        <Avatar
          avatar={meta?.avatar ?? FALLBACK_AVATAR}
          size={SEAT_HEAD - 2}
          active={active}
          countdown={timer}
          dimmed={dimmed}
          bot={meta?.bot || meta?.left}
          offline={!!meta && !meta.bot && !meta.connected && !meta.left}
          badge={badge}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.seatLine}>
          <Txt variant="label" size={13} numberOfLines={1} style={styles.seatName}>
            {meta?.name ?? '?'}
          </Txt>
          {dealer && <DealerDot />}
        </View>
        <View style={styles.seatLine}>{children}</View>
      </View>
    </View>
  );
}

export const FALLBACK_AVATAR: AvatarData = { emoji: '🙂', color: 0 };

/** Room left in a seat for its cards. */
export function seatBody(rect: Rect) {
  return { width: rect.w - SEAT_PAD * 2, top: SEAT_HEAD + SEAT_HEAD_GAP };
}

export function DealerDot() {
  const p = usePalette();
  return (
    <View style={[styles.dealer, { backgroundColor: p.fills.gold.fill }]}>
      <Txt variant="caption" size={9} tone="onGold">
        D
      </Txt>
    </View>
  );
}

/** A small state label (Stayed, Frozen…): filled by day, an outline at night. */
export function Chip({ icon, tone, text }: { icon: IconName; tone: IconTone; text: string }) {
  const p = usePalette();
  const f = p.fills[ACCENT[tone]];
  const day = p.mode === 'day';
  const ink = day ? f.on : f.fill;
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[styles.chip, { borderColor: day ? f.lip : f.fill }, day && { backgroundColor: f.fill }]}>
      <Icon name={icon} size={11} color={ink} strokeWidth={2.6} />
      <Txt variant="caption" size={11} style={{ color: ink }}>
        {text}
      </Txt>
    </Animated.View>
  );
}

// ───────────────────────────── the middle ─────────────────────────────

function useMeasured(target: 'deck' | 'discard', deps: unknown[]) {
  const pos = usePositions();
  const ref = useRef<ViewRef>(null);
  const measure = () => measureCenter(ref.current, (p) => pos[target].set(p));
  useEffect(() => {
    const id = setTimeout(measure, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { ref, measure };
}

export function pileBox(size: number) {
  return { width: size + 8, height: size * CARD_RATIO + 6 };
}

/** The draw pile: a few backs, slightly fanned, with the number of cards left. Cards fly from here. */
export function DeckPile({ count, size, layoutKey, label }: { count: number; size: number; layoutKey: unknown; label: string }) {
  const tp = usePalette().table;
  const { ref, measure } = useMeasured('deck', [layoutKey]);
  return (
    <View ref={ref} onLayout={measure} style={[styles.pile, pileBox(size)]} accessibilityLabel={`${label} ${count}`}>
      {count > 2 && <CardBack width={size} style={{ position: 'absolute', transform: [{ rotate: '-6deg' }, { translateX: -3 }] }} />}
      {count > 1 && <CardBack width={size} style={{ position: 'absolute', transform: [{ rotate: '3deg' }, { translateX: 2 }] }} />}
      {count > 0 ? <CardBack width={size} /> : <View style={[styles.emptyPile, { width: size, height: size * CARD_RATIO, borderColor: tp.emptyPile }]} />}
      <View style={[styles.pileCount, { backgroundColor: tp.chip, borderColor: tp.chipBorder }]}>
        <Txt variant="caption" size={11}>
          {count}
        </Txt>
      </View>
    </View>
  );
}

/** The face-up pile cards go to. */
export function DiscardPile({
  card,
  size,
  emblem,
  layoutKey,
  under,
  arrive,
  children,
}: {
  card: Card | null;
  size: number;
  emblem?: Emblem | null;
  layoutKey: unknown;
  /** The card it covers, kept in view while the new one lands. */
  under?: { card: Card; emblem?: Emblem | null } | null;
  /** Where the new top card comes from: flies in from there, or fades in after `arrive.delay`. */
  arrive?: { from: Point | null; delay?: number } | null;
  /** Drawn over the pile (e.g. the suit asked for). */
  children?: ReactNode;
}) {
  const tp = usePalette().table;
  const { ref, measure } = useMeasured('discard', [layoutKey]);
  const entering = arrive?.from ? undefined : FadeIn.delay(arrive?.delay ?? 0).duration(180);
  return (
    <View ref={ref} onLayout={measure} style={[styles.pile, pileBox(size)]}>
      {under && card && <PlayingCard card={under.card} width={size} emblem={under.emblem} style={{ position: 'absolute', transform: [{ rotate: '-5deg' }] }} />}
      {card ? (
        <Animated.View key={card.id} entering={entering}>
          <FlyIn from={arrive?.from ?? null} spin={-14}>
            <PlayingCard card={card} width={size} emblem={emblem} style={{ transform: [{ rotate: '4deg' }] }} />
          </FlyIn>
        </Animated.View>
      ) : (
        <View style={[styles.emptyPile, { width: size, height: size * CARD_RATIO, borderColor: tp.emptyPile }]} />
      )}
      {children}
    </View>
  );
}

/** The current message in the middle: a banner for a moment, otherwise whose turn it is. By day they sit in coloured tickets. */
export function TableMessage({ banner, status }: { banner: Banner | null; status: { text: string; tone: 'gold' | 'coral' | 'dim' } | null }) {
  const p = usePalette();
  const ticket = p.mode === 'day';
  return (
    <View style={styles.banner}>
      {banner ? (
        (() => {
          const f = p.fills[ACCENT[banner.tone]];
          const ink = ticket ? f.on : f.fill;
          return (
            <Animated.View
              key={banner.id}
              entering={FadeInDown.duration(260)}
              exiting={FadeOut.duration(200)}
              style={[styles.bannerInner, ticket && [styles.ticket, { backgroundColor: f.fill, borderColor: f.lip }]]}
            >
              {banner.icon && <Icon name={banner.icon} size={18} color={ink} />}
              <Txt variant="label" align="center" style={{ color: ink, flexShrink: 1 }} numberOfLines={3}>
                {banner.text}
              </Txt>
            </Animated.View>
          );
        })()
      ) : status ? (
        <Animated.View
          key={status.text}
          entering={FadeIn.duration(220)}
          style={[
            styles.bannerInner,
            ticket && [
              styles.ticket,
              status.tone === 'dim'
                ? { backgroundColor: p.raised, borderColor: p.lip }
                : { backgroundColor: p.fills[status.tone].fill, borderColor: p.fills[status.tone].lip },
            ],
          ]}
        >
          <Txt
            variant={status.tone === 'gold' ? 'heading' : 'label'}
            size={status.tone === 'gold' ? (ticket ? 18 : 20) : undefined}
            tone={ticket ? (status.tone === 'dim' ? 'dim' : 'text') : status.tone}
            align="center"
            numberOfLines={3}
          >
            {status.text}
          </Txt>
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * A pulsing ring around a place a picked card can go: gold for your own
 * area, coral for an opponent, white for the discard pile.
 */
export function TargetRing({ color: ring, radius: r, inset = -4 }: { color: string; radius: number; inset?: number }) {
  const o = useSharedValue(1);
  useEffect(() => {
    o.set(withRepeat(withSequence(withTiming(0.5, { duration: 650 }), withTiming(1, { duration: 650 })), -1));
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return (
    <Animated.View
      pointerEvents="none"
      entering={FadeIn.duration(160)}
      style={[{ position: 'absolute', borderWidth: 2.5, left: inset, top: inset, right: inset, bottom: inset, borderColor: ring, borderRadius: r }, style]}
    />
  );
}

// ───────────────────────────── your area ─────────────────────────────

/** The panel at the bottom with your cards and controls. */
export function MyAreaFrame({
  bottomInset,
  compact,
  frozen,
  shake,
  children,
}: {
  bottomInset: number;
  compact: boolean;
  frozen?: boolean;
  shake?: ReturnType<typeof useShake>;
  children: ReactNode;
}) {
  const p = usePalette();
  const tp = p.table;
  return (
    <Animated.View
      style={[
        styles.mine,
        { paddingBottom: bottomInset + space.md, backgroundColor: tp.mine, borderColor: tp.mineBorder },
        p.mode === 'day' && { borderTopWidth: 1.5 },
        compact && styles.mineCompact,
        frozen && { backgroundColor: tp.frozen, borderColor: tp.frozenBorder },
        shake,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Your avatar, name and a line under it; `right` sits at the far end (a score…). */
export function MyHead({
  seat,
  meta,
  active,
  timer,
  dimmed,
  dealer,
  compact,
  line,
  right,
}: {
  seat: SeatId;
  meta: SeatMeta | undefined;
  active: boolean;
  timer: Timer | null;
  dimmed?: boolean;
  dealer?: boolean;
  compact: boolean;
  line?: ReactNode;
  right?: ReactNode;
}) {
  const pos = usePositions();
  const ref = useRef<ViewRef>(null);
  return (
    <View style={styles.mineHead}>
      <View ref={ref} onLayout={() => measureCenter(ref.current, (p) => (pos.seats[seat] = p))}>
        <Avatar avatar={meta?.avatar ?? FALLBACK_AVATAR} size={compact ? 40 : 48} active={active} countdown={timer} dimmed={dimmed} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Txt variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {meta?.name}
          </Txt>
          {dealer && <DealerDot />}
        </View>
        {line ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>{line}</View> : null}
      </View>
      {right}
    </View>
  );
}

/** The emote button shown when it isn't your turn; tapping it opens a row of emojis. */
export function EmoteControl({ onEmote }: { onEmote: (emoji: string) => void }) {
  const p = usePalette();
  const day = p.mode === 'day';
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.idle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="emotes"
        onPress={() => {
          haptic.tap();
          setOpen((o) => !o);
        }}
        style={[styles.emoteButton, day ? { backgroundColor: p.panel, borderWidth: 1.5, borderColor: p.rule } : { backgroundColor: color.panel }]}
      >
        <Icon name="smile" size={22} color={p.textDim} />
      </Pressable>
      {open && (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(120)}
          style={[styles.emoteBar, day ? { backgroundColor: p.panel, borderWidth: 1.5, borderColor: p.rule } : { backgroundColor: color.panelStrong }]}
        >
          {EMOTES.map((e) => (
            <Pressable
              key={e}
              hitSlop={4}
              onPress={() => {
                haptic.tap();
                play('pop');
                onEmote(e);
                setOpen(false);
              }}
            >
              <Txt size={26}>{e}</Txt>
            </Pressable>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

/** Height of the controls row (buttons, or the emote button), so the area doesn't jump. */
export const CONTROLS_HEIGHT = 58;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // Confetti and flying cards may end past the edges: never let them widen the screen.
    overflow: 'hidden',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  reconnect: {
    flexDirection: 'row',
    alignSelf: 'center',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    marginBottom: space.sm,
  },
  felt: {
    position: 'absolute',
    borderRadius: 44,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  feltShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  feltLine: {
    position: 'absolute',
    left: 9,
    right: 9,
    top: 9,
    bottom: 9,
    borderRadius: 36,
    borderWidth: 1,
  },
  seat: {
    position: 'absolute',
    padding: SEAT_PAD,
    gap: SEAT_HEAD_GAP,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  seatGlow: {
    shadowColor: color.gold,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  seatDimmed: {
    opacity: 0.72,
  },
  seatHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: SEAT_HEAD,
  },
  seatLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 16,
  },
  seatName: {
    flexShrink: 1,
    lineHeight: 16,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dealer: {
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pileCount: {
    position: 'absolute',
    bottom: -8,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  emptyPile: {
    borderRadius: 5,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  banner: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 60,
  },
  bannerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
  },
  ticket: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderBottomWidth: 4,
  },
  mine: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    borderTopLeftRadius: radius.lg + 8,
    borderTopRightRadius: radius.lg + 8,
    borderTopWidth: 1,
    gap: space.lg,
  },
  mineCompact: {
    paddingTop: space.md,
    gap: space.md,
  },
  mineHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  idle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: CONTROLS_HEIGHT,
  },
  emoteButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emoteBar: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
  },
});
