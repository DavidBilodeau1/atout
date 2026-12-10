import type { BotLevel, Card, Random, SeatId, StandardCard } from '@atout/engine';
import { pick, rankValue } from '@atout/engine';
import { findMission, missingFor, planMission } from './plan';
import { addEnds, canRebuild, canTakeDiscard, chooseEnd, indexOf, isNatural, isWild, missionOf, topDiscard } from './rules';
import type { Meld, Mission, RmAction, RmPlayer, RmState } from './types';
import { MIN_SET } from './types';

/**
 * Bots only use what their seat can see: their hand and mission, the melds,
 * the top discard, and which cards each player took from the discard pile.
 * Each call returns one action; the host calls again while the bot is awaited.
 */

/** Easy bots: chance to lay a mission they hold (each turn), to stop adding cards, to discard at random, to ignore the discard. */
const EASY_LAY = 0.75;
const EASY_STOP = 0.35;
const EASY_RANDOM_DISCARD = 0.4;
const EASY_STOCK = 0.3;

interface Spot {
  meld: Meld;
  end: 'low' | 'high';
}

const without = (cards: Card[], card: Card) => cards.filter((c) => c !== card);
const addAction = (card: Card, spot: Spot): RmAction => ({ type: 'add', card: card.id, meld: spot.meld.id, end: spot.end });
const places = (c: StandardCard) => (c.rank === 'A' ? [1, 14] : [rankValue(c.rank)]);

/** Smallest distance between two naturals in a run (an Ace counts low and high). */
function gap(a: StandardCard, b: StandardCard): number {
  let best = Infinity;
  for (const x of places(a)) for (const y of places(b)) best = Math.min(best, Math.abs(x - y));
  return best;
}

/** Where `card` can go on the table. A wild goes on a set when it can (it changes nothing there). */
function spotFor(melds: Meld[], card: Card): Spot | null {
  let found: Spot | null = null;
  for (const m of melds) {
    const ends = addEnds(m, card);
    if (ends.length === 0) continue;
    const spot = { meld: m, end: chooseEnd(ends) };
    if (!isWild(card) || m.kind === 'set') return spot;
    found ??= spot;
  }
  return found;
}

/** A run end where one wild would make `card` fit right after it. */
function bridgeFor(melds: Meld[], card: StandardCard): Spot | null {
  for (const m of melds) {
    if (m.kind !== 'run' || (m.suit !== null && m.suit !== card.suit)) continue;
    const low = m.start - 2;
    const high = m.start + m.cards.length + 1;
    if (low >= 1 && places(card).includes(low)) return { meld: m, end: 'low' };
    if (high <= 14 && places(card).includes(high)) return { meld: m, end: 'high' };
  }
  return null;
}

function byRank(cards: StandardCard[]): StandardCard[][] {
  const groups = new Map<string, StandardCard[]>();
  for (const c of cards) groups.set(c.rank, [...(groups.get(c.rank) ?? []), c]);
  return [...groups.values()];
}

/**
 * After laying (normal, hard): one card or set onto the table, aiming to empty
 * the hand. Naturals first, then new sets, then wilds where they make a set
 * or let a natural fit. Other wilds are kept for later unless they let the
 * bot go out this turn (one natural may stay: it is the discard).
 */
function shed(s: RmState, hand: Card[]): RmAction | null {
  const naturals = hand.filter(isNatural);
  const wilds = hand.filter(isWild);
  for (const c of naturals) {
    const spot = spotFor(s.melds, c);
    if (spot) return addAction(c, spot);
  }
  const groups = byRank(naturals);
  const big = groups.find((g) => g.length >= MIN_SET);
  if (big) return { type: 'set', cards: big.map((c) => c.id) };
  if (wilds.length === 0) return null;
  const pair = groups.find((g) => g.length === 2);
  if (pair) return { type: 'set', cards: [...pair, wilds[0]].map((c) => c.id) };
  const singles = groups.map((g) => g[0]);
  for (const c of singles) {
    const spot = bridgeFor(s.melds, c);
    if (spot) return addAction(wilds[0], spot);
  }
  // Each single left takes two wilds (a new set); one of them can be the discard.
  const goingOut = wilds.length >= 2 * Math.max(0, singles.length - 1);
  if (!goingOut) return null;
  if (singles.length >= 2) {
    const lowest = singles.reduce((a, b) => (rankValue(b.rank, true) < rankValue(a.rank, true) ? b : a));
    return { type: 'set', cards: [lowest, wilds[0], wilds[1]].map((c) => c.id) };
  }
  const spot = spotFor(s.melds, wilds[0]);
  return spot ? addAction(wilds[0], spot) : null;
}

/** Easy: adds whatever fits (wilds too), lays triples, and sometimes stops early. */
function easyShed(s: RmState, hand: Card[], random: Random): RmAction | null {
  if (random() < EASY_STOP) return null;
  const naturals = hand.filter(isNatural);
  for (const c of naturals) {
    const spot = spotFor(s.melds, c);
    if (spot) return addAction(c, spot);
  }
  const big = byRank(naturals).find((g) => g.length >= MIN_SET);
  if (big) return { type: 'set', cards: big.map((c) => c.id) };
  for (const c of hand.filter(isWild)) {
    const spot = spotFor(s.melds, c);
    if (spot) return addAction(c, spot);
  }
  return null;
}

/** How much `c` may help the mission later: same ranks for sets, neighbours for runs, imposed cards. */
function promise(c: StandardCard, hand: Card[], mission: Mission): number {
  let v = 0;
  const hasSets = mission.reqs.some((r) => r.kind === 'set');
  for (const r of mission.reqs) {
    if (r.kind === 'set' && r.rank === c.rank) v += 3;
    if (r.kind === 'run' && r.from !== undefined && r.suit === c.suit) {
      const first = rankValue(r.from);
      if (places(c).some((x) => x >= first && x < first + r.length)) v += 3;
    }
  }
  const runSuits = mission.reqs.flatMap((r) => (r.kind === 'run' ? [r.suit] : []));
  for (const d of hand) {
    if (d === c || !isNatural(d)) continue;
    if (hasSets && d.rank === c.rank) v += 2;
    const suited = runSuits.some((rule) => rule === 'any' || (d.suit === c.suit && (rule === 'same' || rule === c.suit)));
    if (suited) {
      const g = gap(c, d);
      if (g === 1) v += 2;
      else if (g === 2) v += 1;
    }
  }
  return v;
}

/** After laying: pairs may become sets, a natural next to a run's gap fits after a wild. */
function promiseLaid(c: StandardCard, hand: Card[], melds: Meld[]): number {
  let v = bridgeFor(melds, c) ? 2 : 0;
  for (const d of hand) if (d !== c && isNatural(d) && d.rank === c.rank) v += 2;
  return v;
}

/** Hard: would `c` help the next player? It fits a meld they can add to, or looks like what they took from the discard. */
function feeds(s: RmState, i: number, c: StandardCard): number {
  const next = s.players[(i + 1) % s.players.length];
  let v = 0;
  if (next.laid && s.melds.some((m) => addEnds(m, c).length > 0)) v += 2;
  if (next.taken.some((t) => isNatural(t) && (t.rank === c.rank || (t.suit === c.suit && gap(t, c) <= 2)))) v += 1;
  return v;
}

function compare(a: number[], b: number[]): number {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] - b[k];
  return 0;
}

/**
 * The least useful card: never a wild while a natural is left; the one whose
 * loss costs the mission least, then (hard) the one that doesn't feed the next
 * player, then the one with the fewest neighbours, the highest first.
 */
function chooseDiscard(s: RmState, i: number, level: BotLevel, random: Random): RmAction {
  const p = s.players[i];
  const naturals = p.hand.filter(isNatural);
  if (naturals.length === 0) return { type: 'discard', card: p.hand[0].id };
  if (level === 'easy' && random() < EASY_RANDOM_DISCARD) return { type: 'discard', card: pick(naturals, random).id };
  const mission = missionOf(p);
  let cost = (_c: Card) => 0;
  if (!p.laid && mission) {
    const plan = planMission(p.hand, mission, false);
    const inPlan = new Set(plan.groups.flat());
    // A card the plan doesn't use can go without changing what is missing.
    cost = (c) => (inPlan.has(c.id) ? missingFor(without(p.hand, c), mission) - plan.missing : 0);
  }
  const ranked = naturals
    .map((c) => ({
      c,
      key: [
        cost(c),
        level === 'hard' ? feeds(s, i, c) : 0,
        p.laid || !mission ? promiseLaid(c, p.hand, s.melds) : promise(c, p.hand, mission),
        -rankValue(c.rank, true),
      ],
    }))
    .sort((a, b) => compare(a.key, b.key));
  return { type: 'discard', card: ranked[0].c.id };
}

/** Is the top discard worth taking? Before laying: it brings the mission closer. After: it goes straight onto the table. */
function wantsDiscard(s: RmState, p: RmPlayer, top: Card): boolean {
  if (p.laid) {
    if (isWild(top) || spotFor(s.melds, top)) return true;
    if (!isNatural(top)) return false;
    const same = p.hand.filter((c) => isNatural(c) && c.rank === top.rank).length;
    return same >= 2 || (same >= 1 && p.hand.some(isWild));
  }
  const mission = missionOf(p);
  return !!mission && missingFor([...p.hand, top], mission) < missingFor(p.hand, mission);
}

function chooseDraw(s: RmState, i: number, level: BotLevel, random: Random): RmAction {
  const top = topDiscard(s);
  if (!top || !canTakeDiscard(s, i)) return { type: 'draw', from: 'stock' };
  if (s.deck.length === 0 && !canRebuild(s)) return { type: 'draw', from: 'discard' };
  if (level === 'easy' && random() < EASY_STOCK) return { type: 'draw', from: 'stock' };
  return { type: 'draw', from: wantsDiscard(s, s.players[i], top) ? 'discard' : 'stock' };
}

export function botAction(s: RmState, seat: SeatId, level: BotLevel, random: Random): RmAction {
  if (s.phase !== 'play') return { type: 'next' };
  const i = indexOf(s, seat);
  if (s.step === 'draw') return chooseDraw(s, i, level, random);
  const p = s.players[i];
  if (!p.laid) {
    const mission = missionOf(p);
    if (mission && !mission.prime && (level !== 'easy' || random() < EASY_LAY)) {
      const groups = findMission(p.hand, mission);
      if (groups) return { type: 'mission', groups };
    }
  } else {
    const action = level === 'easy' ? easyShed(s, p.hand, random) : shed(s, p.hand);
    if (action) return action;
  }
  return chooseDiscard(s, i, level, random);
}
