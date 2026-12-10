import { describe, expect, it } from 'vitest';
import type { Card, SeatId } from '@atout/engine';
import { RANKS, SUITS, buildDeck, rankValue, runAction, runStart, seededRandom, shuffle } from '@atout/engine';
import { ramiMission as game } from './index';
import { MISSIONS, missionById } from './missions';
import { findMission, missingFor } from './plan';
import { addEnds, arrangeRun, canSet, createState, groupFor, isWild, newDeck, sortHand } from './rules';
import type { Meld, Mission, Req, RmAction, RmEvent, RmState } from './types';
import { MAX_RESHUFFLES, ROUND_SUMMARY_MS } from './types';

const ALL = newDeck(6);
function card(id: string): Card {
  const c = ALL.find((x) => x.id === id);
  if (!c) throw new Error(`no card ${id}`);
  return c;
}
const cards = (ids: string[]) => ids.map(card);
const mission = (id: string) => missionById(id)!;

const SEATS = ['a', 'b', 'c'];

/**
 * A started game: "a" deals, so "b" plays first, then "c", then "a". No bonus
 * card in the way: b holds m01 (two sets of 3), c m02 (a set of 4), a m03.
 */
function started({ seats = SEATS, missions = 7 }: { seats?: string[]; missions?: number } = {}) {
  const state = createState(seats, { missions }, seededRandom(1));
  state.dealer = 0;
  state.missionDeck = MISSIONS.filter((m) => !m.prime)
    .map((m) => m.id)
    .reverse();
  const r = runStart(game, state, seededRandom(2));
  return { state: r.state, events: r.steps.map((st) => st.event) };
}

const player = (s: RmState, seat: string) => s.players.find((p) => p.seat === seat)!;
const handIds = (s: RmState, seat: string) => player(s, seat).hand.map((c) => c.id);
const types = (events: RmEvent[]) => events.map((e) => e.type);
const topId = (s: RmState) => s.discard[s.discard.length - 1]?.id;

/** Takes a card from wherever it is. */
function takeCard(s: RmState, id: string): Card {
  for (const pile of [s.deck, s.discard, ...s.players.map((p) => p.hand), ...s.melds.map((m) => m.cards)]) {
    const k = pile.findIndex((c) => c.id === id);
    if (k >= 0) return pile.splice(k, 1)[0];
  }
  throw new Error(`${id} is not available`);
}

/** Gives `seat` exactly these cards; its old cards go to the bottom of the deck. Every card still exists once. */
function give(s: RmState, seat: string, ids: string[]) {
  const p = player(s, seat);
  const taken = ids.map((id) => takeCard(s, id));
  s.deck.unshift(...p.hand);
  p.hand = taken;
}

/** Puts these cards on top of the deck: the first id is drawn first. */
function stack(s: RmState, ids: string[]) {
  const taken = ids.map((id) => takeCard(s, id));
  s.deck.push(...taken.reverse());
}

function topUp(s: RmState, id: string) {
  s.discard.push(takeCard(s, id));
}

/** `seat` now holds mission `id` (its old one goes back under the mission deck). */
function setMission(s: RmState, seat: string, id: string) {
  const p = player(s, seat);
  s.missionDeck = s.missionDeck.filter((m) => m !== id);
  if (p.mission && p.mission !== id) s.missionDeck.unshift(p.mission);
  p.mission = id;
}

function turnOf(s: RmState, seat: string, step: 'draw' | 'play' = 'draw') {
  s.turn = s.players.findIndex((p) => p.seat === seat);
  s.step = step;
}

function act(state: RmState, seat: string, action: RmAction) {
  const err = game.validate(state, seat, action);
  if (err) throw new Error(`${seat} ${JSON.stringify(action)}: ${err}`);
  const r = runAction(game, state, seat, action, seededRandom(3));
  return { state: r.state, events: r.steps.map((st) => st.event) };
}

/** Lays an already laid-looking meld on the table for `owner` (for tests that start mid-round). */
function putMeld(s: RmState, owner: string, shape: Omit<Meld, 'id' | 'owner' | 'cards'>, ids: string[]): Meld {
  const meld: Meld = { id: `meld${s.nextMeld++}`, owner, ...shape, cards: ids.map((id) => takeCard(s, id)) };
  s.melds.push(meld);
  return meld;
}

/** b holds this mission and these cards, has drawn, and may play. */
function bReady(missionId: string, ids: string[], opts: { missions?: number; seats?: string[] } = {}) {
  const { state } = started(opts);
  setMission(state, 'b', missionId);
  give(state, 'b', ids);
  turnOf(state, 'b', 'play');
  return state;
}

describe('cards', () => {
  it('uses two decks with jokers up to 5 players, three from 6', () => {
    expect(newDeck(2)).toHaveLength(108);
    expect(newDeck(5)).toHaveLength(108);
    expect(newDeck(6)).toHaveLength(162);
    expect(new Set(newDeck(6).map((c) => c.id)).size).toBe(162);
    expect(newDeck(2).filter((c) => c.kind === 'joker')).toHaveLength(4);
  });

  it('2s and jokers are wild, nothing else', () => {
    expect(['2H.0', '2S.1', 'JK0'].map((id) => isWild(card(id)))).toEqual([true, true, true]);
    expect(['AH.0', '3S.0', 'KD.0'].map((id) => isWild(card(id)))).toEqual([false, false, false]);
  });

  it('sorts a hand by suit then rank, Aces high, wilds last', () => {
    expect(sortHand(cards(['JK0', '2H.0', 'AH.0', '3H.0', 'KS.0', '10C.0', '2S.0'])).map((c) => c.id)).toEqual([
      'KS.0',
      '3H.0',
      'AH.0',
      '10C.0',
      '2S.0',
      '2H.0',
      'JK0',
    ]);
  });
});

describe('requirements', () => {
  const ids = (shape: { cards: Card[] } | null) => shape?.cards.map((c) => c.id);

  it('sets: at least `size` cards of one rank (the rank given, if any), wilds welcome, one natural at least', () => {
    const kings: Req = { kind: 'set', size: 3, rank: 'K' };
    expect(groupFor(cards(['KH.0', 'KS.0', 'KD.1']), kings)).toMatchObject({ kind: 'set', rank: 'K', suit: null });
    expect(groupFor(cards(['KH.0', '2C.0', 'KS.0']), kings)).not.toBeNull();
    expect(groupFor(cards(['KH.0', 'JK0', 'JK1']), kings)).not.toBeNull();
    expect(groupFor(cards(['KH.0', 'KS.0', 'QD.0']), kings)).toBeNull();
    expect(groupFor(cards(['QH.0', 'QS.0', 'QD.0']), kings)).toBeNull();
    const four: Req = { kind: 'set', size: 4 };
    expect(groupFor(cards(['5H.0', '5S.0', '5D.0']), four)).toBeNull();
    expect(groupFor(cards(['5H.0', '5S.0', '5D.0', '5C.0', '5H.1']), four)).not.toBeNull();
    expect(groupFor(cards(['2H.0', '2S.0', 'JK0', 'JK1']), four)).toBeNull();
    // Naturals first, wilds last.
    expect(ids(groupFor(cards(['JK0', '5D.0', '5S.0', '5H.0']), four))).toEqual(['5S.0', '5H.0', '5D.0', 'JK0']);
  });

  it('runs in one suit: consecutive, one suit, wilds fill gaps', () => {
    const run: Req = { kind: 'run', length: 4, suit: 'same' };
    const laid = groupFor(cards(['8H.0', '5H.0', '7H.0', '6H.0']), run);
    expect(laid).toMatchObject({ kind: 'run', suit: 'hearts', start: 5, rank: null });
    expect(ids(laid)).toEqual(['5H.0', '6H.0', '7H.0', '8H.0']);
    expect(groupFor(cards(['5H.0', '6H.0', '7S.0', '8H.0']), run)).toBeNull();
    expect(ids(groupFor(cards(['8H.0', '2C.0', '5H.0', '7H.0']), run))).toEqual(['5H.0', '2C.0', '7H.0', '8H.0']);
    expect(groupFor(cards(['5H.0', '6H.0', '7H.0']), run)).toBeNull();
    expect(groupFor(cards(['5H.0', '6H.0', '7H.0', '8H.0', '9H.0']), run)).toMatchObject({ start: 5 });
    expect(groupFor(cards(['5H.0', '6H.0', '8H.0', '9H.0']), run)).toBeNull();
  });

  it('mixed runs take any suits', () => {
    const run: Req = { kind: 'run', length: 6, suit: 'any' };
    expect(groupFor(cards(['5H.0', '6S.0', '7D.0', '8C.0', '9H.1', '10S.0']), run)).toMatchObject({ suit: null, start: 5 });
    expect(groupFor(cards(['5H.0', '6S.0', '7D.0', '8C.0', '9H.1', 'JS.0']), run)).toBeNull();
  });

  it('runs in a given suit: every natural in that suit, wilds of any suit', () => {
    const run: Req = { kind: 'run', length: 5, suit: 'diamonds' };
    expect(groupFor(cards(['5D.0', '6D.0', '7D.0', '8D.0', '9D.0']), run)).toMatchObject({ suit: 'diamonds', start: 5 });
    expect(groupFor(cards(['5H.0', '6H.0', '7H.0', '8H.0', '9H.0']), run)).toBeNull();
    expect(groupFor(cards(['5D.0', '6D.0', '2S.0', '8D.0', '9D.0']), run)).toMatchObject({ suit: 'diamonds', start: 5 });
  });

  it('imposed runs: exactly those ranks in that suit', () => {
    const [eight] = mission('m35').reqs;
    expect(groupFor(cards(['8S.0', '9S.0', '10S.0', 'JS.0']), eight)).toMatchObject({ suit: 'spades', start: 8 });
    expect(groupFor(cards(['8S.0', '9S.0', 'JK0', 'JS.0']), eight)).toMatchObject({ start: 8 });
    expect(groupFor(cards(['9S.0', '10S.0', 'JS.0', 'QS.0']), eight)).toBeNull();
    expect(groupFor(cards(['8S.0', '9S.0', '10S.0', 'JS.0', 'QS.0']), eight)).toBeNull();
    expect(groupFor(cards(['8H.0', '9H.0', '10H.0', 'JH.0']), eight)).toBeNull();
    // A 2 3 4 of diamonds: the Ace is low, and the 2 there is a wild standing for 2.
    const [low] = mission('m38').reqs;
    const aceLow = groupFor(cards(['3D.0', 'AD.0', '4D.0', '2D.0']), low);
    expect(aceLow).toMatchObject({ suit: 'diamonds', start: 1 });
    expect(ids(aceLow)).toEqual(['AD.0', '2D.0', '3D.0', '4D.0']);
    expect(groupFor(cards(['AD.0', '2C.0', '3D.0', '4D.0']), low)).not.toBeNull();
    expect(groupFor(cards(['AD.0', '2D.0', '3D.0', '4H.0']), low)).toBeNull();
    // 10 J Q K A of hearts: the Ace is high.
    const [high] = mission('m36').reqs;
    const aceHigh = groupFor(cards(['AH.0', 'KH.0', '10H.0', 'QH.0', 'JH.0']), high);
    expect(aceHigh).toMatchObject({ suit: 'hearts', start: 10 });
    expect(ids(aceHigh)).toEqual(['10H.0', 'JH.0', 'QH.0', 'KH.0', 'AH.0']);
  });

  it('Aces are low or high, never around the corner', () => {
    expect(arrangeRun(cards(['QH.0', 'KH.0', 'AH.0', 'JH.0']), 'same')).toMatchObject({ start: 11, suit: 'hearts' });
    expect(arrangeRun(cards(['AH.0', '3H.0', '4H.0', '5H.0']), 'same')).toBeNull();
    expect(arrangeRun(cards(['AH.0', '2C.0', '3H.0', '4H.0']), 'same')).toMatchObject({ start: 1 });
    expect(arrangeRun(cards(['KH.0', 'AH.0', '3H.0', 'JK0']), 'same')).toBeNull();
    expect(arrangeRun(cards(['KH.0', 'AH.0', 'JK0']), 'same')!.cards.map((c) => c.id)).toEqual(['JK0', 'KH.0', 'AH.0']);
  });

  it('wilds extend a run: at the high end by default, low when the high end is past an Ace', () => {
    expect(arrangeRun(cards(['JK0', '5H.0', '6H.0', '7H.0']), 'same')!.cards.map((c) => c.id)).toEqual(['5H.0', '6H.0', '7H.0', 'JK0']);
    expect(arrangeRun(cards(['QH.0', 'KH.0', 'AH.0', 'JK0']), 'same')!.cards.map((c) => c.id)).toEqual(['JK0', 'QH.0', 'KH.0', 'AH.0']);
    expect(arrangeRun(cards(['AH.0', 'JK0', 'JK1']), 'any')).toMatchObject({ start: 1 });
  });

  it('a 2 is always wild, and a group needs a natural', () => {
    // 2 3 4 5 of hearts: the 2 stands for the 6.
    expect(arrangeRun(cards(['2H.0', '3H.0', '4H.0', '5H.0']), 'same')!.cards.map((c) => c.id)).toEqual(['3H.0', '4H.0', '5H.0', '2H.0']);
    expect(arrangeRun(cards(['2H.0', '2S.0', 'JK0', 'JK1']), 'any')).toBeNull();
    expect(canSet(cards(['7H.0', '7S.0', 'JK0']))).toBe(true);
    expect(canSet(cards(['7H.0', '7S.0']))).toBe(false);
    expect(canSet(cards(['7H.0', '8S.0', 'JK0']))).toBe(false);
    expect(canSet(cards(['2H.0', '2S.0', 'JK0']))).toBe(false);
  });

  it('addEnds: where a card fits on a meld', () => {
    const run: Meld = { id: 'x', owner: 'a', kind: 'run', rank: null, suit: 'hearts', start: 5, cards: cards(['5H.0', '6H.0', '7H.0', '8H.0']) };
    expect(addEnds(run, card('4H.0'))).toEqual(['low']);
    expect(addEnds(run, card('9H.0'))).toEqual(['high']);
    expect(addEnds(run, card('9S.0'))).toEqual([]);
    expect(addEnds(run, card('JK0'))).toEqual(['low', 'high']);
    expect(addEnds(run, card('2S.0'))).toEqual(['low', 'high']);
    expect(addEnds({ ...run, suit: null }, card('9S.0'))).toEqual(['high']);
    const low: Meld = { ...run, start: 1, cards: cards(['AH.0', '2C.0', '3H.0', '4H.0']) };
    expect(addEnds(low, card('JK0'))).toEqual(['high']);
    expect(addEnds(low, card('AH.1'))).toEqual([]);
    const high: Meld = { ...run, start: 11, cards: cards(['JH.0', 'QH.0', 'KH.0', 'AH.0']) };
    expect(addEnds(high, card('JK0'))).toEqual(['low']);
    expect(addEnds(high, card('10H.0'))).toEqual(['low']);
    const set: Meld = { id: 'y', owner: 'a', kind: 'set', rank: 'K', suit: null, start: 0, cards: cards(['KH.0', 'KS.0', 'KD.0']) };
    expect(addEnds(set, card('KC.0'))).toEqual(['high']);
    expect(addEnds(set, card('JK0'))).toEqual(['high']);
    expect(addEnds(set, card('QC.0'))).toEqual([]);
  });
});

describe('finding a mission', () => {
  const wildsIn = (groups: string[][]) => groups.flat().filter((id) => isWild(card(id))).length;
  const hand = cards(['KH.0', 'KS.0', 'KD.0', 'KC.0', 'QH.0', 'QS.0', '2C.0', 'JK0', '5D.0']);

  it('uses as few wilds as possible and no extra card', () => {
    expect(findMission(hand, mission('m08'))).toEqual([['KH.0', 'KS.0', 'KD.0']]);
    const two = findMission(hand, mission('m01'))!;
    expect(two.map((g) => g.length)).toEqual([3, 3]);
    expect(wildsIn(two)).toBe(1);
    expect(wildsIn(findMission(hand, mission('m05'))!)).toBe(2);
    expect(wildsIn(findMission(hand, mission('m07'))!)).toBe(2);
    expect(findMission(cards(['5H.0', '6H.0', '7H.0', '8H.0', '9H.0', 'JK0', '2C.0']), mission('m14'))).toEqual([['5H.0', '6H.0', '7H.0', '8H.0', '9H.0']]);
  });

  it('leaves the cards another group needs', () => {
    // The run must be 5–8, not 6–9: the 9 of hearts belongs to the set.
    const groups = findMission(cards(['5H.0', '6H.0', '7H.0', '8H.0', '9H.0', '9S.0', '9D.0', 'JK0']), mission('m19'))!;
    expect(wildsIn(groups)).toBe(0);
    expect(groups[0].sort()).toEqual(['5H.0', '6H.0', '7H.0', '8H.0']);
    // The only 10 goes to the imposed set of 10s; the run of hearts uses a wild instead.
    const tens = findMission(cards(['10H.0', 'JH.0', 'QH.0', 'KH.0', 'JK0', 'JK1', '2C.0']), mission('m41'))!;
    expect(tens[0]).toContain('10H.0');
    expect(groupFor(cards(tens[1]), mission('m41').reqs[1])).not.toBeNull();
  });

  it('returns null when the hand cannot make it', () => {
    expect(findMission(cards(['5H.0', '9S.0', 'KD.0']), mission('m14'))).toBeNull();
    expect(findMission(cards(['5H.0', '6H.0', '7H.0', 'JK0']), mission('m14'))).toBeNull();
  });

  it('counts the cards still missing', () => {
    expect(missingFor(cards(['5H.0', '6H.0', '7H.0']), mission('m14'))).toBe(2);
    expect(missingFor(cards(['5H.0', '6H.0', '7H.0', 'JK0']), mission('m14'))).toBe(1);
    expect(missingFor(cards(['KH.0', 'KS.0', '5D.0']), mission('m02'))).toBe(2);
    expect(missingFor([], mission('m01'))).toBe(6);
    // Wilds alone don't make a group: one natural is still needed.
    expect(missingFor(cards(['JK0', 'JK1', '2C.0', '2D.0']), mission('m02'))).toBe(1);
    expect(missingFor(hand, mission('m08'))).toBe(0);
    expect(missingFor([], mission('p1'))).toBe(0);
  });
});

describe('search vs exhaustive search', () => {
  const size = (r: Req) => (r.kind === 'set' ? r.size : r.length);

  function* subsets(pool: Card[], k: number, from = 0, acc: Card[] = []): Generator<Card[]> {
    if (acc.length === k) return yield acc.slice();
    for (let i = from; i <= pool.length - (k - acc.length); i++) {
      acc.push(pool[i]);
      yield* subsets(pool, k, i + 1, acc);
      acc.pop();
    }
  }

  /** Fewest wilds over every way to lay the mission (Infinity if none). */
  function fewestWilds(hand: Card[], reqs: Req[]): number {
    if (reqs.length === 0) return 0;
    let best = Infinity;
    for (const group of subsets(hand, size(reqs[0]))) {
      if (!groupFor(group, reqs[0])) continue;
      const rest = hand.filter((c) => !group.includes(c));
      best = Math.min(best, group.filter(isWild).length + fewestWilds(rest, reqs.slice(1)));
    }
    return best;
  }

  /** A hand built around a valid laying of `m`, with a few cards dropped, wilds and noise added. */
  function nearHand(m: Mission, random: () => number, extra: number): Card[] {
    const deck = shuffle(buildDeck({ decks: 2, jokers: 2 }), random);
    const hand: Card[] = [];
    const take = (ok: (c: Card) => boolean) => {
      const k = deck.findIndex(ok);
      if (k >= 0) hand.push(deck.splice(k, 1)[0]);
    };
    const naturalRanks = RANKS.filter((r) => r !== '2');
    for (const r of m.reqs) {
      if (r.kind === 'set') {
        const rank = r.rank ?? naturalRanks[Math.floor(random() * naturalRanks.length)];
        for (let j = 0; j < r.size; j++) take((c) => c.kind === 'standard' && c.rank === rank);
      } else {
        const suit = r.suit === 'any' || r.suit === 'same' ? SUITS[Math.floor(random() * 4)] : r.suit;
        const first = r.from ? rankValue(r.from) : 1 + Math.floor(random() * (15 - r.length));
        for (let v = first; v < first + r.length; v++) {
          const rank = RANKS[(v - 1) % 13];
          take((c) => c.kind === 'standard' && c.rank === rank && (r.suit === 'any' || c.suit === suit));
        }
      }
    }
    shuffle(hand, random);
    hand.splice(0, Math.floor(random() * 3));
    for (let j = Math.floor(random() * 3); j > 0; j--) take(isWild);
    const total = m.reqs.reduce((n, r) => n + size(r), 0);
    while (hand.length < total + extra) hand.push(deck.pop()!);
    return hand;
  }

  it('findMission uses the fewest wilds, and only valid groups, on random hands', () => {
    const random = seededRandom(9);
    const missions = MISSIONS.filter((m) => !m.prime && m.reqs.reduce((n, r) => n + size(r), 0) <= 11);
    let laid = 0;
    for (let t = 0; t < 1200; t++) {
      const m = missions[t % missions.length];
      const hand = nearHand(m, random, m.reqs.length === 3 ? 0 : 1);
      const fewest = fewestWilds(hand, m.reqs);
      const groups = findMission(hand, m);
      const label = `${m.id} ${hand.map((c) => c.id).join(' ')}`;
      if (fewest === Infinity) {
        expect(groups, label).toBeNull();
        continue;
      }
      laid++;
      expect(groups, label).not.toBeNull();
      const used = groups!.flat();
      expect(new Set(used).size).toBe(used.length);
      groups!.forEach((ids, k) => {
        expect(ids).toHaveLength(size(m.reqs[k]));
        expect(groupFor(cards(ids), m.reqs[k]), label).not.toBeNull();
      });
      expect(used.filter((id) => isWild(card(id))).length, label).toBe(fewest);
    }
    expect(laid).toBeGreaterThan(600);
  });

  it('missingFor is the fewest cards to add (checked up to 2)', () => {
    const random = seededRandom(11);
    const kinds = buildDeck({ jokers: 1 });
    const missions = MISSIONS.filter((m) => !m.prime);
    for (let t = 0; t < 90; t++) {
      const m = missions[t % missions.length];
      const hand = shuffle(buildDeck({ decks: 2, jokers: 2 }), random).slice(0, 13);
      const can = (extra: Card[]) => findMission([...hand, ...extra.map((c, k) => ({ ...c, id: `extra${k}` }))], m) !== null;
      let truth = 3;
      if (can([])) truth = 0;
      else if (kinds.some((a) => can([a]))) truth = 1;
      else if (kinds.some((a, i) => kinds.slice(i).some((b) => can([a, b])))) truth = 2;
      const missing = missingFor(hand, m);
      if (truth < 3) expect(missing, `${m.id} ${hand.map((c) => c.id).join(' ')}`).toBe(truth);
      else expect(missing).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('deal', () => {
  it('hands out missions, deals 13 cards one at a time from the dealer’s left and turns up a card', () => {
    const { state, events } = started();
    expect(types(events)).toEqual(['roundStart', 'mission', 'mission', 'mission', ...Array(39).fill('draw'), 'turnUp']);
    expect(events.slice(1, 4)).toEqual([
      { type: 'mission', seat: 'b', mission: 'm01', kept: false },
      { type: 'mission', seat: 'c', mission: 'm02', kept: false },
      { type: 'mission', seat: 'a', mission: 'm03', kept: false },
    ]);
    expect(events.slice(4, 7).map((e) => (e as Extract<RmEvent, { type: 'draw' }>).seat)).toEqual(['b', 'c', 'a']);
    expect(events.slice(4, 43).every((e) => e.type === 'draw' && e.from === 'deal')).toBe(true);
    for (const seat of SEATS) expect(handIds(state, seat)).toHaveLength(13);
    expect(state.deck).toHaveLength(108 - 39 - 1);
    expect(state.discard).toHaveLength(1);
    expect(game.awaiting(state)).toEqual(['b']);
    expect(state.step).toBe('draw');
  });
});

describe('drawing', () => {
  it('draws from the stock or takes the top discard, once', () => {
    const { state } = started();
    stack(state, ['9C.0']);
    topUp(state, 'KD.1');
    const stock = act(state, 'b', { type: 'draw', from: 'stock' });
    expect(stock.events).toEqual([{ type: 'draw', seat: 'b', card: card('9C.0'), from: 'stock' }]);
    expect(handIds(stock.state, 'b')).toHaveLength(14);
    expect(stock.state.step).toBe('play');
    expect(game.validate(stock.state, 'b', { type: 'draw', from: 'stock' })).toBe('already_drew');
    const taken = act(state, 'b', { type: 'draw', from: 'discard' });
    expect(taken.events).toEqual([{ type: 'draw', seat: 'b', card: card('KD.1'), from: 'discard' }]);
    expect(handIds(taken.state, 'b')).toContain('KD.1');
    expect(player(taken.state, 'b').taken.map((c) => c.id)).toEqual(['KD.1']);
    expect(game.validate(state, 'c', { type: 'draw', from: 'stock' })).toBe('not_your_turn');
    expect(game.validate(state, 'b', { type: 'draw', from: 'table' })).toBe('malformed');
    expect(game.validate(state, 'b', { type: 'discard', card: handIds(state, 'b')[0] })).toBe('draw_first');
  });

  it('may not take the discard holding exactly one card', () => {
    const { state } = started();
    give(state, 'b', ['9C.0']);
    expect(game.validate(state, 'b', { type: 'draw', from: 'discard' })).toBe('one_card_left');
    expect(game.view(state, 'b').canTakeDiscard).toBe(false);
    expect(game.validate(state, 'b', { type: 'draw', from: 'stock' })).toBeNull();
    give(state, 'b', ['9C.0', '9D.0']);
    expect(game.view(state, 'b').canTakeDiscard).toBe(true);
    expect(game.view(state, 'c').canTakeDiscard).toBe(false);
  });

  it('may take the discard and discard it back', () => {
    const { state } = started();
    topUp(state, 'KD.1');
    let s = act(state, 'b', { type: 'draw', from: 'discard' }).state;
    const r = act(s, 'b', { type: 'discard', card: 'KD.1' });
    s = r.state;
    expect(r.events).toEqual([{ type: 'discard', seat: 'b', card: card('KD.1') }]);
    expect(topId(s)).toBe('KD.1');
    expect(game.awaiting(s)).toEqual(['c']);
    expect(s.step).toBe('draw');
  });
});

describe('laying the mission', () => {
  const groups = [
    ['8H.0', '5H.0', '7H.0', '6H.0'],
    ['QS.0', 'JK0', 'QD.0'],
  ];

  it('lays the whole mission at once, one group per requirement, in order', () => {
    const s = bReady('m19', ['5H.0', '6H.0', '7H.0', '8H.0', 'QS.0', 'QD.0', 'JK0', '9C.0']);
    expect(game.validate(s, 'b', { type: 'mission', groups: [groups[0]] })).toBe('wrong_groups');
    expect(game.validate(s, 'b', { type: 'mission', groups: [groups[1], groups[0]] })).toBe('bad_group');
    expect(game.validate(s, 'b', { type: 'mission', groups: [['5H.0', '6H.0', '7H.0', '9C.0'], groups[1]] })).toBe('bad_group');
    expect(game.validate(s, 'b', { type: 'mission', groups: [groups[0], ['QS.0', 'QD.0', '8H.0']] })).toBe('duplicate_card');
    expect(game.validate(s, 'b', { type: 'mission', groups: [groups[0], ['QS.0', 'QD.0', 'QC.0']] })).toBe('not_in_hand');
    expect(game.validate(s, 'b', { type: 'mission', groups: 'all' })).toBe('malformed');
    const r = act(s, 'b', { type: 'mission', groups });
    expect(types(r.events)).toEqual(['laid']);
    const laid = r.events[0] as Extract<RmEvent, { type: 'laid' }>;
    expect(laid).toMatchObject({ seat: 'b', mission: 'm19' });
    expect(laid.melds).toHaveLength(2);
    expect(laid.melds[0]).toMatchObject({ owner: 'b', kind: 'run', suit: 'hearts', start: 5, rank: null });
    expect(laid.melds[0].cards.map((c) => c.id)).toEqual(['5H.0', '6H.0', '7H.0', '8H.0']);
    expect(laid.melds[1]).toMatchObject({ owner: 'b', kind: 'set', rank: 'Q', suit: null });
    expect(r.state.melds).toEqual(laid.melds);
    expect(handIds(r.state, 'b')).toEqual(['9C.0']);
    expect(player(r.state, 'b')).toMatchObject({ laid: true, done: ['m19'], mission: 'm19' });
    expect(game.validate(r.state, 'b', { type: 'mission', groups })).toBe('already_laid');
    // Still b's turn: a discard ends it.
    expect(game.awaiting(r.state)).toEqual(['b']);
  });

  it('must draw first', () => {
    const s = bReady('m19', ['5H.0', '6H.0', '7H.0', '8H.0', 'QS.0', 'QD.0', 'JK0', '9C.0']);
    s.step = 'draw';
    expect(game.validate(s, 'b', { type: 'mission', groups })).toBe('draw_first');
  });

  it('an imposed run becomes an ordinary run of its suit', () => {
    const s = bReady('m35', ['8S.0', '9S.0', 'JK0', 'JS.0', '5C.0']);
    const r = act(s, 'b', { type: 'mission', groups: [['8S.0', '9S.0', 'JK0', 'JS.0']] });
    const meld = r.state.melds[0];
    expect(meld).toMatchObject({ kind: 'run', suit: 'spades', start: 8 });
    expect(addEnds(meld, card('QS.0'))).toEqual(['high']);
    expect(addEnds(meld, card('7S.0'))).toEqual(['low']);
  });
});

describe('after the mission', () => {
  /** c laid a run of hearts 5–8 (meld1); a holds m02 (a set of 4); it is a's turn to play. */
  function table() {
    const { state } = started();
    setMission(state, 'c', 'm13');
    player(state, 'c').laid = true;
    player(state, 'c').done = ['m13'];
    putMeld(state, 'c', { kind: 'run', rank: null, suit: 'hearts', start: 5 }, ['5H.0', '6H.0', '7H.0', '8H.0']);
    setMission(state, 'a', 'm02');
    give(state, 'a', ['KH.0', 'KS.0', 'KD.0', 'JK0', '9H.0', '4H.0', '7S.0', '7D.0', '2C.0', 'QC.0']);
    turnOf(state, 'a', 'play');
    return state;
  }

  it('adds and lays sets only once the mission is down', () => {
    const s = table();
    expect(game.validate(s, 'a', { type: 'add', card: '9H.0', meld: 'meld1' })).toBe('lay_mission_first');
    expect(game.validate(s, 'a', { type: 'set', cards: ['7S.0', '7D.0', '2C.0'] })).toBe('lay_mission_first');
    const r = act(s, 'a', { type: 'mission', groups: [['KH.0', 'KS.0', 'KD.0', 'JK0']] });
    // Then, in the same turn: on anyone's meld, and new sets.
    const added = act(r.state, 'a', { type: 'add', card: '9H.0', meld: 'meld1' });
    expect(added.events).toEqual([{ type: 'add', seat: 'a', card: card('9H.0'), meld: added.state.melds[0] }]);
    expect(added.state.melds[0].cards.map((c) => c.id)).toEqual(['5H.0', '6H.0', '7H.0', '8H.0', '9H.0']);
    expect(added.state.melds[0].owner).toBe('c');
    const set = act(added.state, 'a', { type: 'set', cards: ['7S.0', '7D.0', '2C.0'] });
    expect(types(set.events)).toEqual(['set']);
    expect(set.state.melds[2]).toMatchObject({ owner: 'a', kind: 'set', rank: '7' });
    expect(game.validate(set.state, 'a', { type: 'set', cards: ['QC.0', '4H.0', '2C.0'] })).toBe('not_in_hand');
    expect(game.validate(set.state, 'a', { type: 'set', cards: ['QC.0', '4H.0'] })).toBe('bad_set');
  });

  it('adds at the right end of a run, a wild where asked, never past an Ace', () => {
    const s = act(table(), 'a', { type: 'mission', groups: [['KH.0', 'KS.0', 'KD.0', 'JK0']] }).state;
    const low = act(s, 'a', { type: 'add', card: '4H.0', meld: 'meld1' }).state;
    expect(low.melds[0]).toMatchObject({ start: 4 });
    expect(low.melds[0].cards[0].id).toBe('4H.0');
    expect(game.validate(s, 'a', { type: 'add', card: '7S.0', meld: 'meld1' })).toBe('cannot_add');
    expect(game.validate(s, 'a', { type: 'add', card: '9H.0', meld: 'meld1', end: 'low' })).toBe('bad_end');
    expect(game.validate(s, 'a', { type: 'add', card: '9H.0', meld: 'nope' })).toBe('no_meld');
    expect(game.validate(s, 'a', { type: 'add', card: '9H.0', meld: 'meld1', end: 'middle' })).toBe('malformed');
    // A wild goes high by default, low when asked.
    expect(act(s, 'a', { type: 'add', card: '2C.0', meld: 'meld1' }).state.melds[0]).toMatchObject({ start: 5 });
    const wildLow = act(s, 'a', { type: 'add', card: '2C.0', meld: 'meld1', end: 'low' }).state.melds[0];
    expect(wildLow).toMatchObject({ start: 4 });
    expect(wildLow.cards.map((c) => c.id)).toEqual(['2C.0', '5H.0', '6H.0', '7H.0', '8H.0']);
    // On a set, a natural of its rank or a wild (no end there).
    expect(game.validate(s, 'a', { type: 'add', card: '2C.0', meld: 'meld2', end: 'low' })).toBeNull();
    expect(game.validate(s, 'a', { type: 'add', card: 'QC.0', meld: 'meld2' })).toBe('cannot_add');
  });

  it('a run from the Ace only grows upwards, one to the Ace only downwards', () => {
    const { state } = started();
    setMission(state, 'b', 'm13');
    player(state, 'b').laid = true;
    putMeld(state, 'c', { kind: 'run', rank: null, suit: 'clubs', start: 1 }, ['AC.0', '2D.0', '3C.0', '4C.0']);
    putMeld(state, 'c', { kind: 'run', rank: null, suit: null, start: 11 }, ['JC.0', 'QD.0', 'KS.0', 'AH.0']);
    give(state, 'b', ['JK0', 'JK1', 'AC.1', '5C.0']);
    turnOf(state, 'b', 'play');
    expect(game.validate(state, 'b', { type: 'add', card: 'JK0', meld: 'meld1', end: 'low' })).toBe('bad_end');
    expect(game.validate(state, 'b', { type: 'add', card: 'AC.1', meld: 'meld1' })).toBe('cannot_add');
    expect(act(state, 'b', { type: 'add', card: 'JK0', meld: 'meld1' }).state.melds[0].cards).toHaveLength(5);
    expect(game.validate(state, 'b', { type: 'add', card: 'JK0', meld: 'meld2', end: 'high' })).toBe('bad_end');
    expect(act(state, 'b', { type: 'add', card: 'JK0', meld: 'meld2' }).state.melds[1]).toMatchObject({ start: 10 });
  });
});

describe('end of a round', () => {
  /** b laid already; c laid a run of hearts 5–8; b holds `ids` and may play. */
  function bLaid(ids: string[], seats = SEATS) {
    const { state } = started({ seats });
    setMission(state, 'b', 'm01');
    Object.assign(player(state, 'b'), { laid: true, done: ['m01'] });
    putMeld(state, seats.includes('c') ? 'c' : 'a', { kind: 'run', rank: null, suit: 'hearts', start: 5 }, ['5H.0', '6H.0', '7H.0', '8H.0']);
    give(state, 'b', ids);
    turnOf(state, 'b', 'play');
    return state;
  }

  it('going out by adding the last card', () => {
    const r = act(bLaid(['9H.0']), 'b', { type: 'add', card: '9H.0', meld: 'meld1' });
    expect(types(r.events)).toEqual(['add', 'roundEnd']);
    expect(r.events[1]).toEqual({ type: 'roundEnd', out: 'b', completed: ['b'] });
    expect(r.state.phase).toBe('roundEnd');
    expect(game.view(r.state, 'a').roundOut).toBe('b');
    expect(game.awaiting(r.state)).toEqual(SEATS);
    expect(game.timeLimit!(r.state, 'a')).toBe(ROUND_SUMMARY_MS);
  });

  it('going out by laying a set', () => {
    const r = act(bLaid(['7H.0', '7S.0', 'JK0']), 'b', { type: 'set', cards: ['7H.0', '7S.0', 'JK0'] });
    expect(types(r.events)).toEqual(['set', 'roundEnd']);
    expect(r.state.out).toBe(1);
  });

  it('going out by discarding the last card', () => {
    const r = act(bLaid(['9C.0']), 'b', { type: 'discard', card: '9C.0' });
    expect(types(r.events)).toEqual(['discard', 'roundEnd']);
    expect(r.events[1]).toMatchObject({ out: 'b' });
  });

  it('going out by laying the mission with every card', () => {
    const s = bReady('m02', ['KH.0', 'KS.0', 'KD.0', 'KC.0']);
    const r = act(s, 'b', { type: 'mission', groups: [['KH.0', 'KS.0', 'KD.0', 'KC.0']] });
    expect(types(r.events)).toEqual(['laid', 'roundEnd']);
    expect(r.events[1]).toEqual({ type: 'roundEnd', out: 'b', completed: ['b'] });
  });

  it('ends when everyone has laid their mission, right after that play', () => {
    const { state } = started({ seats: ['a', 'b'] });
    Object.assign(player(state, 'a'), { laid: true, done: ['m02'], mission: 'm02' });
    setMission(state, 'b', 'm08');
    give(state, 'b', ['KH.0', 'KS.0', 'KD.0', '9C.0', '4D.0']);
    turnOf(state, 'b', 'play');
    const r = act(state, 'b', { type: 'mission', groups: [['KH.0', 'KS.0', 'KD.0']] });
    expect(types(r.events)).toEqual(['laid', 'roundEnd']);
    expect(r.events[1]).toEqual({ type: 'roundEnd', out: null, completed: ['a', 'b'] });
    expect(r.state.phase).toBe('roundEnd');
  });

  it('rebuilds the draw pile from the discards at most 3 times, then an empty pile ends the round', () => {
    const s = bLaid(['9C.0', '4D.0']);
    s.discard.unshift(...s.deck);
    s.deck = [];
    const count = s.discard.length;
    const r = act(s, 'b', { type: 'discard', card: '9C.0' });
    expect(types(r.events)).toEqual(['discard', 'reshuffle']);
    expect(r.events[1]).toEqual({ type: 'reshuffle', count });
    expect(r.state.deck).toHaveLength(count);
    expect(r.state.discard.map((c) => c.id)).toEqual(['9C.0']);
    expect(r.state.reshuffles).toBe(1);
    expect(game.awaiting(r.state)).toEqual(['c']);

    s.reshuffles = MAX_RESHUFFLES;
    const last = act(s, 'b', { type: 'discard', card: '9C.0' });
    expect(types(last.events)).toEqual(['discard', 'roundEnd']);
    expect(last.events[1]).toEqual({ type: 'roundEnd', out: null, completed: ['b'] });
    expect(last.state.phase).toBe('roundEnd');
  });

  it('an empty pile is rebuilt when drawn from, while reshuffles are left', () => {
    const { state } = started();
    state.discard.unshift(...state.deck);
    state.deck = [];
    const r = act(state, 'b', { type: 'draw', from: 'stock' });
    expect(types(r.events)).toEqual(['reshuffle', 'draw']);
    state.reshuffles = MAX_RESHUFFLES;
    expect(game.validate(state, 'b', { type: 'draw', from: 'stock' })).toBe('empty_stock');
  });
});

describe('missions from round to round', () => {
  it('a bonus mission is completed at once and replaced', () => {
    const state = createState(SEATS, { missions: 7 }, seededRandom(1));
    state.dealer = 0;
    state.missionDeck = ['m03', 'm02', 'm01', 'p1'];
    const r = runStart(game, state, seededRandom(2));
    const events = r.steps.map((st) => st.event);
    expect(events.slice(0, 5)).toEqual([
      { type: 'roundStart', round: 1, dealer: 'a' },
      { type: 'prime', seat: 'b', mission: 'p1' },
      { type: 'mission', seat: 'b', mission: 'm01', kept: false },
      { type: 'mission', seat: 'c', mission: 'm02', kept: false },
      { type: 'mission', seat: 'a', mission: 'm03', kept: false },
    ]);
    expect(player(r.state, 'b')).toMatchObject({ mission: 'm01', done: ['p1'] });
    expect(game.view(r.state, 'a').players[1]).toMatchObject({ done: 1, mission: null });
  });

  it('a bonus mission that reaches the target wins the game at once', () => {
    const state = createState(SEATS, { missions: 3 }, seededRandom(1));
    state.dealer = 0;
    state.missionDeck = ['m03', 'm02', 'm01', 'p2'];
    player(state, 'b').done = ['m05', 'm06'];
    const r = runStart(game, state, seededRandom(2));
    expect(r.steps.map((st) => st.event)).toEqual([
      { type: 'roundStart', round: 1, dealer: 'a' },
      { type: 'prime', seat: 'b', mission: 'p2' },
      { type: 'gameEnd', winners: ['b'] },
    ]);
    expect(game.isOver(r.state)).toBe(true);
    expect(game.awaiting(r.state)).toEqual([]);
    expect(game.standings(r.state)[0]).toEqual({ seat: 'b', score: 3, place: 1 });
  });

  it('whoever laid gets a new mission next round, the others keep theirs (still secret)', () => {
    // b lays m01 and goes out; c and a keep m02 and m03.
    const s = bReady('m01', ['KH.0', 'KS.0', 'KD.0', 'QH.0', 'QS.0', 'QD.0', '9C.0']);
    let r = act(s, 'b', {
      type: 'mission',
      groups: [
        ['KH.0', 'KS.0', 'KD.0'],
        ['QH.0', 'QS.0', 'QD.0'],
      ],
    });
    expect(game.view(r.state, 'a').players[1].mission).toEqual(mission('m01'));
    expect(game.view(r.state, 'a').players[2].mission).toBeNull();
    r = act(r.state, 'b', { type: 'discard', card: '9C.0' });
    let state = r.state;
    const events: RmEvent[] = [];
    for (const seat of SEATS) {
      const step = act(state, seat, { type: 'next' });
      expect(game.validate(step.state, seat, { type: 'next' })).not.toBeNull();
      state = step.state;
      events.push(...step.events);
    }
    // The new dealer is b, so c gets its mission first.
    expect(events.slice(0, 7)).toEqual([
      { type: 'ready', seat: 'a' },
      { type: 'ready', seat: 'b' },
      { type: 'ready', seat: 'c' },
      { type: 'roundStart', round: 2, dealer: 'b' },
      { type: 'mission', seat: 'c', mission: 'm02', kept: true },
      { type: 'mission', seat: 'a', mission: 'm03', kept: true },
      { type: 'mission', seat: 'b', mission: 'm04', kept: false },
    ]);
    expect(player(state, 'b')).toMatchObject({ mission: 'm04', done: ['m01'], laid: false });
    expect(state.melds).toEqual([]);
    expect(state.deck.length + state.discard.length + state.players.reduce((n, p) => n + p.hand.length, 0)).toBe(108);
    expect(game.awaiting(state)).toEqual(['c']);
    // Secret again: nobody else sees b's new mission, nor the kept ones.
    expect(game.view(state, 'a').players.map((p) => p.mission)).toEqual([mission('m03'), null, null]);
    expect(game.redactEvent!(events[6], 'a')).toEqual({ type: 'mission', seat: 'b', mission: null, kept: false });
  });

  it('an empty mission deck is rebuilt from every mission nobody holds, completed ones included', () => {
    const s = bReady('m01', ['KH.0', 'KS.0', 'KD.0', 'QH.0', 'QS.0', 'QD.0', '9C.0']);
    let state = act(s, 'b', {
      type: 'mission',
      groups: [
        ['KH.0', 'KS.0', 'KD.0'],
        ['QH.0', 'QS.0', 'QD.0'],
      ],
    }).state;
    state = act(state, 'b', { type: 'discard', card: '9C.0' }).state;
    state.missionDeck = [];
    for (const seat of SEATS) state = act(state, seat, { type: 'next' }).state;
    const b = player(state, 'b');
    expect(state.players.map((p) => p.mission)).toEqual(['m03', b.mission, 'm02']);
    expect(['m02', 'm03']).not.toContain(b.mission);
    expect(state.missionDeck).not.toContain('m02');
    expect(state.missionDeck).not.toContain('m03');
    expect(state.missionDeck).not.toContain(b.mission);
    // Every mission nobody held went back (m01 too, though b completed it), minus what b just drew (bonus cards included).
    const drawn = [b.mission, ...b.done.slice(1)];
    expect(new Set([...state.missionDeck, ...drawn]).size).toBe(MISSIONS.length - 2);
    expect([...state.missionDeck, ...drawn]).toContain('m01');
  });

  it('the game ends the moment a player completes the target, cards in hand or not', () => {
    const s = bReady('m01', ['KH.0', 'KS.0', 'KD.0', 'QH.0', 'QS.0', 'QD.0', '9C.0', '4D.0'], { missions: 3 });
    player(s, 'b').done = ['m05', 'm06'];
    const r = act(s, 'b', {
      type: 'mission',
      groups: [
        ['KH.0', 'KS.0', 'KD.0'],
        ['QH.0', 'QS.0', 'QD.0'],
      ],
    });
    expect(types(r.events)).toEqual(['laid', 'roundEnd', 'gameEnd']);
    expect(r.events[1]).toEqual({ type: 'roundEnd', out: null, completed: ['b'] });
    expect(r.events[2]).toEqual({ type: 'gameEnd', winners: ['b'] });
    expect(r.state.phase).toBe('gameEnd');
    expect(game.isOver(r.state)).toBe(true);
    expect(game.standings(r.state)).toEqual([
      { seat: 'b', score: 3, place: 1 },
      { seat: 'a', score: 0, place: 2 },
      { seat: 'c', score: 0, place: 2 },
    ]);
  });
});

describe('secrets', () => {
  it('a view shows the viewer’s own hand and mission, never another hand or the deck', () => {
    const { state } = started();
    const view = game.view(state, 'b');
    expect(view.hand.map((c) => c.id).sort()).toEqual(handIds(state, 'b').sort());
    expect(view.hand).toEqual(sortHand(player(state, 'b').hand));
    expect(view.mission).toEqual(mission('m01'));
    expect(view.players.map((p) => p.mission)).toEqual([null, mission('m01'), null]);
    expect(view.players.map((p) => p.cards)).toEqual([13, 13, 13]);
    expect(view).toMatchObject({ target: 7, deckCount: 68, discardCount: 1, dealer: 'a', turn: 'b', step: 'draw', canTakeDiscard: true, phase: 'play' });
    const json = JSON.stringify(view);
    for (const c of [...player(state, 'a').hand, ...player(state, 'c').hand, ...state.deck]) expect(json).not.toContain(`"${c.id}"`);
    expect(json).not.toContain('m02');
    expect(json).not.toContain('m03');
    const spectator = game.view(state, null);
    expect(spectator.hand).toEqual([]);
    expect(spectator.mission).toBeNull();
    expect(spectator.players.every((p) => p.mission === null)).toBe(true);
  });

  it('redacts cards from the deal and the stock, and missions, for everyone but their owner', () => {
    const draw: RmEvent = { type: 'draw', seat: 'b', card: card('5H.0'), from: 'stock' };
    expect(game.redactEvent!(draw, 'b')).toEqual(draw);
    expect(game.redactEvent!(draw, 'a')).toEqual({ ...draw, card: null });
    expect(game.redactEvent!({ ...draw, from: 'deal' }, null)).toEqual({ ...draw, from: 'deal', card: null });
    const taken: RmEvent = { ...draw, from: 'discard' };
    expect(game.redactEvent!(taken, 'a')).toEqual(taken);
    const dealt: RmEvent = { type: 'mission', seat: 'b', mission: 'm01', kept: false };
    expect(game.redactEvent!(dealt, 'b')).toEqual(dealt);
    expect(game.redactEvent!(dealt, 'c')).toEqual({ ...dealt, mission: null });
    expect(game.redactEvent!(dealt, null)).toEqual({ ...dealt, mission: null });
    const prime: RmEvent = { type: 'prime', seat: 'b', mission: 'p1' };
    expect(game.redactEvent!(prime, 'a')).toEqual(prime);
  });
});

describe('options and pacing', () => {
  it('sanitizes the number of missions', () => {
    expect(game.defaultConfig).toEqual({ missions: 7 });
    expect(game.sanitizeConfig({ missions: 3 })).toEqual({ missions: 3 });
    expect(game.sanitizeConfig({ missions: 5 })).toEqual({ missions: 5 });
    expect(game.sanitizeConfig({ missions: 4 })).toEqual({ missions: 7 });
    expect(game.sanitizeConfig({ missions: '3' })).toEqual({ missions: 7 });
    expect(game.sanitizeConfig(null)).toEqual({ missions: 7 });
    expect(game.sanitizeConfig({})).toEqual({ missions: 7 });
  });

  it('gives each event a duration and only times the round summary', () => {
    expect(game.eventDuration!({ type: 'draw', seat: 'a', card: null, from: 'deal' })).toBe(70);
    expect(game.eventDuration!({ type: 'draw', seat: 'a', card: null, from: 'stock' })).toBe(500);
    expect(game.eventDuration!({ type: 'laid', seat: 'a', mission: 'm01', melds: [] })).toBe(1600);
    expect(game.eventDuration!({ type: 'ready', seat: 'a' })).toBe(0);
    expect(game.timeLimit!(started().state, 'b')).toBeNull();
  });

  it('rejects junk', () => {
    const { state } = started();
    expect(game.validate(state, 'b', null)).toBe('malformed');
    expect(game.validate(state, 'b', { type: 'fly' })).toBe('malformed');
    expect(game.validate(state, 'z', { type: 'draw', from: 'stock' })).toBe('not_a_player');
    expect(game.validate(state, 'b', { type: 'next' })).toBe('not_now');
  });
});

describe('bots', () => {
  const botAct = (s: RmState, seat: SeatId) => {
    const action = game.bot(s, seat, 'normal', seededRandom(5));
    expect(game.validate(s, seat, action)).toBeNull();
    return action;
  };

  it('lay their mission as soon as they can, then add what fits, then discard a natural', () => {
    const s = bReady('m19', ['5H.0', '6H.0', '7H.0', '8H.0', 'QS.0', 'QD.0', 'JK0', '9H.0', '2C.0', '10C.0']);
    const lay = botAct(s, 'b');
    expect(lay.type).toBe('mission');
    let state = act(s, 'b', lay).state;
    const add = botAct(state, 'b');
    expect(add).toMatchObject({ type: 'add', meld: 'meld1' });
    state = act(state, 'b', add).state;
    // Then the wild left goes on the table and the last natural is discarded.
    let next = botAct(state, 'b');
    while (next.type !== 'discard') {
      state = act(state, 'b', next).state;
      next = botAct(state, 'b');
    }
    expect(isWild(player(state, 'b').hand.find((c) => c.id === (next as { card: string }).card)!)).toBe(false);
  });

  it('never take the discard holding one card, and take a card that helps the mission', () => {
    const { state } = started();
    give(state, 'b', ['9C.0']);
    expect(botAct(state, 'b')).toEqual({ type: 'draw', from: 'stock' });
    setMission(state, 'b', 'm02');
    give(state, 'b', ['KH.0', 'KS.0', 'KD.0', '4C.0', '5D.0', '9S.0', 'JD.0', 'QC.0', '3H.0', '6S.0', '8D.0', '10H.0', 'AC.0']);
    topUp(state, 'KC.0');
    expect(botAct(state, 'b')).toEqual({ type: 'draw', from: 'discard' });
    topUp(state, '7H.1');
    expect(botAct(state, 'b')).toEqual({ type: 'draw', from: 'stock' });
  });

  it('say ready after a round', () => {
    const s = bReady('m02', ['KH.0', 'KS.0', 'KD.0', 'KC.0']);
    const r = act(s, 'b', { type: 'mission', groups: [['KH.0', 'KS.0', 'KD.0', 'KC.0']] });
    expect(game.bot(r.state, 'a', 'hard', seededRandom(1))).toEqual({ type: 'next' });
  });

  it('every level finds a valid action in a rigged position', () => {
    const s = bReady('m40', ['5H.0', '6S.0', '7D.0', '8C.0', '9H.0', 'JK0', '2C.0', 'KD.0', 'QD.0', 'AD.0', '3S.0', '4S.0', '10H.0', 'JS.0']);
    for (const level of ['easy', 'normal', 'hard'] as const) {
      for (let seed = 1; seed <= 5; seed++) {
        const action = game.bot(s, 'b', level, seededRandom(seed));
        expect(game.validate(s, 'b', action)).toBeNull();
      }
    }
  });
});
