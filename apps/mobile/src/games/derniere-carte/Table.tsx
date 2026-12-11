import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOutDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Card, SeatId, SeatMeta, Suit as SuitName } from '@atout/engine';
import { dc } from '@atout/games';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { Stamp } from '@/components/Effects';
import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useT, type T, type TKey } from '@/i18n';
import type { TableProps } from '@/games/types';
import { LAND_MS, usePlace } from '@/games/shared/fly';
import { BackFan, Hand } from '@/games/shared/hand';
import { tableLayout, type Rect, type SeatSpec } from '@/games/shared/layout';
import { ChoiceSheet, GameOver, RoundSheet } from '@/games/shared/sheets';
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
  seatBody,
  stampTone,
  useBanner,
  useShake,
  useTableSize,
  type Banner,
  type IconTone,
} from '@/games/shared/table';
import type { Timer } from '@/room/store';
import { usePrefs } from '@/state/prefs';
import { usePalette } from '@/theme/surface';
import { color, space } from '@/theme/tokens';
import { DC_FILL, dcEmblem } from './emblems';

type DcView = dc.DcView;
type Player = dc.DcPlayerView;

/** A seat shows the backs of the hand (and the cards themselves at the end of a round). */
const SEATS: SeatSpec = { rows: 1, perRow: 4, maxCard: 30 };

const SUITS: SuitName[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const suitKey = (s: SuitName) => `dc.suit.${s}` as TKey;

/** A word stamped on a seat for a moment: SKIP, +2, +4. */
type SeatFx = { text: string; tone: IconTone; id: number };

export function DcTable({ store, state, onLeave }: TableProps) {
  const t = useT();
  const { settings } = usePrefs();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < 740;
  const view = state.view as DcView | null;
  const prevView = state.prevView as DcView | null;
  const event = state.event as dc.DcEvent | null;
  const seats = state.meta?.seats ?? [];
  const seatMeta = (id: SeatId | null) => seats.find((s) => s.id === id);
  const nameOf = (id: SeatId | null) => (id === state.you ? t('dc.you') : (seatMeta(id)?.name ?? '?'));

  const [fx, setFx] = useState<Record<SeatId, SeatFx>>({});
  const [banner, setBanner] = useBanner();
  const [confetti, setConfetti] = useState(0);
  const [flash, setFlash] = useState<{ id: number; tint: string }>({ id: 0, tint: 'transparent' });
  const [suitFor, setSuitFor] = useState<Card | null>(null);
  const [armed, setArmed] = useState(false);
  const lastTurn = useRef<SeatId | null>(null);

  const onStep = useEffectEvent((e: dc.DcEvent, id: number) => {
    const mine = (seat: SeatId) => seat === state.you;
    const say = (text: string, tone: IconTone, icon?: IconName) => setBanner({ text, tone, icon, id });
    const stamp = (seat: SeatId, text: string, tone: IconTone) => setFx((f) => ({ ...f, [seat]: { text, tone, id } }));
    switch (e.type) {
      case 'roundStart':
        play('deal');
        break;
      case 'draw':
        play(e.source === 'deal' ? 'deal' : 'flip');
        if (mine(e.seat) && e.source !== 'deal') haptic.light();
        break;
      case 'turnUp':
      case 'play':
        play('flip');
        break;
      case 'announce':
        play('pop');
        say(t('dc.event.announce', { name: nameOf(e.seat) }), 'gold');
        break;
      case 'forgot':
        play('bust');
        say(mine(e.seat) ? t('dc.event.forgotYou') : t('dc.event.forgot', { name: nameOf(e.seat) }), 'coral');
        stamp(e.seat, '+2', 'coral');
        if (mine(e.seat)) {
          haptic.error();
          setFlash({ id, tint: 'rgba(232,104,79,0.24)' });
        }
        break;
      case 'suit':
        play('saved');
        say(
          mine(e.seat)
            ? t('dc.event.suitYou', { suit: t(suitKey(e.suit)).toLowerCase() })
            : t('dc.event.suit', { name: nameOf(e.seat), suit: t(suitKey(e.suit)).toLowerCase() }),
          'mint',
          'suitChange',
        );
        break;
      case 'stack':
        play('pop');
        say(
          mine(e.seat) ? t('dc.event.stackYou', { n: e.count }) : t('dc.event.stack', { name: nameOf(e.seat), n: e.count }),
          e.role === 'draw2' ? 'gold' : 'coral',
        );
        if (mine(e.seat)) haptic.medium();
        break;
      case 'skip': {
        if (e.cause === 'draw2' || e.cause === 'draw4') {
          const n = e.count ?? (e.cause === 'draw2' ? dc.DRAW_TWO : dc.DRAW_FOUR);
          play('flip3');
          stamp(e.seat, `+${n}`, e.cause === 'draw2' ? 'gold' : 'coral');
          say(mine(e.seat) ? t('dc.event.drawYou', { n }) : t('dc.event.draw', { name: nameOf(e.seat), n }), e.cause === 'draw2' ? 'gold' : 'coral');
          if (mine(e.seat)) {
            haptic.heavy();
            setFlash({ id, tint: 'rgba(232,104,79,0.22)' });
          }
        } else {
          play('freeze');
          stamp(e.seat, t('dc.card.skip').toUpperCase(), 'frost');
          say(mine(e.seat) ? t('dc.event.skipYou') : t('dc.event.skip', { name: nameOf(e.seat) }), 'frost', 'skip');
          if (mine(e.seat)) haptic.medium();
        }
        break;
      }
      case 'reverse':
        play('freeze');
        say(t('dc.event.reverse'), 'frost', 'reverse');
        break;
      case 'pass':
        play('stay');
        break;
      case 'reshuffle':
        play('deal');
        say(t('dc.event.reshuffle'), 'gold', 'cards');
        break;
      case 'roundEnd':
        play('round');
        say(mine(e.winner) ? t('dc.event.outYou') : t('dc.event.out', { name: nameOf(e.winner) }), 'gold', 'crown');
        if (mine(e.winner)) setConfetti((c) => c + 1);
        break;
      case 'gameEnd':
        play('win');
        setConfetti((c) => c + 1);
        haptic.success();
        break;
    }
  });
  useEffect(() => store.onStep((e, id) => onStep(e as dc.DcEvent, id)), [store]);

  const turn = view?.turn ?? null;
  const myTurnNow = !!view && view.phase === 'play' && turn === state.you && !state.busy;
  useEffect(() => {
    if (myTurnNow && lastTurn.current !== state.you) {
      play('turn');
      haptic.medium();
    }
    lastTurn.current = myTurnNow ? state.you : turn;
  }, [myTurnNow, turn, state.you]);

  // "Last card!" is said for one play: forget it when the hand or the turn changes.
  const handSize = view?.hand.length ?? 0;
  useEffect(() => {
    const id = setTimeout(() => setArmed(false), 0);
    return () => clearTimeout(id);
  }, [handSize, myTurnNow]);

  if (!view) return null;
  const me = view.players.find((p) => p.seat === state.you) ?? null;
  const myIndex = view.players.findIndex((p) => p.seat === state.you);
  const opponents = myIndex < 0 ? view.players : [...view.players.slice(myIndex + 1), ...view.players.slice(0, myIndex)];
  const timerOf = (seat: SeatId) => state.timers.find((tm) => tm.seat === seat) ?? null;
  const canAct = !state.busy && !state.pending;
  const mustAnnounce = dc.announceNeeded(view.hand.length);

  const playCard = (card: Card, suit?: SuitName) => {
    if (dc.suitNeeded(card, view.hand.length) && !suit) {
      setSuitFor(card);
      return;
    }
    store.act({ type: 'play', card: card.id, suit, announce: mustAnnounce && armed ? true : undefined });
  };

  // Who played the card now landing on the pile (it flies from their seat; yours from your hand).
  const playedBy = event?.type === 'play' ? event.seat : null;
  const roundRows = [...view.players]
    .sort((a, b) => b.total - a.total)
    .map((p) => {
      const won = p.seat === view.roundWinner;
      return {
        seat: p.seat,
        gained: won ? `+${p.roundScore ?? 0}` : t('dc.left', { n: dc.handPoints(p.revealed ?? []) }),
        tone: won ? ('gold' as const) : ('sky' as const),
        total: p.total,
      };
    });

  return (
    <TableShell
      title={t('game.round', { n: view.round })}
      subtitle={t('game.target', { n: view.target })}
      reconnecting={state.conn === 'reconnecting'}
      solo={store.local}
      onLeave={onLeave}
      flash={flash}
      emotes={state.emotes}
      confetti={confetti}
      sheets={
        <>
          <ChoiceSheet<SuitName>
            visible={!!suitFor && myTurnNow && canAct}
            title={t('dc.chooseSuit')}
            hint={t('dc.chooseSuitHint')}
            accent="mint"
            head={suitFor ? <PlayingCard card={suitFor} width={52} emblem={dcEmblem(suitFor, t)} /> : null}
            choices={SUITS.map((s) => {
              const n = view.hand.filter((c) => c.kind === 'standard' && c.suit === s && c.id !== suitFor?.id).length;
              return {
                key: s,
                label: t(suitKey(s)),
                detail: n === 1 ? t('dc.oneCard') : t('dc.cards', { n }),
                lead: <SuitBadge suit={s} size={34} />,
              };
            })}
            onPick={(s) => {
              if (suitFor) playCard(suitFor, s);
              setSuitFor(null);
            }}
          />
          <RoundSheet
            visible={view.phase === 'roundEnd' && !state.busy}
            title={t('dc.roundTitle', { n: view.round })}
            rows={roundRows}
            target={view.target}
            ready={view.ready}
            you={state.you}
            seats={seats}
            timer={state.you ? timerOf(state.you) : null}
            t={t}
            onNext={() => store.act({ type: 'next' })}
            pending={state.pending}
          />
          <GameOver
            visible={view.phase === 'gameEnd' && !state.busy}
            rows={[...view.players].sort((a, b) => b.total - a.total).map((p) => ({ seat: p.seat, score: p.total }))}
            you={state.you}
            seats={seats}
            isHost={state.meta?.host === state.you}
            t={t}
            scoreText={(n) => t('game.points', { n })}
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
        prevView={prevView}
        playedBy={playedBy}
        fx={fx}
        timerOf={timerOf}
        banner={banner}
        t={t}
        nameOf={nameOf}
        you={state.you}
        busy={state.busy}
        canDraw={myTurnNow && canAct && !view.drawn}
        onDraw={() => store.act({ type: 'draw' })}
      />

      {me && (
        <MyArea
          me={me}
          meta={seatMeta(me.seat)}
          view={view}
          prevView={prevView}
          fx={fx[me.seat]}
          timer={timerOf(me.seat)}
          canAct={canAct}
          myTurn={myTurnNow}
          hints={settings.hints}
          armed={armed}
          bottomInset={insets.bottom}
          width={width}
          compact={compact}
          t={t}
          onPlay={(c) => playCard(c)}
          onDraw={() => store.act({ type: 'draw' })}
          onPass={() => store.act({ type: 'pass' })}
          onArm={() => {
            haptic.tap();
            setArmed((a) => !a);
          }}
          onEmote={(e) => store.emote(e)}
        />
      )}
    </TableShell>
  );
}

/** A colour (a suit) as a round token: the colour asked for after an Ace or a Joker. */
function SuitBadge({ suit, size }: { suit: SuitName; size: number }) {
  return (
    <View style={[styles.suitBadge, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={{ width: size * 0.66, height: size * 0.66, borderRadius: size, backgroundColor: DC_FILL[suit] }} />
    </View>
  );
}

// ───────────────────────────── opponents ─────────────────────────────

function TableTop({
  opponents,
  seats,
  view,
  prevView,
  playedBy,
  fx,
  timerOf,
  banner,
  t,
  nameOf,
  you,
  busy,
  canDraw,
  onDraw,
}: {
  opponents: Player[];
  seats: SeatMeta[];
  view: DcView;
  prevView: DcView | null;
  playedBy: SeatId | null;
  fx: Record<SeatId, SeatFx>;
  timerOf: (seat: SeatId) => Timer | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  you: SeatId | null;
  busy: boolean;
  canDraw: boolean;
  onDraw: () => void;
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
              active={view.phase === 'play' && view.turn === p.seat}
              dealer={view.dealer === p.seat}
              winner={view.roundWinner === p.seat}
              animate={!!prevView}
              fx={fx[p.seat]}
              timer={timerOf(p.seat)}
              t={t}
            />
          ))}
          <Middle
            rect={layout.middle}
            view={view}
            prevView={prevView}
            playedBy={playedBy}
            banner={banner}
            t={t}
            nameOf={nameOf}
            you={you}
            busy={busy}
            canDraw={canDraw}
            onDraw={onDraw}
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
  meta,
  active,
  dealer,
  winner,
  animate,
  fx,
  timer,
  t,
}: {
  rect: Rect;
  card: number;
  player: Player;
  meta: SeatMeta | undefined;
  active: boolean;
  dealer: boolean;
  winner: boolean;
  animate: boolean;
  fx: SeatFx | undefined;
  timer: Timer | null;
  t: T;
}) {
  const p = usePalette();
  const shake = useShake(fx && fx.tone === 'coral' ? fx.id : null);
  const body = seatBody(rect);
  const n = player.cards;
  return (
    <SeatFrame rect={rect} active={active} shake={shake} label={`${meta?.name ?? '?'}, ${n === 1 ? t('dc.oneCard') : t('dc.cards', { n })}`}>
      <SeatHead
        seat={player.seat}
        rect={rect}
        meta={meta}
        active={active}
        timer={timer}
        dealer={dealer}
        badge={winner ? { icon: 'crown', tone: 'gold' } : player.announced ? { icon: 'bolt', tone: 'gold' } : null}
      >
        <Txt variant="caption" size={11} tone={n === 1 ? 'gold' : 'faint'} numberOfLines={1}>
          {n === 1 ? t('dc.oneCard') : t('dc.cards', { n })}
        </Txt>
        <View style={{ flex: 1 }} />
        <Txt variant="caption" size={11} tone="faint">
          {player.total}
        </Txt>
      </SeatHead>
      <View style={styles.seatBody}>
        {player.revealed ? (
          <Revealed cards={player.revealed} width={card} maxWidth={body.width} t={t} />
        ) : (
          <BackFan count={n} width={card} maxWidth={body.width} animate={animate} />
        )}
      </View>
      {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={15} />}
    </SeatFrame>
  );
}

/** A hand shown face up at the end of a round, overlapping to fit. */
function Revealed({ cards, width, maxWidth, t }: { cards: Card[]; width: number; maxWidth: number; t: T }) {
  const step = cards.length > 1 ? Math.min(width * 0.7, (maxWidth - width) / (cards.length - 1)) : 0;
  return (
    <View style={{ flexDirection: 'row' }}>
      {cards.map((c, i) => (
        <Animated.View key={c.id} entering={FadeIn.delay(i * 60).duration(200)} style={{ marginLeft: i ? step - width : 0 }}>
          <PlayingCard card={c} width={width} emblem={dcEmblem(c, t)} />
        </Animated.View>
      ))}
    </View>
  );
}

// ───────────────────────────── centre ─────────────────────────────

function Middle({
  rect,
  view,
  prevView,
  playedBy,
  banner,
  t,
  nameOf,
  you,
  busy,
  canDraw,
  onDraw,
}: {
  rect: Rect;
  view: DcView;
  prevView: DcView | null;
  playedBy: SeatId | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  you: SeatId | null;
  busy: boolean;
  canDraw: boolean;
  onDraw: () => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const status = (() => {
    if (view.phase !== 'play' || !view.turn) return null;
    if (view.turn === you && !busy) {
      const text = view.penalty ? t('dc.stackStatus', { n: view.penalty.count }) : view.drawn ? t('dc.drewPlayable') : t('game.yourTurn');
      return { text, tone: view.penalty?.role === 'draw4' ? ('coral' as const) : ('gold' as const) };
    }
    return { text: t('game.turnOf', { name: nameOf(view.turn) }), tone: 'dim' as const };
  })();

  const pile = Math.min(58, (rect.w - 28) / 2);
  const layoutKey = `${rect.x},${rect.y},${rect.w},${rect.h}`;
  const top = view.top;
  const prevTop = prevView?.top ?? null;
  const changed = !!top && !!prevTop && prevTop.id !== top.id;
  // The suit asked for, when it isn't the top card's own (after an Ace or a Joker).
  const asked = view.suit && top && (top.kind !== 'standard' || top.suit !== view.suit) ? view.suit : null;

  return (
    <View style={[styles.middle, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}>
      <View style={styles.piles}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('dc.draw')} disabled={!canDraw} onPress={onDraw}>
          <DeckPile count={view.deckCount} size={pile} layoutKey={layoutKey} label={t('dc.deck')} />
          {canDraw && <Animated.View entering={FadeIn.duration(200)} pointerEvents="none" style={[styles.drawRing, { borderColor: p.fills.gold.fill }]} />}
        </Pressable>
        <DiscardPile
          card={top}
          size={pile}
          emblem={top ? dcEmblem(top, t) : null}
          layoutKey={layoutKey}
          under={changed && prevTop ? { card: prevTop, emblem: dcEmblem(prevTop, t) } : null}
          arrive={changed ? (playedBy && playedBy !== you ? { from: place(playedBy) } : { from: null, delay: playedBy === you ? LAND_MS : 0 }) : null}
        >
          {asked && (
            <Animated.View key={`${top?.id}${asked}`} entering={ZoomIn.springify()} style={styles.asked}>
              <SuitBadge suit={asked} size={30} />
            </Animated.View>
          )}
        </DiscardPile>
      </View>
      <Direction dir={view.direction} t={t} />
      <TableMessage banner={banner} status={status} />
    </View>
  );
}

/** Which way play goes round the table. */
function Direction({ dir, t }: { dir: dc.Direction; t: T }) {
  const p = usePalette();
  const tp = p.table;
  return (
    <View
      accessibilityLabel={t('dc.direction')}
      style={[styles.direction, { backgroundColor: tp.chip, borderColor: tp.chipBorder }, { transform: [{ scaleX: dir === 1 ? 1 : -1 }] }]}
    >
      <Icon name="around" size={16} color={p.textDim} strokeWidth={2.4} />
    </View>
  );
}

// ───────────────────────────── my area ─────────────────────────────

function MyArea({
  me,
  meta,
  view,
  prevView,
  fx,
  timer,
  canAct,
  myTurn,
  hints,
  armed,
  bottomInset,
  width,
  compact,
  t,
  onPlay,
  onDraw,
  onPass,
  onArm,
  onEmote,
}: {
  me: Player;
  meta: SeatMeta | undefined;
  view: DcView;
  prevView: DcView | null;
  fx: SeatFx | undefined;
  timer: Timer | null;
  canAct: boolean;
  myTurn: boolean;
  hints: boolean;
  armed: boolean;
  bottomInset: number;
  width: number;
  compact: boolean;
  t: T;
  onPlay: (card: Card) => void;
  onDraw: () => void;
  onPass: () => void;
  onArm: () => void;
  onEmote: (emoji: string) => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const shake = useShake(fx && fx.tone === 'coral' ? fx.id : null);
  const previous = useMemo(() => (prevView ? new Set(prevView.hand.map((c) => c.id)) : null), [prevView]);
  const cardWidth = Math.min(compact ? 54 : 64, (width - space.xl * 2) / 5.2);
  const playable = new Set(view.playable);
  const acting = myTurn && canAct;
  const needAnnounce = dc.announceNeeded(view.hand.length) && view.playable.length > 0;
  const n = view.hand.length;

  return (
    <MyAreaFrame bottomInset={bottomInset} compact={compact} shake={shake}>
      <MyHead
        seat={me.seat}
        meta={meta}
        active={view.phase === 'play' && view.turn === me.seat}
        timer={timer}
        dealer={view.dealer === me.seat}
        compact={compact}
        line={
          <>
            {me.announced && <Chip icon="bolt" tone="gold" text={t('dc.announceArmed')} />}
            <Txt variant="caption" tone="faint">
              {n === 1 ? t('dc.oneCard') : t('dc.cards', { n })}
            </Txt>
          </>
        }
        right={
          <View style={{ alignItems: 'flex-end' }}>
            <Txt variant="display" size={compact ? 30 : 36} tone="gold">
              {me.total}
            </Txt>
            <Txt variant="caption" tone="faint" style={{ marginTop: -4 }}>
              / {view.target}
            </Txt>
          </View>
        }
      />

      <View style={[styles.myCards, { minHeight: cardWidth * 1.4 + 20 }]}>
        <Hand
          cards={view.hand}
          width={cardWidth}
          maxWidth={width - space.xl * 2}
          previous={previous}
          playable={acting ? (c) => playable.has(c.id) : undefined}
          emblem={(c) => dcEmblem(c, t)}
          glow={(c) => (acting && view.drawn && c.id === view.drawn.card?.id ? 'gold' : null)}
          exitTo={place('discard')}
          onPress={acting ? onPlay : undefined}
        />
        {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={32} />}
      </View>

      <View style={styles.controls}>
        {acting ? (
          <Animated.View key="actions" entering={FadeInDown.duration(260)} exiting={FadeOutDown.duration(160)} style={{ gap: space.sm }}>
            {hints && view.penalty && (
              <Txt variant="caption" tone="dim" align="center">
                {t(view.penalty.role === 'draw4' ? 'dc.stackHint4' : 'dc.stackHint2', { n: view.penalty.count })}
              </Txt>
            )}
            {hints && needAnnounce && !armed && !view.penalty && (
              <Txt variant="caption" tone="dim" align="center">
                {t('dc.announceHint')}
              </Txt>
            )}
            <View style={styles.actions}>
              {view.drawn ? (
                <Button label={t('dc.keep')} icon="check" variant="secondary" onPress={onPass} style={{ flex: 1 }} />
              ) : (
                <Button
                  label={view.penalty ? t('dc.drawN', { n: view.penalty.count }) : t('dc.draw')}
                  icon="cards"
                  variant="secondary"
                  onPress={onDraw}
                  style={{ flex: 1 }}
                />
              )}
              {needAnnounce && (
                <Button
                  label={t('dc.announce')}
                  icon={armed ? 'check' : 'bolt'}
                  variant={armed ? 'primary' : 'secondary'}
                  onPress={onArm}
                  style={{ flex: 1.3 }}
                  accessibilityHint={t('dc.announceHint')}
                />
              )}
            </View>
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
    marginTop: 4,
  },
  middle: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.xs,
  },
  piles: {
    flexDirection: 'row',
    gap: space.md,
  },
  drawRing: {
    position: 'absolute',
    left: -3,
    top: -3,
    right: -3,
    bottom: -3,
    borderRadius: 10,
    borderWidth: 2.5,
  },
  asked: {
    position: 'absolute',
    right: -10,
    top: -10,
  },
  suitBadge: {
    backgroundColor: color.ivory,
    borderWidth: 1.5,
    borderColor: color.ivoryEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  direction: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  myCards: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  controls: {
    minHeight: CONTROLS_HEIGHT + 24,
    justifyContent: 'flex-end',
  },
  actions: {
    flexDirection: 'row',
    gap: space.md,
  },
});
