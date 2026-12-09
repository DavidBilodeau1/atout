import { describe, expect, it } from 'vitest';
import type { BotLevel, Card } from '@atout/engine';
import { runAction, runStart, seededRandom } from '@atout/engine';
import { escalier as game } from './index';
import { buildTargets, canBuild, cardValue, createState, isWild, newDeck, nextValue, pileValue, stockSizeFor } from './rules';
import type { EscAction, EscEvent, EscState } from './types';
import { DECK_SIZE, MAX_TURN_MOVES, STALL_ROUNDS } from './types';

const SEATS = ['a', 'b', 'c'];
const FACES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q'];
/** Faces of a building pile of value `n`: A, 2, … */
const ladder = (n: number) => FACES.slice(0, n);
const face = (c: Card) => (c.kind === 'standard' ? c.rank : 'JK');

interface Table {
  seats?: string[];
  /** Per player, bottom to top. Default: two Jacks (a Jack fits nowhere below 10). */
  stocks?: string[][];
  hands?: string[][];
  /** Per player, four piles, bottom to top. */
  discards?: string[][][];
  /** Building piles, bottom to top. */
  builds?: string[][];
  /** Next cards drawn, in order. */
  deck?: string[];
  completed?: string[];
  /** Put the rest of the cards under the deck (default) or leave them out. */
  rest?: boolean;
}

/** A position in the middle of a game, player "a" to play. Cards come from a real deck, so ids stay unique. */
function table(o: Table = {}): EscState {
  const seats = o.seats ?? SEATS;
  const s = createState(seats, { stock: 20 }, seededRandom(1));
  const pool = newDeck();
  const take = (f: string) => {
    const k = pool.findIndex((c) => face(c) === f);
    if (k < 0) throw new Error(`no more ${f}`);
    return pool.splice(k, 1)[0];
  };
  s.players.forEach((p, k) => {
    p.stock = (o.stocks?.[k] ?? ['J', 'J']).map(take);
    p.hand = (o.hands?.[k] ?? []).map(take);
    p.discards = [0, 1, 2, 3].map((d) => (o.discards?.[k]?.[d] ?? []).map(take));
  });
  s.builds = [0, 1, 2, 3].map((b) => (o.builds?.[b] ?? []).map(take));
  s.completed = (o.completed ?? []).map(take);
  const next = (o.deck ?? []).map(take).reverse();
  s.deck = o.rest === false ? next : [...pool, ...next];
  s.first = 0;
  s.turn = 0;
  return s;
}

function act(state: EscState, seat: string, action: EscAction) {
  const err = game.validate(state, seat, action);
  if (err) throw new Error(`${seat} ${JSON.stringify(action)}: ${err}`);
  const r = runAction(game, state, seat, action, seededRandom(3));
  return { state: r.state, events: r.steps.map((st) => st.event) };
}

const p = (s: EscState, seat: string) => s.players.find((x) => x.seat === seat)!;
const handId = (s: EscState, seat: string, f: string) => p(s, seat).hand.find((c) => face(c) === f)!.id;
const types = (events: EscEvent[]) => events.map((e) => e.type);
const values = (s: EscState) => s.builds.map(pileValue);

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

describe('cards', () => {
  it('uses three decks with jokers: 162 cards, 18 of them wild', () => {
    const deck = newDeck();
    expect(deck).toHaveLength(DECK_SIZE);
    expect(DECK_SIZE).toBe(162);
    expect(new Set(deck.map((c) => c.id)).size).toBe(162);
    expect(deck.filter(isWild)).toHaveLength(12 + 6);
  });

  it('counts Ace to Queen as 1 to 12; Kings and jokers have no value of their own', () => {
    const deck = newDeck();
    const of = (f: string) => deck.find((c) => face(c) === f)!;
    expect(FACES.map((f) => cardValue(of(f)))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(cardValue(of('K'))).toBeNull();
    expect(cardValue(of('JK'))).toBeNull();
    expect(isWild(of('K')) && isWild(of('JK'))).toBe(true);
    expect(isWild(of('Q'))).toBe(false);
  });

  it('builds up by one from the Ace, a wild fitting anywhere below 12', () => {
    const deck = newDeck();
    const of = (f: string) => deck.find((c) => face(c) === f)!;
    const pileOf = (n: number) => ladder(n).map(of);
    expect(nextValue([])).toBe(1);
    expect(canBuild(of('A'), [])).toBe(true);
    expect(canBuild(of('2'), [])).toBe(false);
    expect(canBuild(of('K'), [])).toBe(true);
    expect(canBuild(of('5'), pileOf(4))).toBe(true);
    expect(canBuild(of('6'), pileOf(4))).toBe(false);
    expect(canBuild(of('Q'), pileOf(11))).toBe(true);
    expect(canBuild(of('JK'), pileOf(11))).toBe(true);
    expect(canBuild(of('JK'), pileOf(12))).toBe(false);
    expect(pileValue(pileOf(7))).toBe(7);
    expect(buildTargets(of('3'), [pileOf(2), [], pileOf(2), pileOf(3)])).toEqual([0, 2]);
    expect(buildTargets(of('K'), [pileOf(2), [], pileOf(11), pileOf(3)])).toEqual([0, 1, 2, 3]);
  });
});

describe('setup and deal', () => {
  it('sanitizes the stock size option', () => {
    expect(game.sanitizeConfig({ stock: 30 })).toEqual({ stock: 30 });
    expect(game.sanitizeConfig({ stock: 10 })).toEqual({ stock: 10 });
    expect(game.sanitizeConfig({ stock: 25 })).toEqual({ stock: 20 });
    expect(game.sanitizeConfig({ stock: '30' })).toEqual({ stock: 20 });
    expect(game.sanitizeConfig(null)).toEqual({ stock: 20 });
  });

  it('caps the stock at 20 cards from 4 players on, so enough cards stay in play', () => {
    expect(stockSizeFor(30, 2)).toBe(30);
    expect(stockSizeFor(30, 3)).toBe(30);
    expect(stockSizeFor(30, 4)).toBe(20);
    expect(stockSizeFor(30, 6)).toBe(20);
    expect(stockSizeFor(10, 6)).toBe(10);
    const seats = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { state } = runStart(game, game.setup(seats, { stock: 30 }, seededRandom(1)), seededRandom(2));
    expect(state.stockSize).toBe(20);
    expect(state.players.map((x) => x.stock.length)).toEqual([20, 20, 20, 20, 20, 20]);
  });

  it('deals one stock per player (one event each), then the first player draws five', () => {
    const initial = createState(SEATS, { stock: 30 }, seededRandom(1));
    initial.first = 1;
    const r = runStart(game, initial, seededRandom(2));
    const events = r.steps.map((st) => st.event);
    expect(types(events)).toEqual(['deal', 'deal', 'deal', 'turn', 'draw', 'draw', 'draw', 'draw', 'draw']);
    expect(events.slice(0, 3).map((e) => e.type === 'deal' && [e.seat, e.count])).toEqual([
      ['b', 30],
      ['c', 30],
      ['a', 30],
    ]);
    const s = r.state;
    const first = events[0];
    expect(first.type === 'deal' && first.top).toEqual(p(s, 'b').stock.at(-1));
    expect(p(s, 'b').hand).toHaveLength(5);
    expect(p(s, 'a').hand).toHaveLength(0);
    expect(s.deck).toHaveLength(162 - 90 - 5);
    expect(game.awaiting(s)).toEqual(['b']);
  });
});

describe('building', () => {
  it('starts a pile with an Ace, or a wild played as 1', () => {
    let s = table({ hands: [['A', 'K', '2', '5', '7']] });
    expect(game.validate(s, 'a', { type: 'play', source: handId(s, 'a', '2'), to: 1 })).toBe('cannot_build');
    let r = act(s, 'a', { type: 'play', source: handId(s, 'a', 'A'), to: 0 });
    expect(r.events).toEqual([expect.objectContaining({ type: 'play', seat: 'a', from: { kind: 'hand' }, pile: 0, value: 1, revealed: null })]);
    s = r.state;
    r = act(s, 'a', { type: 'play', source: handId(s, 'a', 'K'), to: 1 });
    expect(r.events[0]).toMatchObject({ type: 'play', pile: 1, value: 1 });
    s = act(r.state, 'a', { type: 'play', source: handId(r.state, 'a', '2'), to: 1 }).state;
    expect(values(s)).toEqual([1, 2, 0, 0]);
    expect(game.awaiting(s)).toEqual(['a']);
  });

  it('a wild played as 12 completes the pile, which is set aside', () => {
    const s = table({ builds: [ladder(11)], hands: [['JK', '5', '6', '7', '8']] });
    const r = act(s, 'a', { type: 'play', source: handId(s, 'a', 'JK'), to: 0 });
    expect(types(r.events)).toEqual(['play', 'complete']);
    expect(r.events[0]).toMatchObject({ value: 12 });
    expect(r.events[1]).toEqual({ type: 'complete', pile: 0, count: 12 });
    expect(r.state.builds[0]).toEqual([]);
    expect(r.state.completed).toHaveLength(12);
  });

  it('a Queen completes a pile too', () => {
    const s = table({ builds: [[], ladder(11)], hands: [['Q', '5']] });
    const r = act(s, 'a', { type: 'play', source: handId(s, 'a', 'Q'), to: 1 });
    expect(types(r.events)).toEqual(['play', 'complete']);
    expect(values(r.state)).toEqual([0, 0, 0, 0]);
  });

  it('plays the top of a discard pile, and the stock card, which turns the next one up', () => {
    const s = table({ stocks: [['9', '4']], discards: [[['7', '3']]], builds: [ladder(2)], hands: [['5', '6', '8', '10', 'J']] });
    let r = act(s, 'a', { type: 'play', source: 0, to: 0 });
    expect(r.events[0]).toMatchObject({ from: { kind: 'discard', pile: 0 }, value: 3 });
    expect(face(p(r.state, 'a').discards[0].at(-1)!)).toBe('7');
    r = act(r.state, 'a', { type: 'play', source: 'stock', to: 0 });
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ from: { kind: 'stock' }, value: 4 });
    const e = r.events[0];
    expect(e.type === 'play' && e.revealed && face(e.revealed)).toBe('9');
    expect(p(r.state, 'a').stock).toHaveLength(1);
    expect(r.state.idle).toBe(0);
    expect(game.awaiting(r.state)).toEqual(['a']);
  });
});

describe('turns', () => {
  it('a discard ends the turn; the next player draws back up to five', () => {
    const s = table({
      hands: [
        ['5', '6', '7', '8', '9'],
        ['A', '2'],
      ],
      deck: ['3', '4', '10'],
    });
    const r = act(s, 'a', { type: 'discard', card: handId(s, 'a', '9'), pile: 2 });
    expect(types(r.events)).toEqual(['discard', 'turn', 'draw', 'draw', 'draw']);
    expect(r.events[0]).toMatchObject({ seat: 'a', pile: 2 });
    expect(r.events[1]).toEqual({ type: 'turn', seat: 'b' });
    expect(p(r.state, 'b').hand.map(face)).toEqual(['A', '2', '3', '4', '10']);
    expect(p(r.state, 'a').discards[2].map(face)).toEqual(['9']);
    expect(game.awaiting(r.state)).toEqual(['b']);
  });

  it('any card may be discarded on any discard pile, but only from the hand', () => {
    const s = table({ hands: [['K', '6']], discards: [[['2'], ['Q']]] });
    expect(game.validate(s, 'a', { type: 'discard', card: handId(s, 'a', 'K'), pile: 0 })).toBeNull();
    expect(game.validate(s, 'a', { type: 'discard', card: handId(s, 'a', '6'), pile: 3 })).toBeNull();
    expect(game.validate(s, 'a', { type: 'discard', card: p(s, 'a').stock.at(-1)!.id, pile: 3 })).toBe('not_in_hand');
    expect(game.validate(s, 'a', { type: 'discard', card: p(s, 'a').discards[1][0].id, pile: 3 })).toBe('not_in_hand');
    expect(game.validate(s, 'a', { type: 'discard', card: handId(s, 'a', '6'), pile: 4 })).toBe('bad_pile');
  });

  it('emptying the hand during the turn draws five more, and the turn goes on', () => {
    const s = table({ hands: [['A', '2', '3']], deck: ['4', '5', '6', '7', '8', '9'] });
    let state = s;
    for (const f of ['A', '2']) state = act(state, 'a', { type: 'play', source: handId(state, 'a', f), to: 0 }).state;
    const r = act(state, 'a', { type: 'play', source: handId(state, 'a', '3'), to: 0 });
    expect(types(r.events)).toEqual(['play', 'draw', 'draw', 'draw', 'draw', 'draw']);
    expect(p(r.state, 'a').hand.map(face)).toEqual(['4', '5', '6', '7', '8']);
    expect(game.awaiting(r.state)).toEqual(['a']);
  });

  it('shuffles the completed piles into a new draw pile when it runs out', () => {
    const s = table({ hands: [['A']], deck: ['5', '6'], completed: ladder(12), rest: false });
    const r = act(s, 'a', { type: 'play', source: handId(s, 'a', 'A'), to: 0 });
    expect(types(r.events)).toEqual(['play', 'draw', 'draw', 'reshuffle', 'draw', 'draw', 'draw']);
    expect(r.events[3]).toEqual({ type: 'reshuffle', count: 12 });
    expect(r.state.completed).toEqual([]);
    expect(r.state.deck).toHaveLength(9);
    expect(p(r.state, 'a').hand).toHaveLength(5);
  });

  it('a pile completed with an empty hand and nothing to draw refills the hand at once', () => {
    const s = table({ hands: [[], ['5']], discards: [[['Q']]], builds: [ladder(11)], rest: false });
    const r = act(s, 'a', { type: 'play', source: 0, to: 0 });
    expect(types(r.events)).toEqual(['play', 'complete', 'reshuffle', 'draw', 'draw', 'draw', 'draw', 'draw']);
    expect(p(r.state, 'a').hand).toHaveLength(5);
  });

  it('with an empty hand and nothing to draw, the turn goes on with the stock and discard piles', () => {
    const s = table({ stocks: [['9', '2']], hands: [['A'], ['5']], discards: [[['3']]], rest: false });
    let r = act(s, 'a', { type: 'play', source: handId(s, 'a', 'A'), to: 0 });
    expect(types(r.events)).toEqual(['play']);
    expect(game.awaiting(r.state)).toEqual(['a']);
    expect(game.validate(r.state, 'a', { type: 'pass' })).toBeNull();
    r = act(r.state, 'a', { type: 'play', source: 'stock', to: 0 });
    // The 3 on the discard pile is the last thing a can play: the turn then passes by itself.
    r = act(r.state, 'a', { type: 'play', source: 0, to: 0 });
    expect(types(r.events)).toEqual(['play', 'pass', 'turn']);
    expect(r.events[1]).toEqual({ type: 'pass', seat: 'a', forced: true });
    expect(game.awaiting(r.state)).toEqual(['b']);
  });

  it('pass is only allowed with an empty hand', () => {
    const s = table({ hands: [['5']] });
    expect(game.validate(s, 'a', { type: 'pass' })).toBe('hand_not_empty');
    const t = table({ stocks: [['9', 'A']], hands: [[], ['5']], rest: false });
    const r = act(t, 'a', { type: 'pass' });
    expect(types(r.events)).toEqual(['pass', 'turn']);
    expect(r.events[0]).toEqual({ type: 'pass', seat: 'a', forced: false });
    expect(p(r.state, 'a').stock).toHaveLength(2);
  });

  it('a player with an empty hand, nothing to draw and nothing to play passes automatically', () => {
    const s = table({ hands: [['5'], [], ['6']], rest: false });
    const r = act(s, 'a', { type: 'discard', card: handId(s, 'a', '5'), pile: 0 });
    expect(types(r.events)).toEqual(['discard', 'turn', 'pass', 'turn']);
    expect(r.events[2]).toEqual({ type: 'pass', seat: 'b', forced: true });
    expect(game.awaiting(r.state)).toEqual(['c']);
  });
});

describe('end of the game', () => {
  it('playing the last stock card wins at once', () => {
    const s = table({ stocks: [['3'], ['Q', 'J', '10'], ['J', 'J']], builds: [ladder(2)], hands: [['5']] });
    const r = act(s, 'a', { type: 'play', source: 'stock', to: 0 });
    expect(types(r.events)).toEqual(['play', 'gameEnd']);
    expect(r.events[0]).toMatchObject({ revealed: null });
    expect(r.events[1]).toEqual({ type: 'gameEnd', winners: ['a'], reason: 'stock' });
    expect(game.isOver(r.state)).toBe(true);
    expect(game.awaiting(r.state)).toEqual([]);
    expect(game.validate(r.state, 'a', { type: 'discard', card: handId(r.state, 'a', '5'), pile: 0 })).toBe('not_your_turn');
    expect(game.standings(r.state)).toEqual([
      { seat: 'a', score: 20, place: 1 },
      { seat: 'c', score: 18, place: 2 },
      { seat: 'b', score: 17, place: 3 },
    ]);
  });

  it('the last stock card may complete a pile on its way out', () => {
    const s = table({ stocks: [['K']], builds: [ladder(11)], hands: [['5']] });
    const r = act(s, 'a', { type: 'play', source: 'stock', to: 0 });
    expect(types(r.events)).toEqual(['play', 'complete', 'gameEnd']);
    expect(r.events[0]).toMatchObject({ value: 12 });
  });

  it('a full round in which no card moves shuffles every discard pile into the draw pile, and play goes on', () => {
    const s = table({
      stocks: [['Q', 'J'], ['Q', 'Q', 'J'], ['J']],
      hands: [['5']],
      discards: [[], [['7'], [], ['8', '9'], []]],
      rest: false,
    });
    const r = act(s, 'a', { type: 'discard', card: handId(s, 'a', '5'), pile: 0 });
    // b, c then a can't move: hands empty, nothing to draw, nothing fits on the empty staircases.
    expect(types(r.events)).toEqual(['discard', 'turn', 'pass', 'turn', 'pass', 'turn', 'pass', 'recycle', 'turn', 'draw', 'draw', 'draw', 'draw']);
    expect(r.events[7]).toEqual({ type: 'recycle', count: 4 });
    expect(r.state.players.every((x) => x.discards.every((d) => d.length === 0))).toBe(true);
    expect(r.state.deck).toHaveLength(0);
    expect(p(r.state, 'b').hand.map(face).sort()).toEqual(['5', '7', '8', '9']);
    expect(game.isOver(r.state)).toBe(false);
    expect(game.awaiting(r.state)).toEqual(['b']);
  });

  it('with no discard left to shuffle either, the game ends; fewest stock cards left wins', () => {
    const s = table({ stocks: [['Q', 'J'], ['Q', 'Q', 'J'], ['J']], rest: false });
    const r = act(s, 'a', { type: 'pass' });
    expect(types(r.events)).toEqual(['pass', 'turn', 'pass', 'turn', 'pass', 'gameEnd']);
    expect(r.events.at(-1)).toEqual({ type: 'gameEnd', winners: ['c'], reason: 'stalemate' });
    expect(game.standings(r.state).map((x) => [x.seat, x.place])).toEqual([
      ['c', 1],
      ['a', 2],
      ['b', 3],
    ]);
  });

  it('players tied on stock cards share the win of a stalemate', () => {
    const s = table({ stocks: [['J'], ['Q', 'J'], ['J']], rest: false });
    const r = act(s, 'a', { type: 'pass' });
    expect(r.state.winners).toEqual(['a', 'c']);
    expect(game.standings(r.state).filter((x) => x.place === 1)).toHaveLength(2);
  });

  it(`ends the game after ${STALL_ROUNDS} rounds without a stock card played`, () => {
    const s = table({ hands: [['5', '6'], ['7']] });
    s.idle = STALL_ROUNDS * 3 - 2;
    let r = act(s, 'a', { type: 'discard', card: handId(s, 'a', '5'), pile: 0 });
    expect(game.isOver(r.state)).toBe(false);
    r = act(r.state, 'b', { type: 'discard', card: handId(r.state, 'b', '7'), pile: 0 });
    expect(r.events.at(-1)).toMatchObject({ type: 'gameEnd', reason: 'stalemate' });

    // A stock card played restarts the count.
    const t = table({ stocks: [['9', 'A']], hands: [['5', '6'], ['7']] });
    t.idle = STALL_ROUNDS * 3 - 1;
    const u = act(t, 'a', { type: 'turn', moves: [{ type: 'play', source: 'stock', to: 0 }] });
    const v = act(u.state, 'a', { type: 'discard', card: handId(u.state, 'a', '5'), pile: 0 });
    expect(game.isOver(v.state)).toBe(false);
    expect(v.state.idle).toBe(1);
  });
});

describe('whole-turn action', () => {
  const position = () =>
    table({ stocks: [['9', '6']], builds: [ladder(2)], hands: [['3', '4', 'J', 'J', '10'], ['A']], discards: [[['5']]], deck: ['2', '7', '8', 'Q'] });

  it('plays every move in order, each with its own event', () => {
    const s = position();
    const moves = [
      { type: 'play', source: handId(s, 'a', '3'), to: 0 },
      { type: 'play', source: handId(s, 'a', '4'), to: 0 },
      { type: 'play', source: 0, to: 0 },
      { type: 'play', source: 'stock', to: 0 },
    ] as const;
    const r = act(s, 'a', { type: 'turn', moves: [...moves] });
    expect(types(r.events)).toEqual(['play', 'play', 'play', 'play']);
    expect(r.events.map((e) => e.type === 'play' && e.value)).toEqual([3, 4, 5, 6]);
    expect(game.awaiting(r.state)).toEqual(['a']);
    const end = act(r.state, 'a', { type: 'turn', moves: [{ type: 'discard', card: handId(r.state, 'a', 'J'), pile: 1 }] });
    expect(types(end.events)).toEqual(['discard', 'turn', 'draw', 'draw', 'draw', 'draw']);
    expect(game.awaiting(end.state)).toEqual(['b']);
  });

  it('may end with a discard', () => {
    const s = position();
    const r = act(s, 'a', {
      type: 'turn',
      moves: [
        { type: 'play', source: handId(s, 'a', '3'), to: 0 },
        { type: 'discard', card: handId(s, 'a', '10'), pile: 3 },
      ],
    });
    expect(types(r.events)).toEqual(['play', 'discard', 'turn', 'draw', 'draw', 'draw', 'draw']);
  });

  it('stops at the first card turned up: a stock card, a refilled hand, or the end of the turn', () => {
    const s = position();
    const discardJ = { type: 'discard', card: handId(s, 'a', 'J'), pile: 1 } as const;
    const stock = [
      { type: 'play', source: handId(s, 'a', '3'), to: 0 },
      { type: 'play', source: handId(s, 'a', '4'), to: 0 },
      { type: 'play', source: 0, to: 0 },
      { type: 'play', source: 'stock', to: 0 },
    ] as const;
    expect(game.validate(s, 'a', { type: 'turn', moves: [...stock, discardJ] })).toBe('must_stop');
    expect(game.validate(s, 'a', { type: 'turn', moves: [discardJ, discardJ] })).toBe('must_stop');

    const t = table({ hands: [['A', '5']], deck: ['2', '3', '4', '6', '7'] });
    const refill = [
      { type: 'play', source: handId(t, 'a', 'A'), to: 0 },
      { type: 'discard', card: handId(t, 'a', '5'), pile: 0 },
    ] as const;
    expect(game.validate(t, 'a', { type: 'turn', moves: [...refill] })).toBeNull();
    const u = table({ hands: [['A']], deck: ['2', '3', '4', '6', '7'] });
    expect(game.validate(u, 'a', { type: 'turn', moves: [{ type: 'play', source: handId(u, 'a', 'A'), to: 0 }, refill[1]] })).toBe('must_stop');

    // With nothing left to draw, an empty hand reveals nothing: the turn may go on.
    const v = table({ stocks: [['9', '2']], hands: [['A']], rest: false });
    const moves = [
      { type: 'play', source: handId(v, 'a', 'A'), to: 0 },
      { type: 'play', source: 'stock', to: 0 },
    ] as const;
    expect(game.validate(v, 'a', { type: 'turn', moves: [...moves] })).toBeNull();
  });

  it('rejects the whole action when one move is illegal, and leaves the state untouched', () => {
    const s = position();
    const before = JSON.stringify(s);
    const moves = [
      { type: 'play', source: handId(s, 'a', '3'), to: 0 },
      { type: 'play', source: handId(s, 'a', '10'), to: 0 },
    ];
    expect(game.validate(s, 'a', { type: 'turn', moves })).toBe('cannot_build');
    expect(game.validate(s, 'a', { type: 'turn', moves: [moves[0], { type: 'play', source: handId(s, 'a', '3'), to: 0 }] })).toBe('not_in_hand');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('rejects empty, oversized and nested turns', () => {
    const s = position();
    const discardJ = { type: 'discard', card: handId(s, 'a', 'J'), pile: 1 };
    expect(game.validate(s, 'a', { type: 'turn', moves: [] })).toBe('malformed');
    expect(game.validate(s, 'a', { type: 'turn' })).toBe('malformed');
    expect(game.validate(s, 'a', { type: 'turn', moves: Array(MAX_TURN_MOVES + 1).fill(discardJ) })).toBe('too_many_moves');
    expect(game.validate(s, 'a', { type: 'turn', moves: [{ type: 'turn', moves: [discardJ] }] })).toBe('malformed');
  });
});

describe('validation', () => {
  it('rejects players out of turn', () => {
    const s = table({ hands: [['5'], ['6']] });
    expect(game.validate(s, 'b', { type: 'discard', card: handId(s, 'b', '6'), pile: 0 })).toBe('not_your_turn');
    expect(game.validate(s, 'z', { type: 'pass' })).toBe('not_a_player');
  });

  it('names what is wrong with a move', () => {
    const s = table({ hands: [['5', 'A']], discards: [[['3'], []]] });
    const a = (action: unknown) => game.validate(s, 'a', action);
    expect(a({ type: 'play', source: handId(s, 'a', 'A'), to: 4 })).toBe('bad_pile');
    expect(a({ type: 'play', source: handId(s, 'a', 'A'), to: 1.5 })).toBe('bad_pile');
    expect(a({ type: 'play', source: handId(s, 'a', 'A'), to: '0' })).toBe('bad_pile');
    expect(a({ type: 'play', source: 4, to: 0 })).toBe('bad_source');
    expect(a({ type: 'play', source: -1, to: 0 })).toBe('bad_source');
    expect(a({ type: 'play', source: { id: 'x' }, to: 0 })).toBe('bad_source');
    expect(a({ type: 'play', source: 1, to: 0 })).toBe('empty_pile');
    expect(a({ type: 'play', source: 0, to: 0 })).toBe('cannot_build');
    expect(a({ type: 'play', source: 'stock', to: 0 })).toBe('cannot_build');
    expect(a({ type: 'play', source: 'QS.0', to: 0 })).toBe('not_in_hand');
    expect(a({ type: 'play', source: handId(s, 'a', '5'), to: 0 })).toBe('cannot_build');
    expect(a({ type: 'play', source: handId(s, 'a', 'A'), to: 0 })).toBeNull();
    expect(a({ type: 'discard', card: 7, pile: 0 })).toBe('not_in_hand');
    expect(a({ type: 'jump' })).toBe('malformed');
  });

  it('never throws on junk', () => {
    const s = table({ hands: [['5', 'A']] });
    const junk: unknown[] = [
      null,
      undefined,
      0,
      'play',
      [],
      {},
      { type: 'play' },
      { type: 'play', source: null, to: 0 },
      { type: 'play', source: NaN, to: 0 },
      { type: 'play', source: 1e9, to: 0 },
      { type: 'play', source: '__proto__', to: 0 },
      { type: 'play', source: 'constructor', to: 'length' },
      { type: 'discard', card: null, pile: null },
      { type: 'discard', card: '__proto__', pile: -0.5 },
      { type: 'turn', moves: 'x' },
      { type: 'turn', moves: [null] },
      { type: 'turn', moves: [[]] },
      { type: 'turn', moves: [{ type: 'play', source: 'stock', to: '0' }] },
      { type: 'turn', moves: { length: 3 } },
    ];
    for (const action of junk) {
      expect(() => game.validate(s, 'a', action)).not.toThrow();
      expect(typeof game.validate(s, 'a', action)).toBe('string');
    }
  });
});

describe('secrecy', () => {
  const started = () => runStart(game, createState(SEATS, { stock: 20 }, seededRandom(4)), seededRandom(5));

  it("shows your hand, every stock's top card and every discard pile; hides other hands, the deck and face-down stock cards", () => {
    const { state } = started();
    const seat = game.awaiting(state)[0];
    const other = SEATS.find((x) => x !== seat)!;
    const v = game.view(state, seat);
    expect(v).not.toHaveProperty('deck');
    expect(v.deckCount).toBe(state.deck.length);
    const mine = v.players.find((x) => x.seat === seat)!;
    expect(mine.hand).toEqual(p(state, seat).hand);
    const theirs = v.players.find((x) => x.seat === other)!;
    expect(theirs.hand).toBeNull();
    expect(theirs.stockTop).toEqual(p(state, other).stock.at(-1));
    expect(theirs.stockCount).toBe(20);

    const seen = cardIds(v);
    const hidden = [...state.deck, ...state.players.flatMap((x) => x.stock.slice(0, -1))];
    expect(hidden.filter((c) => seen.has(c.id))).toEqual([]);
    const spectator = game.view(state, null);
    expect(spectator.players.every((x) => x.hand === null)).toBe(true);
  });

  it('a drawn card is only shown to the player who drew it', () => {
    const r = started();
    const draw = r.steps.map((st) => st.event).find((e) => e.type === 'draw')!;
    if (draw.type !== 'draw') throw new Error('no draw');
    const others = SEATS.filter((x) => x !== draw.seat);
    expect(game.redactEvent!(draw, draw.seat)).toEqual(draw);
    expect(game.redactEvent!(draw, others[0])).toEqual({ ...draw, card: null });
    expect(game.redactEvent!(draw, null)).toEqual({ ...draw, card: null });
    const deal = r.steps[0].event;
    expect(game.redactEvent!(deal, others[0])).toEqual(deal);
  });
});

describe('bots', () => {
  const plan = (s: EscState, level: BotLevel, seed = 1) => {
    const action = game.bot(s, 'a', level, seededRandom(seed));
    expect(game.validate(s, 'a', action)).toBeNull();
    if (action.type !== 'turn') throw new Error('bots send whole turns');
    return action.moves;
  };
  const sources = (s: EscState, moves: ReturnType<typeof plan>) =>
    moves.map((m) => {
      if (m.type !== 'play') return m.type;
      if (typeof m.source === 'number') return `discard${m.source}`;
      return m.source === 'stock' ? 'stock' : face(p(s, 'a').hand.find((c) => c.id === m.source)!);
    });

  it('normal and hard chain hand and discard cards up to the stock card', () => {
    const s = table({ stocks: [['9', '6']], builds: [ladder(2)], hands: [['3', '4', 'J', 'J', '10']], discards: [[['5']]] });
    for (const level of ['normal', 'hard'] as const) expect(sources(s, plan(s, level))).toEqual(['3', '4', 'discard0', 'stock']);
  });

  it('normal and hard spend a wild to free the stock card; easy does not', () => {
    const s = table({ stocks: [['9', '5']], builds: [ladder(3)], hands: [['K', '9', 'J', '10', '8']] });
    for (const level of ['normal', 'hard'] as const) expect(sources(s, plan(s, level))).toEqual(['K', 'stock']);
    for (let seed = 1; seed <= 10; seed++) expect(sources(s, plan(s, 'easy', seed))).not.toContain('stock');
  });

  it('easy plays its stock card when it fits right away', () => {
    const s = table({ stocks: [['9', '4']], builds: [ladder(3)], hands: [['K', '9', 'J', '10', '8']] });
    expect(sources(s, plan(s, 'easy'))).toEqual(['stock']);
  });

  it('hard saves its wilds when they cannot free the stock card; normal spends them to draw again', () => {
    const s = table({ stocks: [['9', 'Q']], hands: [['K', 'A', '2']] });
    expect(sources(s, plan(s, 'hard'))).not.toContain('K');
    expect(sources(s, plan(s, 'normal'))).toEqual(['A', '2', 'K']);
  });

  it('hard does not leave a pile one below the next player’s stock card', () => {
    const s = table({
      stocks: [
        ['9', 'Q'],
        ['9', '5'],
        ['9', 'Q'],
      ],
      builds: [ladder(3)],
      hands: [['4', '9', '10', 'J', '8']],
    });
    expect(sources(s, plan(s, 'normal'))).toContain('4');
    expect(sources(s, plan(s, 'hard'))).not.toContain('4');
  });

  it('hard and normal discard on a descending run and keep their wilds', () => {
    const s = table({ stocks: [['9', 'Q']], hands: [['K', '6', 'K', 'JK', 'K']], discards: [[['2'], ['7'], ['Q']]] });
    for (const level of ['normal', 'hard'] as const) {
      const moves = plan(s, level);
      expect(moves.at(-1)).toEqual({ type: 'discard', card: handId(s, 'a', '6'), pile: 1 });
    }
  });

  it('with an empty hand and nothing to draw, bots still free their stock card from their discard piles', () => {
    const s = table({ stocks: [['9', '2']], hands: [[], ['5']], discards: [[['3'], ['A']]], rest: false });
    for (const level of ['normal', 'hard'] as const) expect(sources(s, plan(s, level))).toEqual(['discard1', 'stock']);
    for (let seed = 1; seed <= 10; seed++) plan(s, 'easy', seed);
  });
});
