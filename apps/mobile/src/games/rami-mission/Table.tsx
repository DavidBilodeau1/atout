import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOutDown, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Card, SeatId, SeatMeta } from '@atout/engine';
import { rankValue } from '@atout/engine';
import { rm } from '@atout/games';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { Stamp } from '@/components/Effects';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useT, type T } from '@/i18n';
import type { TableProps } from '@/games/types';
import { flyIn, flyTo, usePlace, useSpot } from '@/games/shared/fly';
import { Hand } from '@/games/shared/hand';
import { measureCenter, usePositions, type ViewRef } from '@/games/shared/positions';
import { ChoiceSheet, GameOver, RoundSheet } from '@/games/shared/sheets';
import {
  ACCENT,
  CONTROLS_HEIGHT,
  DeckPile,
  DiscardPile,
  EmoteControl,
  FALLBACK_AVATAR,
  Felt,
  MyAreaFrame,
  MyHead,
  TableMessage,
  TableShell,
  stampTone,
  useBanner,
  useShake,
  useTableSize,
  type Banner,
  type IconTone,
} from '@/games/shared/table';
import type { Timer } from '@/room/store';
import { usePalette } from '@/theme/surface';
import { radius, space } from '@/theme/tokens';
import { rmEmblem } from './emblems';
import { MissionCard, MissionChips } from './Mission';

type View_ = rm.RmView;
type SeatFx = { text: string; tone: IconTone; id: number };
type SortMode = 'suit' | 'rank';

/** Where a run's place stands: 1 and 14 are Aces. */
const RANK_AT: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rankAt = (v: number) => RANK_AT[v] ?? String(v);

/** By rank: Aces high, wilds last; same rank by suit. Sets show up side by side. */
function sortByRank(cards: Card[]): Card[] {
  const key = (c: Card) =>
    rm.isWild(c)
      ? c.kind === 'joker'
        ? 2000
        : 1000
      : c.kind === 'standard'
        ? rankValue(c.rank, true) * 10 + ['spades', 'hearts', 'clubs', 'diamonds'].indexOf(c.suit)
        : 0;
  return [...cards].sort((a, b) => key(a) - key(b) || (a.id < b.id ? -1 : 1));
}

export function RmTable({ store, state, onLeave }: TableProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < 740;
  const view = state.view as View_ | null;
  const prevView = state.prevView as View_ | null;
  const event = state.event as rm.RmEvent | null;
  const seats = state.meta?.seats ?? [];
  const seatMeta = (id: SeatId | null) => seats.find((s) => s.id === id);
  const nameOf = (id: SeatId | null) => (id === state.you ? t('rm.you') : (seatMeta(id)?.name ?? '?'));

  const [fx, setFx] = useState<Record<SeatId, SeatFx>>({});
  const [banner, setBanner] = useBanner();
  const [confetti, setConfetti] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState<SortMode>('suit');
  const [laying, setLaying] = useState(false);
  const [shownMission, setShownMission] = useState<{ mission: rm.Mission; seat: SeatId } | null>(null);
  const [endFor, setEndFor] = useState<{ card: Card; meld: rm.Meld } | null>(null);
  /** Where each card leaving your hand goes: a place name (resolved on screen by the hand). */
  const exits = useRef<Record<string, string>>({});
  const lastTurn = useRef<SeatId | null>(null);

  const onStep = useEffectEvent((e: rm.RmEvent, id: number) => {
    const mine = (seat: SeatId | null) => seat === state.you;
    const say = (text: string, tone: IconTone, icon?: Banner['icon']) => setBanner({ text, tone, icon, id });
    const stamp = (seat: SeatId, text: string, tone: IconTone) => setFx((f) => ({ ...f, [seat]: { text, tone, id } }));
    switch (e.type) {
      case 'roundStart':
        play('deal');
        break;
      case 'mission':
        if (mine(e.seat)) say(e.kept ? t('rm.event.keptMission') : t('rm.event.newMission'), e.kept ? 'frost' : 'gold', 'target');
        break;
      case 'prime':
        play('saved');
        say(mine(e.seat) ? t('rm.event.primeYou') : t('rm.event.prime', { name: nameOf(e.seat) }), 'gold', 'wild');
        stamp(e.seat, t('rm.stamp.mission'), 'gold');
        if (mine(e.seat)) setConfetti((c) => c + 1);
        break;
      case 'draw':
        play(e.from === 'deal' ? 'deal' : 'flip');
        if (mine(e.seat) && e.from !== 'deal') haptic.light();
        break;
      case 'turnUp':
        play('flip');
        break;
      case 'laid':
        play('seven');
        say(mine(e.seat) ? t('rm.event.laidYou') : t('rm.event.laid', { name: nameOf(e.seat) }), 'gold', 'target');
        stamp(e.seat, t('rm.stamp.mission'), 'gold');
        if (mine(e.seat)) {
          haptic.success();
          setConfetti((c) => c + 1);
        }
        break;
      case 'set':
      case 'add':
        play('pop');
        break;
      case 'discard':
        play('flip');
        break;
      case 'reshuffle':
        play('deal');
        say(t('rm.event.reshuffle'), 'frost', 'cards');
        break;
      case 'roundEnd':
        play('round');
        if (e.out) say(mine(e.out) ? t('rm.event.outYou') : t('rm.event.out', { name: nameOf(e.out) }), 'gold', 'flag');
        else say(e.completed.length === (view?.players.length ?? 0) ? t('rm.event.allLaid') : t('rm.event.dry'), 'frost', 'cards');
        break;
      case 'gameEnd':
        play('win');
        setConfetti((c) => c + 1);
        haptic.success();
        break;
    }
  });
  useEffect(() => store.onStep((e, id) => onStep(e as rm.RmEvent, id)), [store]);

  const turn = view?.turn ?? null;
  const myTurnNow = !!view && view.phase === 'play' && turn === state.you && !state.busy;
  useEffect(() => {
    if (myTurnNow && lastTurn.current !== state.you) {
      play('turn');
      haptic.medium();
    }
    lastTurn.current = myTurnNow ? state.you : turn;
  }, [myTurnNow, turn, state.you]);

  // Selection lives as long as the cards it names are in hand, and only while it's your turn to play.
  const handKey = view?.hand.map((c) => c.id).join() ?? '';
  const step = view?.step;
  useEffect(() => {
    const id = setTimeout(() => {
      setSelected((sel) => (myTurnNow && step === 'play' ? sel.filter((c) => handKey.split(',').includes(c)) : []));
      // Sheets opened for one move close with it.
      setLaying(false);
      setEndFor(null);
    }, 0);
    return () => clearTimeout(id);
  }, [handKey, myTurnNow, step]);

  const hand = useMemo(() => (view ? (sort === 'rank' ? sortByRank(view.hand) : view.hand) : []), [view, sort]);
  const me = view?.players.find((p) => p.seat === state.you) ?? null;
  const mission = view?.mission ?? null;
  // What's still missing for your mission, and how to lay it once nothing is (searched only when the hand changes).
  const plan = useMemo(() => (view && mission && !mission.prime && !me?.laid ? rm.planMission(view.hand, mission) : null), [handKey, mission?.id, me?.laid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return null;
  const myIndex = view.players.findIndex((p) => p.seat === state.you);
  const opponents = myIndex < 0 ? view.players : [...view.players.slice(myIndex + 1), ...view.players.slice(0, myIndex)];
  const timerOf = (seat: SeatId) => state.timers.find((tm) => tm.seat === seat) ?? null;
  const canAct = !state.busy && !state.pending;
  const acting = myTurnNow && canAct;
  const playing = acting && view.step === 'play';
  const drawing = acting && view.step === 'draw';
  const laid = !!me?.laid;

  const selCards = selected.map((id) => view.hand.find((c) => c.id === id)).filter((c): c is Card => !!c);
  const single = selCards.length === 1 ? selCards[0] : null;
  /** The melds the one picked card can go on (only after your mission). */
  const targets = new Set(playing && laid && single ? view.melds.filter((m) => rm.addEnds(m, single).length > 0).map((m) => m.id) : []);
  const canLaySet = playing && laid && selCards.length >= rm.MIN_SET && rm.canSet(selCards);
  const canLayMission = playing && !laid && !!plan && plan.missing === 0;

  const act = (action: rm.RmAction, cards: Card[], to: string) => {
    exits.current = Object.fromEntries(cards.map((c) => [c.id, to]));
    setSelected([]);
    store.act(action);
  };

  // Before your mission is down, the only move is a discard: one card at a time. After, you may pick several (a new set).
  const toggle = (card: Card) => setSelected((sel) => (sel.includes(card.id) ? sel.filter((id) => id !== card.id) : laid ? [...sel, card.id] : [card.id]));

  const addTo = (meld: rm.Meld, end?: 'low' | 'high') => {
    if (!single) return;
    const ends = rm.addEnds(meld, single);
    if (meld.kind === 'run' && ends.length === 2 && !end) return setEndFor({ card: single, meld });
    act({ type: 'add', card: single.id, meld: meld.id, end: end ?? (meld.kind === 'run' ? ends[0] : undefined) }, [single], `meld-${meld.id}`);
  };

  const draw = (from: 'stock' | 'discard') => {
    if (!drawing) return;
    if (from === 'discard' && !view.canTakeDiscard) return;
    haptic.tap();
    store.act({ type: 'draw', from });
  };

  const roundRows = [...view.players]
    .sort((a, b) => b.done - a.done)
    .map((p) => ({
      seat: p.seat,
      gained: p.laid ? t('rm.roundDone') : t('rm.roundFailed'),
      tone: p.laid ? ('mint' as const) : ('coral' as const),
      total: p.done,
    }));
  const gameRows = [...view.players]
    .sort((a, b) => b.done - a.done || (view.winners.includes(b.seat) ? 1 : 0) - (view.winners.includes(a.seat) ? 1 : 0))
    .map((p) => ({ seat: p.seat, score: p.done }));
  const scoreText = (n: number) => (n === 1 ? t('rm.scoreOne') : t('rm.score', { n }));

  const hint = (() => {
    if (drawing) return view.canTakeDiscard || !view.discardTop ? t('rm.drawHint') : t('rm.drawHintLast');
    if (!playing) return null;
    if (laid && selCards.length >= 2) return t('rm.setHint');
    return laid ? t('rm.playHintLaid') : t('rm.playHint');
  })();

  return (
    <TableShell
      title={t('game.round', { n: view.round })}
      subtitle={t('rm.goal', { n: view.target })}
      reconnecting={state.conn === 'reconnecting'}
      solo={store.local}
      onLeave={onLeave}
      emotes={state.emotes}
      confetti={confetti}
      sheets={
        <>
          <LaySheet
            visible={laying && canLayMission}
            mission={mission}
            plan={plan}
            hand={view.hand}
            t={t}
            onCancel={() => setLaying(false)}
            onLay={() => {
              setLaying(false);
              if (!plan) return;
              const ids = plan.groups.flat();
              act(
                { type: 'mission', groups: plan.groups },
                view.hand.filter((c) => ids.includes(c.id)),
                'rm-melds',
              );
            }}
          />
          <Sheet visible={!!shownMission} onDismiss={() => setShownMission(null)}>
            {shownMission && (
              <View style={{ gap: space.lg }}>
                <Txt variant="title" align="center">
                  {shownMission.seat === state.you ? t('rm.mission') : t('rm.missionOf', { name: nameOf(shownMission.seat) })}
                </Txt>
                <MissionCard mission={shownMission.mission} t={t} width={Math.min(width, 520) - space.xl * 2} />
                <Button label={t('game.close')} variant="secondary" onPress={() => setShownMission(null)} />
              </View>
            )}
          </Sheet>
          <ChoiceSheet<'low' | 'high'>
            visible={!!endFor && playing}
            title={t('rm.whichEnd')}
            accent="gold"
            head={endFor ? <PlayingCard card={endFor.card} width={56} /> : null}
            choices={
              endFor
                ? [
                    { key: 'low', label: t('rm.endLow'), detail: rankAt(endFor.meld.start - 1) },
                    { key: 'high', label: t('rm.endHigh'), detail: rankAt(endFor.meld.start + endFor.meld.cards.length) },
                  ]
                : []
            }
            onPick={(end) => {
              const meld = endFor?.meld;
              setEndFor(null);
              if (meld) addTo(meld, end);
            }}
            onDismiss={() => setEndFor(null)}
          />
          <RoundSheet
            visible={view.phase === 'roundEnd' && !state.busy}
            title={t('rm.roundTitle', { n: view.round })}
            rows={roundRows}
            target={view.target}
            ready={view.ready}
            you={state.you}
            seats={seats}
            timer={state.you ? timerOf(state.you) : null}
            t={t}
            pending={state.pending}
            onNext={() => store.act({ type: 'next' })}
          />
          <GameOver
            visible={view.phase === 'gameEnd' && !state.busy}
            rows={gameRows}
            you={state.you}
            seats={seats}
            isHost={state.meta?.host === state.you}
            t={t}
            scoreText={scoreText}
            onRematch={() => store.rematch()}
            onHome={onLeave}
          />
        </>
      }
    >
      <Opponents
        players={opponents}
        seats={seats}
        view={view}
        fx={fx}
        timerOf={timerOf}
        t={t}
        onMission={(p) => p.mission && setShownMission({ mission: p.mission, seat: p.seat })}
      />

      <FeltArea>
        <Piles view={view} prevView={prevView} event={event} banner={banner} drawing={drawing} you={state.you} t={t} nameOf={nameOf} onDraw={draw} />
        <Melds
          view={view}
          prevView={prevView}
          event={event}
          seats={seats}
          you={state.you}
          targets={targets}
          t={t}
          nameOf={nameOf}
          onMeld={(m) => addTo(m)}
          onMission={(seat) => {
            const p = view.players.find((x) => x.seat === seat);
            if (p?.mission) setShownMission({ mission: p.mission, seat });
          }}
        />
      </FeltArea>

      {me && (
        <MyAreaFrame bottomInset={insets.bottom} compact={compact} shake={undefined}>
          <MyHead
            seat={me.seat}
            meta={seatMeta(me.seat)}
            active={view.phase === 'play' && view.turn === me.seat}
            timer={timerOf(me.seat)}
            dealer={view.dealer === me.seat}
            compact={compact}
            line={
              mission ? (
                <Pressable
                  onPress={() => setShownMission({ mission, seat: me.seat })}
                  accessibilityRole="button"
                  accessibilityLabel={t('rm.mission')}
                  style={{ flexShrink: 1 }}
                >
                  <MissionChips mission={mission} t={t} small />
                </Pressable>
              ) : null
            }
            right={<MissionCount done={me.done} target={view.target} big />}
          />
          <MissionStatus laid={laid} plan={plan} t={t} sort={sort} onSort={() => setSort((s) => (s === 'suit' ? 'rank' : 'suit'))} />
          <MyHand
            hand={hand}
            prevView={prevView}
            fromDiscard={event?.type === 'draw' && event.from === 'discard' && event.seat === me.seat}
            width={width}
            compact={compact}
            selected={playing ? new Set(selected) : null}
            fx={fx[me.seat]}
            tappable={playing}
            setCards={canLaySet ? new Set(selected) : null}
            exitTo={(c) => exits.current[c.id] ?? 'discard'}
            onPress={toggle}
            t={t}
          />
          <View style={styles.controls}>
            {drawing ? (
              <Animated.View key="draw" entering={FadeInDown.duration(240)} exiting={FadeOutDown.duration(140)} style={{ gap: space.sm }}>
                <Txt variant="caption" tone="dim" align="center">
                  {hint}
                </Txt>
                <View style={styles.actions}>
                  <Button
                    label={t('rm.takeDiscard')}
                    icon="cards"
                    variant="secondary"
                    disabled={!view.canTakeDiscard}
                    onPress={() => draw('discard')}
                    style={{ flex: 1 }}
                  />
                  <Button label={t('rm.draw')} icon="plus" onPress={() => draw('stock')} style={{ flex: 1 }} />
                </View>
              </Animated.View>
            ) : playing ? (
              <Animated.View key="play" entering={FadeInDown.duration(240)} exiting={FadeOutDown.duration(140)} style={{ gap: space.sm }}>
                <Txt variant="caption" tone="dim" align="center" numberOfLines={2}>
                  {hint}
                </Txt>
                <View style={styles.actions}>
                  <Button
                    label={t('rm.discard')}
                    icon="leave"
                    variant="secondary"
                    disabled={!single}
                    onPress={() => single && act({ type: 'discard', card: single.id }, [single], 'discard')}
                    style={{ flex: 1 }}
                  />
                  {canLayMission ? (
                    <Animated.View entering={ZoomIn.springify()} style={{ flex: 1.3 }}>
                      <Button label={t('rm.layMission')} icon="target" onPress={() => setLaying(true)} />
                    </Animated.View>
                  ) : laid && selCards.length >= 2 ? (
                    <Button
                      label={t('rm.laySet')}
                      icon="layers"
                      disabled={!canLaySet}
                      onPress={() => act({ type: 'set', cards: selected }, selCards, 'rm-melds')}
                      style={{ flex: 1.3 }}
                    />
                  ) : null}
                </View>
              </Animated.View>
            ) : (
              <EmoteControl onEmote={(e) => store.emote(e)} />
            )}
          </View>
        </MyAreaFrame>
      )}
    </TableShell>
  );
}

// ───────────────────────────── small pieces ─────────────────────────────

/** Missions done out of the target, with a little target icon. */
function MissionCount({ done, target, big }: { done: number; target: number; big?: boolean }) {
  const p = usePalette();
  return (
    <View style={[styles.count, { gap: big ? 4 : 2 }]}>
      <Icon name="target" size={big ? 18 : 11} color={p.fills.gold.ink} strokeWidth={2.4} />
      <Txt variant={big ? 'display' : 'label'} size={big ? 26 : 11} tone="gold">
        {done}
      </Txt>
      <Txt variant="caption" tone="faint" size={big ? 13 : 10}>
        /{target}
      </Txt>
    </View>
  );
}

/** Under your head: how far your mission is, and the sort toggle. */
function MissionStatus({ laid, plan, t, sort, onSort }: { laid: boolean; plan: rm.MissionPlan | null; t: T; sort: SortMode; onSort: () => void }) {
  const p = usePalette();
  let text: string | null = null;
  let tone: 'mint' | 'gold' | 'dim' = 'dim';
  if (laid) {
    text = t('rm.laid');
    tone = 'mint';
  } else if (plan) {
    if (plan.missing === 0) {
      text = t('rm.ready');
      tone = 'gold';
    } else text = plan.missing === 1 ? t('rm.missingOne') : t('rm.missing', { n: plan.missing });
  }
  return (
    <View style={styles.status}>
      {text ? (
        <Animated.View key={text} entering={FadeIn.duration(200)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 }}>
          {tone !== 'dim' && <Icon name={laid ? 'check' : 'target'} size={14} color={p.fills[tone].ink} strokeWidth={2.6} />}
          <Txt variant="caption" tone={tone === 'dim' ? 'dim' : tone} numberOfLines={1}>
            {text}
          </Txt>
        </Animated.View>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <Pressable onPress={onSort} accessibilityRole="button" hitSlop={8} style={[styles.sort, { borderColor: p.rule }]}>
        <Icon name="cards" size={12} color={p.textDim} />
        <Txt variant="caption" tone="dim" size={11}>
          {sort === 'suit' ? t('rm.sortRank') : t('rm.sortSuit')}
        </Txt>
      </Pressable>
    </View>
  );
}

function MyHand({
  hand,
  prevView,
  fromDiscard,
  width,
  compact,
  selected,
  fx,
  tappable,
  setCards,
  exitTo,
  onPress,
  t,
}: {
  hand: Card[];
  prevView: View_ | null;
  /** The new card was taken from the discard pile: it flies from there. */
  fromDiscard: boolean;
  width: number;
  compact: boolean;
  selected: ReadonlySet<string> | null;
  fx: SeatFx | undefined;
  tappable: boolean;
  setCards: ReadonlySet<string> | null;
  /** The place a card leaving the hand flies to. */
  exitTo: (c: Card) => string;
  onPress: (c: Card) => void;
  t: T;
}) {
  const p = usePalette();
  const place = usePlace();
  const previous = useMemo(() => (prevView ? new Set(prevView.hand.map((c) => c.id)) : null), [prevView]);
  const cardWidth = Math.min(compact ? 50 : 58, (width - space.xl * 2) / 5);
  return (
    <View style={[styles.myCards, { minHeight: cardWidth * 1.4 + 18 }]}>
      <Hand
        cards={hand}
        width={cardWidth}
        maxWidth={width - space.xl * 2}
        previous={previous}
        picked={selected}
        emblem={(c) => rmEmblem(c, t)}
        glow={(c) => (setCards?.has(c.id) ? 'gold' : selected?.has(c.id) ? 'gold' : null)}
        exitTo={(c) => place(exitTo(c))}
        source={fromDiscard ? place('discard') : null}
        onPress={tappable ? onPress : undefined}
      />
      {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={28} />}
    </View>
  );
}

// ───────────────────────────── opponents ─────────────────────────────

function Opponents({
  players,
  seats,
  view,
  fx,
  timerOf,
  t,
  onMission,
}: {
  players: rm.RmPlayerView[];
  seats: SeatMeta[];
  view: View_;
  fx: Record<SeatId, SeatFx>;
  timerOf: (seat: SeatId) => Timer | null;
  t: T;
  onMission: (p: rm.RmPlayerView) => void;
}) {
  return (
    <View style={styles.opponents}>
      {players.map((p) => (
        <Opponent
          key={p.seat}
          player={p}
          meta={seats.find((m) => m.id === p.seat)}
          active={view.phase === 'play' && view.turn === p.seat}
          dealer={view.dealer === p.seat}
          target={view.target}
          fx={fx[p.seat]}
          timer={timerOf(p.seat)}
          t={t}
          onMission={() => onMission(p)}
        />
      ))}
    </View>
  );
}

function Opponent({
  player,
  meta,
  active,
  dealer,
  target,
  fx,
  timer,
  t,
  onMission,
}: {
  player: rm.RmPlayerView;
  meta: SeatMeta | undefined;
  active: boolean;
  dealer: boolean;
  target: number;
  fx: SeatFx | undefined;
  timer: Timer | null;
  t: T;
  onMission: () => void;
}) {
  const p = usePalette();
  const pos = usePositions();
  const ref = useRef<ViewRef>(null);
  const shake = useShake(fx && fx.tone === 'coral' ? fx.id : null);
  const tp = p.table;
  return (
    <Animated.View
      style={[
        styles.opponent,
        { backgroundColor: tp.seat, borderColor: tp.seatBorder },
        tp.seatLip && { borderBottomWidth: 4, borderBottomColor: tp.seatLip },
        active && { backgroundColor: tp.seatActive, borderColor: tp.seatActiveBorder },
        active && tp.seatLip && { borderBottomColor: tp.seatActiveBorder },
        shake,
      ]}
    >
      <Pressable
        disabled={!player.laid}
        onPress={onMission}
        accessibilityLabel={`${meta?.name ?? '?'}, ${player.cards === 1 ? t('rm.oneCard') : t('rm.cards', { n: player.cards })}`}
        style={{ alignItems: 'center', gap: 3 }}
      >
        <View ref={ref} onLayout={() => measureCenter(ref.current, (pt) => (pos.seats[player.seat] = pt))}>
          <Avatar
            avatar={meta?.avatar ?? FALLBACK_AVATAR}
            size={36}
            active={active}
            countdown={timer}
            bot={meta?.bot}
            offline={meta ? !meta.connected : false}
          />
          {player.laid && (
            <Animated.View entering={ZoomIn.springify()} style={[styles.laidBadge, { backgroundColor: p.fills.mint.fill }]}>
              <Icon name="check" size={10} color={p.fills.mint.on} strokeWidth={3} />
            </Animated.View>
          )}
          {dealer && <View style={[styles.dealer, { backgroundColor: p.fills.gold.fill }]} />}
        </View>
        <Txt variant="caption" size={11} numberOfLines={1} style={{ maxWidth: 74 }}>
          {meta?.name ?? '?'}
        </Txt>
        <View style={styles.oppStats}>
          <View style={styles.inline}>
            <Icon name="cards" size={11} color={p.textDim} />
            <Txt variant="caption" size={11} tone="dim">
              {player.cards}
            </Txt>
          </View>
          <MissionCount done={player.done} target={target} />
        </View>
      </Pressable>
      {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={12} />}
    </Animated.View>
  );
}

// ───────────────────────────── the middle ─────────────────────────────

/** The baize under the piles and the melds. */
function FeltArea({ children }: { children: React.ReactNode }) {
  const [size, onLayout] = useTableSize();
  return (
    <View style={styles.felt} onLayout={onLayout}>
      {size && <Felt rect={{ x: 0, y: 0, w: size.w, h: size.h }} />}
      <View style={styles.feltInner}>{children}</View>
    </View>
  );
}

function Piles({
  view,
  prevView,
  event,
  banner,
  drawing,
  you,
  t,
  nameOf,
  onDraw,
}: {
  view: View_;
  prevView: View_ | null;
  event: rm.RmEvent | null;
  banner: Banner | null;
  drawing: boolean;
  you: SeatId | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  onDraw: (from: 'stock' | 'discard') => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const size = 46;
  const top = view.discardTop;
  const prevTop = prevView?.discardTop ?? null;
  // Only a discard brings a new card on top; taking the top card (or a reshuffle) just uncovers the next one.
  const changed = !!top && prevTop?.id !== top.id && event?.type === 'discard';
  const discarder = event?.type === 'discard' ? event.seat : null;
  // Someone else takes the top card: a copy flies from the pile to their seat (yours flies into your hand).
  const takerPoint = event?.type === 'draw' && event.from === 'discard' && event.seat !== you ? place(event.seat) : null;
  const taken = takerPoint && event?.type === 'draw' && event.card ? { card: event.card, to: takerPoint } : null;
  const status = (() => {
    if (view.phase !== 'play' || !view.turn) return null;
    if (view.turn === you) return { text: t('game.yourTurn'), tone: 'gold' as const };
    return { text: t('game.turnOf', { name: nameOf(view.turn) }), tone: 'dim' as const };
  })();
  const ring = (on: boolean) => (on ? { borderColor: p.fills.gold.lip, backgroundColor: p.fills.gold.tint } : { borderColor: 'transparent' });
  return (
    <View style={styles.piles}>
      <Pressable
        onPress={() => onDraw('stock')}
        disabled={!drawing}
        accessibilityRole="button"
        accessibilityLabel={t('rm.draw')}
        style={[styles.pileRing, ring(drawing)]}
      >
        <DeckPile count={view.deckCount} size={size} layoutKey={view.round} label={t('rm.deck')} />
      </Pressable>
      <Pressable
        onPress={() => onDraw('discard')}
        disabled={!drawing || !view.canTakeDiscard}
        accessibilityRole="button"
        accessibilityLabel={t('rm.takeDiscard')}
        style={[styles.pileRing, ring(drawing && view.canTakeDiscard)]}
      >
        <DiscardPile
          card={top}
          size={size}
          layoutKey={view.round}
          under={changed && prevTop ? { card: prevTop } : null}
          arrive={changed ? (discarder && discarder !== you ? { from: place(discarder) } : { from: null, delay: discarder === you ? 260 : 0 }) : null}
        />
        {taken && (
          <Animated.View key={taken.card.id} pointerEvents="none" entering={flyTo(taken.to.x, taken.to.y)} style={styles.taken}>
            <PlayingCard card={taken.card} width={size} />
          </Animated.View>
        )}
      </Pressable>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <TableMessage banner={banner} status={status} />
      </View>
    </View>
  );
}

/** Melds on the table, grouped by who laid them. When a picked card can go on one, it lights up. */
function Melds({
  view,
  prevView,
  event,
  seats,
  you,
  targets,
  t,
  nameOf,
  onMeld,
  onMission,
}: {
  view: View_;
  prevView: View_ | null;
  event: rm.RmEvent | null;
  seats: SeatMeta[];
  you: SeatId | null;
  targets: Set<string>;
  t: T;
  nameOf: (s: SeatId | null) => string;
  onMeld: (m: rm.Meld) => void;
  onMission: (seat: SeatId) => void;
}) {
  const p = usePalette();
  const { ref: spotRef, onLayout: measureSpot } = useSpot('rm-melds', [view.round]);
  const owners = view.players.filter((pl) => view.melds.some((m) => m.owner === pl.seat));
  const before = useMemo(() => new Map((prevView?.melds ?? []).map((m) => [m.id, new Set(m.cards.map((c) => c.id))])), [prevView]);
  // Cards that just landed come from whoever played them (yours fly out of your hand instead).
  const actor = event && (event.type === 'laid' || event.type === 'set' || event.type === 'add') ? event.seat : null;
  return (
    <View ref={spotRef} onLayout={measureSpot} style={styles.melds}>
      {owners.length === 0 ? (
        <View style={styles.meldsEmpty}>
          <View style={[styles.emptyTicket, { backgroundColor: p.table.seat, borderColor: p.table.seatBorder }]}>
            <Icon name="layers" size={20} color={p.textFaint} />
            <Txt variant="caption" tone="faint" align="center">
              {t('rm.meldsEmpty')}
            </Txt>
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: space.sm, paddingBottom: space.xs }} showsVerticalScrollIndicator={false}>
          {owners.map((pl) => {
            const meta = seats.find((s) => s.id === pl.seat);
            return (
              <Animated.View
                key={pl.seat}
                entering={FadeInDown.duration(300)}
                layout={LinearTransition}
                style={[
                  styles.ownerPanel,
                  { backgroundColor: p.table.seat, borderColor: p.table.seatBorder },
                  p.table.seatLip && { borderBottomWidth: 3, borderBottomColor: p.table.seatLip },
                ]}
              >
                <Pressable onPress={() => onMission(pl.seat)} style={styles.ownerRow} accessibilityRole="button">
                  <Avatar avatar={meta?.avatar ?? FALLBACK_AVATAR} size={20} />
                  <Txt variant="caption" tone="dim" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {nameOf(pl.seat)}
                  </Txt>
                  {pl.mission && <MissionChips mission={pl.mission} t={t} small />}
                </Pressable>
                <View style={styles.meldRow}>
                  {view.melds
                    .filter((m) => m.owner === pl.seat)
                    .map((m) => (
                      <MeldView
                        key={m.id}
                        meld={m}
                        before={before.get(m.id) ?? null}
                        from={actor && actor !== you ? actor : null}
                        mineJustPlayed={actor === you}
                        target={targets.has(m.id)}
                        dim={targets.size > 0 && !targets.has(m.id)}
                        onPress={() => onMeld(m)}
                      />
                    ))}
                </View>
              </Animated.View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const MELD_CARD = 44;
const MELD_STEP = 16;

/** Under a wild card: the rank it stands for, in a small gold pill. */
function StandsFor({ label }: { label: string }) {
  const p = usePalette();
  if (!label) return null;
  return (
    <View style={[styles.stands, { backgroundColor: p.fills.gold.fill }]}>
      <Txt variant="caption" size={9} style={{ color: p.fills.gold.on, lineHeight: 11 }}>
        {label}
      </Txt>
    </View>
  );
}

function MeldView({
  meld,
  before,
  from,
  mineJustPlayed,
  target,
  dim,
  onPress,
}: {
  meld: rm.Meld;
  before: Set<string> | null;
  from: SeatId | null;
  mineJustPlayed: boolean;
  target: boolean;
  dim: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const { ref: spotRef, onLayout: measureSpot } = useSpot(`meld-${meld.id}`, [meld.cards.length]);
  const origin = from ? place(from) : null;
  const w = MELD_CARD + (meld.cards.length - 1) * MELD_STEP;
  return (
    <Pressable
      ref={spotRef}
      onLayout={measureSpot}
      disabled={!target}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={meld.cards.map((c) => (c.kind === 'standard' ? c.rank : 'joker')).join(' ')}
      accessibilityState={{ disabled: !target }}
      style={[
        styles.meld,
        { borderColor: target ? p.fills.gold.lip : 'transparent', backgroundColor: target ? p.fills.gold.tint : 'transparent', opacity: dim ? 0.5 : 1 },
      ]}
    >
      <View style={{ width: w, height: MELD_CARD * 1.4 + 12, flexDirection: 'row' }}>
        {meld.cards.map((c, i) => {
          const fresh = before !== null && !before.has(c.id);
          const isNew = before === null && (from !== null || mineJustPlayed);
          const entering = fresh || isNew ? (origin ? flyIn(origin.x, origin.y, -8) : FadeIn.delay(mineJustPlayed ? 260 : 0).duration(200)) : undefined;
          const wild = rm.isWild(c);
          const stands = meld.kind === 'run' ? rankAt(meld.start + i) : (meld.rank ?? '');
          return (
            <Animated.View
              key={c.id}
              entering={entering}
              layout={LinearTransition.springify().damping(20)}
              style={{ position: 'absolute', left: i * MELD_STEP, zIndex: i }}
            >
              <PlayingCard card={c} width={MELD_CARD} />
              {wild && stands ? <StandsFor label={stands} /> : null}
            </Animated.View>
          );
        })}
      </View>
    </Pressable>
  );
}

// ───────────────────────────── laying the mission ─────────────────────────────

/** Before laying: the groups found in your hand, so you see exactly what goes down. */
function LaySheet({
  visible,
  mission,
  plan,
  hand,
  t,
  onCancel,
  onLay,
}: {
  visible: boolean;
  mission: rm.Mission | null;
  plan: rm.MissionPlan | null;
  hand: Card[];
  t: T;
  onCancel: () => void;
  onLay: () => void;
}) {
  const p = usePalette();
  if (!mission || !plan) return <Sheet visible={false}>{null}</Sheet>;
  return (
    <Sheet visible={visible} onDismiss={onCancel}>
      <Txt variant="title" align="center">
        {t('rm.layTitle')}
      </Txt>
      <Txt tone="dim" align="center" style={{ marginTop: space.xs, marginBottom: space.lg }}>
        {t('rm.layHint')}
      </Txt>
      <View style={{ gap: space.md }}>
        {plan.groups.map((ids, k) => {
          const req = mission.reqs[k];
          const cards = ids.map((id) => hand.find((c) => c.id === id)).filter((c): c is Card => !!c);
          const shape = req ? rm.groupFor(cards, req) : null;
          const shown = shape?.cards ?? cards;
          return (
            <Animated.View
              key={k}
              entering={FadeInDown.delay(k * 90).duration(260)}
              style={[styles.layRow, { borderColor: p.rule, backgroundColor: p.raised }]}
            >
              {req && <MissionChips mission={{ id: '', reqs: [req] }} t={t} small />}
              <View style={{ flexDirection: 'row', marginTop: 4, marginBottom: 8 }}>
                {shown.map((c, i) => (
                  <View key={c.id} style={{ marginLeft: i ? -18 : 0, zIndex: i }}>
                    <PlayingCard card={c} width={42} />
                    {rm.isWild(c) && shape ? <StandsFor label={shape.kind === 'run' ? rankAt(shape.start + i) : (shape.rank ?? '')} /> : null}
                  </View>
                ))}
              </View>
            </Animated.View>
          );
        })}
      </View>
      <View style={[styles.actions, { marginTop: space.xl }]}>
        <Button label={t('rm.notNow')} variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
        <Button label={t('rm.lay')} icon="target" onPress={onLay} style={{ flex: 1.3 }} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  opponents: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingTop: space.xs,
  },
  opponent: {
    flex: 1,
    maxWidth: 96,
    alignItems: 'center',
    paddingVertical: space.xs + 2,
    paddingHorizontal: 4,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  oppStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  count: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  laidBadge: {
    position: 'absolute',
    right: -4,
    bottom: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dealer: {
    position: 'absolute',
    left: -2,
    top: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  felt: {
    flex: 1,
    marginHorizontal: space.md,
    marginTop: space.sm,
    marginBottom: space.md,
  },
  feltInner: {
    flex: 1,
    padding: space.md,
    gap: space.sm,
  },
  piles: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  pileRing: {
    borderWidth: 1.5,
    borderRadius: radius.md,
    padding: 3,
  },
  taken: {
    position: 'absolute',
    left: 7,
    top: 6,
  },
  melds: {
    flex: 1,
  },
  meldsEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  emptyTicket: {
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  ownerPanel: {
    gap: 6,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  meldRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  meld: {
    borderWidth: 1.5,
    borderRadius: radius.sm + 2,
    paddingHorizontal: 4,
    paddingTop: 4,
  },
  stands: {
    position: 'absolute',
    left: 2,
    bottom: -10,
    minWidth: 14,
    paddingHorizontal: 3,
    borderRadius: 7,
    alignItems: 'center',
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 22,
  },
  sort: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1.5,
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
  layRow: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    gap: 4,
  },
});
