import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SeatId, SeatMeta } from '@atout/engine';
import { qod } from '@atout/games';
import { CountUp, Stamp } from '@/components/Effects';
import { Button } from '@/components/ui/Button';
import type { IconName } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useT, type T } from '@/i18n';
import type { TableProps } from '@/games/types';
import { CARD_GAP, tableLayout, type Rect, type SeatSpec } from '@/games/shared/layout';
import {
  ACCENT,
  Chip,
  CONTROLS_HEIGHT,
  DeckPile,
  DiscardPile,
  EmoteControl,
  Felt,
  MyAreaFrame,
  MyHead,
  SeatFrame,
  SeatHead,
  TableMessage,
  TableShell,
  stampTone,
  useBanner,
  useShake,
  useTableSize,
  type Banner,
  type IconTone,
} from '@/games/shared/table';
import { usePrefs } from '@/state/prefs';
import type { Timer } from '@/room/store';
import { usePalette } from '@/theme/surface';
import { space } from '@/theme/tokens';
import { CardRow } from './CardRow';
import { cardSeats, emblemFor, findPlayer, roundPoints, type Event, type Player, type View as QodView } from './model';
import { GameOver, RoundSheet, TargetSheet } from './Sheets';

/** When a drawn card's face shows (it flies in and starts turning over on the way). */
const REVEAL_MS = 360;

/** Two rows of four small cards in each seat. */
const SEATS: SeatSpec = { rows: 2, perRow: 4, maxCard: 30 };

type SeatFx = { kind: 'bust' | 'freeze' | 'seven' | 'saved'; id: number };

export function QodTable({ store, state, onLeave }: TableProps) {
  const t = useT();
  const { settings } = usePrefs();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Short phones: a tighter area at the bottom leaves room for the table.
  const compact = height < 740;
  const view = state.view as QodView | null;
  const prevView = state.prevView as QodView | null;
  const previous = useMemo(() => (prevView ? cardSeats(prevView) : null), [prevView]);
  const seats = state.meta?.seats ?? [];
  const seatMeta = (id: SeatId | null) => seats.find((s) => s.id === id);
  const nameOf = (id: SeatId | null) => (id === state.you ? t('qod.you') : (seatMeta(id)?.name ?? '?'));

  // ─── transient effects driven by events ───
  const [fx, setFx] = useState<Record<SeatId, SeatFx>>({});
  const [banner, setBanner] = useBanner();
  const [confetti, setConfetti] = useState(0);
  const [flash, setFlash] = useState<{ id: number; tint: string }>({ id: 0, tint: 'transparent' });
  const lastTurn = useRef<SeatId | null>(null);

  // Sentences where you are the subject or the object need their own wording ("Léon te gèle").
  const freezeText = (from: SeatId, target: SeatId) => {
    const you = state.you;
    if (from === target) return from === you ? t('qod.event.freezeSelfYou') : t('qod.event.freezeSelf', { from: nameOf(from) });
    if (target === you) return t('qod.event.freezeYou', { from: nameOf(from) });
    if (from === you) return t('qod.event.freezeByYou', { target: nameOf(target) });
    return t('qod.event.freeze', { from: nameOf(from), target: nameOf(target) });
  };

  const onStep = useEffectEvent((e: Event, id: number) => {
    const mine = (seat: SeatId) => seat === state.you;
    const seatFx = (seat: SeatId, kind: SeatFx['kind']) => setFx((f) => ({ ...f, [seat]: { kind, id } }));
    const say = (msg: string, tone: IconTone, icon?: IconName) => setBanner({ text: msg, tone, icon, id });
    switch (e.type) {
      case 'roundStart':
        play('deal');
        break;
      case 'draw':
        play(e.source === 'deal' ? 'deal' : 'flip');
        if (mine(e.seat)) haptic.light();
        break;
      case 'bust':
        play('bust');
        seatFx(e.seat, 'bust');
        if (mine(e.seat)) {
          haptic.error();
          setFlash({ id, tint: 'rgba(232,104,79,0.28)' });
        }
        break;
      case 'saved':
        play('saved');
        seatFx(e.seat, 'saved');
        say(t('qod.event.saved'), 'mint', 'shield');
        if (mine(e.seat)) haptic.success();
        break;
      case 'seven':
        play('seven');
        seatFx(e.seat, 'seven');
        setConfetti((c) => c + 1);
        haptic.success();
        break;
      case 'freeze':
        play('freeze');
        seatFx(e.target, 'freeze');
        say(freezeText(e.from, e.target), 'frost', 'snowflake');
        if (mine(e.target)) {
          haptic.heavy();
          setFlash({ id, tint: 'rgba(169,221,242,0.22)' });
        }
        break;
      case 'flip3':
        play('flip3');
        say(mine(e.target) ? t('qod.event.flip3You') : t('qod.event.flip3', { target: nameOf(e.target) }), 'coral', 'bolt');
        if (mine(e.target)) haptic.medium();
        break;
      case 'giveSecond':
        play('saved');
        say(mine(e.target) ? t('qod.event.secondYou') : t('qod.event.second', { target: nameOf(e.target) }), 'mint', 'shield');
        break;
      case 'stay':
        play('stay');
        break;
      case 'reshuffle':
        play('deal');
        say(t('qod.event.reshuffle'), 'gold', 'cards');
        break;
      case 'roundEnd':
        play('round');
        break;
      case 'gameEnd':
        play('win');
        setConfetti((c) => c + 1);
        haptic.success();
        break;
    }
  });
  useEffect(() => store.onStep((e, id) => onStep(e as Event, id)), [store]);

  // Your turn: a chime and a tap, once.
  const turn = view?.turn ?? null;
  const myTurnNow = !!view && turn === state.you && !view.choice && !state.busy;
  useEffect(() => {
    if (myTurnNow && lastTurn.current !== state.you) {
      play('turn');
      haptic.medium();
    }
    lastTurn.current = myTurnNow ? state.you : turn;
  }, [myTurnNow, turn, state.you]);

  if (!view) return null;
  const me = findPlayer(view, state.you);
  // Everyone else, in turn order from the player after you (who sits on your left).
  const myIndex = view.players.findIndex((p) => p.seat === state.you);
  const opponents = myIndex < 0 ? view.players : [...view.players.slice(myIndex + 1), ...view.players.slice(0, myIndex)];
  const timerOf = (seat: SeatId) => state.timers.find((tm) => tm.seat === seat) ?? null;
  const canAct = !state.busy && !state.pending;
  const choosingMe = !!view.choice && view.choice.from === state.you && canAct;

  return (
    <TableShell
      title={t('game.round', { n: view.round })}
      subtitle={t('game.target', { n: view.config.target })}
      reconnecting={state.conn === 'reconnecting'}
      solo={store.local}
      onLeave={onLeave}
      flash={flash}
      emotes={state.emotes}
      confetti={confetti}
      sheets={
        <>
          <TargetSheet visible={choosingMe} view={view} you={state.you} seats={seats} t={t} onPick={(target) => store.act({ type: 'target', target })} />
          <RoundSheet
            visible={view.phase === 'roundEnd' && !state.busy}
            view={view}
            you={state.you}
            seats={seats}
            timer={state.you ? timerOf(state.you) : null}
            t={t}
            onNext={() => store.act({ type: 'next' })}
            pending={state.pending}
          />
          <GameOver
            visible={view.phase === 'gameEnd' && !state.busy}
            view={view}
            you={state.you}
            seats={seats}
            isHost={state.meta?.host === state.you}
            t={t}
            onRematch={() => store.rematch()}
            onHome={onLeave}
          />
        </>
      }
    >
      <TableTop
        opponents={opponents}
        seats={seats}
        view={view}
        previous={previous}
        fx={fx}
        timerOf={timerOf}
        banner={banner}
        t={t}
        nameOf={nameOf}
        you={state.you}
        busy={state.busy}
      />

      {me && (
        <MyArea
          me={me}
          meta={seatMeta(me.seat)}
          view={view}
          previous={previous}
          fx={fx[me.seat]}
          timer={timerOf(me.seat)}
          canAct={canAct}
          myTurn={myTurnNow}
          hints={settings.hints}
          bottomInset={insets.bottom}
          width={width}
          compact={compact}
          t={t}
          onHit={() => store.act({ type: 'hit' })}
          onStay={() => store.act({ type: 'stay' })}
          onEmote={(e) => store.emote(e)}
        />
      )}
    </TableShell>
  );
}

// ───────────────────────────── opponents ─────────────────────────────

const STATUS: Record<qod.PlayerStatus, { icon: IconName; tone: IconTone } | null> = {
  active: null,
  stayed: { icon: 'lock', tone: 'gold' },
  frozen: { icon: 'snowflake', tone: 'frost' },
  busted: { icon: 'close', tone: 'coral' },
  seven: { icon: 'crown', tone: 'gold' },
};

function StatusChip({ status, t }: { status: qod.PlayerStatus; t: T }) {
  const s = STATUS[status];
  return s ? <Chip icon={s.icon} tone={s.tone} text={t(`qod.status.${status}`)} /> : null;
}

function SeatEffects({ fx, t, size }: { fx: SeatFx | undefined; t: T; size: number }) {
  const p = usePalette();
  if (!fx) return null;
  if (fx.kind === 'bust') return <Stamp key={fx.id} id={fx.id} text={t('qod.bust').toUpperCase()} tone={stampTone(p, 'coral')} size={size} />;
  if (fx.kind === 'freeze') return <Stamp key={fx.id} id={fx.id} text={t('qod.status.frozen').toUpperCase()} tone={stampTone(p, 'sky')} size={size} />;
  if (fx.kind === 'seven') return <Stamp key={fx.id} id={fx.id} text={t('qod.seven').toUpperCase()} tone={stampTone(p, 'gold')} size={size * 1.2} />;
  return null;
}

function TableTop({
  opponents,
  seats,
  view,
  previous,
  fx,
  timerOf,
  banner,
  t,
  nameOf,
  you,
  busy,
}: {
  opponents: Player[];
  seats: SeatMeta[];
  view: QodView;
  previous: Map<string, SeatId> | null;
  fx: Record<SeatId, SeatFx>;
  timerOf: (seat: SeatId) => Timer | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  you: SeatId | null;
  busy: boolean;
}) {
  const [size, onLayout] = useTableSize();
  const count = opponents.length;
  const layout = useMemo(() => (size ? tableLayout(size.w, size.h, count, SEATS) : null), [size, count]);
  return (
    <View style={styles.table} onLayout={onLayout}>
      {layout && (
        <>
          <Felt rect={layout.felt} />
          {opponents.map((p, i) => (
            <Seat
              key={p.seat}
              rect={layout.seats[i]}
              card={layout.card}
              player={p}
              meta={seats.find((m) => m.id === p.seat)}
              view={view}
              previous={previous}
              fx={fx[p.seat]}
              timer={timerOf(p.seat)}
              t={t}
            />
          ))}
          <Middle rect={layout.middle} view={view} banner={banner} t={t} nameOf={nameOf} you={you} busy={busy} />
        </>
      )}
    </View>
  );
}

function Seat({
  rect,
  card,
  player,
  meta,
  view,
  previous,
  fx,
  timer,
  t,
}: {
  rect: Rect;
  card: number;
  player: Player;
  meta: SeatMeta | undefined;
  view: QodView;
  previous: Map<string, SeatId> | null;
  fx: SeatFx | undefined;
  timer: Timer | null;
  t: T;
}) {
  const shake = useShake(fx?.kind === 'bust' ? fx.id : null);
  const active = view.turn === player.seat || view.choice?.from === player.seat || view.flip3?.seat === player.seat;
  const status = STATUS[player.status];
  const busted = player.status === 'busted';
  return (
    <SeatFrame
      rect={rect}
      active={active}
      frozen={player.status === 'frozen'}
      dimmed={busted}
      shake={shake}
      label={`${meta?.name ?? '?'}, ${player.total}${status ? `, ${t(`qod.status.${player.status}`)}` : ''}`}
    >
      <SeatHead
        seat={player.seat}
        rect={rect}
        meta={meta}
        active={active}
        timer={timer}
        dimmed={busted}
        badge={status ? { icon: status.icon, tone: ACCENT[status.tone] } : null}
        dealer={view.dealer === player.seat}
      >
        <CountUp
          variant="number"
          size={14}
          tone={busted ? 'coral' : 'gold'}
          style={styles.seatNumber}
          prefix="+"
          value={roundPoints(player)}
          delay={REVEAL_MS}
        />
        <View style={{ flex: 1 }} />
        <Txt variant="caption" size={11} tone="faint" numberOfLines={1}>
          {t('qod.points', { n: player.total })}
        </Txt>
      </SeatHead>
      <CardRow player={player} previous={previous} width={card} maxWidth={rect.w - 12} rows={SEATS.rows} gap={CARD_GAP} muted={busted} />
      <SeatEffects fx={fx} t={t} size={15} />
    </SeatFrame>
  );
}

// ───────────────────────────── centre ─────────────────────────────

function Middle({
  rect,
  view,
  banner,
  t,
  nameOf,
  you,
  busy,
}: {
  rect: Rect;
  view: QodView;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  you: SeatId | null;
  busy: boolean;
}) {
  const status = (() => {
    if (view.phase !== 'play') return null;
    if (view.flip3) return { text: `${nameOf(view.flip3.seat)} · ${t('qod.flip3Left', { n: view.flip3.left })}`, tone: 'coral' as const };
    if (view.choice && view.choice.from !== you) return { text: t('qod.choosing', { name: nameOf(view.choice.from) }), tone: 'gold' as const };
    if (view.turn === you && !busy) return { text: t('game.yourTurn'), tone: 'gold' as const };
    if (view.turn) return { text: t('game.turnOf', { name: nameOf(view.turn) }), tone: 'dim' as const };
    return null;
  })();

  const pile = Math.min(52, (rect.w - 28) / 2);
  const layoutKey = `${rect.x},${rect.y},${rect.w},${rect.h}`;
  return (
    <View style={[styles.middle, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}>
      <View style={styles.piles}>
        <DeckPile count={view.deckCount} size={pile} layoutKey={layoutKey} label={t('qod.deck')} />
        <DiscardPile card={view.discardTop} size={pile} emblem={view.discardTop ? emblemFor(view.discardTop, t) : null} layoutKey={layoutKey} />
      </View>
      <TableMessage banner={banner} status={status} />
    </View>
  );
}

// ───────────────────────────── my area ─────────────────────────────

function MyArea({
  me,
  meta,
  view,
  previous,
  fx,
  timer,
  canAct,
  myTurn,
  hints,
  bottomInset,
  width,
  compact,
  t,
  onHit,
  onStay,
  onEmote,
}: {
  me: Player;
  meta: SeatMeta | undefined;
  view: QodView;
  previous: Map<string, SeatId> | null;
  fx: SeatFx | undefined;
  timer: Timer | null;
  canAct: boolean;
  myTurn: boolean;
  hints: boolean;
  bottomInset: number;
  width: number;
  compact: boolean;
  t: T;
  onHit: () => void;
  onStay: () => void;
  onEmote: (emoji: string) => void;
}) {
  const shake = useShake(fx?.kind === 'bust' ? fx.id : null);
  const points = roundPoints(me);
  const risk = qod.bustChance(view.remaining, me);
  const cardWidth = Math.min(compact ? 50 : 62, (width - space.xl * 2) / 6.2);
  const active = view.turn === me.seat || view.choice?.from === me.seat || view.flip3?.seat === me.seat;

  return (
    <MyAreaFrame bottomInset={bottomInset} compact={compact} frozen={me.status === 'frozen'} shake={shake}>
      <MyHead
        seat={me.seat}
        meta={meta}
        active={active}
        timer={timer}
        dimmed={me.status === 'busted'}
        dealer={view.dealer === me.seat}
        compact={compact}
        line={
          <>
            <StatusChip status={me.status} t={t} />
            <Txt variant="caption" tone="faint">
              {t('qod.total')} {me.total} / {view.config.target}
            </Txt>
          </>
        }
        right={
          <View style={{ alignItems: 'flex-end' }}>
            <CountUp variant="display" size={compact ? 32 : 40} tone={me.status === 'busted' ? 'coral' : 'gold'} value={points} delay={REVEAL_MS} />
            <Txt variant="caption" tone="faint" style={{ marginTop: -4 }}>
              {t('qod.thisRound')}
            </Txt>
          </View>
        }
      />

      <View style={[styles.myCards, { minHeight: cardWidth * 1.4 }]}>
        <CardRow player={me} previous={previous} width={cardWidth} maxWidth={width - space.xl * 2} muted={me.status === 'busted'} />
        <SeatEffects fx={fx} t={t} size={34} />
      </View>

      <View style={styles.controls}>
        {myTurn && canAct ? (
          <Animated.View key="actions" entering={FadeInDown.duration(260)} exiting={FadeOutDown.duration(160)} style={{ gap: space.md }}>
            {hints && me.numbers.length > 0 && <RiskMeter risk={risk} safe={!!me.second} t={t} />}
            <View style={styles.actions}>
              <Button label={t('qod.stay')} icon="lock" variant="secondary" onPress={onStay} style={{ flex: 1 }} />
              <Button label={t('qod.hit')} icon="cards" onPress={onHit} style={{ flex: 1.35 }} />
            </View>
          </Animated.View>
        ) : (
          <EmoteControl onEmote={onEmote} />
        )}
      </View>
    </MyAreaFrame>
  );
}

function RiskMeter({ risk, safe, t }: { risk: number; safe: boolean; t: T }) {
  const p = usePalette();
  const pct = Math.round(risk * 100);
  const tone = p.fills[safe || risk < 0.2 ? 'mint' : risk < 0.4 ? 'gold' : 'coral'];
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.set(withTiming(safe ? 1 : Math.max(0.03, risk), { duration: 500 }));
  }, [risk, safe, fill]);
  const bar = useAnimatedStyle(() => ({ width: `${fill.get() * 100}%` }));
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt variant="caption" tone="dim">
          {safe ? t('qod.riskSafe') : t('qod.risk')}
        </Txt>
        {!safe && (
          <Txt variant="label" style={{ color: tone.ink }}>
            {pct} %
          </Txt>
        )}
      </View>
      <View style={[styles.meterTrack, { backgroundColor: p.track }]}>
        <Animated.View style={[styles.meterFill, { backgroundColor: tone.fill }, bar]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    flex: 1,
  },
  seatNumber: {
    lineHeight: 17,
  },
  middle: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    paddingHorizontal: space.xs,
  },
  piles: {
    flexDirection: 'row',
    gap: space.md,
  },
  myCards: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  controls: {
    minHeight: CONTROLS_HEIGHT + 40,
    justifyContent: 'flex-end',
  },
  actions: {
    flexDirection: 'row',
    gap: space.md,
  },
  meterTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  meterFill: {
    height: 6,
    borderRadius: 3,
  },
});
