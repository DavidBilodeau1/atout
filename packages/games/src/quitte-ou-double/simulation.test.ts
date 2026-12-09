/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { BotLevel } from '@atout/engine';
import { runAction, runStart, seededRandom } from '@atout/engine';
import { quitteOuDouble as game } from './index';
import { numberValue } from './rules';
import type { QodState } from './types';
import { DECK_SIZE } from './types';

function allCards(s: QodState) {
  const ids = [...s.deck, ...s.discard].map((c) => c.id);
  for (const p of s.players) {
    ids.push(...p.numbers.map((c) => c.id), ...p.jokers.map((c) => c.id), ...p.held.map((c) => c.id), ...p.hit.map((c) => c.id));
    if (p.second) ids.push(p.second.id);
    if (p.duplicate) ids.push(p.duplicate.id);
  }
  return ids;
}

function assert(ok: boolean, what: string) {
  if (!ok) throw new Error(what);
}

function checkInvariants(s: QodState) {
  const ids = allCards(s);
  assert(ids.length === DECK_SIZE && new Set(ids).size === DECK_SIZE, 'every card exists exactly once');
  for (const p of s.players) {
    const values = p.numbers.map(numberValue);
    assert(new Set(values).size === values.length, 'no duplicate value in front of a player');
    assert(p.numbers.length <= 7, 'at most seven numbers');
  }
}

function playGame(seed: number, levels: BotLevel[]) {
  const random = seededRandom(seed);
  const seats = levels.map((_, k) => `s${k}`);
  let state = runStart(game, game.setup(seats, { target: 200 }, random), random).state;
  let actions = 0;
  while (!game.isOver(state)) {
    const awaiting = game.awaiting(state);
    assert(awaiting.length > 0, 'someone must be awaited');
    const seat = awaiting[0];
    const level = levels[seats.indexOf(seat)];
    const action = game.bot(state, seat, level, random);
    const err = game.validate(state, seat, action);
    assert(err === null, `bot chose an invalid action: ${err}`);
    state = runAction(game, state, seat, action, random).state;
    checkInvariants(state);
    if (++actions > 5000) throw new Error('game did not end');
  }
  return state;
}

describe('bot simulations', () => {
  it('plays 400 full games of 2–8 bots without breaking a rule', () => {
    const levels: BotLevel[] = ['easy', 'normal', 'hard'];
    for (let seed = 1; seed <= 400; seed++) {
      const n = 2 + (seed % 7);
      const table = Array.from({ length: n }, (_, k) => levels[(seed + k) % 3]);
      const end = playGame(seed, table);
      expect(end.winners).toHaveLength(1);
      const winner = end.players.find((p) => p.seat === end.winners[0])!;
      expect(winner.total).toBeGreaterThanOrEqual(200);
      expect(Math.max(...end.players.map((p) => p.total))).toBe(winner.total);
    }
  }, 120_000);

  it('harder bots win more often than easy ones', () => {
    const wins = { easy: 0, normal: 0, hard: 0 };
    for (let seed = 1; seed <= 300; seed++) {
      const table: BotLevel[] = seed % 2 ? ['easy', 'normal', 'hard'] : ['hard', 'normal', 'easy'];
      const end = playGame(10_000 + seed, table);
      wins[table[Number(end.winners[0].slice(1))]]++;
    }
    expect(wins.hard).toBeGreaterThan(wins.easy);
    expect(wins.normal).toBeGreaterThan(wins.easy);
    expect(wins.hard).toBeGreaterThan(wins.normal);
    console.log('wins by level (3 bots, 300 games):', wins);
  }, 120_000);

  it('reports pacing for balance (rounds per game, points per round)', () => {
    let rounds = 0;
    let busts = 0;
    let sevens = 0;
    let scored = 0;
    let scoredRounds = 0;
    const GAMES_N = 150;
    for (let seed = 1; seed <= GAMES_N; seed++) {
      const random = seededRandom(50_000 + seed);
      const seats = ['s0', 's1', 's2', 's3'];
      let state = runStart(game, game.setup(seats, { target: 200 }, random), random).state;
      while (!game.isOver(state)) {
        const seat = game.awaiting(state)[0];
        const r = runAction(game, state, seat, game.bot(state, seat, 'normal', random), random);
        for (const st of r.steps) {
          const e = st.event;
          if (e.type === 'bust') busts++;
          if (e.type === 'seven') sevens++;
          if (e.type === 'roundEnd') {
            rounds++;
            for (const sc of e.scores)
              if (sc.score > 0) {
                scored += sc.score;
                scoredRounds++;
              }
          }
        }
        state = r.state;
      }
    }
    console.log(
      `4 normal bots, ${GAMES_N} games: ${(rounds / GAMES_N).toFixed(1)} rounds/game, ` +
        `${((busts / (rounds * 4)) * 100).toFixed(0)}% busts, ${((sevens / rounds) * 100).toFixed(1)}% rounds end on seven, ` +
        `${(scored / scoredRounds).toFixed(1)} pts per scoring hand`,
    );
    expect(rounds).toBeGreaterThan(0);
  }, 120_000);
});
