/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { BotLevel, SeatId, Step } from '@atout/engine';
import { BOT_LEVELS, runAction, runStart, seededRandom } from '@atout/engine';
import { ramiMission as game } from './index';
import { MISSIONS } from './missions';
import { newDeck } from './rules';
import type { RmEvent, RmState } from './types';

/** A game that takes more actions than this is stuck. */
const MAX_ACTIONS = 30_000;

function assert(ok: boolean, what: string) {
  if (!ok) throw new Error(what);
}

function allCards(s: RmState) {
  return [...s.deck, ...s.discard, ...s.players.flatMap((p) => p.hand), ...s.melds.flatMap((m) => m.cards)].map((c) => c.id);
}

/** Every card id found anywhere in a plain value (objects with a string `id` and `kind`; meld ids never collide with card ids). */
function cardIds(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) cardIds(v, out);
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.id === 'string' && typeof o.kind === 'string') out.add(o.id);
    for (const v of Object.values(o)) cardIds(v, out);
  }
  return out;
}

/** Every string found anywhere in a plain value. */
function strings(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') out.add(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
  return out;
}

/** Cards `viewer` must not see: the deck and the other hands. */
function secretCards(s: RmState, viewer: SeatId | null): Set<string> {
  const ids = new Set(s.deck.map((c) => c.id));
  for (const p of s.players) if (p.seat !== viewer) for (const c of p.hand) ids.add(c.id);
  return ids;
}

/** Missions `viewer` must not see: the ones other players hold and haven't laid this round. */
function secretMissions(s: RmState, viewer: SeatId | null): Set<string> {
  return new Set(s.players.filter((p) => p.seat !== viewer && p.mission && !p.laid).map((p) => p.mission));
}

function checkState(s: RmState) {
  const size = newDeck(s.players.length).length;
  const ids = allCards(s);
  assert(ids.length === size && new Set(ids).size === size, 'every card exists exactly once');
  const held = s.players.map((p) => p.mission).filter(Boolean);
  assert(new Set(held).size === held.length, 'no two players hold the same mission');
  assert(new Set(s.missionDeck).size === s.missionDeck.length, 'no mission twice in the mission deck');
  assert(!s.missionDeck.some((id) => held.includes(id)), 'a held mission is not in the mission deck');
  for (const p of s.players) {
    assert(!MISSIONS.find((m) => m.id === p.mission)?.prime, 'nobody holds a bonus mission');
    if (p.laid) assert(p.done[p.done.length - 1] === p.mission, 'a laid mission is the last one done');
  }
  assert(s.reshuffles <= 3, 'at most 3 reshuffles a round');
  if (s.phase === 'play' && s.turn !== null) {
    assert(s.deck.length > 0 || s.step === 'play', 'something to draw at the start of a turn');
    for (const p of s.players)
      if (!p.laid) assert(p.hand.length === 13 + (s.players[s.turn] === p && s.step === 'play' ? 1 : 0), 'a player who has not laid holds 13 cards');
  }
  for (const m of s.melds) {
    if (m.kind === 'run') assert(m.start >= 1 && m.start + m.cards.length - 1 <= 14, 'a run stays between Ace low and Ace high');
  }
  if (s.phase === 'gameEnd') {
    const winner = s.players.find((p) => p.seat === s.winners[0])!;
    assert(winner.done.length >= s.config.missions, 'the winner completed the target');
    assert(s.players.filter((p) => p.done.length >= s.config.missions).length === 1, 'only the winner reached the target');
  }
}

/** Views and redacted events never leak another hand, the deck, or a mission not laid. */
function checkSecrecy(s: RmState, steps: Step<RmState, RmEvent>[]) {
  const viewers: (SeatId | null)[] = [...s.players.map((p) => p.seat), null];
  for (const viewer of viewers) {
    const check = (state: RmState, value: unknown, what: string, shown: string | null = null) => {
      const cards = secretCards(state, viewer);
      if (shown) cards.delete(shown);
      for (const id of cardIds(value)) assert(!cards.has(id), `${what} leaks card ${id} to ${viewer}`);
      const missions = secretMissions(state, viewer);
      for (const str of strings(value)) assert(!missions.has(str), `${what} leaks mission ${str} to ${viewer}`);
    };
    for (const st of steps) {
      const event = game.redactEvent!(st.event, viewer);
      if (event.type === 'draw' && event.from !== 'discard')
        assert((event.card !== null) === (event.seat === viewer), 'a drawn card is shown to its owner only');
      if (event.type === 'mission') assert((event.mission !== null) === (event.seat === viewer), 'a mission is shown to its owner only');
      // A card taken from the discard pile was seen by everyone.
      check(st.state, event, `event ${event.type}`, event.type === 'draw' && event.from === 'discard' ? event.card!.id : null);
      check(st.state, game.view(st.state, viewer), 'view');
    }
    check(s, game.view(s, viewer), 'view');
  }
}

function playGame(seed: number, levels: BotLevel[], missions: number, secrecy = false) {
  const random = seededRandom(seed);
  const seats = levels.map((_, k) => `s${k}`);
  const first = runStart(game, game.setup(seats, game.sanitizeConfig({ missions }), random), random);
  let state = first.state;
  checkState(state);
  if (secrecy) checkSecrecy(state, first.steps);
  let actions = 0;
  let rounds = 1;
  while (!game.isOver(state)) {
    const awaiting = game.awaiting(state);
    assert(awaiting.length > 0, 'someone must be awaited');
    const seat = awaiting[0];
    const action = game.bot(state, seat, levels[seats.indexOf(seat)], random);
    const err = game.validate(state, seat, action);
    assert(err === null, `bot chose an invalid action: ${err} ${JSON.stringify(action)}`);
    const r = runAction(game, state, seat, action, random);
    state = r.state;
    checkState(state);
    if (secrecy) checkSecrecy(state, r.steps);
    if (r.steps.some((st) => st.event.type === 'roundStart')) rounds++;
    if (++actions > MAX_ACTIONS) throw new Error('game did not end');
  }
  return { state, actions, rounds };
}

const MISSION_COUNTS = [3, 5, 7];

describe('bot simulations', () => {
  it('plays full games of 2–6 bots at every level without breaking a rule or leaking a secret', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const n = 2 + (seed % 5);
      const table = Array.from({ length: n }, (_, k) => BOT_LEVELS[(seed + k) % 3]);
      const { state: end } = playGame(seed, table, MISSION_COUNTS[seed % 3], true);
      expect(end.winners).toHaveLength(1);
      const winner = end.players.find((p) => p.seat === end.winners[0])!;
      expect(game.standings(end)[0]).toMatchObject({ seat: winner.seat, place: 1 });
    }
  }, 120_000);

  it('plays many more games quickly, every table size and mission count', () => {
    const started = Date.now();
    let games = 0;
    let rounds = 0;
    let actions = 0;
    for (let seed = 1; seed <= 90; seed++) {
      const n = 2 + (seed % 5);
      const table = Array.from({ length: n }, (_, k) => BOT_LEVELS[(seed * 7 + k) % 3]);
      const r = playGame(1000 + seed, table, MISSION_COUNTS[seed % 3]);
      expect(r.state.winners).toHaveLength(1);
      games++;
      rounds += r.rounds;
      actions += r.actions;
    }
    const ms = (Date.now() - started) / games;
    console.log(`${games} games: ${(rounds / games).toFixed(1)} rounds/game, ${(actions / games).toFixed(0)} actions/game, ${ms.toFixed(0)} ms/game`);
  }, 120_000);

  it('harder bots win more often than easy ones', () => {
    const tables: [string, BotLevel[]][] = [
      ['3 bots', ['easy', 'normal', 'hard']],
      ['hard vs easy', ['hard', 'easy']],
    ];
    const results: Record<string, Record<BotLevel, number>> = {};
    for (const [name, levels] of tables) {
      const wins = { easy: 0, normal: 0, hard: 0 };
      for (let seed = 1; seed <= 60; seed++) {
        // Turn the table so every level sits in every seat.
        const table = levels.map((_, k) => levels[(k + seed) % levels.length]);
        const end = playGame(20_000 + seed, table, 3).state;
        wins[table[Number(end.winners[0].slice(1))]]++;
      }
      results[name] = wins;
    }
    console.log('wins by level (60 games per table, 3 missions):', results);
    expect(results['3 bots'].hard + results['3 bots'].normal).toBeGreaterThan(results['3 bots'].easy * 1.5);
    expect(results['hard vs easy'].hard).toBeGreaterThan(30);
  }, 120_000);
});
