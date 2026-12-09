/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { BotLevel, SeatId } from '@atout/engine';
import { runAction, runStart, seededRandom } from '@atout/engine';
import { paquetVoleur as game } from './index';
import type { PvEvent, PvState } from './types';
import { DECK_SIZE, MIDDLE_START } from './types';

function allCards(s: PvState) {
  const ids = [...s.deck, ...s.middle].map((c) => c.id);
  for (const p of s.players) ids.push(...p.hand.map((c) => c.id), ...p.pile.map((c) => c.id));
  if (s.played) ids.push(s.played.card.id);
  return ids;
}

function assert(ok: boolean, what: string) {
  if (!ok) throw new Error(what);
}

/** Every card id found anywhere in a view or an event. */
function idsIn(data: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(data)) for (const x of data) idsIn(x, out);
  else if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>;
    if (o.kind === 'standard' && typeof o.id === 'string') out.add(o.id);
    for (const v of Object.values(o)) idsIn(v, out);
  }
  return out;
}

/** Cards `viewer` must not see: the deck and the other players' hands. */
function secretFor(s: PvState, viewer: SeatId | null) {
  const ids = new Set(s.deck.map((c) => c.id));
  for (const p of s.players) if (p.seat !== viewer) for (const c of p.hand) ids.add(c.id);
  return ids;
}

function checkInvariants(s: PvState, event: PvEvent) {
  const ids = allCards(s);
  assert(ids.length === DECK_SIZE && new Set(ids).size === DECK_SIZE, 'every card exists exactly once');
  assert(
    s.players.every((p) => p.hand.length <= 4),
    'at most four cards in hand',
  );
  for (const viewer of [...s.players.map((p) => p.seat), null]) {
    const secret = secretFor(s, viewer);
    const view = game.view(s, viewer);
    for (const id of idsIn(view)) assert(!secret.has(id), `view for ${viewer} leaks ${id}`);
    for (const p of view.players) {
      assert(p.handCount === s.players.find((x) => x.seat === p.seat)!.hand.length, 'hand counts are public');
      assert((p.hand !== null) === (p.seat === viewer), 'only the viewer sees their hand');
    }
    for (const id of idsIn(game.redactEvent!(event, viewer))) assert(!secret.has(id), `event for ${viewer} leaks ${id}`);
  }
}

function playGame(seed: number, levels: BotLevel[]) {
  const random = seededRandom(seed);
  const seats = levels.map((_, k) => `s${k}`);
  const start = runStart(game, game.setup(seats, {}, random), random);
  for (const st of start.steps) checkInvariants(st.state, st.event);
  let state = start.state;
  let actions = 0;
  while (!game.isOver(state)) {
    const awaiting = game.awaiting(state);
    assert(awaiting.length === 1, 'exactly one player is awaited');
    const seat = awaiting[0];
    const action = game.bot(state, seat, levels[seats.indexOf(seat)], random);
    const err = game.validate(state, seat, action);
    assert(err === null, `bot chose an invalid action: ${err} ${JSON.stringify(action)}`);
    const r = runAction(game, state, seat, action, random);
    for (const st of r.steps) checkInvariants(st.state, st.event);
    state = r.state;
    // Every action plays exactly one card, and every card but the opening middle is played.
    if (++actions > DECK_SIZE - MIDDLE_START) throw new Error('game did not end');
  }
  assert(actions === DECK_SIZE - MIDDLE_START, 'every dealt card is played');
  return state;
}

/** Adds a share of a win to each winner's level (a tie splits the win). */
function tally(wins: Record<BotLevel, number>, end: PvState, levels: BotLevel[]) {
  for (const seat of end.winners) wins[levels[Number(seat.slice(1))]] += 1 / end.winners.length;
}

describe('bot simulations', () => {
  it('plays 300 full games of 2–6 bots without breaking a rule', () => {
    const levels: BotLevel[] = ['easy', 'normal', 'hard'];
    for (let seed = 1; seed <= 300; seed++) {
      const n = 2 + (seed % 5);
      const table = Array.from({ length: n }, (_, k) => levels[(seed + k) % 3]);
      const end = playGame(seed, table);
      const best = Math.max(...end.players.map((p) => p.pile.length));
      expect(end.winners.length).toBeGreaterThan(0);
      for (const seat of end.winners) expect(end.players.find((p) => p.seat === seat)!.pile.length).toBe(best);
      expect(end.players.every((p) => p.hand.length === 0)).toBe(true);
      expect(end.deck).toHaveLength(0);
      const standings = game.standings(end);
      expect(
        standings
          .filter((x) => x.place === 1)
          .map((x) => x.seat)
          .sort(),
      ).toEqual([...end.winners].sort());
    }
  }, 120_000);

  it('hard bots beat easy ones head to head, normal sits in between', () => {
    const duel = (a: BotLevel, b: BotLevel, games: number) => {
      const wins = { easy: 0, normal: 0, hard: 0 };
      for (let seed = 1; seed <= games; seed++) {
        const table: BotLevel[] = seed % 2 ? [a, b] : [b, a];
        tally(wins, playGame(20_000 + seed, table), table);
      }
      return { [a]: wins[a] / games, [b]: wins[b] / games };
    };
    const hardEasy = duel('hard', 'easy', 400);
    const normalEasy = duel('normal', 'easy', 400);
    const hardNormal = duel('hard', 'normal', 400);
    console.log('2 players, share of wins (400 games each):', { hardEasy, normalEasy, hardNormal });
    expect(hardEasy.hard).toBeGreaterThan(hardEasy.easy * 1.5);
    expect(normalEasy.normal).toBeGreaterThan(normalEasy.easy);
    expect(hardNormal.hard).toBeGreaterThan(hardNormal.normal);
  }, 120_000);

  it('hard bots win the most at bigger tables too', () => {
    for (const n of [3, 4, 6]) {
      const wins = { easy: 0, normal: 0, hard: 0 };
      const per = { easy: 0, normal: 0, hard: 0 };
      for (let seed = 1; seed <= 240; seed++) {
        const levels: BotLevel[] = ['easy', 'normal', 'hard'];
        const table = Array.from({ length: n }, (_, k) => levels[(seed + k) % 3]);
        for (const l of table) per[l]++;
        tally(wins, playGame(40_000 + n * 1000 + seed, table), table);
      }
      // Win rate per seat of that level, since bigger tables do not hold the same number of each.
      const rate = (l: BotLevel) => +(wins[l] / per[l]).toFixed(3);
      console.log(`${n} players, wins per seat (240 games):`, { easy: rate('easy'), normal: rate('normal'), hard: rate('hard') });
      expect(rate('hard')).toBeGreaterThan(rate('easy'));
    }
  }, 120_000);
});
