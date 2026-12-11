import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SeatId, SeatMeta } from '@atout/engine';
import { pv } from '@atout/games';
import { CARD_RATIO, PlayingCard, type Tone } from '@/components/cards/PlayingCard';
import { Stamp } from '@/components/Effects';
import { Avatar } from '@/components/ui/Avatar';
import type { IconName } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useT, type T } from '@/i18n';
import type { TableProps } from '@/games/types';
import { Arrive, FlyIn, LAND_MS, usePlace, useSpot } from '@/games/shared/fly';
import { BackFan, Hand } from '@/games/shared/hand';
import { CARD_GAP, tableLayout, type Rect, type SeatSpec } from '@/games/shared/layout';
import { ChoiceSheet, GameOver, type Choice } from '@/games/shared/sheets';
import {
  CONTROLS_HEIGHT,
  DeckPile,
  EmoteControl,
  FALLBACK_AVATAR,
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

type View_ = pv.PvView;
type Player = pv.PvPlayerView;
type Card = pv.PvCard;

/** A seat shows its pile and the backs of the hand: room for three small cards. */
const SEATS: SeatSpec = { rows: 1, perRow: 3, maxCard: 40, middleMin: 150 };

/** Where the card being played waits while everyone sees what it takes. */
const PLAYED = 'played';
const pileSpot = (seat: SeatId) => `pile:${seat}`;

/** What the card being played is about to take, read from the current step. */
type Aim = { seat: SeatId; card: Card; target: pv.PvTarget | null } | null;

/** How a target looks: taking the middle is gold (mint would vanish on the felt), stealing a pile is coral. */
const targetTone = (target: pv.PvTarget | null | undefined): Tone | null => (!target ? null : target === 'middle' ? 'gold' : 'coral');

export function PvTable({ store, state, onLeave }: TableProps) {
  const t = useT();
  const { settings } = usePrefs();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < 740;
  const view = state.view as View_ | null;
  const prevView = state.prevView as View_ | null;
  const event = state.event as pv.PvEvent | null;
  const seats = state.meta?.seats ?? [];
  const seatMeta = (id: SeatId | null) => seats.find((s) => s.id === id);
  const nameOf = (id: SeatId | null) => (id === state.you ? t('pv.you') : (seatMeta(id)?.name ?? '?'));

  const [banner, setBanner] = useBanner();
  const [confetti, setConfetti] = useState(0);
  const [flash, setFlash] = useState<{ id: number; tint: string }>({ id: 0, tint: 'transparent' });
  const [stolen, setStolen] = useState<{ seat: SeatId; id: number } | null>(null);
  const [choosing, setChoosing] = useState<Card | null>(null);
  const lastTurn = useRef<SeatId | null>(null);

  const onStep = useEffectEvent((e: pv.PvEvent, id: number) => {
    const mine = (seat: SeatId) => seat === state.you;
    const say = (text: string, tone: IconTone, icon?: IconName) => setBanner({ text, tone, icon, id });
    switch (e.type) {
      case 'dealStart':
        play('deal');
        if (e.last) say(t('pv.event.lastDeal'), 'gold', 'cards');
        else if (e.deal > 1) say(t('pv.event.deal'), 'gold', 'cards');
        break;
      case 'dealCard':
        play('deal');
        if (mine(e.seat)) haptic.light();
        break;
      case 'dealMiddle':
        play('flip');
        break;
      case 'play':
        play('flip');
        break;
      case 'capture':
        play('saved');
        say(
          mine(e.seat) ? t('pv.event.captureYou', { n: e.cards.length + 1 }) : t('pv.event.capture', { name: nameOf(e.seat), n: e.cards.length + 1 }),
          'mint',
        );
        if (mine(e.seat)) haptic.success();
        break;
      case 'steal': {
        play('flip3');
        setStolen({ seat: e.from, id });
        const text = mine(e.seat)
          ? t('pv.event.stealYou', { target: nameOf(e.from) })
          : mine(e.from)
            ? t('pv.event.stolenYou', { from: nameOf(e.seat) })
            : t('pv.event.steal', { from: nameOf(e.seat), target: nameOf(e.from) });
        say(text, 'coral', 'steal');
        if (mine(e.from)) {
          haptic.error();
          setFlash({ id, tint: 'rgba(232,104,79,0.28)' });
        } else if (mine(e.seat)) haptic.success();
        break;
      }
      case 'drop':
        play('stay');
        break;
      case 'gameEnd':
        play('win');
        setConfetti((c) => c + 1);
        haptic.success();
        break;
    }
  });
  useEffect(() => store.onStep((e, id) => onStep(e as pv.PvEvent, id)), [store]);

  const turn = view?.turn ?? null;
  const myTurnNow = !!view && turn === state.you && !state.busy;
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
  const aim: Aim = event?.type === 'play' && view.played ? { seat: event.seat, card: event.card, target: event.target } : null;

  // Hints: on your turn, what each of your cards would take.
  const myHand = me?.hand ?? [];
  const hints = settings.hints && myTurnNow && canAct && !!state.you;
  const hintTargets = new Map<string, pv.PvTarget[]>(hints && state.you ? myHand.map((c) => [c.id, pv.targetsFor(view, state.you!, c)]) : []);
  const threatened = new Set<string>();
  for (const targets of hintTargets.values()) for (const tg of targets) threatened.add(tg);

  const playCard = (card: Card) => {
    if (!state.you) return;
    const targets = pv.targetsFor(view, state.you, card);
    if (targets.length > 1) setChoosing(card);
    else store.act({ type: 'play', card: card.id, target: targets[0] ?? null });
  };

  const choices: Choice<string>[] =
    choosing && state.you
      ? pv.targetsFor(view, state.you, choosing).map((tg) => {
          const n = pv.targetGain(view, tg, choosing);
          if (tg === 'middle') {
            const sample = pv.matchingMiddle(view.middle, choosing)[0];
            return {
              key: tg,
              label: t('pv.takeMiddle'),
              detail: t('pv.cards', { n }),
              lead: sample ? <PlayingCard card={sample} width={34} glow="gold" /> : undefined,
            };
          }
          return {
            key: tg,
            label: t('pv.stealPile', { name: nameOf(tg) }),
            detail: t('pv.cards', { n }),
            lead: <Avatar avatar={seatMeta(tg)?.avatar ?? FALLBACK_AVATAR} size={34} />,
          };
        })
      : [];

  const dealsLeft = view.dealsLeft;
  return (
    <TableShell
      title={t('pv.dealTitle', { n: view.deal })}
      subtitle={dealsLeft === 0 ? t('pv.event.lastDeal') : dealsLeft === 1 ? t('pv.oneDealLeft') : t('pv.dealsLeft', { n: dealsLeft })}
      reconnecting={state.conn === 'reconnecting'}
      solo={store.local}
      onLeave={onLeave}
      flash={flash}
      emotes={state.emotes}
      confetti={confetti}
      sheets={
        <>
          <ChoiceSheet
            visible={!!choosing && myTurnNow && canAct}
            title={t('pv.chooseTarget')}
            hint={t('pv.chooseTargetHint')}
            accent="coral"
            head={choosing ? <PlayingCard card={choosing} width={52} /> : null}
            choices={choices}
            onPick={(target) => {
              if (choosing) store.act({ type: 'play', card: choosing.id, target });
              setChoosing(null);
            }}
          />
          <GameOver
            visible={view.phase === 'gameEnd' && !state.busy}
            rows={[...view.players].sort((a, b) => b.pileCount - a.pileCount).map((p) => ({ seat: p.seat, score: p.pileCount }))}
            you={state.you}
            seats={seats}
            isHost={state.meta?.host === state.you}
            t={t}
            scoreText={(n) => t('pv.cards', { n })}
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
        event={event}
        aim={aim}
        stolen={stolen}
        threatened={threatened}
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
          prevView={prevView}
          aim={aim}
          stolen={stolen}
          hintTargets={hintTargets}
          timer={timerOf(me.seat)}
          canAct={canAct}
          myTurn={myTurnNow}
          bottomInset={insets.bottom}
          width={width}
          compact={compact}
          t={t}
          onPlay={playCard}
          onEmote={(e) => store.emote(e)}
        />
      )}
    </TableShell>
  );
}

// ───────────────────────────── a pile ─────────────────────────────

/**
 * A player's pile: its top card on a few card edges, with the count. A new top
 * flies in from the card being played; a stolen top flies to the thief.
 */
function Pile({
  seat,
  top,
  count,
  prevTop,
  animate,
  width,
  aim,
  threatened,
  t,
}: {
  seat: SeatId;
  top: Card | null;
  count: number;
  prevTop: Card | null | undefined;
  animate: boolean;
  width: number;
  aim: Aim;
  threatened: boolean;
  t: T;
}) {
  const p = usePalette();
  const tp = p.table;
  const place = usePlace();
  const { ref: spotRef, onLayout: measureSpot } = useSpot(pileSpot(seat), [width]);
  const fresh = animate && !!top && prevTop?.id !== top.id;
  const stealing = aim && aim.target === seat;
  const h = width * CARD_RATIO;
  return (
    <View ref={spotRef} onLayout={measureSpot} style={{ width: width + 4, height: h + 4 }} accessibilityLabel={`${t('pv.pile')} ${count}`}>
      {count > 2 && <View style={[styles.edge, { width, height: h, borderRadius: width * 0.11, left: 4, top: 4 }]} />}
      {count > 1 && <View style={[styles.edge, { width, height: h, borderRadius: width * 0.11, left: 2, top: 2 }]} />}
      {top ? (
        <Arrive
          key={top.id}
          from={fresh ? place(PLAYED) : null}
          exitTo={stealing && aim ? place(pileSpot(aim.seat)) : null}
          leaving={{ card: top, width }}
          spin={6}
          style={StyleSheet.absoluteFill}
        >
          <PlayingCard card={top} width={width} glow={stealing ? 'coral' : threatened ? 'coral' : null} />
        </Arrive>
      ) : (
        <View style={[styles.empty, { width, height: h, borderRadius: width * 0.11, borderColor: p.rule }]} />
      )}
      {count > 0 && (
        <View style={[styles.count, { backgroundColor: tp.chip, borderColor: tp.chipBorder }]}>
          <Txt variant="caption" size={11}>
            {count}
          </Txt>
        </View>
      )}
    </View>
  );
}

// ───────────────────────────── table ─────────────────────────────

function TableTop({
  opponents,
  seats,
  view,
  prevView,
  event,
  aim,
  stolen,
  threatened,
  timerOf,
  banner,
  t,
  nameOf,
  you,
  busy,
}: {
  opponents: Player[];
  seats: SeatMeta[];
  view: View_;
  prevView: View_ | null;
  event: pv.PvEvent | null;
  aim: Aim;
  stolen: { seat: SeatId; id: number } | null;
  threatened: Set<string>;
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
              prev={prevView?.players.find((q) => q.seat === p.seat)}
              animate={!!prevView}
              meta={seats.find((m) => m.id === p.seat)}
              active={view.turn === p.seat}
              dealer={view.dealer === p.seat}
              aim={aim}
              stolen={stolen?.seat === p.seat ? stolen.id : null}
              threatened={threatened.has(p.seat)}
              timer={timerOf(p.seat)}
              t={t}
            />
          ))}
          <Middle
            rect={layout.middle}
            view={view}
            prevView={prevView}
            event={event}
            aim={aim}
            threatened={threatened.has('middle')}
            you={you}
            banner={banner}
            t={t}
            nameOf={nameOf}
            busy={busy}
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
  dealer,
  aim,
  stolen,
  threatened,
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
  dealer: boolean;
  aim: Aim;
  stolen: number | null;
  threatened: boolean;
  timer: Timer | null;
  t: T;
}) {
  const p = usePalette();
  const shake = useShake(stolen);
  const body = seatBody(rect);
  return (
    <SeatFrame rect={rect} active={active} shake={shake} label={`${meta?.name ?? '?'}, ${t('pv.cards', { n: player.pileCount })}`}>
      <SeatHead seat={player.seat} rect={rect} meta={meta} active={active} timer={timer} dealer={dealer}>
        <Txt variant="caption" size={11} tone="faint" numberOfLines={1}>
          {player.pileCount === 1 ? t('pv.oneCard') : t('pv.cards', { n: player.pileCount })}
        </Txt>
      </SeatHead>
      <View style={styles.seatBody}>
        <Pile
          seat={player.seat}
          top={player.pileTop}
          count={player.pileCount}
          prevTop={prev?.pileTop}
          animate={animate}
          width={card}
          aim={aim}
          threatened={threatened}
          t={t}
        />
        <BackFan count={player.handCount} width={card * 0.78} maxWidth={body.width - card - CARD_GAP * 3} animate={animate} />
      </View>
      {stolen !== null && <Stamp key={stolen} id={stolen} text={t('pv.stolen').toUpperCase()} tone={stampTone(p, 'coral')} size={14} />}
    </SeatFrame>
  );
}

/** The largest card width that fits `n` cards in a w × h box. */
function fitGrid(n: number, w: number, h: number, gap: number, max: number) {
  let best = 0;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = Math.min((w - (cols - 1) * gap) / cols, (h - (rows - 1) * gap) / rows / CARD_RATIO, max);
    best = Math.max(best, cw);
  }
  return Math.floor(best);
}

const MESSAGE_H = 58;

function Middle({
  rect,
  view,
  prevView,
  event,
  aim,
  threatened,
  you,
  banner,
  t,
  nameOf,
  busy,
}: {
  rect: Rect;
  view: View_;
  prevView: View_ | null;
  event: pv.PvEvent | null;
  aim: Aim;
  threatened: boolean;
  you: SeatId | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  busy: boolean;
}) {
  const place = usePlace();
  const { ref: spotRef, onLayout: measureSpot } = useSpot(PLAYED, [rect.x, rect.y, rect.w, rect.h]);
  const status = (() => {
    if (view.phase !== 'play' || !view.turn) return null;
    if (view.turn === you && !busy) return { text: t('game.yourTurn'), tone: 'gold' as const };
    return { text: t('game.turnOf', { name: nameOf(view.turn) }), tone: 'dim' as const };
  })();

  const gridW = rect.w - space.sm * 2;
  const gridH = rect.h - MESSAGE_H - space.sm * 2;
  const cardW = fitGrid(Math.max(view.middle.length, 4), gridW, gridH, space.xs, 58);
  const before = prevView ? new Set(prevView.middle.map((c) => c.id)) : null;
  const dropped = event?.type === 'drop' ? event.card.id : null;
  const deck = place('deck');
  const thief = aim && aim.target === 'middle' ? place(pileSpot(aim.seat)) : null;
  const deckSize = Math.min(40, rect.w * 0.18);
  const playedW = Math.min(76, Math.max(cardW * 1.2, 52));
  const layoutKey = `${rect.x},${rect.y},${rect.w},${rect.h}`;

  return (
    <View style={[styles.middle, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}>
      <View style={[styles.grid, { width: gridW, height: gridH }]}>
        {view.middle.map((c) => {
          const fresh = !!before && !before.has(c.id);
          const taken = !!aim && aim.target === 'middle' && c.rank === aim.card.rank;
          return (
            <Arrive
              key={c.id}
              from={fresh ? (dropped === c.id ? place(PLAYED) : deck) : null}
              exitTo={taken ? thief : null}
              leaving={{ card: c, width: cardW }}
              spin={dropped === c.id ? 8 : -10}
            >
              <PlayingCard card={c} width={cardW} glow={taken || (threatened && hasRank(view, you, c.rank)) ? 'gold' : null} />
            </Arrive>
          );
        })}
      </View>

      <View style={styles.bottom}>
        <DeckPile count={view.deckCount} size={deckSize} layoutKey={layoutKey} label={t('pv.deck')} />
        <View style={{ flex: 1 }}>
          <TableMessage banner={banner} status={status} />
        </View>
      </View>

      {/* The card being played, big in the middle for a moment. */}
      <View ref={spotRef} onLayout={measureSpot} pointerEvents="none" style={styles.played}>
        {view.played && (
          <Animated.View
            key={view.played.card.id}
            entering={view.played.seat === you ? FadeIn.delay(LAND_MS).duration(160) : place(view.played.seat) ? undefined : FadeIn.duration(200)}
            exiting={FadeOut.duration(140)}
          >
            <FlyIn from={view.played.seat === you ? null : place(view.played.seat)} spin={-8}>
              <PlayingCard card={view.played.card} width={playedW} glow={targetTone(aim?.target)} />
            </FlyIn>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

/** Whether you hold a card of this rank (to light up what you could take). */
function hasRank(view: View_, you: SeatId | null, rank: string) {
  return !!view.players.find((p) => p.seat === you)?.hand?.some((c) => c.rank === rank);
}

// ───────────────────────────── my area ─────────────────────────────

function MyArea({
  me,
  meta,
  view,
  prevView,
  aim,
  stolen,
  hintTargets,
  timer,
  canAct,
  myTurn,
  bottomInset,
  width,
  compact,
  t,
  onPlay,
  onEmote,
}: {
  me: Player;
  meta: SeatMeta | undefined;
  view: View_;
  prevView: View_ | null;
  aim: Aim;
  stolen: { seat: SeatId; id: number } | null;
  hintTargets: Map<string, pv.PvTarget[]>;
  timer: Timer | null;
  canAct: boolean;
  myTurn: boolean;
  bottomInset: number;
  width: number;
  compact: boolean;
  t: T;
  onPlay: (card: Card) => void;
  onEmote: (emoji: string) => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const robbed = stolen?.seat === me.seat ? stolen.id : null;
  const shake = useShake(robbed);
  const prev = prevView?.players.find((q) => q.seat === me.seat);
  const previous = useMemo(() => (prev?.hand ? new Set(prev.hand.map((c) => c.id)) : null), [prev]);
  const cardWidth = Math.min(compact ? 64 : 76, (width - space.xl * 2) / 4.6);
  const pileWidth = compact ? 38 : 44;
  const hand = me.hand ?? [];
  const tone = (c: Card): Tone | null => {
    const tg = hintTargets.get(c.id);
    if (!tg?.length) return null;
    return tg.some((x) => x !== 'middle') ? 'coral' : 'gold';
  };

  return (
    <MyAreaFrame bottomInset={bottomInset} compact={compact} shake={shake}>
      <MyHead
        seat={me.seat}
        meta={meta}
        active={view.turn === me.seat}
        timer={timer}
        dealer={view.dealer === me.seat}
        compact={compact}
        line={
          <Txt variant="caption" tone="faint">
            {t('pv.yourPile')} · {me.pileCount === 1 ? t('pv.oneCard') : t('pv.cards', { n: me.pileCount })}
          </Txt>
        }
        right={
          <Pile
            seat={me.seat}
            top={me.pileTop}
            count={me.pileCount}
            prevTop={prev?.pileTop}
            animate={!!prevView}
            width={pileWidth}
            aim={aim}
            threatened={false}
            t={t}
          />
        }
      />

      <View style={[styles.myCards, { minHeight: cardWidth * CARD_RATIO + 20 }]}>
        <Hand
          cards={hand}
          width={cardWidth}
          maxWidth={width - space.xl * 2}
          previous={previous}
          glow={tone}
          exitTo={place(PLAYED)}
          onPress={myTurn && canAct ? onPlay : undefined}
        />
        {robbed !== null && <Stamp key={robbed} id={robbed} text={t('pv.stolen').toUpperCase()} tone={stampTone(p, 'coral')} size={30} />}
      </View>

      <View style={styles.controls}>
        {myTurn && canAct ? (
          <Animated.View key="hint" entering={FadeIn.duration(200)} style={styles.hint}>
            <Txt variant="label" tone="dim" align="center">
              {t('pv.playHint')}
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
    alignItems: 'flex-end',
    gap: CARD_GAP * 2,
    marginTop: 4,
  },
  edge: {
    position: 'absolute',
    backgroundColor: color.ivory,
    borderWidth: 1,
    borderColor: color.ivoryEdge,
  },
  empty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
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
  middle: {
    position: 'absolute',
    alignItems: 'center',
    paddingVertical: space.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: MESSAGE_H,
    alignSelf: 'stretch',
    paddingHorizontal: space.sm,
  },
  played: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: MESSAGE_H,
    alignItems: 'center',
    justifyContent: 'center',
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
