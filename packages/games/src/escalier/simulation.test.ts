/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { BotLevel, Random } from '@atout/engine';
import { BOT_LEVELS, clone, runStart, seededRandom } from '@atout/engine';
import { escalier as game } from './index';
import { canBuild } from './rules';
import type { EscEvent, EscState } from './types';
import { BUILD_PILES, DECK_SIZE, DISCARD_PILES, HAND_SIZE, STOCK_OPTIONS, TOP_VALUE } from './types';

function allCards(s: EscState) {
  const ids = [...s.deck, ...s.completed, ...s.builds.flat()].map((c) => c.id);
  for (const p of s.players) ids.push(...[...p.stock, ...p.hand, ...p.discards.flat()].map((c) => c.id));
  return ids;
}

/** Every card id found anywhere in `data`. */
function cardIds(data: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(data)) data.forEach((x) => cardIds(x, out));
  else if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>;
    if (typeof o.id === 'string' && typeof o.kind === 'string') out.add(o.id);
    Object.values(o).forEach((x) => cardIds(x, out));
  }
  return out;
}

function assert(ok: boolean, what: string) {
  if (!ok) throw new Error(what);
}

function checkInvariants(s: EscState, events: EscEvent[]) {
  const ids = allCards(s);
  assert(ids.length === DECK_SIZE && new Set(ids).size === DECK_SIZE, 'every card exists exactly once');
  assert(s.builds.length === BUILD_PILES, 'four building piles');
  for (const pile of s.builds) {
    assert(pile.length < TOP_VALUE, 'a complete pile is cleared');
    pile.forEach((c, k) => assert(canBuild(c, pile.slice(0, k)), 'a building pile climbs one value at a time'));
  }
  for (const p of s.players) {
    assert(p.hand.length <= HAND_SIZE, 'at most five cards in hand');
    assert(p.discards.length === DISCARD_PILES, 'four discard piles');
  }
  if (s.phase === 'play') assert(game.awaiting(s).length === 1, 'one player to act');

  // Secrecy: nobody sees the deck, a face-down stock card or someone else's hand.
  const faceDown = [...s.deck, ...s.completed, ...s.players.flatMap((p) => p.stock.slice(0, -1))].map((c) => c.id);
  for (const viewer of [...s.players.map((p) => p.seat), null]) {
    const seen = cardIds(game.view(s, viewer));
    const secret = [...faceDown, ...s.players.filter((p) => p.seat !== viewer).flatMap((p) => p.hand.map((c) => c.id))];
    assert(
      secret.every((id) => !seen.has(id)),
      `view for ${viewer} shows a secret card`,
    );
    for (const e of events) {
      const r = game.redactEvent!(e, viewer);
      if (r.type === 'draw') assert((r.card !== null) === (r.seat === viewer), `draw by ${r.seat} shown to ${viewer}`);
    }
  }
}

/** Applies an action the way the host does, without a snapshot per event (faster). */
function step(state: EscState, seat: string, action: unknown, random: Random) {
  const work = clone(state);
  const events: EscEvent[] = [];
  game.apply(work, seat, action as never, { random, emit: (e) => events.push(e) });
  return { state: work, events };
}

const MAX_ACTIONS = 2000;

function playGame(seed: number, levels: BotLevel[], stock: number, check: boolean) {
  const random = seededRandom(seed);
  const seats = levels.map((_, k) => `s${k}`);
  const start = runStart(game, game.setup(seats, { stock }, random), random);
  let state = start.state;
  if (check)
    checkInvariants(
      state,
      start.steps.map((st) => st.event),
    );
  let actions = 0;
  let turns = 1;
  while (!game.isOver(state)) {
    const seat = game.awaiting(state)[0];
    const action = game.bot(state, seat, levels[seats.indexOf(seat)], random);
    const err = game.validate(state, seat, action);
    assert(err === null, `bot chose an invalid action: ${err} ${JSON.stringify(action)}`);
    const r = step(state, seat, action, random);
    if (check) {
      checkInvariants(r.state, r.events);
      const plays = action.type === 'turn' ? action.moves.filter((m) => m.type === 'play').length : 0;
      assert(r.events.filter((e) => e.type === 'play').length === plays, 'one event per card played');
    }
    turns += r.events.filter((e) => e.type === 'turn').length;
    state = r.state;
    if (++actions > MAX_ACTIONS) throw new Error('game did not end');
  }
  return { state, actions, turns };
}

describe('bot simulations', () => {
  it('plays full games with 2–6 bots and every stock size without breaking a rule', () => {
    let stalemates = 0;
    let games = 0;
    for (let n = 2; n <= 6; n++) {
      for (const stock of STOCK_OPTIONS) {
        for (let seed = 1; seed <= 3; seed++) {
          const table = Array.from({ length: n }, (_, k) => BOT_LEVELS[(seed + k) % 3]);
          const { state } = playGame(n * 1000 + stock * 10 + seed, table, stock, true);
          games++;
          expect(state.winners.length).toBeGreaterThan(0);
          const places = game.standings(state);
          expect(
            places
              .filter((x) => x.place === 1)
              .map((x) => x.seat)
              .sort(),
          ).toEqual([...state.winners].sort());
          if (state.end === 'stock') {
            expect(state.winners).toHaveLength(1);
            expect(state.players.find((p) => p.seat === state.winners[0])!.stock).toEqual([]);
          } else stalemates++;
        }
      }
    }
    console.log(`${games} games with every table size and stock: ${stalemates} ended by the safety rule`);
  }, 60_000);

  it('hard wins clearly more often than easy, normal in between', () => {
    const orders: BotLevel[][] = [
      ['easy', 'normal', 'hard'],
      ['easy', 'hard', 'normal'],
      ['normal', 'easy', 'hard'],
      ['normal', 'hard', 'easy'],
      ['hard', 'easy', 'normal'],
      ['hard', 'normal', 'easy'],
    ];
    const wins = { easy: 0, normal: 0, hard: 0 };
    const GAMES = 90;
    let turns = 0;
    for (let g = 0; g < GAMES; g++) {
      const table = orders[g % orders.length];
      const end = playGame(20_000 + g, table, 20, false);
      turns += end.turns;
      for (const w of end.state.winners) wins[table[Number(w.slice(1))]] += 1 / end.state.winners.length;
    }
    console.log(`wins by level (3 bots, stock 20, ${GAMES} games, ${(turns / GAMES / 3).toFixed(1)} rounds/game):`, wins);
    expect(wins.hard).toBeGreaterThan(wins.normal);
    expect(wins.normal).toBeGreaterThan(wins.easy);
    expect(wins.hard).toBeGreaterThan(GAMES / 2);

    const duel = { easy: 0, hard: 0 };
    for (let g = 0; g < 40; g++) {
      const table: BotLevel[] = g % 2 ? ['easy', 'hard'] : ['hard', 'easy'];
      const end = playGame(30_000 + g, table, 20, false);
      for (const w of end.state.winners) duel[table[Number(w.slice(1)) as 0 | 1] as 'easy' | 'hard'] += 1 / end.state.winners.length;
    }
    console.log('hard vs easy, head to head (stock 20, 40 games):', duel);
    expect(duel.hard).toBeGreaterThan(30);
  }, 60_000);
});
