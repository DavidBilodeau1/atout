import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Card, SeatId, SeatMeta } from '@atout/engine';
import { esc } from '@atout/games';
import { FlipCard } from '@/components/cards/FlipCard';
import { CARD_RATIO, PlayingCard } from '@/components/cards/PlayingCard';
import { Button } from '@/components/ui/Button';
import type { IconName } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useT, type T } from '@/i18n';
import type { TableProps } from '@/games/types';
import { FlyIn, LAND_MS, Leaves, usePlace, useSpot } from '@/games/shared/fly';
import { Hand } from '@/games/shared/hand';
import { CARD_GAP, tableLayout, type Rect, type SeatSpec } from '@/games/shared/layout';
import type { Point } from '@/games/shared/positions';
import { GameOver } from '@/games/shared/sheets';
import {
  CONTROLS_HEIGHT,
  DeckPile,
  EmoteControl,
  Felt,
  MyAreaFrame,
  MyHead,
  SeatFrame,
  SeatHead,
  TableMessage,
  TableShell,
  useBanner,
  useTableSize,
  type Banner,
  type IconTone,
} from '@/games/shared/table';
import type { Timer } from '@/room/store';
import { usePalette } from '@/theme/surface';
import { color, space } from '@/theme/tokens';
import { escEmblem } from './emblems';

type EscView = esc.EscView;
type Player = esc.EscPlayerView;

/** A seat: the stock on the left, the four discard piles two by two. */
const SEATS: SeatSpec = { rows: 2, perRow: 3, maxCard: 30, middleMin: 124 };

const buildSpot = (k: number) => `build:${k}`;
const stockSpot = (seat: SeatId) => `stock:${seat}`;
const discardSpot = (seat: SeatId, k: number) => `discard:${seat}:${k}`;

/** The value a step of the staircase shows (cards carry numbers, not ranks). */
const stepLabel = (v: number) => String(v);

/** What you picked up: a card of your hand, the top of your stock or of one of your discard piles. */
type Pick = { kind: 'hand'; id: string } | { kind: 'stock' } | { kind: 'discard'; pile: number };
/** Where your last hand card went, so it flies there as it leaves your hand. */
type Aim = { kind: 'build'; to: number } | { kind: 'discard'; pile: number } | null;

export function EscTable({ store, state, onLeave }: TableProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < 740;
  const view = state.view as EscView | null;
  const prevView = state.prevView as EscView | null;
  const event = state.event as esc.EscEvent | null;
  const seats = state.meta?.seats ?? [];
  const seatMeta = (id: SeatId | null) => seats.find((s) => s.id === id);
  const nameOf = (id: SeatId | null) => (id === state.you ? t('esc.you') : (seatMeta(id)?.name ?? '?'));

  const [banner, setBanner] = useBanner();
  const [confetti, setConfetti] = useState(0);
  const [picked, setPicked] = useState<Pick | null>(null);
  const [aim, setAim] = useState<Aim>(null);
  const lastTurn = useRef<SeatId | null>(null);

  const onStep = useEffectEvent((e: esc.EscEvent, id: number) => {
    const mine = (seat: SeatId) => seat === state.you;
    const say = (text: string, tone: IconTone, icon?: IconName) => setBanner({ text, tone, icon, id });
    switch (e.type) {
      case 'deal':
        play('deal');
        break;
      case 'draw':
        play('deal');
        if (mine(e.seat)) haptic.light();
        break;
      case 'play':
        play('flip');
        if (mine(e.seat) && e.from.kind === 'stock') haptic.success();
        break;
      case 'complete':
        play('seven');
        say(t('esc.event.complete'), 'gold', 'crown');
        break;
      case 'reshuffle':
        play('deal');
        say(t('esc.event.reshuffle'), 'gold', 'cards');
        break;
      case 'recycle':
        play('deal');
        say(t('esc.event.recycle'), 'gold', 'cards');
        break;
      case 'discard':
      case 'pass':
        play('stay');
        break;
      case 'gameEnd':
        play('win');
        setConfetti((c) => c + 1);
        haptic.success();
        break;
    }
  });
  useEffect(() => store.onStep((e, id) => onStep(e as esc.EscEvent, id)), [store]);

  const turn = view?.turn ?? null;
  const myTurnNow = !!view && view.phase === 'play' && turn === state.you && !state.busy;
  useEffect(() => {
    if (myTurnNow && lastTurn.current !== state.you) {
      play('turn');
      haptic.medium();
    }
    lastTurn.current = myTurnNow ? state.you : turn;
  }, [myTurnNow, turn, state.you]);

  if (!view) return null;
  const me = view.players.find((p) => p.seat === state.you) ?? null;
  const myIndex = view.players.findIndex((p) => p.seat === state.you);
  const opponents = myIndex < 0 ? view.players : [...view.players.slice(myIndex + 1), ...view.players.slice(0, myIndex)];
  const timerOf = (seat: SeatId) => state.timers.find((tm) => tm.seat === seat) ?? null;
  const canAct = !state.busy && !state.pending;
  const acting = myTurnNow && canAct && !!me;

  // The card you picked up, if it is still there to play.
  const pickedCard = (() => {
    if (!acting || !picked || !me) return null;
    if (picked.kind === 'hand') return me.hand?.find((c) => c.id === picked.id) ?? null;
    if (picked.kind === 'stock') return me.stockTop;
    return me.discards[picked.pile]?.at(-1) ?? null;
  })();
  const pick = pickedCard ? picked : null;
  const targets = pickedCard ? new Set(esc.buildTargets(pickedCard, view.builds)) : new Set<number>();

  const choose = (p: Pick) => {
    haptic.tap();
    setPicked((old) => (old && JSON.stringify(old) === JSON.stringify(p) ? null : p));
  };
  const playOn = (to: number) => {
    if (!pick || !targets.has(to)) return;
    const source: esc.PlaySource = pick.kind === 'hand' ? pick.id : pick.kind === 'stock' ? 'stock' : pick.pile;
    if (pick.kind === 'hand') setAim({ kind: 'build', to });
    setPicked(null);
    store.act({ type: 'play', source, to });
  };
  const discardOn = (pile: number) => {
    if (!pick || pick.kind !== 'hand') return;
    setAim({ kind: 'discard', pile });
    setPicked(null);
    store.act({ type: 'discard', card: pick.id, pile });
  };

  // Where the card now on a building pile came from (the current step).
  const arrival = event?.type === 'play' ? event : null;

  return (
    <TableShell
      title={t('esc.name')}
      subtitle={t('esc.stockOf', { n: view.stockSize })}
      reconnecting={state.conn === 'reconnecting'}
      solo={store.local}
      onLeave={onLeave}
      flash={{ id: 0, tint: 'transparent' }}
      emotes={state.emotes}
      confetti={confetti}
      sheets={
        <GameOver
          visible={view.phase === 'gameEnd' && !state.busy}
          rows={[...view.players].sort((a, b) => a.stockCount - b.stockCount).map((p) => ({ seat: p.seat, score: p.stockCount }))}
          you={state.you}
          seats={seats}
          isHost={state.meta?.host === state.you}
          t={t}
          scoreText={(n) => t('esc.stockLeft', { n })}
          onRematch={() => store.rematch()}
          onHome={onLeave}
        />
      }
    >
      <TableTop
        opponents={opponents}
        seats={seats}
        view={view}
        prevView={prevView}
        arrival={arrival}
        you={state.you}
        targets={targets}
        timerOf={timerOf}
        banner={banner}
        t={t}
        nameOf={nameOf}
        busy={state.busy}
        onBuild={playOn}
      />

      {me && (
        <MyArea
          me={me}
          meta={seatMeta(me.seat)}
          view={view}
          prevView={prevView}
          picked={pick}
          aim={aim}
          timer={timerOf(me.seat)}
          acting={acting}
          bottomInset={insets.bottom}
          width={width}
          compact={compact}
          t={t}
          onPick={choose}
          onDiscard={discardOn}
          onPass={() => store.act({ type: 'pass' })}
          onEmote={(e) => store.emote(e)}
        />
      )}
    </TableShell>
  );
}

// ───────────────────────────── piles ─────────────────────────────

/**
 * A stock: face down but for its top card, which turns over when the one
 * above it is played. Shows how many cards are left.
 */
function Stock({
  seat,
  top,
  count,
  prevTop,
  animate,
  width,
  selected,
  exitTo,
  onPress,
  t,
}: {
  seat: SeatId;
  top: Card | null;
  count: number;
  prevTop: Card | null | undefined;
  animate: boolean;
  width: number;
  selected?: boolean;
  /** Where the top card flies when you play it. */
  exitTo?: Point | null;
  onPress?: () => void;
  t: T;
}) {
  const p = usePalette();
  const tp = p.table;
  const { ref, onLayout } = useSpot(stockSpot(seat), [width]);
  const fresh = animate && !!top && prevTop?.id !== top.id;
  const h = width * CARD_RATIO;
  return (
    <Pressable
      ref={ref}
      onLayout={onLayout}
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${t('esc.stock')} ${count}`}
      accessibilityState={{ selected }}
      style={{ width: width + 3, height: h + 3, transform: [{ translateY: selected ? -8 : 0 }] }}
    >
      {count > 1 && <View style={[styles.edge, { width, height: h, borderRadius: width * 0.11, left: 3, top: 3 }]} />}
      {top ? (
        <Leaves key={top.id} card={top} width={width} emblem={escEmblem(top, t)} to={exitTo}>
          <FlipCard card={top} width={width} emblem={escEmblem(top, t)} glow={selected ? 'gold' : null} reveal={fresh} />
        </Leaves>
      ) : (
        <View style={[styles.slot, { width, height: h, borderRadius: width * 0.11, borderColor: p.rule }]} />
      )}
      {count > 0 && (
        <View style={[styles.count, { backgroundColor: tp.chip, borderColor: tp.chipBorder }]}>
          <Txt variant="caption" size={11}>
            {count}
          </Txt>
        </View>
      )}
    </Pressable>
  );
}

/** One of a player's four discard piles: its top card, with the edge of the one under it. */
function Discard({
  seat,
  pile,
  cards,
  prevCount,
  arrive,
  exitTo,
  width,
  cascade = 0,
  selected,
  target,
  onPress,
  t,
}: {
  seat: SeatId;
  pile: number;
  cards: Card[];
  prevCount: number | undefined;
  arrive: Point | null | 'mine';
  /** Where the top card flies when you play it. */
  exitTo?: Point | null;
  width: number;
  /** Show the last few cards stepped down (your own piles). */
  cascade?: number;
  selected?: boolean;
  target?: boolean;
  onPress?: () => void;
  t: T;
}) {
  const p = usePalette();
  const { ref, onLayout } = useSpot(discardSpot(seat, pile), [width, cascade]);
  const h = width * CARD_RATIO;
  const shown = cascade ? cards.slice(-cascade) : cards.slice(-1);
  const step = h * 0.24;
  const grew = prevCount !== undefined && cards.length > prevCount;
  return (
    <Pressable
      ref={ref}
      onLayout={onLayout}
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${t('esc.discards')} ${pile + 1}`}
      accessibilityState={{ selected }}
      style={{ width, height: h + (cascade ? step * (cascade - 1) : 0) }}
    >
      {shown.length === 0 && (
        <View
          style={[styles.slot, { width, height: h, borderRadius: width * 0.11, borderColor: target ? p.fills.mint.fill : p.rule }, target && styles.slotTarget]}
        />
      )}
      {shown.map((c, i) => {
        const last = i === shown.length - 1;
        const fly = last && grew && arrive && arrive !== 'mine' ? arrive : null;
        const entering = last && grew && !fly ? (arrive === 'mine' ? FadeIn.delay(LAND_MS).duration(160) : undefined) : undefined;
        const leaves = last && exitTo ? exitTo : null;
        return (
          <Animated.View
            key={c.id}
            entering={entering}
            exiting={leaves ? undefined : FadeOut.duration(140)}
            style={{ position: 'absolute', top: cascade ? i * step : 0, transform: [{ translateY: last && selected ? -8 : 0 }] }}
          >
            <Leaves card={c} width={width} emblem={escEmblem(c, t)} to={leaves}>
              <FlyIn from={fly} spin={-8}>
                <PlayingCard card={c} width={width} emblem={escEmblem(c, t)} glow={last && selected ? 'gold' : last && target ? 'mint' : null} />
              </FlyIn>
            </Leaves>
          </Animated.View>
        );
      })}
      {shown.length > 0 && target && <View pointerEvents="none" style={[styles.ring, { borderColor: p.fills.mint.fill, borderRadius: width * 0.13 }]} />}
    </Pressable>
  );
}

// ───────────────────────────── table ─────────────────────────────

function TableTop({
  opponents,
  seats,
  view,
  prevView,
  arrival,
  you,
  targets,
  timerOf,
  banner,
  t,
  nameOf,
  busy,
  onBuild,
}: {
  opponents: Player[];
  seats: SeatMeta[];
  view: EscView;
  prevView: EscView | null;
  arrival: Extract<esc.EscEvent, { type: 'play' }> | null;
  you: SeatId | null;
  targets: Set<number>;
  timerOf: (seat: SeatId) => Timer | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  busy: boolean;
  onBuild: (k: number) => void;
}) {
  const [size, onLayout] = useTableSize();
  const count = opponents.length;
  const layout = useMemo(() => (size ? tableLayout(size.w, size.h, count, SEATS) : null), [size, count]);
  const place = usePlace();
  return (
    <View style={styles.table} onLayout={onLayout}>
      {layout && (
        <>
          <Felt rect={layout.felt} />
          {opponents.map((p, i) => {
            const prev = prevView?.players.find((q) => q.seat === p.seat);
            return (
              <Seat
                key={p.seat}
                rect={layout.seats[i]}
                card={layout.card}
                player={p}
                prev={prev}
                animate={!!prevView}
                meta={seats.find((m) => m.id === p.seat)}
                active={view.phase === 'play' && view.turn === p.seat}
                arrive={place(p.seat)}
                timer={timerOf(p.seat)}
                t={t}
              />
            );
          })}
          <Middle
            rect={layout.middle}
            view={view}
            prevView={prevView}
            arrival={arrival}
            you={you}
            targets={targets}
            banner={banner}
            t={t}
            nameOf={nameOf}
            busy={busy}
            onBuild={onBuild}
          />
        </>
      )}
    </View>
  );
}

function Seat({
  rect,
  card,
  player,
  prev,
  animate,
  meta,
  active,
  arrive,
  timer,
  t,
}: {
  rect: Rect;
  card: number;
  player: Player;
  prev: Player | undefined;
  animate: boolean;
  meta: SeatMeta | undefined;
  active: boolean;
  arrive: Point | null;
  timer: Timer | null;
  t: T;
}) {
  return (
    <SeatFrame rect={rect} active={active} label={`${meta?.name ?? '?'}, ${t('esc.stockLeft', { n: player.stockCount })}`}>
      <SeatHead seat={player.seat} rect={rect} meta={meta} active={active} timer={timer}>
        <Txt variant="caption" size={11} tone={player.stockCount <= 3 ? 'gold' : 'faint'} numberOfLines={1}>
          {t('esc.stock')} {player.stockCount}
        </Txt>
      </SeatHead>
      <View style={styles.seatBody}>
        <View style={{ justifyContent: 'center' }}>
          <Stock seat={player.seat} top={player.stockTop} count={player.stockCount} prevTop={prev?.stockTop} animate={animate} width={card} t={t} />
        </View>
        <View style={styles.seatDiscards}>
          {player.discards.map((cards, k) => (
            <Discard
              key={k}
              seat={player.seat}
              pile={k}
              cards={cards}
              prevCount={animate ? prev?.discards[k]?.length : undefined}
              arrive={arrive}
              width={card}
              t={t}
            />
          ))}
        </View>
      </View>
    </SeatFrame>
  );
}

const MESSAGE_H = 58;

function Middle({
  rect,
  view,
  prevView,
  arrival,
  you,
  targets,
  banner,
  t,
  nameOf,
  busy,
  onBuild,
}: {
  rect: Rect;
  view: EscView;
  prevView: EscView | null;
  arrival: Extract<esc.EscEvent, { type: 'play' }> | null;
  you: SeatId | null;
  targets: Set<number>;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  busy: boolean;
  onBuild: (k: number) => void;
}) {
  const place = usePlace();
  const status = (() => {
    if (view.phase !== 'play' || !view.turn) return null;
    if (view.turn === you && !busy) return { text: t('game.yourTurn'), tone: 'gold' as const };
    return { text: t('game.turnOf', { name: nameOf(view.turn) }), tone: 'dim' as const };
  })();

  // Four piles in a row when there is room, else two by two.
  const free = rect.w - space.sm * 2;
  const room = rect.h - MESSAGE_H - space.sm * 2;
  const rowFit = Math.min((free - space.sm * 3) / 4, (room - 22) / CARD_RATIO);
  const gridFit = Math.min((free - space.sm) / 2, (room - 22 * 2 - space.sm) / 2 / CARD_RATIO);
  const cols = rowFit >= 46 || rowFit >= gridFit ? 4 : 2;
  const cardW = Math.floor(Math.min(cols === 4 ? rowFit : gridFit, 64));

  // A card arriving on a pile comes from where it was played: a stock, a discard pile or a hand.
  const origin = (() => {
    if (!arrival) return null;
    if (arrival.from.kind === 'stock') return place(stockSpot(arrival.seat));
    if (arrival.from.kind === 'discard') return place(discardSpot(arrival.seat, arrival.from.pile));
    return arrival.seat === you ? 'mine' : place(arrival.seat);
  })();

  return (
    <View style={[styles.middle, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}>
      <View style={[styles.builds, { width: cols === 4 ? undefined : cardW * 2 + space.sm }]}>
        {view.builds.map((pile, k) => (
          <Build
            key={k}
            index={k}
            pile={pile}
            prevSize={prevView?.builds[k]?.length}
            origin={arrival?.pile === k ? origin : null}
            width={cardW}
            target={targets.has(k)}
            onPress={() => onBuild(k)}
            t={t}
          />
        ))}
      </View>
      <View style={styles.bottom}>
        <DeckPile count={view.deckCount} size={Math.min(40, rect.w * 0.18)} layoutKey={`${rect.x},${rect.y},${rect.w},${rect.h}`} label={t('esc.deck')} />
        <View style={{ flex: 1 }}>
          <TableMessage banner={banner} status={status} />
        </View>
      </View>
    </View>
  );
}

/** A shared staircase: its top card and the step it needs next. */
function Build({
  index,
  pile,
  prevSize,
  origin,
  width,
  target,
  onPress,
  t,
}: {
  index: number;
  pile: Card[];
  prevSize: number | undefined;
  origin: Point | null | 'mine';
  width: number;
  target: boolean;
  onPress: () => void;
  t: T;
}) {
  const p = usePalette();
  const tp = p.table;
  const { ref, onLayout } = useSpot(buildSpot(index), [width]);
  const top = pile.at(-1) ?? null;
  const h = width * CARD_RATIO;
  const grew = prevSize !== undefined && pile.length > prevSize;
  const wildTop = !!top && esc.isWild(top);
  const fly = grew && origin && origin !== 'mine' ? origin : null;
  const entering = grew && !fly ? (origin === 'mine' ? FadeIn.delay(LAND_MS).duration(160) : FadeIn.duration(180)) : undefined;
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      <Pressable
        ref={ref}
        onLayout={onLayout}
        disabled={!target}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${index + 1}: ${top ? stepLabel(pile.length) : t('esc.start')}`}
        style={{ width, height: h }}
      >
        {pile.length > 1 && (
          <View style={[styles.edge, { width, height: h, borderRadius: width * 0.11, left: -2, top: 2, transform: [{ rotate: '-4deg' }] }]} />
        )}
        {top ? (
          <Animated.View key={top.id} entering={entering} exiting={ZoomOut.duration(260)}>
            <FlyIn from={fly} spin={-12}>
              <PlayingCard card={top} width={width} emblem={escEmblem(top, t)} glow={target ? 'gold' : null} />
            </FlyIn>
          </Animated.View>
        ) : (
          <View
            style={[
              styles.slot,
              { width, height: h, borderRadius: width * 0.11, borderColor: target ? p.fills.gold.fill : tp.emptyPile },
              target && styles.slotTarget,
            ]}
          >
            <Txt variant="title" size={width * 0.36} style={{ color: tp.emptyPile }}>
              1
            </Txt>
          </View>
        )}
        {wildTop && (
          <View style={[styles.value, { backgroundColor: p.fills.gold.fill }]}>
            <Txt variant="label" size={11} style={{ color: p.fills.gold.on }}>
              {stepLabel(pile.length)}
            </Txt>
          </View>
        )}
      </Pressable>
      <View style={[styles.next, { backgroundColor: tp.chip, borderColor: tp.chipBorder }, !top && styles.nextHidden]}>
        <Txt variant="caption" size={11}>
          {pile.length >= esc.TOP_VALUE ? t('esc.full') : `→ ${stepLabel(esc.nextValue(pile))}`}
        </Txt>
      </View>
    </View>
  );
}

// ───────────────────────────── my area ─────────────────────────────

function MyArea({
  me,
  meta,
  view,
  prevView,
  picked,
  aim,
  timer,
  acting,
  bottomInset,
  width,
  compact,
  t,
  onPick,
  onDiscard,
  onPass,
  onEmote,
}: {
  me: Player;
  meta: SeatMeta | undefined;
  view: EscView;
  prevView: EscView | null;
  picked: Pick | null;
  aim: Aim;
  timer: Timer | null;
  acting: boolean;
  bottomInset: number;
  width: number;
  compact: boolean;
  t: T;
  onPick: (p: Pick) => void;
  onDiscard: (pile: number) => void;
  onPass: () => void;
  onEmote: (emoji: string) => void;
}) {
  const place = usePlace();
  const prev = prevView?.players.find((q) => q.seat === me.seat);
  const previous = useMemo(() => (prev?.hand ? new Set(prev.hand.map((c) => c.id)) : null), [prev]);
  const inner = width - space.xl * 2;
  const pileW = Math.floor(Math.min(compact ? 44 : 52, (inner - space.md * 5) / 5.4));
  const handW = Math.floor(Math.min(compact ? 54 : 62, inner / 5.6));
  const hand = me.hand ?? [];
  const handPick = picked?.kind === 'hand';
  const exitTo = aim ? place(aim.kind === 'build' ? buildSpot(aim.to) : discardSpot(me.seat, aim.pile)) : null;
  const hint = !acting ? null : handPick ? `${t('esc.pickTarget')} ${t('esc.pickDiscard')}` : picked ? t('esc.pickTarget') : t('esc.pickCard');

  return (
    <MyAreaFrame bottomInset={bottomInset} compact={compact}>
      <MyHead
        seat={me.seat}
        meta={meta}
        active={view.phase === 'play' && view.turn === me.seat}
        timer={timer}
        compact={compact}
        line={
          <Txt variant="caption" tone="faint">
            {t('esc.stock')} · {me.stockCount} / {view.stockSize}
          </Txt>
        }
        right={
          <View style={{ alignItems: 'flex-end' }}>
            <Txt variant="display" size={compact ? 30 : 36} tone="gold">
              {me.stockCount}
            </Txt>
            <Txt variant="caption" tone="faint" style={{ marginTop: -4 }}>
              {t('esc.leftShort')}
            </Txt>
          </View>
        }
      />

      <View style={styles.myPiles}>
        <Stock
          seat={me.seat}
          top={me.stockTop}
          count={me.stockCount}
          prevTop={prev?.stockTop}
          animate={!!prevView}
          width={pileW}
          selected={picked?.kind === 'stock'}
          exitTo={picked?.kind === 'stock' ? exitTo : null}
          onPress={acting && me.stockTop ? () => onPick({ kind: 'stock' }) : undefined}
          t={t}
        />
        <View style={[styles.divider, { height: pileW * CARD_RATIO }]} />
        {me.discards.map((cards, k) => (
          <Discard
            key={k}
            seat={me.seat}
            pile={k}
            cards={cards}
            prevCount={prevView ? prev?.discards[k]?.length : undefined}
            arrive="mine"
            exitTo={picked?.kind === 'discard' && picked.pile === k ? exitTo : null}
            width={pileW}
            cascade={3}
            selected={picked?.kind === 'discard' && picked.pile === k}
            target={handPick}
            onPress={!acting ? undefined : handPick ? () => onDiscard(k) : cards.length ? () => onPick({ kind: 'discard', pile: k }) : undefined}
            t={t}
          />
        ))}
      </View>

      <View style={[styles.myCards, { minHeight: handW * CARD_RATIO + 18 }]}>
        <Hand
          cards={hand}
          width={handW}
          maxWidth={inner}
          previous={previous}
          picked={handPick ? picked.id : null}
          emblem={(c) => escEmblem(c, t)}
          glow={(c) => (handPick && picked.id === c.id ? 'gold' : null)}
          exitTo={exitTo}
          onPress={acting ? (c) => onPick({ kind: 'hand', id: c.id }) : undefined}
        />
      </View>

      <View style={styles.controls}>
        {acting && hand.length === 0 ? (
          <Button label={t('esc.pass')} icon="check" variant="secondary" onPress={onPass} />
        ) : acting ? (
          <Animated.View key={hint} entering={FadeIn.duration(200)} style={styles.hint}>
            <Txt variant="label" tone="dim" align="center" numberOfLines={2}>
              {hint}
            </Txt>
          </Animated.View>
        ) : (
          <EmoteControl onEmote={onEmote} />
        )}
      </View>
    </MyAreaFrame>
  );
}

const styles = StyleSheet.create({
  table: {
    flex: 1,
  },
  seatBody: {
    flexDirection: 'row',
    gap: CARD_GAP * 2,
    marginTop: 4,
  },
  seatDiscards: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CARD_GAP,
    flex: 1,
  },
  edge: {
    position: 'absolute',
    backgroundColor: color.ivory,
    borderWidth: 1,
    borderColor: color.ivoryEdge,
  },
  slot: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotTarget: {
    borderStyle: 'solid',
    borderWidth: 2.5,
  },
  ring: {
    position: 'absolute',
    left: -3,
    top: -3,
    right: -3,
    bottom: -3,
    borderWidth: 2.5,
  },
  count: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    position: 'absolute',
    right: -6,
    top: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: space.sm,
  },
  builds: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  nextHidden: {
    opacity: 0,
  },
  next: {
    paddingHorizontal: 7,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: MESSAGE_H,
    alignSelf: 'stretch',
    paddingHorizontal: space.sm,
  },
  myPiles: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: space.md,
    marginTop: space.sm,
  },
  divider: {
    width: 1,
  },
  myCards: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  controls: {
    minHeight: CONTROLS_HEIGHT,
    justifyContent: 'flex-end',
  },
  hint: {
    height: CONTROLS_HEIGHT,
    justifyContent: 'center',
  },
});
