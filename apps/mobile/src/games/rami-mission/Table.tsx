import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOutDown, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Card, SeatId, SeatMeta } from '@atout/engine';
import { rankValue } from '@atout/engine';
import { rm } from '@atout/games';
import { CARD_RATIO, PlayingCard } from '@/components/cards/PlayingCard';
import { Stamp } from '@/components/Effects';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useT, type T } from '@/i18n';
import type { TableProps } from '@/games/types';
import { FlyIn, LAND_MS, useLaunch, usePlace, useSpot } from '@/games/shared/fly';
import { CARD_GAP, tableLayout, type Rect, type SeatSpec } from '@/games/shared/layout';
import type { Point } from '@/games/shared/positions';
import { ChoiceSheet, GameOver, RoundSheet } from '@/games/shared/sheets';
import { SortableHand } from '@/games/shared/sortable-hand';
import {
  ACCENT,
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
  TargetRing,
  seatBody,
  stampTone,
  useBanner,
  useTableSize,
  type Banner,
  type IconTone,
} from '@/games/shared/table';
import type { Timer } from '@/room/store';
import { usePalette } from '@/theme/surface';
import { radius, space } from '@/theme/tokens';
import { rmEmblem } from './emblems';
import { MeldCard, MissionCard, MissionTicket } from './Mission';

type View_ = rm.RmView;
type SeatFx = { text: string; tone: IconTone; id: number };
/** How your hand is shown: by suit (the game's order), by rank, or the order you dragged the cards into. */
type SortMode = 'suit' | 'rank' | 'custom';

/** An opponent's seat: the mission card and the groups laid, on two rows of small cards. */
const SEATS: SeatSpec = { rows: 2, perRow: 5, maxCard: 26 };
/** Space between two groups of cards. */
const MELD_GAP = 5;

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

/** `cards` in the order of `ids`; cards it doesn't know yet (just drawn) go at the right end. */
function inOrder(cards: Card[], ids: string[]): Card[] {
  const at = new Map(ids.map((id, i) => [id, i]));
  const known = cards.filter((c) => at.has(c.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  return [...known, ...cards.filter((c) => !at.has(c.id))];
}

/** Where a run's place stands: 1 and 14 are Aces. */
const RANK_AT: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rankAt = (v: number) => RANK_AT[v] ?? String(v);

/**
 * The groups the picked cards make for `mission`, using every one of them, or
 * null. The game's own search places the cards each requirement asks for; any
 * card left over joins a group it extends (a fourth of a kind, the next card
 * of a run).
 */
function missionFrom(cards: Card[], mission: rm.Mission): string[][] | null {
  const need = mission.reqs.reduce((n, r) => n + (r.kind === 'set' ? r.size : r.length), 0);
  if (cards.length < need) return null;
  const plan = rm.planMission(cards, mission);
  if (plan.missing !== 0) return null;
  const groups = plan.groups.map((g) => [...g]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const used = new Set(groups.flat());
  for (const c of cards) {
    if (used.has(c.id)) continue;
    const k = mission.reqs.findIndex((req, j) => rm.meetsReq([...groups[j].map((id) => byId.get(id)!), c], req));
    if (k < 0) return null;
    groups[k].push(c.id);
  }
  return groups;
}

const cardLabel = (c: Card) => (c.kind === 'standard' ? `${c.rank} ${c.suit}` : 'joker');

/**
 * How big the small cards can be so the groups fit in a `w` × `h` box, laid
 * in rows like text (each group overlapping its own cards), with `lead` cards'
 * worth of room taken first (the mission card). Overlap grows before cards shrink.
 */
function fitMelds(melds: rm.Meld[], w: number, h: number, max: number, lead: number) {
  const sizes = melds.map((m) => m.cards.length);
  const fits = (card: number, overlap: number) => {
    const rows = Math.max(1, Math.floor((h + CARD_GAP) / (card * CARD_RATIO + CARD_GAP)));
    let x = lead ? lead * card + MELD_GAP : 0;
    let row = 0;
    for (const n of sizes) {
      const mw = card + (n - 1) * card * overlap;
      if (x > 0 && x + mw > w) {
        row++;
        x = 0;
      }
      if (row >= rows || mw > w) return false;
      x += mw + MELD_GAP;
    }
    return true;
  };
  // Each card shows its corner (rank and suit): keep that much of it, and shrink the cards first.
  for (let card = max; card >= 14; card = Math.floor(card * 0.92)) {
    for (const overlap of [0.5, 0.44]) if (fits(card, overlap)) return { card, step: card * overlap };
  }
  for (const overlap of [0.36, 0.28]) if (fits(14, overlap)) return { card: 14, step: 14 * overlap };
  return { card: 12, step: 12 * 0.28 };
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
  const [custom, setCustom] = useState<string[]>([]);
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
      // A sheet opened for one move closes with it.
      setEndFor(null);
    }, 0);
    return () => clearTimeout(id);
  }, [handKey, myTurnNow, step]);

  const hand = useMemo(
    () => (view ? (sort === 'rank' ? sortByRank(view.hand) : sort === 'custom' ? inOrder(view.hand, custom) : view.hand) : []),
    [view, sort, custom],
  );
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
  /** The groups the one picked card can go on (only after your mission). */
  const targets = new Set(playing && laid && single ? view.melds.filter((m) => rm.addEnds(m, single).length > 0).map((m) => m.id) : []);
  const canLaySet = playing && laid && selCards.length >= rm.MIN_SET && rm.canSet(selCards);
  // Before your mission: pick all its cards, then tap your place.
  const missionGroups = playing && !laid && mission && !mission.prime && plan?.missing === 0 && selCards.length >= 2 ? missionFrom(selCards, mission) : null;
  const ready = playing && !laid && plan?.missing === 0;

  const act = (action: rm.RmAction, cards: Card[], to: string) => {
    exits.current = Object.fromEntries(cards.map((c) => [c.id, to]));
    setSelected([]);
    store.act(action);
  };

  // Several cards may be picked: one to discard or add, all of your mission's to lay it, or a new set after.
  const toggle = (card: Card) => setSelected((sel) => (sel.includes(card.id) ? sel.filter((id) => id !== card.id) : [...sel, card.id]));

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
  const discardPicked = () => {
    if (playing && single) act({ type: 'discard', card: single.id }, [single], 'discard');
  };
  const showMission = (seat: SeatId) => {
    const m = seat === state.you ? mission : view.players.find((x) => x.seat === seat)?.mission;
    if (m) setShownMission({ mission: m, seat });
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
    if (missionGroups) return t('rm.missionReady');
    if (canLaySet) return t('rm.setReady');
    if (selCards.length >= 2) return laid ? t('rm.setHint') : ready ? t('rm.missionPick') : t('rm.oneToDiscard');
    if (single) return laid ? t('rm.pickedHintLaid') : ready ? t('rm.pickedHintReady') : t('rm.pickedHint');
    if (laid) return t('rm.playHintLaid');
    return ready ? t('rm.readyHint') : t('rm.playHint');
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
      <TableTop
        opponents={opponents}
        seats={seats}
        view={view}
        prevView={prevView}
        event={event}
        fx={fx}
        timerOf={timerOf}
        banner={banner}
        t={t}
        nameOf={nameOf}
        you={state.you}
        drawing={drawing}
        targets={targets}
        canDiscard={playing && !!single}
        onDraw={draw}
        onDiscard={discardPicked}
        onMeld={(m) => addTo(m)}
        onMission={showMission}
      />

      {me && (
        <MyAreaFrame bottomInset={insets.bottom} compact={compact}>
          <MyHead
            seat={me.seat}
            meta={seatMeta(me.seat)}
            active={view.phase === 'play' && view.turn === me.seat}
            timer={timerOf(me.seat)}
            dealer={view.dealer === me.seat}
            compact={compact}
            line={<MissionCount done={me.done} target={view.target} t={t} />}
            right={
              <SortPills
                value={sort}
                t={t}
                onChange={(mode) => {
                  if (mode === 'custom' && custom.length === 0) setCustom(hand.map((c) => c.id));
                  if (mode === 'custom') setBanner({ text: t('rm.sortCustomHint'), tone: 'frost', icon: 'cards', id: Date.now() });
                  setSort(mode);
                }}
              />
            }
          />
          <View style={{ gap: compact ? space.sm : space.md }}>
            <MyTray
              view={view}
              prevView={prevView}
              event={event}
              you={me.seat}
              mission={mission}
              laid={laid}
              plan={plan}
              width={width - space.xl * 2}
              height={compact ? 76 : 92}
              targets={targets}
              setTarget={canLaySet || !!missionGroups}
              t={t}
              onMeld={(m) => addTo(m)}
              onLaySet={() =>
                missionGroups
                  ? act({ type: 'mission', groups: missionGroups }, selCards, 'rm-tray')
                  : act({ type: 'set', cards: selected }, selCards, 'rm-tray')
              }
              onPickForMe={ready && plan ? () => setSelected(plan.groups.flat()) : undefined}
              onMission={() => showMission(me.seat)}
            />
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
              onReorder={(ids) => {
                setCustom(ids);
                setSort('custom');
              }}
              t={t}
            />
          </View>
          <View style={styles.controls}>
            {drawing || playing ? (
              <Animated.View key={drawing ? 'draw' : 'play'} entering={FadeInDown.duration(240)} exiting={FadeOutDown.duration(140)} style={{ gap: space.sm }}>
                <Txt variant="caption" tone="dim" align="center" numberOfLines={2}>
                  {hint}
                </Txt>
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
function MissionCount({ done, target, t }: { done: number; target: number; t: T }) {
  const p = usePalette();
  return (
    <View style={styles.count} accessibilityLabel={t('rm.missionsDone', { n: done, t: target })}>
      <Icon name="target" size={13} color={p.fills.gold.ink} strokeWidth={2.4} />
      <Txt variant="label" size={13} tone="gold">
        {done}
      </Txt>
      <Txt variant="caption" tone="faint" size={12}>
        /{target}
      </Txt>
    </View>
  );
}

/** How your hand is sorted: the mode in use is filled, so it always says what you see. */
function SortPills({ value, t, onChange }: { value: SortMode; t: T; onChange: (m: SortMode) => void }) {
  const p = usePalette();
  const modes: { mode: SortMode; label: string }[] = [
    { mode: 'suit', label: t('rm.sort.suit') },
    { mode: 'rank', label: t('rm.sort.rank') },
    { mode: 'custom', label: t('rm.sort.custom') },
  ];
  return (
    <View style={{ alignItems: 'flex-end', gap: 3 }}>
      <Txt variant="caption" size={10} tone="faint">
        {t('rm.sort.title')}
      </Txt>
      <View style={[styles.pills, { backgroundColor: p.well, borderColor: p.rule }]} accessibilityRole="radiogroup" accessibilityLabel={t('rm.sort.title')}>
        {modes.map(({ mode, label }) => {
          const on = mode === value;
          return (
            <Pressable
              key={mode}
              onPress={() => {
                if (!on) haptic.tap();
                onChange(mode);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              hitSlop={4}
              style={[styles.pill, on && { backgroundColor: p.select }]}
            >
              <Txt variant="label" size={11} tone={on ? undefined : 'dim'} style={on ? { color: p.onSelect } : null} numberOfLines={1}>
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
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
  onReorder,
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
  onReorder: (ids: string[]) => void;
  t: T;
}) {
  const p = usePalette();
  const place = usePlace();
  const previous = useMemo(() => (prevView ? new Set(prevView.hand.map((c) => c.id)) : null), [prevView]);
  const cardWidth = Math.min(compact ? 50 : 58, (width - space.xl * 2) / 5);
  return (
    <View style={[styles.myCards, { minHeight: cardWidth * CARD_RATIO + 16 }]}>
      <SortableHand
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
        onReorder={onReorder}
        labelOf={cardLabel}
      />
      {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={28} />}
    </View>
  );
}

// ───────────────────────────── the table ─────────────────────────────

function TableTop({
  opponents,
  seats,
  view,
  prevView,
  event,
  fx,
  timerOf,
  banner,
  t,
  nameOf,
  you,
  drawing,
  targets,
  canDiscard,
  onDraw,
  onDiscard,
  onMeld,
  onMission,
}: {
  opponents: rm.RmPlayerView[];
  seats: SeatMeta[];
  view: View_;
  prevView: View_ | null;
  event: rm.RmEvent | null;
  fx: Record<SeatId, SeatFx>;
  timerOf: (seat: SeatId) => Timer | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  you: SeatId | null;
  drawing: boolean;
  /** The groups the picked card can go on. */
  targets: ReadonlySet<string>;
  /** A single card is picked on your turn: the discard pile takes it. */
  canDiscard: boolean;
  onDraw: (from: 'stock' | 'discard') => void;
  onDiscard: () => void;
  onMeld: (m: rm.Meld) => void;
  onMission: (seat: SeatId) => void;
}) {
  const [size, onLayout] = useTableSize();
  const count = opponents.length;
  const layout = useMemo(() => (size ? tableLayout(size.w, size.h, count, SEATS) : null), [size, count]);
  const before = useMemo(() => new Map((prevView?.melds ?? []).map((m) => [m.id, new Set(m.cards.map((c) => c.id))])), [prevView]);
  // Cards that just landed come from whoever played them (yours fly out of your hand instead).
  const actor = event && (event.type === 'laid' || event.type === 'set' || event.type === 'add') ? event.seat : null;
  return (
    <View style={styles.table} onLayout={onLayout}>
      {layout && (
        <>
          <Felt rect={layout.felt} />
          {opponents.map((p, i) => (
            <RmSeat
              key={p.seat}
              rect={layout.seats[i]}
              card={layout.card}
              player={p}
              melds={view.melds.filter((m) => m.owner === p.seat)}
              before={before}
              actor={actor}
              you={you}
              meta={seats.find((m) => m.id === p.seat)}
              active={view.phase === 'play' && view.turn === p.seat}
              dealer={view.dealer === p.seat}
              target={view.target}
              fx={fx[p.seat]}
              timer={timerOf(p.seat)}
              targets={targets}
              t={t}
              onMeld={onMeld}
              onMission={() => onMission(p.seat)}
            />
          ))}
          <Middle
            rect={layout.middle}
            view={view}
            prevView={prevView}
            event={event}
            banner={banner}
            drawing={drawing}
            canDiscard={canDiscard}
            you={you}
            t={t}
            nameOf={nameOf}
            onDraw={onDraw}
            onDiscard={onDiscard}
          />
        </>
      )}
    </View>
  );
}

function RmSeat({
  rect,
  card,
  player,
  melds,
  before,
  actor,
  you,
  meta,
  active,
  dealer,
  target,
  fx,
  timer,
  targets,
  t,
  onMeld,
  onMission,
}: {
  rect: Rect;
  card: number;
  player: rm.RmPlayerView;
  melds: rm.Meld[];
  before: Map<string, Set<string>>;
  actor: SeatId | null;
  you: SeatId | null;
  meta: SeatMeta | undefined;
  active: boolean;
  dealer: boolean;
  target: number;
  fx: SeatFx | undefined;
  timer: Timer | null;
  targets: ReadonlySet<string>;
  t: T;
  onMeld: (m: rm.Meld) => void;
  onMission: () => void;
}) {
  const p = usePalette();
  const body = seatBody(rect);
  const boxH = SEATS.rows * card * CARD_RATIO + (SEATS.rows - 1) * CARD_GAP;
  const fit = fitMelds(melds, body.width, boxH, card, 1);
  return (
    <SeatFrame rect={rect} active={active} label={`${meta?.name ?? '?'}, ${player.cards === 1 ? t('rm.oneCard') : t('rm.cards', { n: player.cards })}`}>
      <SeatHead
        seat={player.seat}
        rect={rect}
        meta={meta}
        active={active}
        timer={timer}
        dealer={dealer}
        badge={player.laid ? { icon: 'check', tone: 'mint' } : null}
      >
        <View style={styles.inline}>
          <Icon name="cards" size={11} color={p.textDim} />
          <Txt variant="caption" size={11} tone="dim">
            {player.cards}
          </Txt>
        </View>
        <View style={styles.inline}>
          <Icon name="target" size={11} color={p.fills.gold.ink} strokeWidth={2.4} />
          <Txt variant="caption" size={11} tone="gold">
            {player.done}
          </Txt>
          <Txt variant="caption" size={10} tone="faint">
            /{target}
          </Txt>
        </View>
      </SeatHead>
      <View style={[styles.meldFlow, { marginTop: 2, width: body.width }]}>
        <Pressable
          onPress={onMission}
          disabled={!player.mission}
          accessibilityRole="button"
          accessibilityLabel={t('rm.missionOf', { name: meta?.name ?? '?' })}
        >
          <MissionTicket mission={player.mission} width={fit.card} t={t} done={player.laid} />
        </Pressable>
        {melds.map((m) => (
          <MeldView
            key={m.id}
            meld={m}
            card={fit.card}
            step={fit.step}
            before={before.get(m.id) ?? null}
            from={actor && actor !== you ? actor : null}
            mineJustPlayed={actor === you}
            target={targets.has(m.id)}
            dim={targets.size > 0 && !targets.has(m.id)}
            onPress={() => onMeld(m)}
          />
        ))}
      </View>
      {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={13} />}
    </SeatFrame>
  );
}

function Middle({
  rect,
  view,
  prevView,
  event,
  banner,
  drawing,
  canDiscard,
  you,
  t,
  nameOf,
  onDraw,
  onDiscard,
}: {
  rect: Rect;
  view: View_;
  prevView: View_ | null;
  event: rm.RmEvent | null;
  banner: Banner | null;
  drawing: boolean;
  canDiscard: boolean;
  you: SeatId | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  onDraw: (from: 'stock' | 'discard') => void;
  onDiscard: () => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const pile = Math.min(56, (rect.w - 28) / 2);
  const layoutKey = `${rect.x},${rect.y},${rect.w},${rect.h},${view.round}`;
  const top = view.discardTop;
  const prevTop = prevView?.discardTop ?? null;
  // Only a discard brings a new card on top; taking the top card (or a reshuffle) just uncovers the next one.
  const changed = !!top && prevTop?.id !== top.id && event?.type === 'discard';
  const discarder = event?.type === 'discard' ? event.seat : null;
  // Someone else takes the top card: a copy flies from the pile to their seat (yours flies into your hand).
  const takerPoint = event?.type === 'draw' && event.from === 'discard' && event.seat !== you ? place(event.seat) : null;
  const taken = takerPoint && event?.type === 'draw' && event.card ? { card: event.card, to: takerPoint } : null;
  const launch = useLaunch();
  const sendTaken = useEffectEvent(() => {
    const from = place('discard');
    if (taken && from) launch({ card: taken.card, width: pile, from, to: taken.to });
  });
  const takenId = taken?.card.id ?? null;
  useEffect(() => {
    if (takenId) sendTaken();
  }, [takenId]);
  const status = (() => {
    if (view.phase !== 'play' || !view.turn) return null;
    if (view.turn === you) return { text: t('game.yourTurn'), tone: 'gold' as const };
    return { text: t('game.turnOf', { name: nameOf(view.turn) }), tone: 'dim' as const };
  })();
  const takeOpen = drawing && view.canTakeDiscard;
  return (
    <View style={[styles.middle, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}>
      <View style={styles.piles}>
        <Pressable onPress={() => onDraw('stock')} disabled={!drawing} accessibilityRole="button" accessibilityLabel={t('rm.draw')}>
          <DeckPile count={view.deckCount} size={pile} layoutKey={layoutKey} label={t('rm.deck')} />
          {drawing && <TargetRing color={p.fills.gold.fill} radius={pile * 0.16} inset={0} />}
        </Pressable>
        <Pressable
          onPress={() => (takeOpen ? onDraw('discard') : onDiscard())}
          disabled={!takeOpen && !canDiscard}
          accessibilityRole="button"
          accessibilityLabel={canDiscard ? t('rm.discard') : t('rm.takeDiscard')}
        >
          <DiscardPile
            card={top}
            size={pile}
            layoutKey={layoutKey}
            under={changed && prevTop ? { card: prevTop } : null}
            arrive={changed ? (discarder && discarder !== you ? { from: place(discarder) } : { from: null, delay: discarder === you ? LAND_MS : 0 }) : null}
          >
            {takeOpen && <TargetRing color={p.fills.gold.fill} radius={pile * 0.16} inset={0} />}
            {canDiscard && <TargetRing color="#FFFFFF" radius={pile * 0.16} inset={0} />}
          </DiscardPile>
        </Pressable>
      </View>
      <TableMessage banner={banner} status={status} />
    </View>
  );
}

/** One group on the table: overlapping small cards. When the picked card can go on it, it lights up and takes a tap. */
function MeldView({
  meld,
  card,
  step,
  before,
  from,
  mineJustPlayed,
  target,
  dim,
  onPress,
}: {
  meld: rm.Meld;
  card: number;
  step: number;
  before: Set<string> | null;
  from: SeatId | null;
  mineJustPlayed: boolean;
  target: boolean;
  dim: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const { ref: spotRef, onLayout: measureSpot } = useSpot(`meld-${meld.id}`, [meld.cards.length, card]);
  const origin: Point | null = from ? place(from) : null;
  const w = card + (meld.cards.length - 1) * step;
  return (
    <Pressable
      ref={spotRef}
      onLayout={measureSpot}
      disabled={!target}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={meld.cards.map((c) => (c.kind === 'standard' ? c.rank : 'joker')).join(' ')}
      accessibilityState={{ disabled: !target }}
      style={{ opacity: dim ? 0.45 : 1 }}
    >
      <View style={{ width: w, height: card * CARD_RATIO }}>
        {meld.cards.map((c, i) => {
          const fresh = before !== null && !before.has(c.id);
          const isNew = before === null && (from !== null || mineJustPlayed);
          const arriving = fresh || isNew;
          const entering = arriving && !origin ? FadeIn.delay(mineJustPlayed ? LAND_MS : 0).duration(200) : undefined;
          const wild = rm.isWild(c);
          const stands = meld.kind === 'run' ? rankAt(meld.start + i) : (meld.rank ?? '');
          return (
            <Animated.View
              key={c.id}
              entering={entering}
              layout={LinearTransition.springify().damping(20)}
              style={{ position: 'absolute', left: i * step, zIndex: i }}
            >
              <FlyIn from={arriving ? origin : null} spin={-8}>
                <MeldCard card={c} width={card} stands={wild ? stands : null} />
              </FlyIn>
            </Animated.View>
          );
        })}
      </View>
      {target && <TargetRing color={p.fills.gold.fill} radius={card * 0.18} inset={-3} />}
    </Pressable>
  );
}

// ───────────────────────────── your place ─────────────────────────────

/**
 * In front of you: your mission card (tap it to read it) and, once laid, your
 * groups. Before that, how far you are from laying it. With a new set picked,
 * the whole place lights up: tap it to lay the set.
 */
function MyTray({
  view,
  prevView,
  event,
  you,
  mission,
  laid,
  plan,
  width,
  height,
  targets,
  setTarget,
  t,
  onMeld,
  onLaySet,
  onPickForMe,
  onMission,
}: {
  view: View_;
  prevView: View_ | null;
  event: rm.RmEvent | null;
  you: SeatId;
  mission: rm.Mission | null;
  laid: boolean;
  plan: rm.MissionPlan | null;
  width: number;
  height: number;
  targets: ReadonlySet<string>;
  setTarget: boolean;
  t: T;
  onMeld: (m: rm.Meld) => void;
  onLaySet: () => void;
  /** Your mission can be laid: picks its cards for you. */
  onPickForMe?: () => void;
  onMission: () => void;
}) {
  const p = usePalette();
  const { ref: spotRef, onLayout: measureSpot } = useSpot('rm-tray', [view.round]);
  const melds = view.melds.filter((m) => m.owner === you);
  const before = useMemo(() => new Map((prevView?.melds ?? []).map((m) => [m.id, new Set(m.cards.map((c) => c.id))])), [prevView]);
  const actor = event && (event.type === 'laid' || event.type === 'set' || event.type === 'add') ? event.seat : null;
  const ticket = Math.round(height / CARD_RATIO);
  const inner = width - space.sm * 2 - ticket - space.sm;
  const fit = fitMelds(melds, inner, height, 40, 0);

  let status: { text: string; tone: 'gold' | 'dim' } | null = null;
  if (!laid && plan)
    status =
      plan.missing === 0
        ? { text: t('rm.ready'), tone: 'gold' }
        : { text: plan.missing === 1 ? t('rm.missingOne') : t('rm.missing', { n: plan.missing }), tone: 'dim' };

  return (
    <View
      ref={spotRef}
      onLayout={measureSpot}
      style={[styles.tray, { backgroundColor: p.table.seat, borderColor: setTarget ? p.fills.gold.lip : p.table.seatBorder }]}
    >
      <Pressable onPress={onMission} disabled={!mission} accessibilityRole="button" accessibilityLabel={t('rm.mission')}>
        {mission ? <MissionTicket mission={mission} width={ticket} t={t} help done={laid} /> : <View style={{ width: ticket, height }} />}
      </Pressable>
      <View style={{ flex: 1, minHeight: height, justifyContent: 'center' }}>
        {melds.length > 0 ? (
          <View style={styles.meldFlow}>
            {melds.map((m) => (
              <MeldView
                key={m.id}
                meld={m}
                card={fit.card}
                step={fit.step}
                before={before.get(m.id) ?? null}
                from={null}
                mineJustPlayed={actor === you}
                target={targets.has(m.id)}
                dim={targets.size > 0 && !targets.has(m.id)}
                onPress={() => onMeld(m)}
              />
            ))}
          </View>
        ) : status ? (
          <Animated.View key={status.text} entering={FadeIn.duration(200)} style={{ gap: 6 }}>
            <View style={styles.trayStatus}>
              <Icon name="target" size={15} color={status.tone === 'gold' ? p.fills.gold.ink : p.textFaint} strokeWidth={2.4} />
              <Txt variant="label" size={13} tone={status.tone} style={{ flexShrink: 1 }}>
                {status.text}
              </Txt>
            </View>
            {onPickForMe && !setTarget && (
              <Pressable
                onPress={onPickForMe}
                accessibilityRole="button"
                hitSlop={6}
                style={[styles.pickForMe, { borderColor: p.fills.gold.lip, backgroundColor: p.fills.gold.tint }]}
              >
                <Icon name="wild" size={12} color={p.fills.gold.ink} />
                <Txt variant="label" size={12} tone="gold">
                  {t('rm.pickForMe')}
                </Txt>
              </Pressable>
            )}
          </Animated.View>
        ) : mission?.prime ? null : (
          <Txt variant="caption" tone="faint">
            {t('rm.trayEmpty')}
          </Txt>
        )}
      </View>
      {setTarget && (
        <>
          <TargetRing color={p.fills.gold.fill} radius={radius.md + 3} inset={-3} />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onLaySet}
            accessibilityRole="button"
            accessibilityLabel={laid ? t('rm.laySet') : t('rm.layMission')}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    flex: 1,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  count: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  pills: {
    flexDirection: 'row',
    borderWidth: 1.5,
    borderRadius: radius.pill,
    padding: 2,
  },
  pill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  meldFlow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    columnGap: MELD_GAP,
    rowGap: CARD_GAP,
  },
  middle: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  piles: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  tray: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  pickForMe: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  trayStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  myCards: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  controls: {
    minHeight: CONTROLS_HEIGHT + 24,
    justifyContent: 'flex-end',
  },
});
