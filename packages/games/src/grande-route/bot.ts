import type { BotLevel, Card, Random, SeatId } from '@atout/engine';
import { pick } from '@atout/engine';
import { HAZARD_FOR, canCoup, cardType, hasSafety, indexOf, isLimited, isRolling, kmOf, legalPlays, routeKey, sortHand, topKey, twoHundredsOf } from './rules';
import type { DistanceKey, GrAction, GrState, GrTeam, HazardKey, RemedyKey, RouteKey, SafetyKey } from './types';
import { DECK_COUNTS, HAZARDS, KM, LIMIT_KM, MAX_200, REMEDY_FOR, SAFETY_FOR, TRIP_KM } from './types';

/** Share of an easy bot's turns spent on a random legal move. */
const EASY_RANDOM = 0.5;
/** With this few cards left to draw, safeties are played for their points instead of kept for a coup fourré. */
const BANK_SAFETIES_AT = 8;
/** Hard: the no-200 bonus is not worth a slower race once a rival is this close to home. */
const SAFE_TRIP_RIVAL_KM = 700;
/** Hard, with several rivals: a side this far behind us is not worth a hazard while we can drive. */
const HARD_BEHIND_KM = 100;
/** How much a hazard hurts: a red light is fixed by any of 14 green lights, a speed limit only slows down. */
const HAZARD_BITE: Record<HazardKey, number> = { accident: 40, empty: 40, flat: 40, stop: 20, limit: 0 };

/** A legal play, with its card and key at hand. */
interface Option {
  card: Card;
  key: RouteKey;
  targets: number[] | null;
}

type Counts = Record<RouteKey, number>;

const playMove = (o: Option, target?: number): GrAction =>
  target === undefined ? { type: 'play', card: o.card.id } : { type: 'play', card: o.card.id, target };

function options(s: GrState, i: number): Option[] {
  const hand = s.players[i].hand;
  return legalPlays(s, i).map((p) => {
    const card = hand.find((c) => c.id === p.card)!;
    return { card, key: routeKey(card), targets: p.targets };
  });
}

/**
 * Copies of each card that player `i` has not seen: the whole deck minus their
 * hand and everything face up (roads and discard pile). Hard bots remember every
 * card played; this is exactly that memory.
 */
export function unseen(s: GrState, i: number): Counts {
  const left = { ...DECK_COUNTS };
  const seen = [...s.players[i].hand, ...s.discard, ...s.teams.flatMap((t) => [...t.battle, ...t.speed, ...t.distance, ...t.safeties.map((x) => x.card)])];
  for (const c of seen) left[routeKey(c)]--;
  return left;
}

/** Easy: any card played (on any side it can hit) or, less often, any card discarded. */
function randomMove(s: GrState, i: number, random: Random): GrAction {
  const plays: GrAction[] = legalPlays(s, i).flatMap((p) =>
    p.targets ? p.targets.map((target): GrAction => ({ type: 'play', card: p.card, target })) : [{ type: 'play', card: p.card }],
  );
  if (plays.length && random() < 2 / 3) return pick(plays, random);
  return { type: 'discard', card: pick(s.players[i].hand, random).id };
}

/** A distance card that would fit once the speed limit is gone. */
function bigFit(t: GrTeam, card: Card): boolean {
  const key = routeKey(card);
  if (cardType(key) !== 'distance' || KM[key as DistanceKey] <= LIMIT_KM) return false;
  return kmOf(t) + KM[key as DistanceKey] <= TRIP_KM && (key !== 'd200' || twoHundredsOf(t) < MAX_200);
}

/** Not rolling, or limited with big distances to play, and no remedy for it in hand: the safety that unblocks the side. */
function unstick(t: GrTeam, hand: Card[], opts: Option[]): Option | null {
  const need: SafetyKey[] = [];
  if (!isRolling(t)) {
    const top = topKey(t.battle);
    need.push(top !== null && cardType(top) === 'hazard' ? SAFETY_FOR[top as HazardKey] : 'priority');
  } else if (isLimited(t) && !hand.some((c) => routeKey(c) === 'unlimited') && hand.some((c) => bigFit(t, c))) {
    need.push('priority');
  }
  return opts.find((o) => need.includes(o.key as SafetyKey)) ?? null;
}

/** How much hitting side `u` with `h` is worth (0 = not worth it). The leader first, more so near the finish or ahead of us. */
function attackValue(mine: GrTeam, u: GrTeam, h: HazardKey, level: BotLevel, counts: Counts): number {
  const km = kmOf(u);
  // A speed limit only slows a side that still needs more than 50 km at a time.
  if (h === 'limit' && TRIP_KM - km <= LIMIT_KM) return 0;
  let v = 100 + km + HAZARD_BITE[h];
  if (km > kmOf(mine)) v += 100;
  if (TRIP_KM - km <= 300) v += 200;
  if (level === 'hard') {
    // The side most likely to finish: already rolling.
    if (isRolling(u)) v += 50;
    // Its remedy mostly gone: harder to fix.
    const remedy = REMEDY_FOR[h];
    v += 60 * (1 - counts[remedy] / DECK_COUNTS[remedy]);
    // Its safety still out there: the target might answer with a coup fourré.
    if (counts[SAFETY_FOR[h]] > 0) v -= 30;
  }
  return v;
}

/**
 * Hard, with several rivals: hitting a side well behind us mostly helps the
 * others, so it drives instead (unless that side is close to home or we can't drive).
 */
function worthHitting(s: GrState, mine: GrTeam, u: GrTeam, canDrive: boolean): boolean {
  if (s.teams.length <= 2 || !canDrive) return true;
  const km = kmOf(u);
  return km >= kmOf(mine) - HARD_BEHIND_KM || TRIP_KM - km <= 300;
}

function chooseAttack(s: GrState, mine: GrTeam, opts: Option[], level: BotLevel, counts: Counts): GrAction | null {
  const canDrive = opts.some((o) => cardType(o.key) === 'distance');
  let best: GrAction | null = null;
  let bestValue = 0;
  for (const o of opts) {
    if (cardType(o.key) !== 'hazard') continue;
    for (const target of o.targets ?? []) {
      if (level === 'hard' && !worthHitting(s, mine, s.teams[target], canDrive)) continue;
      const v = attackValue(mine, s.teams[target], o.key as HazardKey, level, counts);
      if (v > bestValue) {
        bestValue = v;
        best = playMove(o, target);
      }
    }
  }
  return best;
}

const kmOfCard = (c: Card) => KM[routeKey(c) as DistanceKey];

/** Can some of these distance cards (at most `max200` of them 200s) add up to exactly `km`? */
export function canComplete(km: number, cards: Card[], max200: number): boolean {
  // reach[k] = the sums some of the cards seen so far make with k 200s.
  const reach: Set<number>[] = Array.from({ length: Math.max(0, max200) + 1 }, (_, k) => new Set(k === 0 ? [0] : []));
  for (const c of cards) {
    const add = kmOfCard(c);
    const step = add === 200 ? 1 : 0;
    // Downwards, so a card is never counted twice.
    for (let k = reach.length - 1 - step; k >= 0; k--) {
      for (const sum of [...reach[k]]) if (sum + add <= km) reach[k + step].add(sum + add);
    }
  }
  return reach.some((sums) => sums.has(km));
}

/**
 * Hard: the safe-trip bonus (no 200) is worth keeping while the trip is still
 * easily reachable without them: the other distance cards in hand already cover
 * what is left, and no rival is about to finish.
 */
function keepSafeTrip(s: GrState, mine: GrTeam, hand: Card[]): boolean {
  if (twoHundredsOf(mine) > 0 || s.teams.some((t) => t !== mine && kmOf(t) > SAFE_TRIP_RIVAL_KM)) return false;
  const short = hand.filter((c) => cardType(routeKey(c)) === 'distance' && routeKey(c) !== 'd200');
  return short.reduce((sum, c) => sum + kmOfCard(c), 0) >= TRIP_KM - kmOf(mine);
}

/**
 * The farthest legal distance. Hard keeps the safe trip when it is cheap, and
 * near the end prefers a card that leaves a distance its hand can finish exactly.
 */
function chooseDistance(s: GrState, i: number, opts: Option[], level: BotLevel): GrAction | null {
  const hand = s.players[i].hand;
  const mine = s.teams[s.players[i].team];
  let distances = opts.filter((o) => cardType(o.key) === 'distance').sort((a, b) => KM[b.key as DistanceKey] - KM[a.key as DistanceKey]);
  if (!distances.length) return null;
  if (level !== 'hard') return playMove(distances[0]);
  if (keepSafeTrip(s, mine, hand) && distances.some((o) => o.key !== 'd200')) distances = distances.filter((o) => o.key !== 'd200');
  const left = TRIP_KM - kmOf(mine);
  const max200 = MAX_200 - twoHundredsOf(mine);
  const finishable = distances.find((o) => {
    const rest = hand.filter((c) => c !== o.card && cardType(routeKey(c)) === 'distance');
    return canComplete(left - KM[o.key as DistanceKey], rest, max200 - (o.key === 'd200' ? 1 : 0));
  });
  return playMove(finishable ?? distances[0]);
}

/** Safeties are kept for a coup fourré, but banked near the end (hard: also once no hazard they answer can still come). */
function chooseSafety(s: GrState, opts: Option[], level: BotLevel, counts: Counts): GrAction | null {
  const safeties = opts.filter((o) => cardType(o.key) === 'safety');
  if (!safeties.length) return null;
  if (s.deck.length <= BANK_SAFETIES_AT) return playMove(safeties[0]);
  if (level === 'hard') {
    const dead = safeties.find((o) => HAZARDS.filter((h) => SAFETY_FOR[h] === o.key).every((h) => counts[h] === 0));
    if (dead) return playMove(dead);
  }
  return null;
}

/** Worth of the first copy of a card kept in hand; further copies are worth less (see keepValue). */
const KEEP: Record<Exclude<RouteKey, 'ace' | 'tanker' | 'proof' | 'priority'>, number> = {
  d25: 10,
  d50: 20,
  d75: 30,
  d100: 40,
  d200: 55,
  accident: 32,
  empty: 32,
  flat: 32,
  stop: 26,
  limit: 16,
  repair: 28,
  fuel: 28,
  spare: 28,
  unlimited: 16,
  go: 45,
};

/**
 * How much keeping `card` is worth to player `i`; the lowest is discarded.
 * Distances keep their value (they win the race), extra copies of remedies and
 * hazards quickly lose theirs. Safeties are never discarded.
 */
function keepValue(s: GrState, i: number, card: Card, level: BotLevel, counts: Counts): number {
  const me = s.players[i];
  const mine = s.teams[me.team];
  const key = routeKey(card);
  if (cardType(key) === 'safety') return Infinity;
  const base = KEEP[key as keyof typeof KEEP];
  // Rank of this card among the same cards in hand (0 = first copy).
  const copy = me.hand.filter((c) => routeKey(c) === key).indexOf(card);
  switch (cardType(key)) {
    case 'distance': {
      const km = KM[key as DistanceKey];
      // Can never fit: past 1000 km, or a 200 beyond the two allowed.
      if (kmOf(mine) + km > TRIP_KM) return 0;
      if (key === 'd200' && copy >= MAX_200 - twoHundredsOf(mine)) return 0;
      return base + (isLimited(mine) && km <= LIMIT_KM ? 10 : 0);
    }
    case 'hazard': {
      const h = key as HazardKey;
      // Nobody left to hit with it.
      if (s.teams.every((u) => u === mine || hasSafety(u, SAFETY_FOR[h]))) return 0;
      // A hand full of attacks can't drive: each extra hazard is worth less.
      const hazards = me.hand.filter((c) => cardType(routeKey(c)) === 'hazard').length;
      return Math.max(2, base - copy * 12 - (hazards - 1) * 4);
    }
    default: {
      const r = key as RemedyKey;
      const h = HAZARD_FOR[r];
      if (hasSafety(mine, SAFETY_FOR[h])) return 0;
      // Needed right now.
      if (r === 'unlimited' ? topKey(mine.speed) === 'limit' : r === 'go' ? !isRolling(mine) && copy === 0 : topKey(mine.battle) === h) return 100;
      // Two green lights are worth keeping, more are surplus. More rivals, more attacks to recover from.
      const rivals = s.teams.length - 1;
      if (r === 'go') return copy === 0 ? base : copy === 1 ? 30 + rivals * 3 : 4;
      let v = copy === 0 ? base + (rivals - 1) * 4 : 4;
      // Holding its safety too: the hazard can be answered with it.
      if (me.hand.some((c) => routeKey(c) === SAFETY_FOR[h])) v = Math.min(v, 6);
      // Hard: most of its hazards gone, it will hardly be needed.
      if (level === 'hard') v *= 0.2 + (0.8 * counts[h]) / DECK_COUNTS[h];
      return v;
    }
  }
}

function discardMove(s: GrState, i: number, opts: Option[], level: BotLevel, counts: Counts): GrAction {
  const hand = sortHand(s.players[i].hand);
  const candidates = hand.filter((c) => cardType(routeKey(c)) !== 'safety');
  // Only safeties left: play one (always legal).
  if (!candidates.length) return playMove(opts.find((o) => cardType(o.key) === 'safety')!);
  let worst = candidates[0];
  let worstValue = Infinity;
  for (const c of candidates) {
    const v = keepValue(s, i, c, level, counts);
    if (v < worstValue) {
      worst = c;
      worstValue = v;
    }
  }
  return { type: 'discard', card: worst.id };
}

/**
 * Normal and hard: finish the trip, fix our road, end a speed limit that holds
 * back big cards, unblock with a safety, attack the leader, drive the farthest,
 * bank safeties near the end, else discard the least useful card.
 */
function bestMove(s: GrState, i: number, level: BotLevel): GrAction {
  const me = s.players[i];
  const mine = s.teams[me.team];
  const opts = options(s, i);
  const counts = unseen(s, i);
  const km = kmOf(mine);
  const find = (pred: (o: Option) => boolean) => opts.find(pred) ?? null;

  const finish = find((o) => cardType(o.key) === 'distance' && km + KM[o.key as DistanceKey] === TRIP_KM);
  if (finish) return playMove(finish);

  const top = topKey(mine.battle);
  if (top !== null && cardType(top) === 'hazard' && top !== 'stop') {
    const fix = find((o) => o.key === REMEDY_FOR[top as HazardKey]);
    if (fix) return playMove(fix);
  }
  if (!isRolling(mine)) {
    const go = find((o) => o.key === 'go');
    if (go) return playMove(go);
  }
  if (isLimited(mine) && me.hand.some((c) => bigFit(mine, c))) {
    const end = find((o) => o.key === 'unlimited');
    if (end) return playMove(end);
  }
  const safety = unstick(mine, me.hand, opts);
  if (safety) return playMove(safety);

  return (
    chooseAttack(s, mine, opts, level, counts) ??
    chooseDistance(s, i, opts, level) ??
    chooseSafety(s, opts, level, counts) ??
    discardMove(s, i, opts, level, counts)
  );
}

export function botAction(s: GrState, seat: SeatId, level: BotLevel, random: Random): GrAction {
  const i = indexOf(s, seat);
  // Every level answers an attack with a coup fourré when it can.
  if (s.phase === 'counter') return canCoup(s, i) ? { type: 'coup' } : { type: 'pass' };
  if (s.phase !== 'play') return { type: 'next' };
  if (level === 'easy' && random() < EASY_RANDOM) return randomMove(s, i, random);
  return bestMove(s, i, level);
}
