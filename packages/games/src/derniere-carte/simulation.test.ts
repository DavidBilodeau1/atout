/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { BotLevel, SeatId, Step } from '@atout/engine';
import { runAction, runStart, seededRandom } from '@atout/engine';
import { derniereCarte as game } from './index';
import { newDeck } from './rules';
import type { DcEvent, DcState, TargetChoice } from './types';

/** A game that takes more actions than this is stuck. */
const MAX_ACTIONS = 20_000;

function assert(ok: boolean, what: string) {
  if (!ok) throw new Error(what);
}

function allCards(s: DcState) {
  return [...s.deck, ...s.discard, ...s.players.flatMap((p) => p.hand)].map((c) => c.id);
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

/** Cards `viewer` must not see in this state: the deck, and the other hands until someone goes out. */
function secretsFor(s: DcState, viewer: SeatId | null): Set<string> {
  const ids = new Set(s.deck.map((c) => c.id));
  if (s.out === null) for (const p of s.players) if (p.seat !== viewer) for (const c of p.hand) ids.add(c.id);
  return ids;
}

function checkState(s: DcState) {
  const size = newDeck(s.players.length).length;
  const ids = allCards(s);
  assert(ids.length === size && new Set(ids).size === size, 'every card exists exactly once');
  for (const p of s.players) assert(!p.announced || p.hand.length === 1, 'announced only while holding one card');
  if (s.phase === 'play' && s.out === null) {
    assert(s.turn !== null && s.suit !== null && s.discard.length > 0, 'a turn, a suit and a top card during play');
    assert(s.drawn === null || s.players[s.turn!].hand.some((c) => c.id === s.drawn), 'the drawn card is in the hand');
  }
}

/** Views and redacted events never leak a card from another hand (or the deck order). */
function checkSecrecy(s: DcState, steps: Step<DcState, DcEvent>[]) {
  const viewers: (SeatId | null)[] = [...s.players.map((p) => p.seat), null];
  for (const viewer of viewers) {
    for (const st of steps) {
      const event = game.redactEvent!(st.event, viewer);
      if (event.type === 'draw') assert((event.card !== null) === (event.seat === viewer), 'a drawn card is shown to its owner only');
      const secret = secretsFor(st.state, viewer);
      secret.delete(st.event.type === 'putBack' ? st.event.card.id : ''); // shown face up, then back in the deck
      for (const id of cardIds(event)) assert(!secret.has(id), `event ${event.type} leaks ${id} to ${viewer}`);
      for (const id of cardIds(game.view(st.state, viewer))) assert(!secret.has(id), `view leaks ${id} to ${viewer}`);
    }
    const secret = secretsFor(s, viewer);
    for (const id of cardIds(game.view(s, viewer))) assert(!secret.has(id), `view leaks ${id} to ${viewer}`);
  }
}

function playGame(seed: number, levels: BotLevel[], opts: { target?: TargetChoice; stacking?: boolean; secrecy?: boolean } = {}) {
  const random = seededRandom(seed);
  const seats = levels.map((_, k) => `s${k}`);
  const first = runStart(game, game.setup(seats, { target: opts.target ?? 200, stacking: opts.stacking ?? false }, random), random);
  let state = first.state;
  checkState(state);
  if (opts.secrecy) checkSecrecy(state, first.steps);
  let actions = 0;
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
    if (opts.secrecy) checkSecrecy(state, r.steps);
    if (++actions > MAX_ACTIONS) throw new Error('game did not end');
  }
  return { state, actions };
}

const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];

describe('bot simulations', () => {
  it('plays full games of 2–8 bots without breaking a rule or leaking a card', () => {
    let longest = 0;
    for (let seed = 1; seed <= 140; seed++) {
      const n = 2 + (seed % 7);
      const table = Array.from({ length: n }, (_, k) => LEVELS[(seed + k) % 3]);
      const { state: end, actions } = playGame(seed, table, { secrecy: true, stacking: seed % 2 === 0, target: seed % 3 ? 200 : 'auto' });
      longest = Math.max(longest, actions);
      expect(end.winners).toHaveLength(1);
      const winner = end.players.find((p) => p.seat === end.winners[0])!;
      expect(winner.total).toBeGreaterThanOrEqual(end.target);
      expect(Math.max(...end.players.map((p) => p.total))).toBe(winner.total);
      expect(game.standings(end)[0]).toMatchObject({ seat: winner.seat, place: 1 });
    }
    console.log(`longest game: ${longest} actions`);
  }, 300_000);

  it('plays many more games quickly, every player count and every target', () => {
    const targets = ['auto', 100, 200, 300, 500] as const;
    for (let seed = 1; seed <= 280; seed++) {
      const n = 2 + (seed % 7);
      const table = Array.from({ length: n }, (_, k) => LEVELS[(seed * 7 + k) % 3]);
      const { state: end } = playGame(1000 + seed, table, { target: targets[seed % 5], stacking: seed % 3 === 0 });
      expect(end.winners).toHaveLength(1);
    }
  }, 300_000);

  it('harder bots win more often than easy ones', () => {
    const tables: [string, BotLevel[]][] = [
      ['3 bots', ['easy', 'normal', 'hard']],
      ['hard vs easy', ['hard', 'easy']],
      ['normal vs easy', ['normal', 'easy']],
      ['hard vs normal', ['hard', 'normal']],
    ];
    const results: Record<string, Record<BotLevel, number>> = {};
    for (const [name, levels] of tables) {
      const wins = { easy: 0, normal: 0, hard: 0 };
      for (let seed = 1; seed <= 300; seed++) {
        // Turn the table so every level sits in every seat.
        const table = levels.map((_, k) => levels[(k + seed) % levels.length]);
        const end = playGame(20_000 + seed, table).state;
        wins[table[Number(end.winners[0].slice(1))]]++;
      }
      results[name] = wins;
    }
    console.log('wins by level (300 games per table):', results);
    expect(results['3 bots'].hard).toBeGreaterThan(results['3 bots'].easy * 1.5);
    expect(results['3 bots'].normal).toBeGreaterThan(results['3 bots'].easy);
    expect(results['hard vs easy'].hard).toBeGreaterThan(180);
    expect(results['normal vs easy'].normal).toBeGreaterThan(150);
  }, 300_000);

  it('reports pacing for balance (rounds per game, actions per round, points per round)', () => {
    for (const n of [2, 4, 8]) {
      let rounds = 0;
      let actions = 0;
      let points = 0;
      let animMs = 0;
      const GAMES_N = 60;
      for (let seed = 1; seed <= GAMES_N; seed++) {
        const random = seededRandom(50_000 + seed);
        const seats = Array.from({ length: n }, (_, k) => `s${k}`);
        let state = runStart(game, game.setup(seats, { target: 200, stacking: false }, random), random).state;
        while (!game.isOver(state)) {
          const seat = game.awaiting(state)[0];
          const action = game.bot(state, seat, 'normal', random);
          const r = runAction(game, state, seat, action, random);
          if (action.type !== 'next') actions++;
          for (const st of r.steps) {
            animMs += game.eventDuration!(st.event);
            if (st.event.type === 'roundEnd') {
              rounds++;
              points += st.event.scores.reduce((sum, sc) => sum + sc.score, 0);
            }
          }
          state = r.state;
        }
      }
      console.log(
        `${n} normal bots, ${GAMES_N} games to 200: ${(rounds / GAMES_N).toFixed(1)} rounds/game, ` +
          `${(actions / rounds).toFixed(0)} actions/round, ${(points / rounds).toFixed(0)} pts/round, ` +
          // Bots think 1.4–2.4 s before each action, on top of the animations.
          `~${((animMs + actions * 1900) / rounds / 60_000).toFixed(1)} min/round with bots`,
      );
      expect(rounds).toBeGreaterThan(0);
    }
  }, 300_000);
});
