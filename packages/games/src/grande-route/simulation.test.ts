/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { BotLevel, Random, SeatId, Step } from '@atout/engine';
import { pick, runAction, runStart, seededRandom } from '@atout/engine';
import { grandeRoute as game } from './index';
import { deckSize, kmOf, twoHundredsOf } from './rules';
import type { GrAction, GrEvent, GrState, TargetChoice } from './types';
import { FULL_TRIP_KM, MAX_200 } from './types';

/** A game that takes more actions than this is stuck. */
const MAX_ACTIONS = 20_000;

function assert(ok: boolean, what: string) {
  if (!ok) throw new Error(what);
}

function allCards(s: GrState) {
  return [
    ...s.deck,
    ...s.discard,
    ...s.players.flatMap((p) => p.hand),
    ...s.teams.flatMap((t) => [...t.battle, ...t.speed, ...t.distance, ...t.safeties.map((x) => x.card)]),
  ].map((c) => c.id);
}

/** Every card id found anywhere in a plain value (objects with an `id` and a `kind`). */
function cardIds(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) cardIds(v, out);
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.id === 'string' && typeof o.kind === 'string') out.add(o.id);
    for (const v of Object.values(o)) cardIds(v, out);
  }
  return out;
}

/** Cards `viewer` must not see: the deck, and every other hand (a partner's too). */
function secretsFor(s: GrState, viewer: SeatId | null): Set<string> {
  const ids = new Set(s.deck.map((c) => c.id));
  for (const p of s.players) if (p.seat !== viewer) for (const c of p.hand) ids.add(c.id);
  return ids;
}

function checkState(s: GrState) {
  const ids = allCards(s);
  const size = deckSize(s.counts);
  assert(ids.length === size && new Set(ids).size === size, 'every card exists exactly once');
  assert(s.trip === s.baseTrip || (s.trip === FULL_TRIP_KM && s.extension !== null), 'the trip is the table’s, or 1000 km after an allonge');
  for (const t of s.teams) {
    assert(kmOf(t) <= s.trip, 'never past the trip');
    assert(twoHundredsOf(t) <= MAX_200, 'at most two 200s per side');
  }
  if (s.phase === 'extension') {
    const d = s.decision!;
    assert(s.turn === null && d !== null && s.counter === null, 'no turn while deciding on an allonge');
    assert(s.extension === null && s.trip < FULL_TRIP_KM && kmOf(s.teams[d.team]) === s.trip, 'the deciding side is at the short trip');
    assert(s.players[d.player].team === d.team, 'the decider plays for that side');
  } else assert(s.decision === null, 'a decision only in its phase');
  if (s.phase === 'play') {
    assert(s.turn !== null && s.counter === null, 'a turn during play');
    assert(s.players[s.turn!].hand.length > 0, 'the player on turn has a card');
  }
  if (s.phase === 'counter') {
    const c = s.counter!;
    assert(s.turn === null && c !== null, 'no turn during the pause');
    const pile = c.hazard.id.startsWith('B:limit') ? s.teams[c.team].speed : s.teams[c.team].battle;
    assert(pile[pile.length - 1].id === c.hazard.id, 'the hazard is on top of the attacked pile');
  }
}

/** Views and redacted events never leak a card from another hand (or the deck order). */
function checkSecrecy(s: GrState, steps: Step<GrState, GrEvent>[]) {
  const viewers: (SeatId | null)[] = [...s.players.map((p) => p.seat), null];
  for (const viewer of viewers) {
    for (const st of steps) {
      const event = game.redactEvent!(st.event, viewer);
      if (event.type === 'draw') assert((event.card !== null) === (event.seat === viewer), 'a drawn card is shown to its owner only');
      const secret = secretsFor(st.state, viewer);
      for (const id of cardIds(event)) assert(!secret.has(id), `event ${event.type} leaks ${id} to ${viewer}`);
      for (const id of cardIds(game.view(st.state, viewer))) assert(!secret.has(id), `view leaks ${id} to ${viewer}`);
    }
    const view = game.view(s, viewer);
    const secret = secretsFor(s, viewer);
    for (const id of cardIds(view)) assert(!secret.has(id), `view leaks ${id} to ${viewer}`);
    const me = s.players.find((p) => p.seat === viewer);
    if (view.counter) assert(view.counter.canCoup === (!!me && game.validate(s, me.seat, { type: 'coup' }) === null), 'canCoup matches the rules');
    assert(view.playable.length === 0 || (!!me && view.turn === viewer && view.phase === 'play'), 'playable only on your turn');
  }
}

interface Options {
  target?: TargetChoice;
  teams?: boolean;
  secrecy?: boolean;
  /** Share of humans' answers in the pause that are a timeout (the pass a timer sends). */
  timeouts?: number;
  /** Check every state (default true); off for the quick strength runs. */
  checks?: boolean;
}

function playGame(seed: number, levels: BotLevel[], opts: Options = {}) {
  const random: Random = seededRandom(seed);
  const seats = levels.map((_, k) => `s${k}`);
  const config = game.sanitizeConfig({ target: opts.target ?? 2500, teams: opts.teams ?? false });
  const first = runStart(game, game.setup(seats, config, random), random);
  const checks = opts.checks ?? true;
  let state = first.state;
  if (checks) checkState(state);
  if (opts.secrecy) checkSecrecy(state, first.steps);
  let actions = 0;
  let hands = 1;
  let coups = 0;
  let extends_ = 0;
  let stalls = 0;
  while (!game.isOver(state)) {
    const awaiting = game.awaiting(state);
    assert(awaiting.length > 0, 'someone must be awaited');
    // Several seats may be awaited (partners in the pause, "next" after a hand): any of them may act first.
    const seat = pick(awaiting, random);
    const timedOut = opts.timeouts && random() < opts.timeouts ? game.timeoutAction!(state, seat) : null;
    const action: GrAction = timedOut ?? game.bot(state, seat, levels[seats.indexOf(seat)], random);
    const err = game.validate(state, seat, action);
    if (err !== null) throw new Error(`bot chose an invalid action: ${err} ${JSON.stringify(action)}`);
    const r = runAction(game, state, seat, action, random);
    for (const st of r.steps) {
      if (st.event.type === 'handStart') hands++;
      if (st.event.type === 'coup') coups++;
      if (st.event.type === 'extend') extends_++;
      if (st.event.type === 'stalled') stalls++;
    }
    state = r.state;
    if (checks) checkState(state);
    if (opts.secrecy) checkSecrecy(state, r.steps);
    if (++actions > MAX_ACTIONS) throw new Error('game did not end');
  }
  return { state, actions, hands, coups, extends: extends_, stalls };
}

/** The game ended by the rules: a single leader at or above the target (or any best side with target 0). */
function checkEnd(end: GrState) {
  const best = Math.max(...end.teams.map((t) => t.total));
  const leaders = end.teams.filter((t) => t.total === best);
  expect(end.winners.sort()).toEqual(leaders.flatMap((t) => t.seats).sort());
  if (end.target > 0) {
    expect(leaders).toHaveLength(1);
    expect(best).toBeGreaterThanOrEqual(end.target);
  }
  const standings = game.standings(end);
  for (const seat of end.winners) expect(standings.find((x) => x.seat === seat)!.place).toBe(1);
}

const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];
const TARGETS: TargetChoice[] = [0, 2500, 5000];

describe('bot simulations', () => {
  it('plays full games of 2–6 bots, teams on and off, without breaking a rule or leaking a card', () => {
    let longest = 0;
    let coups = 0;
    let extensions = 0;
    let stalls = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const n = 2 + (seed % 5);
      const table = Array.from({ length: n }, (_, k) => LEVELS[(seed + k) % 3]);
      // Several hands on small tables (secrecy across hand changes), single hands on big ones.
      const target = n <= 3 && seed % 2 ? 2500 : 0;
      const r = playGame(seed, table, { secrecy: true, teams: seed % 2 === 0, target, timeouts: 0.3 });
      longest = Math.max(longest, r.actions);
      coups += r.coups;
      extensions += r.extends;
      stalls += r.stalls;
      checkEnd(r.state);
    }
    console.log(`longest game: ${longest} actions, ${coups} coups fourrés, ${extensions} allonges, ${stalls} stalled hands`);
    expect(coups).toBeGreaterThan(0);
    expect(extensions).toBeGreaterThan(0);
  }, 120_000);

  it('plays many more games, every table size, both modes and every target', () => {
    let shared = 0;
    let hands = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const n = 2 + (seed % 5);
      const teams = seed % 4 < 2;
      const table = Array.from({ length: n }, (_, k) => LEVELS[(seed * 7 + k) % 3]);
      // Big tables without teams rarely finish a trip: their games to 5000 are long, so they get fewer of them.
      const target = TARGETS[seed % 3] === 5000 && n >= 5 && !teams ? 2500 : TARGETS[seed % 3];
      const r = playGame(1000 + seed, table, { target, teams, timeouts: 0.2 });
      checkEnd(r.state);
      hands += r.hands;
      const side = r.state.teams.find((t) => t.seats.includes(r.state.winners[0]))!;
      // Partners win together; only a single hand can end in a shared win.
      for (const seat of side.seats) expect(r.state.winners).toContain(seat);
      if (r.state.winners.length > side.seats.length) shared++;
    }
    console.log(`${hands} hands, ${shared} shared wins`);
  }, 120_000);

  it('harder bots score more than easy ones', () => {
    const pairs: [BotLevel, BotLevel][] = [
      ['hard', 'easy'],
      ['normal', 'easy'],
      ['hard', 'normal'],
    ];
    const results: Record<string, Record<BotLevel, number>> = {};
    for (const levels of pairs) {
      // Points over many single hands: steadier than counting wins.
      const points = { easy: 0, normal: 0, hard: 0 };
      for (let seed = 1; seed <= 80; seed++) {
        // Each deal is played twice, seats swapped, so the cards favour neither level.
        for (const table of [levels, [levels[1], levels[0]] as BotLevel[]]) {
          const end = playGame(30_000 + seed, table, { target: 0, checks: false }).state;
          end.teams.forEach((t, k) => (points[table[k]] += t.total));
        }
      }
      results[levels.join(' vs ')] = points;
    }
    console.log('points by level (80 deals played from both seats, per pair):', results);
    expect(results['hard vs easy'].hard).toBeGreaterThan(results['hard vs easy'].easy * 1.15);
    expect(results['normal vs easy'].normal).toBeGreaterThan(results['normal vs easy'].easy * 1.15);
    // Hard (allonges included) is no worse than normal.
    expect(results['hard vs normal'].hard).toBeGreaterThanOrEqual(results['hard vs normal'].normal);
  }, 120_000);

  it('reports pacing for balance (turns, points and trips per hand)', () => {
    for (const [n, teams] of [
      [2, false],
      [3, false],
      [4, true],
      [4, false],
      [5, false],
      [6, true],
      [6, false],
    ] as const) {
      let turns = 0;
      let best = 0;
      let trips = 0;
      let reached = 0;
      let extensions = 0;
      let stalls = 0;
      let animMs = 0;
      const HANDS = 60;
      let trip = 0;
      for (let seed = 1; seed <= HANDS; seed++) {
        const random = seededRandom(50_000 + seed);
        const seats = Array.from({ length: n }, (_, k) => `s${k}`);
        let state = runStart(game, game.setup(seats, { target: 0, teams }, random), random).state;
        trip = state.baseTrip;
        let got = false;
        while (!game.isOver(state)) {
          const seat = game.awaiting(state)[0];
          const action = game.bot(state, seat, 'normal', random);
          const r = runAction(game, state, seat, action, random);
          if (action.type === 'play' || action.type === 'discard') turns++;
          for (const st of r.steps) {
            animMs += game.eventDuration!(st.event);
            if (st.event.type === 'trip') trips++;
            if (st.event.type === 'extend') extensions++;
            if (st.event.type === 'stalled') stalls++;
            // Reaching the table's trip counts, even when an allonge then fails.
            if (st.event.type === 'trip' || st.event.type === 'extend') got = true;
            if (st.event.type === 'handEnd') best += Math.max(...st.event.scores.map((sc) => sc.score.total));
          }
          state = r.state;
        }
        if (got) reached++;
      }
      console.log(
        `${n} normal bots${teams ? ' in teams' : ''} (${trip} km): ${(turns / HANDS).toFixed(0)} turns/hand, ` +
          `${((100 * reached) / HANDS).toFixed(0)}% reach the trip, ${((100 * trips) / HANDS).toFixed(0)}% trips completed, ` +
          `${extensions} allonges, ${stalls} stalled, ` +
          `best side ${(best / HANDS).toFixed(0)} pts/hand (~${(5000 / (best / HANDS)).toFixed(0)} hands to 5000), ` +
          // Bots think 1.4–2.4 s before each action, on top of the animations.
          `~${((animMs + turns * 1900) / HANDS / 60_000).toFixed(1)} min/hand with bots`,
      );
      expect(turns).toBeGreaterThan(0);
    }
  }, 120_000);
});
