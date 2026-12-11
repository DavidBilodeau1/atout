import { describe, expect, it } from 'vitest';
import type { Card } from '@atout/engine';
import { runAction, runStart, seededRandom } from '@atout/engine';
import { canComplete, wantsExtension } from './bot';
import { grandeRoute as game } from './index';
import { canProgress, cardType, createState, deckSize, legalPlays, newDeck, routeKey, scoreSide, sortHand, tableRules } from './rules';
import type { GrAction, GrEvent, GrState, HandScore, RouteKey, TargetChoice } from './types';
import { COUNTER_MS, DECK_COUNTS, DECK_SIZE, EXTENSION_MS, FULL_TRIP_KM, HAND_SUMMARY_MS, HAZARDS } from './types';

const SEATS = ['a', 'b', 'c'];
const TEAM_SEATS = ['s0', 's1', 's2', 's3'];

/**
 * A started hand. The first seat deals, so the second plays first and has
 * already drawn: with SEATS, "b" (side 1) is on turn, then "c" (side 2), then "a" (side 0).
 * The table's deck is kept, but the trip is 1000 km unless `trip` says otherwise
 * (pass null for the table's own trip).
 */
function rigged({
  seats = SEATS,
  teams = false,
  target = 5000,
  trip = FULL_TRIP_KM,
}: { seats?: string[]; teams?: boolean; target?: TargetChoice; trip?: number | null } = {}) {
  const state = createState(seats, { target, teams }, seededRandom(1));
  state.dealer = 0;
  if (trip !== null) state.baseTrip = state.trip = trip;
  const r = runStart(game, state, seededRandom(2));
  return { state: r.state, events: r.steps.map((s) => s.event) };
}

const player = (s: GrState, seat: string) => s.players.find((p) => p.seat === seat)!;
const keys = (cards: Card[]) => cards.map(routeKey);
const types = (events: GrEvent[]) => events.map((e) => e.type);
const top = (pile: Card[]) => (pile.length ? routeKey(pile[pile.length - 1]) : null);

/** Takes a card with this key from the deck (or the discard pile, or a hand). */
function take(s: GrState, key: RouteKey): Card {
  for (const pile of [s.deck, s.discard, ...s.players.map((p) => p.hand)]) {
    const k = pile.findIndex((c) => routeKey(c) === key);
    if (k >= 0) return pile.splice(k, 1)[0];
  }
  throw new Error(`no ${key} left`);
}

/** Every hand goes back under the deck, then the seats listed get exactly these cards (the others none). */
function deal(s: GrState, hands: Record<string, RouteKey[]>) {
  for (const p of s.players) {
    s.deck.unshift(...p.hand);
    p.hand = [];
  }
  for (const [seat, cards] of Object.entries(hands)) player(s, seat).hand = cards.map((k) => take(s, k));
}

/** Puts these cards on top of the deck: the first key is drawn first. */
function stack(s: GrState, cards: RouteKey[]) {
  const taken = cards.map((k) => take(s, k));
  s.deck.push(...taken.reverse());
}

interface Road {
  battle?: RouteKey[];
  speed?: RouteKey[];
  distance?: RouteKey[];
  safeties?: RouteKey[];
  /** Safeties of the list above played as a coup fourré. */
  coups?: RouteKey[];
}

/** Sets the piles of side `team` (old cards go back under the deck). */
function road(s: GrState, team: number, piles: Road) {
  const t = s.teams[team];
  for (const pile of ['battle', 'speed', 'distance'] as const) {
    const wanted = piles[pile];
    if (!wanted) continue;
    s.deck.unshift(...t[pile]);
    t[pile] = wanted.map((k) => take(s, k));
  }
  if (piles.safeties) {
    s.deck.unshift(...t.safeties.map((x) => x.card));
    t.safeties = piles.safeties.map((k) => ({ card: take(s, k), coup: piles.coups?.includes(k) ?? false }));
  }
}

/** The draw pile runs out (its cards go to the discard pile), but for the `keep` keys left on it. */
function emptyDeck(s: GrState, keep: RouteKey[] = []) {
  const kept = keep.map((k) => take(s, k));
  s.discard.push(...s.deck.splice(0));
  s.deck = kept.reverse();
  if (!kept.length) s.deckOut = true;
}

const d100s = (n: number): RouteKey[] => Array(n).fill('d100');

function act(state: GrState, seat: string, action: GrAction) {
  const err = game.validate(state, seat, action);
  if (err) throw new Error(`${seat} ${JSON.stringify(action)}: ${err}`);
  const r = runAction(game, state, seat, action, seededRandom(3));
  return { state: r.state, events: r.steps.map((s) => s.event) };
}

const cardId = (s: GrState, seat: string, key: RouteKey) => player(s, seat).hand.find((c) => routeKey(c) === key)!.id;
const playAction = (s: GrState, seat: string, key: RouteKey, target?: number): GrAction =>
  target === undefined ? { type: 'play', card: cardId(s, seat, key) } : { type: 'play', card: cardId(s, seat, key), target };
const playKey = (s: GrState, seat: string, key: RouteKey, target?: number) => act(s, seat, playAction(s, seat, key, target));
const discardKey = (s: GrState, seat: string, key: RouteKey) => act(s, seat, { type: 'discard', card: cardId(s, seat, key) });
const playErr = (s: GrState, seat: string, key: RouteKey, target?: number) => game.validate(s, seat, playAction(s, seat, key, target));

const NO_SCORE: HandScore = { km: 0, safeties: 0, allSafeties: 0, coups: 0, trip: 0, delayed: 0, safeTrip: 0, shutout: 0, extension: 0, total: 0 };

describe('deck and cards', () => {
  it('has the 106 cards of the classic make-up, as bonus cards keyed by route', () => {
    const deck = newDeck();
    expect(deck).toHaveLength(DECK_SIZE);
    expect(new Set(deck.map((c) => c.id)).size).toBe(DECK_SIZE);
    expect(deck.every((c) => c.kind === 'bonus')).toBe(true);
    expect(deck[0].id).toBe('B:d25.0');
    for (const key of Object.keys(DECK_COUNTS) as RouteKey[]) {
      expect(deck.filter((c) => routeKey(c) === key)).toHaveLength(DECK_COUNTS[key]);
    }
  });

  it('knows the type of each card', () => {
    expect((['d25', 'd200', 'stop', 'limit', 'go', 'unlimited', 'repair', 'priority', 'ace'] as RouteKey[]).map(cardType)).toEqual([
      'distance',
      'distance',
      'hazard',
      'hazard',
      'remedy',
      'remedy',
      'remedy',
      'safety',
      'safety',
    ]);
  });

  it('sorts a hand: distances ascending, remedies (green light first), hazards, safeties', () => {
    const deck = newDeck();
    const card = (k: RouteKey) => deck.find((c) => routeKey(c) === k)!;
    const hand = (['priority', 'stop', 'd200', 'repair', 'go', 'd25', 'ace', 'flat', 'unlimited', 'd75'] as RouteKey[]).map(card);
    expect(keys(sortHand(hand))).toEqual(['d25', 'd75', 'd200', 'go', 'repair', 'unlimited', 'stop', 'flat', 'ace', 'priority']);
  });
});

describe('sides and deal', () => {
  it('deals 6 cards one at a time from the dealer’s left; the first player then draws', () => {
    const { state, events } = rigged();
    expect(types(events)).toEqual(['handStart', ...Array(19).fill('draw')]);
    expect(events[0]).toEqual({ type: 'handStart', hand: 1, dealer: 'a' });
    const draws = events.slice(1) as Extract<GrEvent, { type: 'draw' }>[];
    expect(draws.slice(0, 6).map((e) => e.seat)).toEqual(['b', 'c', 'a', 'b', 'c', 'a']);
    expect(draws.slice(0, 18).every((e) => e.source === 'deal')).toBe(true);
    expect(draws[18]).toMatchObject({ seat: 'b', source: 'turn' });
    expect(state.players.map((p) => p.hand.length)).toEqual([6, 7, 6]);
    expect(state.deck).toHaveLength(deckSize(state.counts) - 19);
    expect(state.turn).toBe(1);
    expect(state.phase).toBe('play');
    expect(game.awaiting(state)).toEqual(['b']);
  });

  it('picks a random dealer; the player on their left starts', () => {
    const dealers = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const s = runStart(game, game.setup(SEATS, game.defaultConfig, seededRandom(seed)), seededRandom(seed)).state;
      dealers.add(s.dealer);
      expect(s.turn).toBe((s.dealer + 1) % 3);
    }
    expect(dealers).toEqual(new Set([0, 1, 2]));
  });

  it('plays one side per player without teams', () => {
    const { state } = rigged({ seats: TEAM_SEATS });
    expect(state.teams.map((t) => t.seats)).toEqual([['s0'], ['s1'], ['s2'], ['s3']]);
    expect(game.view(state, 's0').teams).toBe(false);
  });

  it('pairs partners across the table with 4 or 6 players and the option on', () => {
    const four = rigged({ seats: TEAM_SEATS, teams: true }).state;
    expect(four.teams.map((t) => t.seats)).toEqual([
      ['s0', 's2'],
      ['s1', 's3'],
    ]);
    expect(four.players.map((p) => p.team)).toEqual([0, 1, 0, 1]);
    expect(game.view(four, 's0').teams).toBe(true);
    const six = rigged({ seats: ['s0', 's1', 's2', 's3', 's4', 's5'], teams: true }).state;
    expect(six.teams.map((t) => t.seats)).toEqual([
      ['s0', 's3'],
      ['s1', 's4'],
      ['s2', 's5'],
    ]);
  });

  it('ignores the team option with 3 or 5 players', () => {
    expect(rigged({ teams: true }).state.teams).toHaveLength(3);
    const five = rigged({ seats: ['s0', 's1', 's2', 's3', 's4'], teams: true }).state;
    expect(five.teams).toHaveLength(5);
    expect(game.view(five, 's0').teams).toBe(false);
  });
});

describe('what can be played', () => {
  it('distance cards need a green light', () => {
    const { state: s } = rigged();
    deal(s, { b: ['d100', 'go'] });
    expect(playErr(s, 'b', 'd100')).toBe('not_rolling');
    road(s, 1, { battle: ['go'] });
    expect(playErr(s, 'b', 'd100')).toBeNull();
    // A remedy on top is not a green light yet.
    road(s, 1, { battle: ['go', 'accident', 'repair'] });
    expect(playErr(s, 'b', 'd100')).toBe('not_rolling');
  });

  it('the emergency vehicle rolls without a green light, but not under a hazard', () => {
    const { state: s } = rigged();
    deal(s, { b: ['d100'] });
    road(s, 1, { safeties: ['priority'] });
    expect(playErr(s, 'b', 'd100')).toBeNull();
    road(s, 1, { battle: ['repair'] });
    expect(playErr(s, 'b', 'd100')).toBeNull();
    road(s, 1, { battle: ['go', 'flat'] });
    expect(playErr(s, 'b', 'd100')).toBe('not_rolling');
  });

  it('never past 1000 km, at most two 200s, and only 25 or 50 under a speed limit', () => {
    const { state: s } = rigged();
    deal(s, { b: ['d25', 'd50', 'd75', 'd100', 'd200'] });
    road(s, 1, { battle: ['go'], distance: d100s(9) });
    expect(playErr(s, 'b', 'd200')).toBe('too_far');
    expect(playErr(s, 'b', 'd100')).toBeNull();
    expect(playErr(s, 'b', 'd75')).toBeNull();
    road(s, 1, { distance: ['d200', 'd200'] });
    expect(playErr(s, 'b', 'd200')).toBe('max_200');
    road(s, 1, { distance: ['d200'] });
    expect(playErr(s, 'b', 'd200')).toBeNull();
    road(s, 1, { speed: ['limit'] });
    expect(playErr(s, 'b', 'd75')).toBe('speed_limit');
    expect(playErr(s, 'b', 'd200')).toBe('speed_limit');
    expect(playErr(s, 'b', 'd50')).toBeNull();
    expect(playErr(s, 'b', 'd25')).toBeNull();
    road(s, 1, { speed: ['limit', 'unlimited'] });
    expect(playErr(s, 'b', 'd75')).toBeNull();
  });

  it('a green light goes on nothing, a repair, fuel or spare, or a red light, not on a hazard or another green light', () => {
    const { state: s } = rigged();
    deal(s, { b: ['go'] });
    expect(playErr(s, 'b', 'go')).toBeNull();
    for (const ok of [
      ['go', 'accident', 'repair'],
      ['go', 'empty', 'fuel'],
      ['go', 'flat', 'spare'],
      ['go', 'stop'],
    ] as RouteKey[][]) {
      road(s, 1, { battle: ok });
      expect(playErr(s, 'b', 'go')).toBeNull();
    }
    for (const bad of [['go'], ['go', 'accident'], ['go', 'empty'], ['go', 'flat']] as RouteKey[][]) {
      road(s, 1, { battle: bad });
      expect(playErr(s, 'b', 'go')).toBe('cannot_go');
    }
    road(s, 1, { battle: [], safeties: ['priority'] });
    expect(playErr(s, 'b', 'go')).toBe('no_need');
  });

  it('each remedy fixes its own hazard only; the end of limit needs a speed limit', () => {
    const { state: s } = rigged();
    deal(s, { b: ['repair', 'fuel', 'spare', 'unlimited'] });
    for (const r of ['repair', 'fuel', 'spare', 'unlimited'] as RouteKey[]) expect(playErr(s, 'b', r)).toBe('nothing_to_fix');
    road(s, 1, { battle: ['go', 'accident'] });
    expect([playErr(s, 'b', 'repair'), playErr(s, 'b', 'fuel'), playErr(s, 'b', 'spare')]).toEqual([null, 'nothing_to_fix', 'nothing_to_fix']);
    road(s, 1, { battle: ['go', 'empty'] });
    expect([playErr(s, 'b', 'repair'), playErr(s, 'b', 'fuel'), playErr(s, 'b', 'spare')]).toEqual(['nothing_to_fix', null, 'nothing_to_fix']);
    road(s, 1, { battle: ['go', 'flat'] });
    expect([playErr(s, 'b', 'repair'), playErr(s, 'b', 'fuel'), playErr(s, 'b', 'spare')]).toEqual(['nothing_to_fix', 'nothing_to_fix', null]);
    road(s, 1, { speed: ['limit'] });
    expect(playErr(s, 'b', 'unlimited')).toBeNull();
    road(s, 1, { speed: ['limit', 'unlimited'] });
    expect(playErr(s, 'b', 'unlimited')).toBe('nothing_to_fix');
  });

  it('accidents, fuel and flats hit a rolling side that lacks the safety', () => {
    const { state: s } = rigged();
    deal(s, { b: ['accident', 'empty', 'flat'] });
    expect(playErr(s, 'b', 'accident')).toBe('choose_target');
    expect(playErr(s, 'b', 'accident', 1)).toBe('own_side');
    expect(playErr(s, 'b', 'accident', 0)).toBe('target_not_rolling');
    road(s, 0, { battle: ['go'] });
    for (const h of ['accident', 'empty', 'flat'] as RouteKey[]) expect(playErr(s, 'b', h, 0)).toBeNull();
    road(s, 0, { safeties: ['ace', 'tanker', 'proof'] });
    for (const h of ['accident', 'empty', 'flat'] as RouteKey[]) expect(playErr(s, 'b', h, 0)).toBe('protected');
    // The emergency vehicle rolls without a green light: it can be hit.
    road(s, 0, { battle: [], safeties: ['priority'] });
    expect(playErr(s, 'b', 'accident', 0)).toBeNull();
  });

  it('a red light goes on a green light only; the emergency vehicle protects from it', () => {
    const { state: s } = rigged();
    deal(s, { b: ['stop'] });
    road(s, 0, { battle: ['go'] });
    expect(playErr(s, 'b', 'stop', 0)).toBeNull();
    road(s, 0, { battle: ['go', 'accident', 'repair'] });
    expect(playErr(s, 'b', 'stop', 0)).toBe('target_not_rolling');
    road(s, 0, { battle: ['go', 'stop'] });
    expect(playErr(s, 'b', 'stop', 0)).toBe('target_not_rolling');
    road(s, 0, { battle: ['go'], safeties: ['priority'] });
    expect(playErr(s, 'b', 'stop', 0)).toBe('protected');
  });

  it('a speed limit goes on any side not already limited, rolling or not', () => {
    const { state: s } = rigged();
    deal(s, { b: ['limit'] });
    expect(playErr(s, 'b', 'limit', 0)).toBeNull();
    road(s, 0, { battle: ['go', 'flat'] });
    expect(playErr(s, 'b', 'limit', 0)).toBeNull();
    road(s, 0, { speed: ['limit'] });
    expect(playErr(s, 'b', 'limit', 0)).toBe('already_limited');
    road(s, 0, { speed: ['limit', 'unlimited'] });
    expect(playErr(s, 'b', 'limit', 0)).toBeNull();
    road(s, 0, { safeties: ['priority'] });
    expect(playErr(s, 'b', 'limit', 0)).toBe('protected');
  });

  it('a safety can always be played, any card discarded; targets only for hazards', () => {
    const { state: s } = rigged();
    deal(s, { b: ['ace', 'd200', 'repair', 'stop'] });
    expect(playErr(s, 'b', 'ace')).toBeNull();
    for (const k of ['ace', 'd200', 'repair', 'stop'] as RouteKey[]) expect(game.validate(s, 'b', { type: 'discard', card: cardId(s, 'b', k) })).toBeNull();
    expect(game.validate(s, 'b', { type: 'play', card: cardId(s, 'b', 'ace'), target: 0 })).toBe('no_target');
    for (const target of [5, -1, 1.5, '0']) expect(game.validate(s, 'b', { type: 'play', card: cardId(s, 'b', 'stop'), target })).toBe('bad_target');
  });

  it('rejects actions out of turn, unknown cards and malformed input', () => {
    const { state: s } = rigged();
    deal(s, { b: ['d25'], c: ['d50'] });
    expect(game.validate(s, 'c', { type: 'discard', card: cardId(s, 'c', 'd50') })).toBe('not_your_turn');
    expect(game.validate(s, 'b', { type: 'discard', card: cardId(s, 'c', 'd50') })).toBe('not_in_hand');
    expect(game.validate(s, 'b', { type: 'play' })).toBe('malformed');
    expect(game.validate(s, 'b', { type: 'jump' })).toBe('malformed');
    expect(game.validate(s, 'b', null)).toBe('malformed');
    expect(game.validate(s, 'z', { type: 'discard', card: cardId(s, 'b', 'd25') })).toBe('not_a_player');
    for (const type of ['coup', 'pass', 'next']) expect(game.validate(s, 'b', { type })).toBe('not_now');
  });

  it('lists the legal plays with the sides each hazard can hit', () => {
    const { state: s } = rigged();
    deal(s, { b: ['d100', 'go', 'stop', 'limit', 'flat', 'ace', 'repair'] });
    road(s, 0, { battle: ['go'] });
    road(s, 2, { battle: ['go'], speed: ['limit'] });
    expect(legalPlays(s, 1).map((p) => [routeKey(player(s, 'b').hand.find((c) => c.id === p.card)!), p.targets])).toEqual([
      ['go', null],
      ['stop', [0, 2]],
      ['flat', [0, 2]],
      ['limit', [0]],
      ['ace', null],
    ]);
  });
});

describe('safeties', () => {
  it('a safety clears its hazard, and its player plays again', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['ace', 'd25'] });
    road(s0, 1, { battle: ['go', 'accident'] });
    const { state: s, events } = playKey(s0, 'b', 'ace');
    expect(types(events)).toEqual(['play', 'again', 'draw']);
    expect(events[0]).toMatchObject({ type: 'play', seat: 'b', team: 1 });
    expect(keys((events[0] as Extract<GrEvent, { type: 'play' }>).cleared!)).toEqual(['accident']);
    expect(events[2]).toMatchObject({ type: 'draw', seat: 'b', source: 'turn' });
    const t = s.teams[1];
    expect(t.safeties.map((x) => [routeKey(x.card), x.coup])).toEqual([['ace', false]]);
    expect(top(t.battle)).toBe('go');
    expect(top(s.discard)).toBe('accident');
    expect(game.view(s, 'b').sides[1].rolling).toBe(true);
    expect(s.turn).toBe(1);
    expect(player(s, 'b').hand).toHaveLength(2);
  });

  it('the emergency vehicle clears a red light and a speed limit at once', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['priority'] });
    road(s0, 1, { battle: ['go', 'stop'], speed: ['limit'] });
    const { state: s, events } = playKey(s0, 'b', 'priority');
    expect(keys((events[0] as Extract<GrEvent, { type: 'play' }>).cleared!)).toEqual(['stop', 'limit']);
    expect(top(s.teams[1].battle)).toBe('go');
    expect(s.teams[1].speed).toHaveLength(0);
    const view = game.view(s, 'a').sides[1];
    expect([view.rolling, view.limited]).toEqual([true, false]);
  });

  it('a safety with nothing to clear still gives another turn', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['tanker'] });
    const { state: s, events } = playKey(s0, 'b', 'tanker');
    expect(types(events)).toEqual(['play', 'again', 'draw']);
    expect(events[0]).not.toHaveProperty('cleared');
    expect(s.turn).toBe(1);
  });
});

describe('attacks and the coup fourré', () => {
  /** "b" attacks "a" (rolling) with `hazard`; "a" holds `aHand`. */
  function attack(hazard: RouteKey, aHand: RouteKey[], aRoad: Road = { battle: ['go'] }) {
    const { state: s0 } = rigged();
    deal(s0, { a: aHand, b: [hazard, 'd25'], c: ['d50'] });
    road(s0, 0, aRoad);
    return playKey(s0, 'b', hazard, 0);
  }

  it('every attack opens a short pause for the attacked side, even when it cannot answer', () => {
    const { state: s, events } = attack('accident', ['d25']);
    expect(types(events)).toEqual(['attack']);
    expect(events[0]).toMatchObject({ type: 'attack', seat: 'b', team: 0 });
    expect(s.phase).toBe('counter');
    expect(s.turn).toBeNull();
    expect(s.counter).toMatchObject({ team: 0, by: 1, passed: [] });
    expect(top(s.teams[0].battle)).toBe('accident');
    expect(game.awaiting(s)).toEqual(['a']);
    expect(game.timeLimit!(s, 'a')).toBe(COUNTER_MS);
    expect(game.timeoutAction!(s, 'a')).toEqual({ type: 'pass' });
    expect(game.view(s, 'a').counter).toMatchObject({ team: 0, canCoup: false });
    expect(game.validate(s, 'a', { type: 'coup' })).toBe('no_safety');
    expect(game.validate(s, 'b', { type: 'pass' })).toBe('not_now');
    expect(game.validate(s, 'c', { type: 'pass' })).toBe('not_now');
    expect(game.validate(s, 'a', { type: 'discard', card: cardId(s, 'a', 'd25') })).toBe('not_your_turn');
  });

  it('once the attack passes, the hazard stays and the player after the attacker goes on', () => {
    const { state: s0 } = attack('accident', ['d25']);
    const { state: s, events } = act(s0, 'a', { type: 'pass' });
    expect(types(events)).toEqual(['noCoup', 'draw']);
    expect(events[0]).toEqual({ type: 'noCoup', team: 0 });
    expect(events[1]).toMatchObject({ seat: 'c', source: 'turn' });
    expect(s.phase).toBe('play');
    expect(s.counter).toBeNull();
    expect(s.turn).toBe(2);
    expect(top(s.teams[0].battle)).toBe('accident');
  });

  it('a coup fourré sends the hazard away; its player draws a replacement, then plays (the others are skipped)', () => {
    const { state: s0 } = attack('accident', ['ace', 'd25']);
    expect(game.view(s0, 'a').counter!.canCoup).toBe(true);
    for (const viewer of ['b', 'c', null]) expect(game.view(s0, viewer).counter!.canCoup).toBe(false);
    const { state: s, events } = act(s0, 'a', { type: 'coup' });
    expect(types(events)).toEqual(['coup', 'draw', 'draw']);
    const coup = events[0] as Extract<GrEvent, { type: 'coup' }>;
    expect([coup.seat, routeKey(coup.card), routeKey(coup.hazard), coup.team, coup.cleared]).toEqual(['a', 'ace', 'accident', 0, undefined]);
    expect(events.slice(1).map((e) => (e as Extract<GrEvent, { type: 'draw' }>).source)).toEqual(['coup', 'turn']);
    expect(s.teams[0].safeties.map((x) => [routeKey(x.card), x.coup])).toEqual([['ace', true]]);
    expect(top(s.teams[0].battle)).toBe('go');
    expect(top(s.discard)).toBe('accident');
    expect(s.phase).toBe('play');
    expect(s.turn).toBe(0);
    // 2 cards, the safety played, two drawn.
    expect(player(s, 'a').hand).toHaveLength(3);
  });

  it('an emergency vehicle played as a coup fourré on a red light also clears a speed limit', () => {
    const { state: s0 } = attack('stop', ['priority'], { battle: ['go'], speed: ['limit'] });
    const { state: s, events } = act(s0, 'a', { type: 'coup' });
    const coup = events[0] as Extract<GrEvent, { type: 'coup' }>;
    expect(routeKey(coup.hazard)).toBe('stop');
    expect(keys(coup.cleared!)).toEqual(['limit']);
    const view = game.view(s, 'a').sides[0];
    expect([view.rolling, view.limited, view.battle && routeKey(view.battle), view.speed]).toEqual([true, false, 'go', null]);
  });

  it('a speed limit can be answered too; the limit goes away', () => {
    const { state: s0 } = attack('limit', ['priority'], { battle: [] });
    const { state: s } = act(s0, 'a', { type: 'coup' });
    expect(s.teams[0].speed).toHaveLength(0);
    expect(s.teams[0].safeties[0].coup).toBe(true);
  });

  it('a coup fourré with the last card of the deck: no draw at the start of the turn', () => {
    const { state: s0 } = rigged();
    deal(s0, { a: ['ace', 'd25'], b: ['accident'] });
    road(s0, 0, { battle: ['go'] });
    emptyDeck(s0, ['d75']);
    const { state: s1 } = playKey(s0, 'b', 'accident', 0);
    const { state: s, events } = act(s1, 'a', { type: 'coup' });
    expect(types(events)).toEqual(['coup', 'draw', 'deckOut']);
    expect(s.deckOut).toBe(true);
    expect(s.turn).toBe(0);
    expect(keys(player(s, 'a').hand)).toEqual(['d25', 'd75']);
  });
});

describe('teams', () => {
  it('partners share one road and each plays from their own hand', () => {
    const { state: s0 } = rigged({ seats: TEAM_SEATS, teams: true });
    deal(s0, { s1: ['go'], s2: ['d25'], s3: ['d100'] });
    stack(s0, ['d50', 'd50', 'd50']);
    let { state: s } = playKey(s0, 's1', 'go');
    expect(game.view(s, 's3').sides[1].rolling).toBe(true);
    expect(game.view(s, 's3').mySide).toBe(1);
    s = discardKey(s, 's2', 'd25').state;
    s = playKey(s, 's3', 'd100').state;
    expect(game.view(s, 's1').sides[1].km).toBe(100);
    expect(s.teams[1].distance).toHaveLength(1);
  });

  it('a hazard never hits your partner', () => {
    const { state: s } = rigged({ seats: TEAM_SEATS, teams: true });
    deal(s, { s1: ['accident'] });
    road(s, 0, { battle: ['go'] });
    road(s, 1, { battle: ['go'] });
    expect(playErr(s, 's1', 'accident', 1)).toBe('own_side');
    expect(legalPlays(s, 1)[0].targets).toEqual([0]);
  });

  it('both partners are awaited in the pause; either may answer', () => {
    const { state: s0 } = rigged({ seats: TEAM_SEATS, teams: true });
    deal(s0, { s1: ['stop'], s0: ['d25'], s2: ['priority'] });
    road(s0, 0, { battle: ['go'] });
    const { state: s1 } = playKey(s0, 's1', 'stop', 0);
    expect(game.awaiting(s1)).toEqual(['s0', 's2']);
    expect(game.view(s1, 's2').counter!.canCoup).toBe(true);
    expect(game.view(s1, 's0').counter!.canCoup).toBe(false);
    // One partner lets it pass: nothing happens until the other answers.
    const passed = act(s1, 's0', { type: 'pass' });
    expect(passed.events).toEqual([]);
    expect(game.awaiting(passed.state)).toEqual(['s2']);
    expect(game.validate(passed.state, 's0', { type: 'pass' })).toBe('not_now');
    // The coup jumps to s2: s3 and s0 are skipped.
    const { state: s, events } = act(passed.state, 's2', { type: 'coup' });
    expect(types(events)).toEqual(['coup', 'draw', 'draw']);
    expect(s.turn).toBe(2);
    // When both pass, the player after the attacker goes on.
    const both = act(act(s1, 's2', { type: 'pass' }).state, 's0', { type: 'pass' });
    expect(types(both.events)).toEqual(['noCoup', 'draw']);
    expect(both.state.turn).toBe(2);
  });

  it('a partner who let the attack pass can no longer answer it', () => {
    const { state: s0 } = rigged({ seats: TEAM_SEATS, teams: true });
    deal(s0, { s1: ['stop'], s0: ['priority'] });
    road(s0, 0, { battle: ['go'] });
    const { state: s1 } = playKey(s0, 's1', 'stop', 0);
    const { state: s } = act(s1, 's0', { type: 'pass' });
    expect(game.validate(s, 's0', { type: 'coup' })).toBe('not_now');
    expect(game.view(s, 's0').counter!.canCoup).toBe(false);
  });
});

describe('trip and draw pile', () => {
  it('exactly 1000 km ends the hand at once', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['d100'] });
    road(s0, 1, { battle: ['go'], distance: d100s(9) });
    const { state: s, events } = playKey(s0, 'b', 'd100');
    expect(types(events)).toEqual(['play', 'trip', 'handEnd']);
    expect(events[1]).toEqual({ type: 'trip', team: 1 });
    expect(s.finished).toBe(1);
    expect(game.view(s, 'a').finished).toBe(1);
    expect(s.phase).toBe('handEnd');
    expect(s.turn).toBeNull();
  });

  it('once the draw pile is out, turns start without a draw, empty hands pass, and the hand ends when all are empty', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['d25'], c: ['d50'] });
    // Every side rolls, so a distance card in hand keeps the hand going.
    for (const team of [0, 1, 2]) road(s0, team, { battle: ['go'] });
    emptyDeck(s0, ['d75']);
    const first = discardKey(s0, 'b', 'd25');
    expect(types(first.events)).toEqual(['discard', 'draw', 'deckOut']);
    expect(first.state.deckOut).toBe(true);
    const second = discardKey(first.state, 'c', 'd50');
    expect(second.events.slice(1)).toEqual([
      { type: 'pass', seat: 'a' },
      { type: 'pass', seat: 'b' },
    ]);
    expect(second.state.turn).toBe(2);
    const last = discardKey(second.state, 'c', 'd75');
    expect(types(last.events)).toEqual(['discard', 'handEnd']);
    expect(last.state.finished).toBeNull();
    expect(last.state.teams.map((t) => t.handScore)).toEqual([NO_SCORE, NO_SCORE, NO_SCORE]);
  });
});

describe('scoring', () => {
  it('counts every bonus of a perfect hand', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['d100'] });
    road(s0, 1, { battle: ['go'], distance: d100s(9), safeties: ['ace', 'tanker', 'proof', 'priority'], coups: ['ace', 'tanker'] });
    emptyDeck(s0);
    const { state: s, events } = playKey(s0, 'b', 'd100');
    const perfect: HandScore = {
      km: 1000,
      safeties: 400,
      allSafeties: 300,
      coups: 600,
      trip: 400,
      delayed: 300,
      safeTrip: 300,
      shutout: 500,
      extension: 0,
      total: 3800,
    };
    expect(s.teams[1].handScore).toEqual(perfect);
    expect(s.teams[1].total).toBe(3800);
    expect(s.teams[0].handScore).toEqual(NO_SCORE);
    expect(events[2]).toEqual({
      type: 'handEnd',
      scores: [
        { team: 0, score: NO_SCORE, total: 0 },
        { team: 1, score: perfect, total: 3800 },
        { team: 2, score: NO_SCORE, total: 0 },
      ],
    });
  });

  it('no safe trip after a 200, no delayed action with cards left, no shutout if a rival drove', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['d200'] });
    road(s0, 1, { battle: ['go'], distance: ['d200', ...d100s(6)] });
    road(s0, 2, { distance: ['d25'], safeties: ['proof'] });
    s0.teams[2].total = 500;
    const { state: s } = playKey(s0, 'b', 'd200');
    expect(s.teams[1].handScore).toEqual({ ...NO_SCORE, km: 1000, trip: 400, total: 1400 });
    expect(s.teams[2].handScore).toEqual({ ...NO_SCORE, km: 25, safeties: 100, total: 125 });
    expect(s.teams[2].total).toBe(625);
  });

  it('a side that did not finish scores its km, safeties and coups only', () => {
    const { state: s } = rigged();
    road(s, 0, { distance: ['d75', 'd50'], safeties: ['ace', 'priority'], coups: ['priority'] });
    expect(scoreSide(s, s.teams[0])).toEqual({ ...NO_SCORE, km: 125, safeties: 200, coups: 300, total: 625 });
  });
});

describe('end of hand and of game', () => {
  /** A hand that ends with nobody scoring: the deck is out and "b" discards the last card in hand. */
  function emptyHand(target: TargetChoice, totals: number[], teams = false) {
    const seats = teams ? TEAM_SEATS : SEATS;
    const { state: s0 } = rigged({ seats, target, teams });
    deal(s0, { [seats[1]]: ['d25'] });
    emptyDeck(s0);
    s0.teams.forEach((t, k) => (t.total = totals[k]));
    return discardKey(s0, seats[1], 'd25');
  }

  it('waits for everyone, then deals a new hand: dealer moves on, roads cleared, totals kept', () => {
    const { state: s0 } = rigged();
    deal(s0, { b: ['d100'] });
    road(s0, 1, { battle: ['go'], distance: d100s(9) });
    let s = playKey(s0, 'b', 'd100').state;
    expect(s.teams[1].total).toBe(2200);
    expect(s.phase).toBe('handEnd');
    expect(game.awaiting(s)).toEqual(SEATS);
    expect(game.timeLimit!(s, 'a')).toBe(HAND_SUMMARY_MS);
    expect(game.timeoutAction!(s, 'a')).toBeNull();
    const ready = act(s, 'c', { type: 'next' });
    expect(ready.events).toEqual([{ type: 'ready', seat: 'c' }]);
    s = ready.state;
    expect(game.validate(s, 'c', { type: 'next' })).toBe('not_now');
    expect(game.awaiting(s)).toEqual(['a', 'b']);
    s = act(s, 'a', { type: 'next' }).state;
    const next = act(s, 'b', { type: 'next' });
    s = next.state;
    expect(types(next.events)).toEqual(['ready', 'handStart', ...Array(19).fill('draw')]);
    expect(next.events[1]).toEqual({ type: 'handStart', hand: 2, dealer: 'b' });
    expect(s.handNo).toBe(2);
    expect(s.turn).toBe(2);
    expect(s.teams.map((t) => t.total)).toEqual([0, 2200, 0]);
    expect(s.teams.every((t) => t.handScore === null && !t.battle.length && !t.distance.length && !t.safeties.length)).toBe(true);
    expect([s.discard.length, s.finished, s.deckOut, s.phase]).toEqual([0, null, false, 'play']);
    const ids = [...s.deck, ...s.players.flatMap((p) => p.hand)].map((c) => c.id);
    expect(ids).toHaveLength(deckSize(s.counts));
    expect(new Set(ids).size).toBe(deckSize(s.counts));
  });

  it('ends once a single side reaches the target; standings follow the side totals', () => {
    const { state: s0 } = rigged({ target: 2500 });
    deal(s0, { b: ['d100'] });
    road(s0, 1, { battle: ['go'], distance: d100s(9) });
    s0.teams[1].total = 400;
    s0.teams[0].total = 900;
    const { state: s, events } = playKey(s0, 'b', 'd100');
    expect(types(events)).toEqual(['play', 'trip', 'handEnd', 'gameEnd']);
    expect(events[3]).toEqual({ type: 'gameEnd', winners: ['b'] });
    expect(s.phase).toBe('gameEnd');
    expect(game.isOver(s)).toBe(true);
    expect(game.awaiting(s)).toEqual([]);
    expect(game.standings(s)).toEqual([
      { seat: 'b', score: 2600, place: 1 },
      { seat: 'a', score: 900, place: 2 },
      { seat: 'c', score: 0, place: 3 },
    ]);
  });

  it('partners win together', () => {
    const { state: s0 } = rigged({ seats: TEAM_SEATS, teams: true, target: 2500 });
    deal(s0, { s1: ['d100'] });
    road(s0, 1, { battle: ['go'], distance: d100s(9) });
    s0.teams[1].total = 1000;
    const { state: s } = playKey(s0, 's1', 'd100');
    expect(s.winners).toEqual(['s1', 's3']);
    expect(game.standings(s).map((x) => [x.seat, x.place])).toEqual([
      ['s1', 1],
      ['s3', 1],
      ['s0', 3],
      ['s2', 3],
    ]);
  });

  it('a tie at the top past the target plays another hand; a single leader wins', () => {
    const tie = emptyHand(2500, [3000, 3000, 0]);
    expect(types(tie.events)).toEqual(['discard', 'handEnd']);
    expect(tie.state.phase).toBe('handEnd');
    const below = emptyHand(2500, [2400, 1000, 0]);
    expect(below.state.phase).toBe('handEnd');
    const lead = emptyHand(2500, [3000, 2900, 0]);
    expect(lead.state.phase).toBe('gameEnd');
    expect(lead.state.winners).toEqual(['a']);
  });

  it('with a target of 0 the game is a single hand; tied sides share the win', () => {
    const tie = emptyHand(0, [0, 0, 0]);
    expect(tie.state.phase).toBe('gameEnd');
    expect(tie.state.winners).toEqual(['a', 'b', 'c']);
    const teams = emptyHand(0, [0, 0], true);
    expect(teams.state.winners).toEqual(['s0', 's2', 's1', 's3']);
    const { state: s0 } = rigged({ target: 0 });
    deal(s0, { b: ['d100'] });
    road(s0, 1, { battle: ['go'], distance: ['d25'] });
    const one = playKey(s0, 'b', 'd100');
    expect(one.state.phase).toBe('play');
  });
});

describe('options, timers and views', () => {
  it('sanitizes the lobby options', () => {
    expect(game.defaultConfig).toEqual({ target: 5000, teams: false });
    expect(game.sanitizeConfig({})).toEqual({ target: 5000, teams: false });
    expect(game.sanitizeConfig(null)).toEqual({ target: 5000, teams: false });
    expect(game.sanitizeConfig(7)).toEqual({ target: 5000, teams: false });
    expect(game.sanitizeConfig({ target: 2500, teams: true })).toEqual({ target: 2500, teams: true });
    expect(game.sanitizeConfig({ target: 0 })).toEqual({ target: 0, teams: false });
    expect(game.sanitizeConfig({ target: 1234, teams: 'yes' })).toEqual({ target: 5000, teams: false });
    expect(game.sanitizeConfig({ target: '2500' })).toEqual({ target: 5000, teams: false });
    expect([game.minPlayers, game.maxPlayers]).toEqual([2, 6]);
  });

  it('imposes no time limit of its own during play', () => {
    const { state: s } = rigged();
    expect(game.timeLimit!(s, 'b')).toBeNull();
    expect(game.timeoutAction!(s, 'b')).toBeNull();
  });

  it('paces the animations', () => {
    const card = newDeck()[0];
    const d = game.eventDuration!;
    expect(d({ type: 'draw', seat: 'a', card: null, source: 'deal' })).toBe(120);
    expect(d({ type: 'draw', seat: 'a', card: null, source: 'turn' })).toBe(450);
    expect(d({ type: 'draw', seat: 'a', card: null, source: 'coup' })).toBe(500);
    expect(d({ type: 'coup', seat: 'a', card, hazard: card, team: 0 })).toBe(1600);
    expect(d({ type: 'attack', seat: 'a', card, team: 0 })).toBe(900);
    expect(d({ type: 'noCoup', team: 0 })).toBe(250);
    expect(d({ type: 'ready', seat: 'a' })).toBe(0);
  });

  it('shows each player their own hand only, sorted, and the roads to everyone', () => {
    const { state: s } = rigged();
    deal(s, { a: ['stop', 'd50'], b: ['priority', 'go', 'd25'], c: ['d100'] });
    road(s, 0, { battle: ['go', 'flat'], speed: ['limit'], distance: ['d200', 'd75'], safeties: ['ace'] });
    const a = game.view(s, 'a');
    expect(keys(a.hand)).toEqual(['d50', 'stop']);
    expect(a.mySide).toBe(0);
    expect(a.players).toEqual([
      { seat: 'a', team: 0, cards: 2 },
      { seat: 'b', team: 1, cards: 3 },
      { seat: 'c', team: 2, cards: 1 },
    ]);
    expect(a.playable).toEqual([]);
    const side = a.sides[0];
    expect([routeKey(side.battle!), routeKey(side.speed!), side.km, side.twoHundreds, side.rolling, side.limited]).toEqual([
      'flat',
      'limit',
      275,
      1,
      false,
      true,
    ]);
    expect(side.distance).toHaveLength(2);
    expect(a.deckCount).toBe(s.deck.length);
    const ids = JSON.stringify(a);
    for (const c of [...player(s, 'b').hand, ...player(s, 'c').hand, ...s.deck]) expect(ids).not.toContain(`"${c.id}"`);
    const b = game.view(s, 'b');
    expect(keys(b.hand)).toEqual(['d25', 'go', 'priority']);
    expect(b.playable.map((p) => p.card)).toEqual([cardId(s, 'b', 'go'), cardId(s, 'b', 'priority')]);
    // Why the other cards can't be played, even when it isn't your turn.
    expect(a.blocked).toEqual([
      { card: cardId(s, 'a', 'stop'), reason: 'no_target' },
      { card: cardId(s, 'a', 'd50'), reason: 'not_rolling' },
    ]);
    expect(b.blocked).toEqual([{ card: cardId(s, 'b', 'd25'), reason: 'not_rolling' }]);
    const spectator = game.view(s, null);
    expect([spectator.hand, spectator.mySide, spectator.playable, spectator.blocked]).toEqual([[], null, [], []]);
  });

  it('shows a drawn card to its owner only', () => {
    const card = newDeck()[0];
    const e: GrEvent = { type: 'draw', seat: 'a', card, source: 'turn' };
    expect(game.redactEvent!(e, 'a')).toEqual(e);
    expect(game.redactEvent!(e, 'b')).toEqual({ ...e, card: null });
    expect(game.redactEvent!(e, null)).toEqual({ ...e, card: null });
    const play: GrEvent = { type: 'play', seat: 'a', card, team: 0 };
    expect(game.redactEvent!(play, 'b')).toBe(play);
  });
});

describe('bots', () => {
  const bot = (s: GrState, seat: string, level: 'easy' | 'normal' | 'hard' = 'normal') => {
    const action = game.bot(s, seat, level, seededRandom(4));
    expect(game.validate(s, seat, action)).toBeNull();
    return action;
  };
  const played = (s: GrState, seat: string, action: GrAction) =>
    action.type === 'play' || action.type === 'discard' ? [action.type, routeKey(player(s, seat).hand.find((c) => c.id === action.card)!)] : [action.type];

  it('answer an attack with a coup fourré when they can, else let it pass; then ask for the next hand', () => {
    const { state: s0 } = rigged();
    deal(s0, { a: ['ace'], b: ['accident', 'flat'] });
    road(s0, 0, { battle: ['go'] });
    const s1 = playKey(s0, 'b', 'accident', 0).state;
    for (const level of ['easy', 'normal', 'hard'] as const) expect(bot(s1, 'a', level)).toEqual({ type: 'coup' });
    const s2 = playKey(s0, 'b', 'flat', 0).state;
    for (const level of ['easy', 'normal', 'hard'] as const) expect(bot(s2, 'a', level)).toEqual({ type: 'pass' });
    const end = rigged();
    deal(end.state, { b: ['d100'] });
    road(end.state, 1, { battle: ['go'], distance: d100s(9) });
    expect(bot(playKey(end.state, 'b', 'd100').state, 'a')).toEqual({ type: 'next' });
  });

  it('finish the trip before anything else', () => {
    const { state: s } = rigged();
    deal(s, { b: ['accident', 'd50', 'd100'] });
    road(s, 0, { battle: ['go'], distance: ['d200', 'd200', 'd75', 'd75', 'd75', 'd75', 'd50', 'd50'] });
    road(s, 1, { battle: ['go'], distance: d100s(9) });
    for (const level of ['normal', 'hard'] as const) expect(played(s, 'b', bot(s, 'b', level))).toEqual(['play', 'd100']);
  });

  it('fix their road: remedy, then green light', () => {
    const { state: s } = rigged();
    deal(s, { b: ['stop', 'repair', 'go', 'd100'] });
    road(s, 0, { battle: ['go'] });
    road(s, 1, { battle: ['go', 'accident'] });
    expect(played(s, 'b', bot(s, 'b'))).toEqual(['play', 'repair']);
    road(s, 1, { battle: ['go', 'accident', 'repair'] });
    expect(played(s, 'b', bot(s, 'b'))).toEqual(['play', 'go']);
  });

  it('play a safety that unblocks them when they have no remedy', () => {
    const { state: s } = rigged();
    deal(s, { b: ['proof', 'd100', 'd25'] });
    road(s, 1, { battle: ['go', 'flat'] });
    expect(played(s, 'b', bot(s, 'b'))).toEqual(['play', 'proof']);
  });

  it('attack the leader', () => {
    const { state: s } = rigged();
    deal(s, { b: ['accident', 'd25'] });
    road(s, 0, { battle: ['go'], distance: d100s(6) });
    road(s, 1, { battle: ['go'] });
    road(s, 2, { battle: ['go'], distance: ['d100'] });
    for (const level of ['normal', 'hard'] as const) {
      const action = bot(s, 'b', level);
      expect(action).toMatchObject({ type: 'play', target: 0 });
    }
  });

  it('drive the farthest they can', () => {
    const { state: s } = rigged();
    deal(s, { b: ['d25', 'd100', 'd75', 'stop'] });
    road(s, 1, { battle: ['go'] });
    expect(played(s, 'b', bot(s, 'b'))).toEqual(['play', 'd100']);
  });

  it('never discard a safety; with only safeties, play one', () => {
    const { state: s } = rigged();
    deal(s, { b: ['ace', 'tanker', 'd25', 'd50', 'spare', 'flat'] });
    for (const level of ['normal', 'hard'] as const) expect(played(s, 'b', bot(s, 'b', level))).toEqual(['discard', 'd25']);
    deal(s, { b: ['ace', 'tanker'] });
    expect(bot(s, 'b').type).toBe('play');
  });

  it('discard what can never be used first', () => {
    // A remedy is worth little while holding the safety for its hazard.
    const { state: held } = rigged();
    deal(held, { b: ['ace', 'repair', 'd25', 'd50'] });
    expect(played(held, 'b', bot(held, 'b'))).toEqual(['discard', 'repair']);
    const { state: s } = rigged();
    deal(s, { b: ['repair', 'd100', 'd75', 'stop'] });
    road(s, 1, { safeties: ['ace'] });
    expect(played(s, 'b', bot(s, 'b'))).toEqual(['discard', 'repair']);
    deal(s, { b: ['d100', 'd25', 'stop', 'fuel'] });
    // At 950 km a 100 can never fit.
    road(s, 1, { safeties: [], distance: ['d200', ...d100s(7), 'd50'] });
    expect(played(s, 'b', bot(s, 'b'))).toEqual(['discard', 'd100']);
  });

  it('bank their safeties when the draw pile is nearly out', () => {
    const { state: s } = rigged();
    deal(s, { b: ['ace', 'd25', 'stop'] });
    s.discard.push(...s.deck.splice(0, s.deck.length - 5));
    expect(played(s, 'b', bot(s, 'b'))).toEqual(['play', 'ace']);
  });

  it('hard: knows when the trip can still be finished exactly', () => {
    const deck = newDeck();
    const cards = (ks: RouteKey[]) => ks.map((k) => deck.find((c) => routeKey(c) === k)!);
    expect(canComplete(150, cards(['d100', 'd50']), 2)).toBe(true);
    expect(canComplete(125, cards(['d100', 'd50']), 2)).toBe(false);
    expect(canComplete(200, cards(['d200']), 0)).toBe(false);
    expect(canComplete(0, [], 0)).toBe(true);
  });

  it('easy bots always choose a legal move', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = runStart(game, game.setup(SEATS, game.defaultConfig, seededRandom(seed)), seededRandom(seed)).state;
      const seat = game.awaiting(s)[0];
      const action = game.bot(s, seat, 'easy', seededRandom(seed * 13));
      expect(game.validate(s, seat, action)).toBeNull();
    }
  });
});

describe('trip and deck by table', () => {
  const hazards = (counts: Record<RouteKey, number>) => HAZARDS.map((h) => counts[h]);

  it('follows the official rules with teams and at 2–3 players, and ours for bigger tables without teams', () => {
    const cases: [number, boolean, number, number[], number][] = [
      // players, teams, trip, hazards (accident, empty, flat, limit, stop), deck size
      [2, false, 700, [2, 2, 2, 3, 4], 101],
      [3, false, 700, [2, 2, 2, 3, 4], 101],
      [4, true, 1000, [3, 3, 3, 4, 5], 106],
      [6, true, 700, [3, 3, 3, 4, 5], 106],
      [4, false, 700, [1, 1, 1, 2, 3], 96],
      [5, false, 600, [1, 1, 1, 2, 3], 96],
      [6, false, 600, [1, 1, 1, 2, 3], 96],
    ];
    for (const [players, teams, trip, hz, size] of cases) {
      const r = tableRules(players, teams);
      expect([players, teams, r.trip, hazards(r.counts), deckSize(r.counts)]).toEqual([players, teams, trip, hz, size]);
      // Everything but the hazards is the classic make-up.
      for (const k of Object.keys(DECK_COUNTS) as RouteKey[]) if (cardType(k) !== 'hazard') expect(r.counts[k]).toBe(DECK_COUNTS[k]);
    }
    // The classic make-up itself is untouched.
    expect(hazards(DECK_COUNTS)).toEqual([3, 3, 3, 4, 5]);
  });

  it('builds the table’s deck from the same cards: fewer copies, same ids', () => {
    const classic = new Set(newDeck().map((c) => c.id));
    const small = newDeck(tableRules(5, false).counts);
    expect(small).toHaveLength(96);
    expect(small.every((c) => classic.has(c.id))).toBe(true);
    expect(small.filter((c) => routeKey(c) === 'accident').map((c) => c.id)).toEqual(['B:accident.0']);
  });

  it('starts each table with its own trip and deck', () => {
    const three = runStart(game, game.setup(SEATS, game.defaultConfig, seededRandom(1)), seededRandom(1)).state;
    expect([three.baseTrip, three.trip, deckSize(three.counts)]).toEqual([700, 700, 101]);
    const ids = [...three.deck, ...three.players.flatMap((p) => p.hand)].map((c) => c.id);
    expect(new Set(ids).size).toBe(101);
    const view = game.view(three, 'a');
    expect([view.trip, view.baseTrip, view.deckSize, view.extension, view.decision]).toEqual([700, 700, 101, null, null]);
    const teams = game.setup(TEAM_SEATS, { target: 5000, teams: true }, seededRandom(1));
    expect([teams.trip, deckSize(teams.counts)]).toEqual([1000, 106]);
  });

  it('a distance card may not go past the hand’s trip', () => {
    const { state: s } = rigged({ trip: 700 });
    deal(s, { b: ['d100', 'd25'] });
    road(s, 1, { battle: ['go'], distance: ['d200', 'd200', ...d100s(2)] });
    expect(playErr(s, 'b', 'd100')).toBeNull();
    road(s, 1, { distance: ['d200', 'd200', ...d100s(2), 'd75'] });
    expect(playErr(s, 'b', 'd100')).toBe('too_far');
    expect(playErr(s, 'b', 'd25')).toBeNull();
  });
});

describe('allonge', () => {
  /** "b" (side 1) is at 600 of a 700 km trip and plays a 100; side 0 drove 25 km. */
  function reach700() {
    const { state: s0 } = rigged({ trip: 700 });
    deal(s0, { a: ['d100', 'd25'], b: ['d100', 'd50'], c: ['d75'] });
    road(s0, 0, { battle: ['go'], distance: ['d25'] });
    road(s0, 1, { battle: ['go'], distance: d100s(6) });
    return playKey(s0, 'b', 'd100');
  }

  it('reaching a short trip pauses the hand: only the player who got there decides', () => {
    const { state: s, events } = reach700();
    expect(types(events)).toEqual(['play']);
    expect(s.phase).toBe('extension');
    expect(s.turn).toBeNull();
    expect(game.awaiting(s)).toEqual(['b']);
    expect(game.timeLimit!(s, 'b')).toBe(EXTENSION_MS);
    expect(game.timeoutAction!(s, 'b')).toEqual({ type: 'stop' });
    expect(game.view(s, 'b').decision).toEqual({ team: 1, seat: 'b', canExtend: true });
    for (const viewer of ['a', 'c', null]) expect(game.view(s, viewer).decision).toEqual({ team: 1, seat: 'b', canExtend: false });
    for (const type of ['extend', 'stop']) {
      expect(game.validate(s, 'a', { type })).toBe('not_now');
      expect(game.validate(s, 'b', { type })).toBeNull();
    }
    expect(game.validate(s, 'b', { type: 'discard', card: cardId(s, 'b', 'd50') })).toBe('not_your_turn');
    expect(game.validate(s, 'c', { type: 'discard', card: cardId(s, 'c', 'd75') })).toBe('not_your_turn');
  });

  it('stopping completes the trip with the usual bonuses', () => {
    const { state: s, events } = act(reach700().state, 'b', { type: 'stop' });
    expect(types(events)).toEqual(['trip', 'handEnd']);
    expect(s.finished).toBe(1);
    expect(s.teams[1].handScore).toEqual({ ...NO_SCORE, km: 700, trip: 400, safeTrip: 300, total: 1400 });
    expect(s.teams[0].handScore).toEqual({ ...NO_SCORE, km: 25, total: 25 });
    expect(s.decision).toBeNull();
  });

  it('an allonge stretches the trip to 1000 km for every side, and play goes on', () => {
    const { state: s, events } = act(reach700().state, 'b', { type: 'extend' });
    expect(types(events)).toEqual(['extend', 'draw']);
    expect(events[0]).toEqual({ type: 'extend', seat: 'b', team: 1 });
    expect([s.phase, s.turn, s.trip, s.baseTrip, s.extension, s.decision]).toEqual(['play', 2, 1000, 700, 1, null]);
    const view = game.view(s, 'a');
    expect([view.trip, view.extension, view.decision]).toEqual([1000, 1, null]);
  });

  it('pays its caller 200 when they complete 1000 km; no second allonge', () => {
    let s = act(reach700().state, 'b', { type: 'extend' }).state;
    // Side 0 gets to 700 km without a new decision: the goal is 1000 now.
    road(s, 0, { distance: ['d200', 'd200', 'd75', 'd75', 'd50'] });
    s.turn = 0;
    s = playKey(s, 'a', 'd100').state;
    expect([s.phase, s.teams[0].distance.length]).toEqual(['play', 6]);
    road(s, 1, { distance: [...d100s(7), 'd200', 'd50'] });
    s.turn = 1;
    const end = playKey(s, 'b', 'd50');
    expect(types(end.events)).toEqual(['play', 'trip', 'handEnd']);
    expect(end.state.teams[1].handScore).toEqual({ ...NO_SCORE, km: 1000, trip: 400, extension: 200, total: 1600 });
    expect(end.state.teams[0].handScore!.extension).toBe(0);
    expect(end.state.teams[2].handScore!.extension).toBe(0);
  });

  it('pays every other side 200 when someone else gets to 1000 first', () => {
    const s = act(reach700().state, 'b', { type: 'extend' }).state;
    road(s, 0, { distance: ['d200', 'd200', ...d100s(3), 'd75', 'd75', 'd50'] });
    s.turn = 0;
    const end = playKey(s, 'a', 'd100');
    expect(end.state.finished).toBe(0);
    expect(end.state.teams.map((t) => [t.handScore!.trip, t.handScore!.extension])).toEqual([
      [400, 200],
      [0, 0],
      [0, 200],
    ]);
  });

  /** After b's allonge, the hand runs out: c discards the last card in hand. */
  function runOut() {
    const s = act(reach700().state, 'b', { type: 'extend' }).state;
    for (const p of s.players) p.hand = [];
    player(s, 'c').hand = [take(s, 'd75')];
    emptyDeck(s);
    s.turn = 2;
    return discardKey(s, 'c', 'd75');
  }

  it('pays every other side 200 when the hand ends without anyone completing it', () => {
    const end = runOut();
    expect(types(end.events)).toEqual(['discard', 'handEnd']);
    expect(end.state.teams.map((t) => t.handScore!.extension)).toEqual([200, 0, 200]);
  });

  it('a timeout stops; bots decide by the odds', () => {
    const { state: s } = reach700();
    expect(game.timeoutAction!(s, 'b')).toEqual({ type: 'stop' });
    const i = 1;
    // Rolling, plenty of cards to draw, distance in hand, rivals far behind: go.
    deal(s, { b: ['d200', 'd100', 'd50'] });
    for (const level of ['normal', 'hard'] as const) expect(wantsExtension(s, i, level, seededRandom(1))).toBe(true);
    // A rival close behind: stop.
    road(s, 2, { distance: ['d200', 'd200', 'd75', 'd75', 'd50', 'd50'] });
    for (const level of ['normal', 'hard'] as const) expect(wantsExtension(s, i, level, seededRandom(1))).toBe(false);
    road(s, 2, { distance: [] });
    // Almost nothing left to draw: stop.
    s.discard.push(...s.deck.splice(0, s.deck.length - 3));
    for (const level of ['normal', 'hard'] as const) expect(wantsExtension(s, i, level, seededRandom(1))).toBe(false);
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const action = game.bot(s, 'b', level, seededRandom(5));
      expect(['extend', 'stop']).toContain(action.type);
      expect(game.validate(s, 'b', action)).toBeNull();
    }
  });

  it('a 1000 km table never offers an allonge', () => {
    const { state: s0 } = rigged({ seats: TEAM_SEATS, teams: true, trip: null });
    expect(s0.trip).toBe(1000);
    deal(s0, { s1: ['d100'] });
    road(s0, 1, { battle: ['go'], distance: d100s(6) });
    expect(playKey(s0, 's1', 'd100').state.phase).toBe('play');
    road(s0, 1, { distance: d100s(9) });
    expect(types(playKey(s0, 's1', 'd100').events)).toEqual(['play', 'trip', 'handEnd']);
  });

  it('the next hand starts again at the table’s trip, without an allonge', () => {
    let s = runOut().state;
    for (const seat of SEATS) s = act(s, seat, { type: 'next' }).state;
    expect([s.handNo, s.trip, s.baseTrip, s.extension, s.decision]).toEqual([2, 700, 700, null, null]);
  });

  it('paces the new moments', () => {
    expect(game.eventDuration!({ type: 'extend', seat: 'a', team: 0 })).toBe(1600);
    expect(game.eventDuration!({ type: 'stalled' })).toBe(1600);
  });
});

describe('stalled hands', () => {
  /**
   * Nobody holds a green light: side 0 (a) is under an accident it can't repair,
   * sides 1 and 2 never got rolling. "b" is on turn and discards; `setup` tweaks it first.
   */
  function stuck(setup: (s: GrState) => void = () => {}, keep: RouteKey[] = []) {
    const { state: s0 } = rigged();
    deal(s0, { a: ['d100'], b: ['stop', 'd25'], c: ['accident', 'ace'] });
    road(s0, 0, { battle: ['go', 'accident'] });
    setup(s0);
    emptyDeck(s0, keep);
    return discardKey(s0, 'b', 'd25');
  }

  it('ends the hand as soon as no side can ever drive again; safeties still in hand count nothing', () => {
    const { state: s, events } = stuck();
    expect(types(events)).toEqual(['discard', 'stalled', 'handEnd']);
    expect([s.phase, s.finished, s.turn]).toEqual(['handEnd', null, null]);
    expect(s.teams.map((t) => t.handScore)).toEqual([NO_SCORE, NO_SCORE, NO_SCORE]);
  });

  it('goes on while the draw pile still holds what a side needs', () => {
    const { state: s, events } = stuck(() => {}, ['repair', 'go']);
    expect(types(events)).toEqual(['discard', 'draw']);
    expect([s.phase, s.turn]).toEqual(['play', 2]);
  });

  it('goes on while a side holds the emergency vehicle (it rolls and lifts the speed limit)', () => {
    const { state: s, events } = stuck((s) => {
      player(s, 'a').hand = [take(s, 'priority'), take(s, 'd100')];
      road(s, 0, { battle: [], speed: ['limit'] });
    });
    expect(types(events)).toEqual(['discard']);
    expect([s.phase, s.turn]).toEqual(['play', 2]);
  });

  it('goes on while a held safety clears the hazard over a green light', () => {
    const { events } = stuck((s) => {
      player(s, 'a').hand = [take(s, 'ace'), take(s, 'd25')];
      player(s, 'c').hand = [take(s, 'accident')];
    });
    expect(types(events)).toEqual(['discard']);
  });

  it('stalls when the only distance cards left are too long or too fast', () => {
    // Rolling, but under a speed limit nobody can lift, with a 100 in hand.
    const limited = stuck((s) => road(s, 0, { battle: ['go'], speed: ['limit'] }));
    expect(types(limited.events)).toEqual(['discard', 'stalled', 'handEnd']);
    // Rolling, at 950 km, with a 100 in hand.
    const far = stuck((s) => road(s, 0, { battle: ['go'], distance: ['d200', ...d100s(7), 'd50'] }));
    expect(types(far.events)).toEqual(['discard', 'stalled', 'handEnd']);
    expect(far.state.teams[0].handScore).toEqual({ ...NO_SCORE, km: 950, total: 950 });
  });

  it('knows who can still drive', () => {
    const { state: s } = rigged();
    deal(s, { a: ['d100', 'spare'] });
    // A fresh hand with a full draw pile: everyone.
    expect(s.teams.map((t) => canProgress(s, t))).toEqual([true, true, true]);
    emptyDeck(s);
    // A flat tyre: the spare wheel, then a green light is still needed.
    road(s, 0, { battle: ['go', 'flat'] });
    expect(canProgress(s, s.teams[0])).toBe(false);
    player(s, 'a').hand.push(take(s, 'go'));
    expect(canProgress(s, s.teams[0])).toBe(true);
    // A red light: a green light alone does it.
    road(s, 0, { battle: ['go', 'stop'] });
    expect(canProgress(s, s.teams[0])).toBe(true);
  });

  it('counts a partner’s cards for the shared road', () => {
    const { state: s } = rigged({ seats: TEAM_SEATS, teams: true });
    deal(s, { s0: ['go'], s2: ['d50'] });
    emptyDeck(s);
    expect(s.teams.map((t) => canProgress(s, t))).toEqual([true, false]);
  });
});
