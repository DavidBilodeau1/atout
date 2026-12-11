import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Card, SeatId, SeatMeta } from '@atout/engine';
import { gr } from '@atout/games';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { Stamp } from '@/components/Effects';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { Txt } from '@/components/ui/Txt';
import { haptic, play } from '@/feedback';
import { useT, type T, type TKey } from '@/i18n';
import type { TableProps } from '@/games/types';
import { FlyIn, LAND_MS, usePlace, useSpot } from '@/games/shared/fly';
import { Hand } from '@/games/shared/hand';
import { tableLayout, type Rect, type SeatSpec } from '@/games/shared/layout';
import type { Point } from '@/games/shared/positions';
import { GameOver, Progress, useSecondsLeft } from '@/games/shared/sheets';
import {
  ACCENT,
  Chip,
  CONTROLS_HEIGHT,
  DeckPile,
  DiscardPile,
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
import { usePalette } from '@/theme/surface';
import { radius, space } from '@/theme/tokens';
import { ROUTE_ART } from './art';
import { RouteArt, TYPE_COLORS, cardName, keyOf } from './RouteFace';

type View_ = gr.GrView;
type Side = gr.GrTeamView;

/** An opponent's seat: avatar and name, the road's progress bar, then its battle and speed cards and its safeties. */
const SEATS: SeatSpec = { rows: 1, perRow: 4, maxCard: 26, extra: 12 };

/** Teams wear a colour, so you can tell whose road is whose. */
const TEAM_COLORS = ['#1D62B4', '#C2412D', '#8A5E00'];

type SeatFx = { text: string; tone: IconTone; id: number };

const keyName = (t: T, card: Card) => {
  const k = keyOf(card);
  return k ? t(cardName(k)) : '?';
};

export function GrTable({ store, state, onLeave }: TableProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = height < 740;
  const view = state.view as View_ | null;
  const prevView = state.prevView as View_ | null;
  const event = state.event as gr.GrEvent | null;
  const seats = state.meta?.seats ?? [];
  const seatMeta = (id: SeatId | null) => seats.find((s) => s.id === id);
  const nameOf = (id: SeatId | null) => (id === state.you ? t('gr.you') : (seatMeta(id)?.name ?? '?'));

  const [fx, setFx] = useState<Record<SeatId, SeatFx>>({});
  const [banner, setBanner] = useBanner();
  const [confetti, setConfetti] = useState(0);
  const [flash, setFlash] = useState<{ id: number; tint: string }>({ id: 0, tint: 'transparent' });
  const [spot, setSpot] = useState<Spot | null>(null);
  /** The card you're looking at (its tip shows under your hand); on your turn, the one you're about to play. */
  const [picked, setPicked] = useState<string | null>(null);
  /** A card on the table you tapped to see what it is (its tip shows under your hand). */
  const [look, setLook] = useState<Look | null>(null);
  /** Where each card leaving your hand goes: a place name (resolved on screen by the hand). */
  const exits = useRef<Record<string, string>>({});
  const lastTurn = useRef<SeatId | null>(null);

  const mySide = view?.mySide ?? null;
  /** "You", "your team", a player's name, or a team's names. */
  const sideName = (id: number) => {
    const side = view?.sides[id];
    if (!side) return '?';
    if (id === mySide) return view?.teams ? t('gr.yourTeam') : t('gr.you');
    return side.seats.map((s) => nameOf(s)).join(' & ');
  };

  const onStep = useEffectEvent((e: gr.GrEvent, id: number) => {
    const mine = (seat: SeatId) => seat === state.you;
    const say = (text: string, tone: IconTone, icon?: IconName) => setBanner({ text, tone, icon, id });
    const stamp = (seat: SeatId, text: string, tone: IconTone) => setFx((f) => ({ ...f, [seat]: { text, tone, id } }));
    const sideSeats = (team: number) => view?.sides[team]?.seats ?? [];
    switch (e.type) {
      case 'handStart':
        play('deal');
        break;
      case 'draw':
        play(e.source === 'deal' ? 'deal' : 'flip');
        if (mine(e.seat) && e.source !== 'deal') haptic.light();
        break;
      case 'play': {
        const k = keyOf(e.card);
        if (k && gr.cardType(k) === 'safety') {
          // A safety is a big moment: it shows large in the middle before landing on its road.
          play('saved');
          setSpot({ id, card: e.card, kind: 'safety', title: t('gr.show.safety'), caption: `${nameOf(e.seat)} · ${keyName(t, e.card)}` });
          if (mine(e.seat)) haptic.success();
        } else play('flip');
        break;
      }
      case 'attack': {
        play('bust');
        const k = keyOf(e.card) as gr.HazardKey | null;
        const onMe = e.team === mySide;
        setSpot({ id, card: e.card, kind: 'attack', title: keyName(t, e.card), caption: `${nameOf(e.seat)} → ${sideName(e.team)}` });
        say(
          onMe
            ? t('gr.event.attackYou', { name: nameOf(e.seat), card: keyName(t, e.card) })
            : mine(e.seat)
              ? t('gr.event.attackMine', { card: keyName(t, e.card), target: sideName(e.team) })
              : t('gr.event.attack', { name: nameOf(e.seat), card: keyName(t, e.card), target: sideName(e.team) }),
          'coral',
          'hazard',
        );
        for (const s of sideSeats(e.team)) stamp(s, k ? t(`gr.stamp.${k}` as TKey) : '!', 'coral');
        if (onMe) {
          haptic.heavy();
          setFlash({ id, tint: 'rgba(232,104,79,0.22)' });
        }
        break;
      }
      case 'coup':
        play('seven');
        setSpot({ id, card: e.card, kind: 'coup', title: t('gr.show.coup'), caption: `${nameOf(e.seat)} · ${keyName(t, e.card)}` });
        stamp(e.seat, t('gr.stamp.coup'), 'gold');
        if (e.team === mySide) {
          haptic.success();
          setConfetti((c) => c + 1);
        }
        break;
      case 'discard':
        play('flip');
        break;
      case 'again':
        play('pop');
        say(mine(e.seat) ? t('gr.event.againYou') : t('gr.event.again', { name: nameOf(e.seat) }), 'mint', 'play');
        break;
      case 'pass':
        play('stay');
        break;
      case 'deckOut':
        play('deal');
        say(t('gr.event.deckOut'), 'gold', 'cards');
        break;
      case 'trip': {
        const km = view?.trip ?? gr.FULL_TRIP_KM;
        play('round');
        say(e.team === mySide ? t('gr.event.tripYou', { km }) : t('gr.event.trip', { name: sideName(e.team), km }), 'gold', 'flag');
        for (const s of sideSeats(e.team)) stamp(s, t('gr.stamp.trip', { km }), 'gold');
        if (e.team === mySide) setConfetti((c) => c + 1);
        break;
      }
      case 'extend':
        play('seven');
        say(
          mine(e.seat) ? t('gr.event.extendYou', { km: gr.FULL_TRIP_KM }) : t('gr.event.extend', { name: nameOf(e.seat), km: gr.FULL_TRIP_KM }),
          'gold',
          'flag',
        );
        for (const s of sideSeats(e.team)) stamp(s, t('gr.stamp.extend'), 'gold');
        break;
      case 'stalled':
        play('stay');
        say(t('gr.event.stalled'), 'coral', 'hazard');
        break;
      case 'handEnd':
        play('round');
        break;
      case 'gameEnd':
        play('win');
        setConfetti((c) => c + 1);
        haptic.success();
        break;
    }
  });
  useEffect(() => store.onStep((e, id) => onStep(e as gr.GrEvent, id)), [store]);

  // The spotlight stays a moment, then fades.
  useEffect(() => {
    if (!spot) return;
    const id = setTimeout(() => setSpot(null), spot.kind === 'attack' ? 1100 : 1500);
    return () => clearTimeout(id);
  }, [spot]);

  const turn = view?.turn ?? null;
  const myTurnNow = !!view && view.phase === 'play' && turn === state.you && !state.busy;
  useEffect(() => {
    if (myTurnNow && lastTurn.current !== state.you) {
      play('turn');
      haptic.medium();
    }
    lastTurn.current = myTurnNow ? state.you : turn;
  }, [myTurnNow, turn, state.you]);

  // A picked card stays picked while it's in your hand.
  const handKey = view?.hand.map((c) => c.id).join() ?? '';
  useEffect(() => {
    const id = setTimeout(() => setPicked((p) => (p && handKey.split(',').includes(p) ? p : null)), 0);
    return () => clearTimeout(id);
  }, [handKey]);

  /** You reached a short trip: go on to the full trip, or stop there. */
  const deciding = !!view?.decision?.canExtend && !state.busy && !state.pending;
  useEffect(() => {
    if (deciding) {
      play('turn');
      haptic.medium();
    }
  }, [deciding]);

  const canCoup = !!view?.counter?.canCoup && !state.busy && !state.pending;
  useEffect(() => {
    if (canCoup) {
      play('freeze');
      haptic.heavy();
    }
  }, [canCoup]);

  if (!view) return null;
  const me = view.players.find((p) => p.seat === state.you) ?? null;
  const myIndex = view.players.findIndex((p) => p.seat === state.you);
  const opponents = myIndex < 0 ? view.players : [...view.players.slice(myIndex + 1), ...view.players.slice(0, myIndex)];
  const timerOf = (seat: SeatId) => state.timers.find((tm) => tm.seat === seat) ?? null;
  const canAct = !state.busy && !state.pending;
  const acting = myTurnNow && canAct;
  const playable = new Map(view.playable.map((p) => [p.card, p]));

  const pickedCard = picked ? (view.hand.find((c) => c.id === picked) ?? null) : null;
  const pickedPlay = acting && pickedCard ? playable.get(pickedCard.id) : undefined;
  /** What the picked card can go on now: opponents' roads (an attack), your road, the discard pile. */
  const targetSides = new Set(pickedPlay?.targets ?? []);
  const roadOpen = !!pickedPlay && !pickedPlay.targets;
  const discardOpen = acting && !!pickedCard;

  /** Where a card goes on a road: a named spot on yours, the seat of someone else's. */
  const roadSpot = (side: number, card: Card): string => {
    if (side === mySide) {
      const k = keyOf(card);
      const type = k ? gr.cardType(k) : null;
      if (type === 'distance') return 'gr-km';
      if (type === 'safety') return 'gr-safeties';
      if (k === 'limit' || k === 'unlimited') return 'gr-speed';
      return 'gr-battle';
    }
    return view.sides[side]?.seats.find((s) => s !== state.you) ?? 'discard';
  };

  const act = (card: Card, action: gr.GrAction, to: string) => {
    exits.current = { [card.id]: to };
    setPicked(null);
    store.act(action);
  };

  const playOnRoad = () => {
    if (!pickedCard || !roadOpen || mySide === null) return;
    act(pickedCard, { type: 'play', card: pickedCard.id }, roadSpot(mySide, pickedCard));
  };
  const attack = (side: number) => {
    if (!pickedCard || !targetSides.has(side)) return;
    act(pickedCard, { type: 'play', card: pickedCard.id, target: side }, roadSpot(side, pickedCard));
  };
  const discardPicked = () => {
    if (pickedCard && discardOpen) act(pickedCard, { type: 'discard', card: pickedCard.id }, 'discard');
  };
  /** First tap: look at a card. Second tap: play it when it goes on your road, else put it back. */
  const tapCard = (card: Card) => {
    setLook(null);
    if (picked === card.id) {
      if (roadOpen) playOnRoad();
      else setPicked(null);
      return;
    }
    setPicked(card.id);
  };

  /** A tap on a card of the table: show what it is (tap it again to close). */
  const lookAt = (card: Card, side: number | null, coup = false) => {
    setPicked(null);
    setLook((l) => (l?.card.id === card.id ? null : { card, side, coup }));
  };
  /** Where the card you're looking at lies, and the way out of a hazard. */
  const lookText = (() => {
    if (!look) return null;
    const k = keyOf(look.card);
    const where = look.side === null ? t('gr.look.discard') : look.side === mySide ? t('gr.look.yours') : t('gr.look.road', { name: sideName(look.side) });
    const lines = [where];
    if (look.coup) lines.push(t('gr.look.coup'));
    if (look.side !== null && k && gr.cardType(k) === 'hazard') {
      const fix = t(cardName(gr.REMEDY_FOR[k as gr.HazardKey]));
      lines.push(look.side === mySide ? t('gr.look.fixYou', { card: fix }) : t('gr.look.fix', { card: fix }));
    }
    return lines.join(' ');
  })();

  const handRows = [...view.sides].sort((a, b) => b.total - a.total);
  const gameRows = view.players
    .map((p) => ({ seat: p.seat, score: view.sides[p.team]?.total ?? 0 }))
    .sort((a, b) => b.score - a.score || (view.winners.includes(b.seat) ? 1 : 0) - (view.winners.includes(a.seat) ? 1 : 0));

  return (
    <TableShell
      title={view.target ? t('game.round', { n: view.handNo }) : t('gr.oneHand')}
      subtitle={view.target ? t('game.target', { n: view.target }) : undefined}
      reconnecting={state.conn === 'reconnecting'}
      solo={store.local}
      onLeave={onLeave}
      flash={flash}
      emotes={state.emotes}
      confetti={confetti}
      sheets={
        <>
          <HandSheet
            visible={view.phase === 'handEnd' && !state.busy}
            view={view}
            rows={handRows}
            seats={seats}
            you={state.you}
            sideName={sideName}
            timer={state.you ? timerOf(state.you) : null}
            pending={state.pending}
            t={t}
            onNext={() => store.act({ type: 'next' })}
          />
          <GameOver
            visible={view.phase === 'gameEnd' && !state.busy}
            rows={gameRows}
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
        event={event}
        fx={fx}
        timerOf={timerOf}
        banner={banner}
        t={t}
        nameOf={nameOf}
        you={state.you}
        busy={state.busy}
        targetSides={targetSides}
        discardOpen={discardOpen}
        onAttack={attack}
        onDiscard={discardPicked}
        onLook={lookAt}
        spot={spot}
      />

      {me && mySide !== null && (
        <MyArea
          me={me}
          meta={seatMeta(me.seat)}
          side={view.sides[mySide]}
          view={view}
          prevView={prevView}
          event={event}
          fx={fx[me.seat]}
          timer={timerOf(me.seat)}
          acting={acting}
          canCoup={canCoup}
          deciding={deciding}
          look={look && lookText ? { card: look.card, text: lookText } : null}
          picked={pickedCard}
          playable={playable}
          roadOpen={roadOpen}
          bottomInset={insets.bottom}
          width={width}
          compact={compact}
          t={t}
          exitTo={(c) => exits.current[c.id] ?? 'discard'}
          onTap={tapCard}
          onRoad={playOnRoad}
          onCoup={() => store.act({ type: 'coup' })}
          onExtend={(go) => store.act({ type: go ? 'extend' : 'stop' })}
          onLook={lookAt}
          onCloseLook={() => setLook(null)}
          onEmote={(e) => store.emote(e)}
        />
      )}
    </TableShell>
  );
}

/** A card of the table you tapped: on side `side`'s road (null: the discard pile). */
type Look = { card: Card; side: number | null; coup: boolean };

// ───────────────────────────── the spotlight ─────────────────────────────

/** A card shown big in the middle for a moment: a safety or a counter (gold, with rays), an attack (coral). */
type Spot = { id: number; card: Card; kind: 'safety' | 'coup' | 'attack'; title: string; caption: string };

const RAYS = 14;

/** Gold rays turning slowly behind a safety. */
function Rays({ size }: { size: number }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.set(withRepeat(withTiming(1, { duration: 9000, easing: Easing.linear }), -1));
  }, [turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 360}deg` }] }));
  const r = size / 2;
  const wedges = Array.from({ length: RAYS }, (_, k) => {
    const a = (k / RAYS) * Math.PI * 2;
    const w = (Math.PI / RAYS) * 0.55;
    const x1 = r + Math.cos(a - w) * r;
    const y1 = r + Math.sin(a - w) * r;
    const x2 = r + Math.cos(a + w) * r;
    const y2 = r + Math.sin(a + w) * r;
    return `M${r} ${r}L${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}Z`;
  });
  return (
    <Animated.View style={[{ position: 'absolute', width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="rays" cx="50%" cy="50%" r="50%">
            <Stop offset="0.15" stopColor="#FFD75E" stopOpacity="0.95" />
            <Stop offset="1" stopColor="#FFD75E" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={r} cy={r} r={r * 0.42} fill="url(#rays)" />
        {wedges.map((d, k) => (
          <Path key={k} d={d} fill="url(#rays)" />
        ))}
      </Svg>
    </Animated.View>
  );
}

function Spotlight({ spot }: { spot: Spot | null }) {
  const p = usePalette();
  const attack = spot?.kind === 'attack';
  const tone = attack ? p.fills.coral : p.fills.gold;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.spotWrap]}>
      {spot && (
        <Animated.View key={spot.id} entering={ZoomIn.springify().damping(13)} exiting={FadeOut.duration(260)} style={styles.spot}>
          {!attack && <Rays size={300} />}
          <View style={[styles.spotTitle, { backgroundColor: tone.fill, borderColor: tone.lip }]}>
            <Icon name={attack ? 'hazard' : 'shield'} size={16} color={tone.on} strokeWidth={2.4} />
            <Txt variant="label" size={16} style={{ color: tone.on }}>
              {spot.title}
            </Txt>
          </View>
          <PlayingCard card={spot.card} width={attack ? 96 : 128} glow={attack ? 'coral' : 'gold'} />
          <View style={[styles.spotCaption, { backgroundColor: p.raised, borderColor: p.rule }]}>
            <Txt variant="caption" size={13} numberOfLines={1}>
              {spot.caption}
            </Txt>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

// ───────────────────────────── pieces of a road ─────────────────────────────

/** A safety as a round badge (its picture in a gold ring); a ghost when not played. Sideways ones were coups fourrés. */
function SafetyBadge({ card, size, coup }: { card: Card | null; size: number; coup?: boolean }) {
  const p = usePalette();
  const k = card ? keyOf(card) : null;
  if (!card || !k) return <View style={[styles.badge, { width: size, height: size, borderRadius: size / 2, borderColor: p.rule, borderStyle: 'dashed' }]} />;
  return (
    <Animated.View
      entering={ZoomIn.springify()}
      style={[
        styles.badge,
        { width: size, height: size, borderRadius: size / 2, borderColor: TYPE_COLORS.safety.frame, backgroundColor: TYPE_COLORS.safety.tint },
        coup && { transform: [{ rotate: '-90deg' }] },
      ]}
    >
      <View style={{ width: size - 3, height: size - 3, borderRadius: size, overflow: 'hidden' }}>
        <RouteArt art={ROUTE_ART[k]} size={size - 3} />
      </View>
    </Animated.View>
  );
}

/** Kilometres so far, as a bar toward the trip. */
function KmBar({ km, trip, height = 6, tone }: { km: number; trip: number; height?: number; tone?: string }) {
  const p = usePalette();
  const w = useSharedValue(km / trip);
  useEffect(() => {
    w.set(withTiming(km / trip, { duration: 600 }));
  }, [km, trip, w]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.min(1, w.get()) * 100}%` }));
  return (
    <View style={[styles.kmTrack, { height, borderRadius: height, backgroundColor: p.track }]}>
      <Animated.View style={[{ height, borderRadius: height, backgroundColor: tone ?? TYPE_COLORS.distance.ink }, fill]} />
      {[0.25, 0.5, 0.75].map((f) => (
        <View key={f} style={[styles.kmTick, { left: `${f * 100}%`, height }]} />
      ))}
    </View>
  );
}

/** A slot showing the top card of a pile (or a dashed ghost). The card flies in from `from` when it changes. */
function PileSlot({ card, width, from, delay, ghost }: { card: Card | null; width: number; from?: Point | null; delay?: number; ghost?: IconName }) {
  const p = usePalette();
  const h = width * 1.4;
  return (
    <View style={{ width, height: h }}>
      {card ? (
        <Animated.View key={card.id} entering={from ? undefined : FadeIn.delay(delay ?? 0).duration(200)}>
          <FlyIn from={from} spin={-10}>
            <PlayingCard card={card} width={width} />
          </FlyIn>
        </Animated.View>
      ) : (
        <View style={[styles.ghost, { width, height: h, borderColor: p.rule, borderRadius: width * 0.11 }]}>
          {ghost && <Icon name={ghost} size={width * 0.4} color={p.textFaint} />}
        </View>
      )}
    </View>
  );
}

/** The avatars of a side (one, or two partners), overlapping. */
function SideAvatars({ side, seats, size }: { side: Side | undefined; seats: SeatMeta[]; size: number }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {(side?.seats ?? []).map((s, k) => (
        <View key={s} style={{ marginLeft: k ? -size * 0.35 : 0 }}>
          <Avatar avatar={seats.find((m) => m.id === s)?.avatar ?? FALLBACK_AVATAR} size={size} />
        </View>
      ))}
    </View>
  );
}

/** A pulsing ring around a place the picked card can go to. */
function TargetRing({ color, radius: r, inset = -4 }: { color: string; radius: number; inset?: number }) {
  const o = useSharedValue(1);
  useEffect(() => {
    o.set(withRepeat(withSequence(withTiming(0.5, { duration: 650 }), withTiming(1, { duration: 650 })), -1));
  }, [o]);
  const style = useAnimatedStyle(() => ({ opacity: o.get() }));
  return (
    <Animated.View
      pointerEvents="none"
      entering={FadeIn.duration(160)}
      style={[styles.ring, { left: inset, top: inset, right: inset, bottom: inset, borderColor: color, borderRadius: r }, style]}
    />
  );
}

/** Where the card now on a road came from: the player who played it (their seat, or nothing if it's you). */
function arrivalFrom(event: gr.GrEvent | null, sideId: number, you: SeatId | null, place: (p: string) => Point | null) {
  if (!event) return { from: null, delay: 0 };
  if ((event.type === 'play' || event.type === 'attack') && event.team === sideId) {
    if (event.seat === you) return { from: null, delay: LAND_MS };
    return { from: place(event.seat), delay: 0 };
  }
  return { from: null, delay: 0 };
}

// ───────────────────────────── opponents ─────────────────────────────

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
  busy,
  targetSides,
  discardOpen,
  onAttack,
  onDiscard,
  onLook,
  spot,
}: {
  opponents: gr.GrPlayerView[];
  seats: SeatMeta[];
  view: View_;
  prevView: View_ | null;
  event: gr.GrEvent | null;
  fx: Record<SeatId, SeatFx>;
  timerOf: (seat: SeatId) => Timer | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  you: SeatId | null;
  busy: boolean;
  /** The roads the picked attack can go on. */
  targetSides: ReadonlySet<number>;
  discardOpen: boolean;
  onAttack: (side: number) => void;
  onDiscard: () => void;
  onLook: (card: Card, side: number | null, coup?: boolean) => void;
  spot: Spot | null;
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
              side={view.sides[p.team]}
              trip={view.trip}
              teams={view.teams}
              partner={view.teams && p.team === view.mySide}
              meta={seats.find((m) => m.id === p.seat)}
              active={view.phase === 'play' && view.turn === p.seat}
              attacked={view.counter?.team === p.team}
              dealer={view.dealer === p.seat}
              event={event}
              fx={fx[p.seat]}
              timer={timerOf(p.seat)}
              you={you}
              t={t}
              onAttack={targetSides.has(p.team) ? () => onAttack(p.team) : undefined}
              onLook={onLook}
            />
          ))}
          <Middle
            rect={layout.middle}
            view={view}
            prevView={prevView}
            event={event}
            banner={banner}
            t={t}
            nameOf={nameOf}
            you={you}
            busy={busy}
            onDiscard={discardOpen ? onDiscard : undefined}
            onLook={onLook}
          />
        </>
      )}
      <Spotlight spot={spot} />
    </View>
  );
}

function Seat({
  rect,
  card,
  player,
  side,
  trip,
  teams,
  partner,
  meta,
  active,
  attacked,
  dealer,
  event,
  fx,
  timer,
  you,
  t,
  onAttack,
  onLook,
}: {
  rect: Rect;
  card: number;
  player: gr.GrPlayerView;
  side: Side;
  trip: number;
  teams: boolean;
  partner: boolean;
  meta: SeatMeta | undefined;
  active: boolean;
  attacked: boolean;
  dealer: boolean;
  event: gr.GrEvent | null;
  fx: SeatFx | undefined;
  timer: Timer | null;
  you: SeatId | null;
  t: T;
  /** Set while the picked attack can go on this road: the whole seat becomes the button. */
  onAttack?: () => void;
  onLook: (card: Card, side: number | null, coup?: boolean) => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const shake = useShake(fx && fx.tone === 'coral' ? fx.id : null);
  const body = seatBody(rect);
  const arrival = arrivalFrom(event, side.id, you, place);
  const badge = Math.max(12, Math.min(18, (body.width - card * 2 - 8) / 4 - 2));
  return (
    <SeatFrame rect={rect} active={active} frozen={attacked} shake={shake} label={`${meta?.name ?? '?'}, ${t('gr.km', { n: side.km })}`}>
      <SeatHead
        seat={player.seat}
        rect={rect}
        meta={meta}
        active={active}
        timer={timer}
        dealer={dealer}
        badge={side.safeties.some((s) => s.coup) ? { icon: 'shield', tone: 'gold' } : null}
      >
        {teams && <View style={[styles.teamDot, { backgroundColor: TEAM_COLORS[side.id % TEAM_COLORS.length] }]} />}
        <Txt variant="caption" size={11} tone={partner ? 'mint' : 'faint'} numberOfLines={1} style={{ flexShrink: 1 }}>
          {partner ? t('gr.partner') : t('gr.km', { n: side.km })}
        </Txt>
      </SeatHead>
      <View style={{ gap: 4, marginTop: 2 }}>
        <KmBar km={side.km} trip={trip} height={5} tone={teams ? TEAM_COLORS[side.id % TEAM_COLORS.length] : undefined} />
        <View style={styles.seatRoad}>
          <Tappable card={side.battle} t={t} onPress={(c) => onLook(c, side.id)}>
            <PileSlot card={side.battle} width={card} from={arrival.from} delay={arrival.delay} ghost="car" />
          </Tappable>
          {side.speed && keyOf(side.speed) === 'limit' ? (
            <Tappable card={side.speed} t={t} onPress={(c) => onLook(c, side.id)}>
              <PileSlot card={side.speed} width={card} from={arrival.from} delay={arrival.delay} />
            </Tappable>
          ) : null}
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: badge * 2 + 3, gap: 3 }}>
            {gr.SAFETIES.map((k) => {
              const s = side.safeties.find((x) => keyOf(x.card) === k) ?? null;
              return (
                <Tappable key={k} card={s?.card ?? null} t={t} slop={4} onPress={(c) => onLook(c, side.id, s?.coup)}>
                  <SafetyBadge card={s?.card ?? null} coup={s?.coup} size={badge} />
                </Tappable>
              );
            })}
          </View>
        </View>
      </View>
      {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={14} />}
      {onAttack && (
        <>
          <TargetRing color={p.fills.coral.fill} radius={radius.md + 4} />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onAttack}
            accessibilityRole="button"
            accessibilityLabel={t('gr.target', { name: meta?.name ?? '?' })}
          />
        </>
      )}
    </SeatFrame>
  );
}

// ───────────────────────────── centre ─────────────────────────────

function Middle({
  rect,
  view,
  prevView,
  event,
  banner,
  t,
  nameOf,
  you,
  busy,
  onDiscard,
  onLook,
}: {
  rect: Rect;
  view: View_;
  prevView: View_ | null;
  event: gr.GrEvent | null;
  banner: Banner | null;
  t: T;
  nameOf: (s: SeatId | null) => string;
  you: SeatId | null;
  busy: boolean;
  /** Set while a card is picked on your turn: tap the pile to discard it. */
  onDiscard?: () => void;
  onLook: (card: Card, side: number | null) => void;
}) {
  const place = usePlace();
  const status = (() => {
    // The same pause after every attack, for everyone: it says nothing about who holds what.
    if (view.phase === 'counter' && view.counter) return { text: t('gr.waitCoup'), tone: 'dim' as const };
    if (view.phase === 'extension' && view.decision) {
      const mine = view.decision.seat === you;
      return { text: t('gr.deciding', { name: mine ? t('gr.you') : nameOf(view.decision.seat) }), tone: mine ? ('gold' as const) : ('dim' as const) };
    }
    if (view.phase !== 'play' || !view.turn) return null;
    if (view.turn === you && !busy) return { text: t('game.yourTurn'), tone: 'gold' as const };
    return { text: t('game.turnOf', { name: nameOf(view.turn) }), tone: 'dim' as const };
  })();
  const pile = Math.min(58, (rect.w - 28) / 2);
  const layoutKey = `${rect.x},${rect.y},${rect.w},${rect.h}`;
  const top = view.discardTop;
  const prevTop = prevView?.discardTop ?? null;
  const changed = !!top && prevTop?.id !== top.id;
  const discarder = event?.type === 'discard' ? event.seat : null;
  return (
    <View style={[styles.middle, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}>
      <View style={styles.piles}>
        <DeckPile count={view.deckCount} size={pile} layoutKey={layoutKey} label={t('gr.deck')} />
        <Pressable
          disabled={!onDiscard && !top}
          onPress={onDiscard ?? (top ? () => onLook(top, null) : undefined)}
          accessibilityRole="button"
          accessibilityLabel={onDiscard ? t('gr.discardHere') : top ? keyName(t, top) : undefined}
        >
          <DiscardPile
            card={top}
            size={pile}
            layoutKey={layoutKey}
            under={changed && prevTop ? { card: prevTop } : null}
            arrive={changed ? (discarder && discarder !== you ? { from: place(discarder) } : { from: null, delay: discarder === you ? LAND_MS : 0 }) : null}
          >
            {onDiscard && <TargetRing color="#FFFFFF" radius={pile * 0.14} inset={-2} />}
          </DiscardPile>
        </Pressable>
      </View>
      <TableMessage banner={banner} status={status} />
    </View>
  );
}

// ───────────────────────────── my area ─────────────────────────────

/** Your road: battle and speed piles, kilometres, safeties. Cards you play fly to their place here; tap it to play the picked card. */
function MyRoad({
  side,
  trip,
  event,
  you,
  compact,
  t,
  onPlay,
  onLook,
}: {
  side: Side;
  trip: number;
  event: gr.GrEvent | null;
  you: SeatId | null;
  compact: boolean;
  t: T;
  onPlay?: () => void;
  onLook: (card: Card, side: number | null, coup?: boolean) => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const { ref: battleRef, onLayout: battleMeasure } = useSpot('gr-battle');
  const { ref: speedRef, onLayout: speedMeasure } = useSpot('gr-speed');
  const { ref: kmRef, onLayout: kmMeasure } = useSpot('gr-km');
  const { ref: safeRef, onLayout: safeMeasure } = useSpot('gr-safeties');
  const card = compact ? 34 : 40;
  const arrival = arrivalFrom(event, side.id, you, place);
  const twoHundreds = side.twoHundreds;
  return (
    <Pressable
      disabled={!onPlay}
      onPress={onPlay}
      accessibilityRole={onPlay ? 'button' : undefined}
      accessibilityLabel={onPlay ? t('gr.playHere') : undefined}
      style={styles.road}
    >
      <View ref={battleRef} onLayout={battleMeasure}>
        <Tappable card={onPlay ? null : side.battle} t={t} onPress={(c) => onLook(c, side.id)}>
          <PileSlot card={side.battle} width={card} from={arrival.from} delay={arrival.delay} ghost="car" />
        </Tappable>
      </View>
      <View ref={speedRef} onLayout={speedMeasure}>
        <Tappable card={onPlay ? null : side.speed} t={t} onPress={(c) => onLook(c, side.id)}>
          <PileSlot card={side.speed} width={card} from={arrival.from} delay={arrival.delay} ghost="target" />
        </Tappable>
      </View>
      <View ref={kmRef} onLayout={kmMeasure} style={{ flex: 1, gap: 5, paddingHorizontal: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
          <Txt variant="display" size={compact ? 24 : 28} style={{ color: TYPE_COLORS.distance.ink, lineHeight: compact ? 26 : 30 }}>
            {side.km}
          </Txt>
          <Txt variant="caption" tone="faint">
            / {trip} km
          </Txt>
          {twoHundreds > 0 && (
            <View style={[styles.miniChip, { borderColor: p.rule }]}>
              <Txt variant="caption" size={10} tone="dim">
                200 ×{twoHundreds}
              </Txt>
            </View>
          )}
        </View>
        <KmBar km={side.km} trip={trip} height={7} />
      </View>
      <View
        ref={safeRef}
        onLayout={safeMeasure}
        style={{ flexDirection: 'row', flexWrap: 'wrap', width: (compact ? 20 : 22) * 2 + 4, gap: 4 }}
        accessibilityLabel={t('gr.safeties')}
      >
        {gr.SAFETIES.map((k) => {
          const s = side.safeties.find((x) => keyOf(x.card) === k) ?? null;
          return (
            <Tappable key={k} card={onPlay ? null : (s?.card ?? null)} t={t} slop={3} onPress={(c) => onLook(c, side.id, s?.coup)}>
              <SafetyBadge card={s?.card ?? null} coup={s?.coup} size={compact ? 20 : 22} />
            </Tappable>
          );
        })}
      </View>
      {onPlay && <TargetRing color={p.fills.gold.fill} radius={radius.md} inset={-6} />}
    </Pressable>
  );
}

/** A card of the table: tap it to see what it is. Nothing to tap on an empty place. */
function Tappable({ card, t, slop = 2, onPress, children }: { card: Card | null; t: T; slop?: number; onPress: (card: Card) => void; children: ReactNode }) {
  if (!card) return <>{children}</>;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress(card);
      }}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={keyName(t, card)}
    >
      {children}
    </Pressable>
  );
}

/** Why a card of yours can't be played, in words: names the card you need when there is one. */
function whyNot(t: T, reason: string, card: Card, side: Side, trip: number): string {
  const top = side.battle ? keyOf(side.battle) : null;
  const fix = top && gr.cardType(top) === 'hazard' ? gr.REMEDY_FOR[top as gr.HazardKey] : null;
  const need = fix ? t(cardName(fix)) : '';
  switch (reason) {
    case 'not_rolling':
      return fix ? t('gr.why.not_rolling_fix', { card: need }) : t('gr.why.not_rolling');
    case 'nothing_to_fix':
      return keyOf(card) !== 'unlimited' && fix && fix !== keyOf(card) ? t('gr.why.wrong_fix', { card: need }) : t('gr.why.nothing_to_fix');
    case 'cannot_go':
      return fix ? t('gr.why.cannot_go', { card: need }) : t('gr.why.already_rolling');
    case 'too_far':
      return t('gr.why.too_far', { km: trip });
    case 'max_200':
    case 'speed_limit':
    case 'no_need':
    case 'no_target':
      return t(`gr.why.${reason}`);
    default:
      return t('gr.why.nothing_to_fix');
  }
}

/** What the card you picked does, and what to tap next (or why it won't play). */
function CardTip({ card, what, tone, onClose }: { card: Card; what: string | null; tone: 'dim' | 'coral'; onClose?: () => void }) {
  const p = usePalette();
  const t = useT();
  const k = keyOf(card);
  if (!k) return null;
  const type = gr.cardType(k);
  const c = TYPE_COLORS[type];
  return (
    <Animated.View
      key={card.id}
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(140)}
      style={[styles.tip, { backgroundColor: p.raised, borderColor: p.rule }]}
    >
      {onClose && <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('game.close')} />}
      {onClose ? <PlayingCard card={card} width={40} /> : <View style={[styles.tipStripe, { backgroundColor: c.frame }]} />}
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.tipHead}>
          <View style={[styles.tipType, { backgroundColor: c.tint, borderColor: c.frame }]}>
            <Txt variant="caption" size={10} style={{ color: c.ink, fontWeight: '700', letterSpacing: 0.4 }}>
              {t(`gr.type.${type}`).toUpperCase()}
            </Txt>
          </View>
          <Txt variant="label" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>
            {t(cardName(k))}
          </Txt>
        </View>
        <Txt variant="caption" size={12} tone="dim" style={{ lineHeight: 16 }}>
          {t(`gr.info.${k}`)}
        </Txt>
        {what ? (
          <View style={styles.tipWhat}>
            <Icon name={tone === 'coral' ? 'hazard' : 'play'} size={12} color={tone === 'coral' ? p.fills.coral.ink : p.textDim} strokeWidth={2.4} />
            <Txt variant="caption" size={12} tone={tone === 'coral' ? 'coral' : 'text'} style={{ flex: 1, lineHeight: 16 }}>
              {what}
            </Txt>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

function MyArea({
  me,
  meta,
  side,
  view,
  prevView,
  event,
  fx,
  timer,
  acting,
  canCoup,
  deciding,
  look,
  picked,
  playable,
  roadOpen,
  bottomInset,
  width,
  compact,
  t,
  exitTo,
  onTap,
  onRoad,
  onCoup,
  onExtend,
  onLook,
  onCloseLook,
  onEmote,
}: {
  me: gr.GrPlayerView;
  meta: SeatMeta | undefined;
  side: Side;
  view: View_;
  prevView: View_ | null;
  event: gr.GrEvent | null;
  fx: SeatFx | undefined;
  timer: Timer | null;
  /** Your turn, and nothing on the way. */
  acting: boolean;
  canCoup: boolean;
  /** You reached a short trip and choose: go on, or stop. */
  deciding: boolean;
  /** A card of the table you're looking at, and where it lies. */
  look: { card: Card; text: string } | null;
  picked: Card | null;
  playable: Map<string, gr.Playable>;
  /** The picked card goes on your road: tap it (or the card again). */
  roadOpen: boolean;
  bottomInset: number;
  width: number;
  compact: boolean;
  t: T;
  /** The place a card leaving the hand flies to. */
  exitTo: (card: Card) => string;
  onTap: (card: Card) => void;
  onRoad: () => void;
  onCoup: () => void;
  onExtend: (go: boolean) => void;
  onLook: (card: Card, side: number | null, coup?: boolean) => void;
  onCloseLook: () => void;
  onEmote: (emoji: string) => void;
}) {
  const p = usePalette();
  const place = usePlace();
  const shake = useShake(fx && fx.tone === 'coral' ? fx.id : null);
  const previous = useMemo(() => (prevView ? new Set(prevView.hand.map((c) => c.id)) : null), [prevView]);
  const cardWidth = Math.min(compact ? 54 : 64, (width - space.xl * 2) / 5.4);
  const coupKey = view.counter ? gr.SAFETY_FOR[keyOf(view.counter.hazard) as gr.HazardKey] : null;
  const coupCard = canCoup && coupKey ? (view.hand.find((c) => keyOf(c) === coupKey) ?? null) : null;
  const secondsLeft = useSecondsLeft(canCoup || deciding ? timer : null, false);
  // Older servers don't say why; then nothing is marked as blocked.
  const blocked = new Map((view.blocked ?? []).map((b) => [b.card, b.reason]));
  const status = side.rolling
    ? side.limited
      ? { icon: 'target' as IconName, tone: 'gold' as IconTone, text: t('gr.limited') }
      : { icon: 'car' as IconName, tone: 'mint' as IconTone, text: t('gr.rolling') }
    : { icon: 'hazard' as IconName, tone: 'coral' as IconTone, text: t('gr.stopped') };

  /** The tip's last line: what to tap now, or why the card won't play. */
  const tip = (() => {
    if (!picked) return null;
    const reason = blocked.get(picked.id);
    if (reason) return { what: `${whyNot(t, reason, picked, side, view.trip)}${acting ? ` ${t('gr.tip.discardOnly')}` : ''}`, tone: 'coral' as const };
    if (!acting) return { what: t('gr.tip.later'), tone: 'dim' as const };
    const play = playable.get(picked.id);
    if (!play) return { what: t('gr.tip.discardOnly'), tone: 'dim' as const };
    return { what: play.targets ? t(view.teams ? 'gr.tip.attackTeam' : 'gr.tip.attack') : t('gr.tip.play'), tone: 'dim' as const };
  })();

  return (
    <MyAreaFrame bottomInset={bottomInset} compact={compact} shake={shake} frozen={view.counter?.team === side.id}>
      <MyHead
        seat={me.seat}
        meta={meta}
        active={view.phase === 'play' && view.turn === me.seat}
        timer={canCoup || deciding ? null : timer}
        dealer={view.dealer === me.seat}
        compact={compact}
        line={
          <>
            <Chip icon={status.icon} tone={status.tone} text={status.text} />
            {view.teams && (
              <Txt variant="caption" tone="faint" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('gr.yourTeam')}
              </Txt>
            )}
          </>
        }
        right={
          <View style={{ alignItems: 'flex-end' }}>
            <Txt variant="display" size={compact ? 26 : 30} tone="gold">
              {side.total}
            </Txt>
            {view.target ? (
              <Txt variant="caption" tone="faint" style={{ marginTop: -4 }}>
                / {view.target}
              </Txt>
            ) : null}
          </View>
        }
      />

      <MyRoad side={side} trip={view.trip} event={event} you={me.seat} compact={compact} t={t} onPlay={roadOpen ? onRoad : undefined} onLook={onLook} />

      <View style={[styles.myCards, { minHeight: cardWidth * 1.4 + 18 }]}>
        <Hand
          cards={view.hand}
          width={cardWidth}
          maxWidth={width - space.xl * 2}
          previous={previous}
          picked={picked?.id ?? null}
          lift={acting ? (c) => playable.has(c.id) : undefined}
          glow={(c) => (coupCard && c.id === coupCard.id ? 'gold' : picked?.id === c.id ? (blocked.has(c.id) ? 'coral' : 'gold') : null)}
          exitTo={(c) => place(exitTo(c))}
          onPress={(c) => (coupCard && c.id === coupCard.id ? onCoup() : onTap(c))}
        />
        {fx && <Stamp key={fx.id} id={fx.id} text={fx.text} tone={stampTone(p, ACCENT[fx.tone])} size={28} />}
      </View>

      <View style={[styles.controls, { minHeight: compact ? 92 : 104 }]}>
        {canCoup ? (
          <Animated.View key="coup" entering={ZoomIn.springify()} exiting={FadeOutDown.duration(160)}>
            <Button label={secondsLeft !== null ? `${t('gr.coup')} · ${secondsLeft}` : t('gr.coup')} icon="shield" onPress={onCoup} />
          </Animated.View>
        ) : deciding ? (
          <Animated.View key="extend" entering={ZoomIn.springify()} exiting={FadeOutDown.duration(160)} style={{ gap: 8 }}>
            <View style={{ gap: 2 }}>
              <Txt variant="label" size={15} align="center">
                {t('gr.ext.title', { km: view.trip })}
              </Txt>
              <Txt variant="caption" size={12} tone="dim" align="center" style={{ lineHeight: 16 }}>
                {t(view.teams ? 'gr.ext.textTeam' : 'gr.ext.text', { full: gr.FULL_TRIP_KM, pts: gr.EXTENSION_POINTS })}
              </Txt>
            </View>
            <View style={{ flexDirection: 'row', gap: space.md }}>
              <Button style={{ flex: 1 }} size="md" variant="secondary" label={t('gr.ext.stop')} icon="flag" onPress={() => onExtend(false)} />
              <Button
                style={{ flex: 1 }}
                size="md"
                label={secondsLeft !== null ? `${t('gr.ext.go')} · ${secondsLeft}` : t('gr.ext.go')}
                icon="car"
                onPress={() => onExtend(true)}
              />
            </View>
          </Animated.View>
        ) : picked && tip ? (
          <CardTip card={picked} what={tip.what} tone={tip.tone} />
        ) : look ? (
          <CardTip card={look.card} what={look.text} tone="dim" onClose={onCloseLook} />
        ) : acting ? (
          <Animated.View key="hint" entering={FadeInDown.duration(260)} exiting={FadeOutDown.duration(160)}>
            <Txt variant="caption" tone="dim" align="center" style={{ minHeight: 18 }}>
              {view.playable.length ? t('gr.tip.pick') : t('gr.tip.nothing')}
            </Txt>
          </Animated.View>
        ) : (
          <EmoteControl onEmote={onEmote} />
        )}
      </View>
    </MyAreaFrame>
  );
}

// ───────────────────────────── end of a hand ─────────────────────────────

const SCORE_LINES: (keyof gr.HandScore)[] = ['km', 'safeties', 'allSafeties', 'coups', 'trip', 'delayed', 'safeTrip', 'shutout', 'extension'];

/** Between two hands: what each road earned, line by line, and the totals racing toward the target. */
function HandSheet({
  visible,
  view,
  rows,
  seats,
  you,
  sideName,
  timer,
  pending,
  t,
  onNext,
}: {
  visible: boolean;
  view: View_;
  rows: Side[];
  seats: SeatMeta[];
  you: SeatId | null;
  sideName: (id: number) => string;
  timer: Timer | null;
  pending: boolean;
  t: T;
  onNext: () => void;
}) {
  const p = usePalette();
  const iAmReady = !!you && view.ready.includes(you);
  const secondsLeft = useSecondsLeft(timer, iAmReady);
  return (
    <Sheet visible={visible}>
      <Txt variant="title" align="center" style={{ marginBottom: space.md }}>
        {t('gr.handTitle', { n: view.handNo })}
      </Txt>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: space.lg }}>
        {rows.map((side, k) => {
          const hs = side.handScore;
          const ready = side.seats.every((s) => view.ready.includes(s));
          return (
            <Animated.View
              key={side.id}
              entering={FadeInDown.delay(k * 80).duration(280)}
              style={[styles.handRow, k > 0 && { borderTopWidth: 1.5, borderTopColor: p.rule, paddingTop: space.md }]}
            >
              <View style={styles.handHead}>
                <View>
                  <SideAvatars side={side} seats={seats} size={32} />
                  {ready && (
                    <Animated.View entering={ZoomIn.springify()} style={[styles.readyBadge, { backgroundColor: p.fills.mint.fill }]}>
                      <Icon name="check" size={10} color={p.fills.mint.on} strokeWidth={3} />
                    </Animated.View>
                  )}
                </View>
                <Txt variant="label" numberOfLines={1} style={{ flex: 1 }}>
                  {sideName(side.id)}
                </Txt>
                <Txt variant="label" style={{ color: p.fills.gold.ink }}>
                  +{hs?.total ?? 0}
                </Txt>
                <Txt variant="number" style={{ minWidth: 52, textAlign: 'right' }}>
                  {side.total}
                </Txt>
              </View>
              {hs && (
                <View style={styles.lines}>
                  {SCORE_LINES.filter((l) => hs[l] > 0).map((l) => (
                    <View key={l} style={styles.line}>
                      <Txt variant="caption" tone="dim" style={{ flex: 1 }}>
                        {t(`gr.score.${l}` as TKey)}
                      </Txt>
                      <Txt variant="caption" tone="dim">
                        {hs[l]}
                      </Txt>
                    </View>
                  ))}
                </View>
              )}
              {view.target > 0 && <Progress value={side.total / view.target} delay={250 + k * 80} />}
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

const styles = StyleSheet.create({
  table: {
    flex: 1,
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
  seatRoad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  teamDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  badge: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kmTrack: {
    overflow: 'hidden',
    alignSelf: 'stretch',
  },
  kmTick: {
    position: 'absolute',
    top: 0,
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  road: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  miniChip: {
    paddingHorizontal: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    marginLeft: 2,
  },
  myCards: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  controls: {
    minHeight: CONTROLS_HEIGHT + 24,
    justifyContent: 'flex-end',
  },
  ring: {
    position: 'absolute',
    borderWidth: 2.5,
  },
  tip: {
    flexDirection: 'row',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingRight: space.md,
    overflow: 'hidden',
  },
  tipStripe: {
    width: 5,
  },
  tipHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  tipType: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  tipWhat: {
    flexDirection: 'row',
    gap: 5,
    alignItems: 'flex-start',
    paddingTop: 1,
  },
  spotWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  spot: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    width: 300,
    height: 300,
  },
  spotTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderBottomWidth: 3,
  },
  spotCaption: {
    paddingHorizontal: space.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    maxWidth: 280,
  },
  handRow: {
    gap: space.sm,
  },
  handHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  lines: {
    gap: 2,
    paddingLeft: 44,
  },
  line: {
    flexDirection: 'row',
  },
  readyBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
