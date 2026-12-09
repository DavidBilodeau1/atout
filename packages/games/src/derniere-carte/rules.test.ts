import { describe, expect, it } from 'vitest';
import type { Card } from '@atout/engine';
import { runAction, runStart, seededRandom } from '@atout/engine';
import { derniereCarte as game } from './index';
import { autoTarget, canPlay, cardPoints, cardRole, createState, newDeck, sortHand } from './rules';
import type { DcAction, DcEvent, DcState, DcView, TargetChoice } from './types';

const SEATS = ['a', 'b', 'c'];
const card = (id: string) => newDeck(2).find((c) => c.id === id)!;

/** Plain cards used to fill the deal, in this order: clubs, diamonds, spades, hearts. */
const FILLERS = ['clubs', 'diamonds', 'spades', 'hearts'].flatMap((suit) =>
  ['2', '3', '4', '5', '6', '7', '8', '9', '10'].map((rank) => `${rank}${suit[0].toUpperCase()}`),
);

/**
 * A started game. Seat "a" deals, so "b" plays first, then "c", then "a".
 * Hands are dealt from FILLERS, then the cards of `up` are turned up in this
 * order (specials go back into the deck) until a plain one stays.
 */
function rigged({
  up = ['5H'],
  seats = SEATS,
  target = 200,
  stacking = false,
}: { up?: string[]; seats?: string[]; target?: TargetChoice; stacking?: boolean } = {}) {
  const state = createState(seats, { target, stacking }, seededRandom(1));
  const pool = newDeck(seats.length);
  const take = (id: string) =>
    pool.splice(
      pool.findIndex((c) => c.id === id),
      1,
    )[0];
  const upCards = up.map(take);
  const dealt = FILLERS.filter((id) => pool.some((c) => c.id === id))
    .slice(0, 7 * seats.length)
    .map(take);
  // The deck draws from the end: the rest of the deck goes at the bottom.
  state.deck = [...pool, ...[...dealt, ...upCards].reverse()];
  state.dealer = 0;
  const r = runStart(game, state, seededRandom(2));
  return { state: r.state, events: r.steps.map((s) => s.event), dealt };
}

/** Takes a card from wherever it is (deck or a hand). */
function takeCard(s: DcState, id: string): Card {
  for (const pile of [s.deck, ...s.players.map((p) => p.hand)]) {
    const k = pile.findIndex((c) => c.id === id);
    if (k >= 0) return pile.splice(k, 1)[0];
  }
  throw new Error(`${id} is not available`);
}

/** Gives `seat` exactly these cards; its old cards go to the bottom of the deck. Every card still exists once. */
function give(s: DcState, seat: string, ids: string[]) {
  const p = player(s, seat);
  const cards = ids.map((id) => takeCard(s, id));
  s.deck.unshift(...p.hand);
  p.hand = cards;
}

/** Puts these cards on top of the deck: the first id is drawn first. */
function stack(s: DcState, ids: string[]) {
  const cards = ids.map((id) => takeCard(s, id));
  s.deck.push(...cards.reverse());
}

function act(state: DcState, seat: string, action: DcAction) {
  const err = game.validate(state, seat, action);
  if (err) throw new Error(`${seat} ${JSON.stringify(action)}: ${err}`);
  const r = runAction(game, state, seat, action, seededRandom(3));
  return { state: r.state, events: r.steps.map((s) => s.event) };
}

const player = (s: DcState, seat: string) => s.players.find((x) => x.seat === seat)!;
const ids = (s: DcState, seat: string) => player(s, seat).hand.map((c) => c.id);
const types = (events: DcEvent[]) => events.map((e) => e.type);
const top = (s: DcState) => s.discard[s.discard.length - 1].id;
const playCard = (id: string, extra: { suit?: 'spades' | 'hearts' | 'diamonds' | 'clubs'; announce?: boolean } = {}): DcAction => ({
  type: 'play',
  card: id,
  ...extra,
});

describe('deck and cards', () => {
  it('uses one deck with two jokers up to 4 players, two decks from 5', () => {
    expect(newDeck(2)).toHaveLength(54);
    expect(newDeck(4)).toHaveLength(54);
    const big = newDeck(5);
    expect(big).toHaveLength(108);
    expect(new Set(big.map((c) => c.id)).size).toBe(108);
    expect(big.filter((c) => c.kind === 'joker')).toHaveLength(4);
  });

  it('gives each card its role and its points', () => {
    expect(['2H', '10S', 'JH', 'QH', 'KH', 'AH', 'JK0'].map((id) => cardRole(card(id)))).toEqual([
      'plain',
      'plain',
      'skip',
      'reverse',
      'draw2',
      'wild',
      'draw4',
    ]);
    expect(['2H', '10S', 'JH', 'QH', 'KH', 'AH', 'JK0'].map((id) => cardPoints(card(id)))).toEqual([2, 10, 20, 20, 20, 50, 50]);
  });

  it('a card goes on the same suit, the same rank, and Aces and Jokers go on anything', () => {
    const five = card('5H');
    expect(canPlay(card('9H'), five, 'hearts')).toBe(true);
    expect(canPlay(card('5C'), five, 'hearts')).toBe(true);
    expect(canPlay(card('9C'), five, 'hearts')).toBe(false);
    expect(canPlay(card('AC'), five, 'hearts')).toBe(true);
    expect(canPlay(card('JK1'), five, 'hearts')).toBe(true);
    expect(canPlay(card('JH'), card('JS'), 'spades')).toBe(true);
    // After an Ace, the chosen suit counts, not the Ace's own suit.
    expect(canPlay(card('9S'), card('AS'), 'clubs')).toBe(false);
    expect(canPlay(card('9C'), card('AS'), 'clubs')).toBe(true);
    // After a Joker, only the chosen suit (or a wild card).
    expect(canPlay(card('9C'), card('JK0'), 'clubs')).toBe(true);
    expect(canPlay(card('9D'), card('JK0'), 'clubs')).toBe(false);
  });

  it('sorts a hand by suit then rank, Aces high, jokers last, ids untouched', () => {
    const sorted = sortHand(['JK0', 'AH', '2H', 'KS', '10C', '3S'].map(card));
    expect(sorted.map((c) => c.id)).toEqual(['3S', 'KS', '2H', 'AH', '10C', 'JK0']);
  });
});

describe('deal', () => {
  it('deals 7 cards one at a time from the dealer’s left, turns up a card, and b starts', () => {
    const { state, events, dealt } = rigged();
    expect(types(events)).toEqual(['roundStart', ...Array(21).fill('draw'), 'turnUp']);
    expect(events.slice(1, 7).map((e) => (e as Extract<DcEvent, { type: 'draw' }>).seat)).toEqual(['b', 'c', 'a', 'b', 'c', 'a']);
    expect(events.slice(1, 22).every((e) => e.type === 'draw' && e.source === 'deal')).toBe(true);
    expect(ids(state, 'b')).toEqual([0, 3, 6, 9, 12, 15, 18].map((k) => dealt[k].id));
    for (const seat of SEATS) expect(ids(state, seat)).toHaveLength(7);
    expect(top(state)).toBe('5H');
    expect(state.suit).toBe('hearts');
    expect(state.direction).toBe(1);
    expect(state.deck).toHaveLength(54 - 22);
    expect(game.awaiting(state)).toEqual(['b']);
  });

  it('puts specials back into the deck until a 2–10 is turned up', () => {
    const { state, events } = rigged({ up: ['KS', 'JK0', 'AH', '7D'] });
    expect(types(events).slice(22)).toEqual(['turnUp', 'putBack', 'turnUp', 'putBack', 'turnUp', 'putBack', 'turnUp']);
    expect(events.slice(22).map((e) => (e as { card: Card }).card.id)).toEqual(['KS', 'KS', 'JK0', 'JK0', 'AH', 'AH', '7D']);
    expect(state.discard.map((c) => c.id)).toEqual(['7D']);
    expect(state.suit).toBe('diamonds');
    for (const id of ['KS', 'JK0', 'AH']) expect(state.deck.some((c) => c.id === id)).toBe(true);
    expect(state.deck).toHaveLength(54 - 22);
  });
});

describe('playing cards', () => {
  it('plays a card of the same suit and passes the turn on', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['9H', '2C', '3C']);
    const r = act(s0, 'b', playCard('9H'));
    expect(types(r.events)).toEqual(['play']);
    expect(top(r.state)).toBe('9H');
    expect(r.state.suit).toBe('hearts');
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('a card of the same rank changes the suit', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['5S', '2C', '3C']);
    const r = act(s0, 'b', playCard('5S'));
    expect(r.state.suit).toBe('spades');
  });

  it('rejects illegal and malformed actions without throwing', () => {
    const { state } = rigged();
    give(state, 'b', ['9C', '9H', 'AS', '2C']);
    expect(game.validate(state, 'c', playCard('9H'))).toBe('not_your_turn');
    expect(game.validate(state, 'c', { type: 'draw' })).toBe('not_your_turn');
    expect(game.validate(state, 'b', playCard('KH'))).toBe('not_in_hand');
    expect(game.validate(state, 'b', playCard('9C'))).toBe('cannot_play');
    expect(game.validate(state, 'b', { type: 'pass' })).toBe('cannot_pass');
    expect(game.validate(state, 'b', { type: 'next' })).toBe('not_now');
    expect(game.validate(state, 'z', { type: 'draw' })).toBe('not_a_player');
    const garbage: unknown[] = [
      null,
      undefined,
      42,
      'play',
      [],
      {},
      { type: 'nope' },
      { type: 'play' },
      { type: 'play', card: 5 },
      { type: 'play', card: { id: '9H' } },
      { type: 'play', card: '9H', suit: 'stars' },
      { type: 'play', card: '9H', suit: 7 },
      { type: 'play', card: '9H', announce: 'yes' },
      { type: '__proto__' },
      { type: 'toString' },
    ];
    for (const raw of garbage) expect(game.validate(state, 'b', raw)).toEqual(expect.any(String));
  });

  it('only an Ace or a Joker takes a suit, and they need one', () => {
    const { state } = rigged();
    give(state, 'b', ['9H', 'AS', 'JK0']);
    expect(game.validate(state, 'b', playCard('9H', { suit: 'clubs' }))).toBe('bad_suit');
    expect(game.validate(state, 'b', playCard('AS'))).toBe('choose_suit');
    expect(game.validate(state, 'b', playCard('JK0'))).toBe('choose_suit');
    expect(game.validate(state, 'b', playCard('AS', { suit: 'clubs' }))).toBeNull();
  });
});

describe('special cards', () => {
  it('Jack: the next player loses their turn', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['JH', '2C', '3C']);
    const r = act(s0, 'b', playCard('JH'));
    expect(r.events).toEqual([expect.objectContaining({ type: 'play' }), { type: 'skip', seat: 'c', cause: 'skip' }]);
    expect(game.awaiting(r.state)).toEqual(['a']);
  });

  it('Queen: reverses the direction', () => {
    let { state } = rigged();
    give(state, 'b', ['QH', '2C', '3C']);
    give(state, 'a', ['9H', '2D', '3D']);
    const r = act(state, 'b', playCard('QH'));
    expect(types(r.events)).toEqual(['play', 'reverse']);
    expect(r.state.direction).toBe(-1);
    expect(game.awaiting(r.state)).toEqual(['a']);
    state = act(r.state, 'a', playCard('9H')).state;
    expect(game.awaiting(state)).toEqual(['c']);
  });

  it('Queen with two players works like a skip: play again', () => {
    const { state: s0 } = rigged({ seats: ['a', 'b'] });
    give(s0, 'b', ['QH', '2C', '3C']);
    const r = act(s0, 'b', playCard('QH'));
    expect(r.events).toEqual([expect.objectContaining({ type: 'play' }), { type: 'skip', seat: 'a', cause: 'reverse' }]);
    expect(r.state.direction).toBe(1);
    expect(game.awaiting(r.state)).toEqual(['b']);
  });

  it('Jack with two players: play again', () => {
    const { state: s0 } = rigged({ seats: ['a', 'b'] });
    give(s0, 'b', ['JH', '2C', '3C']);
    expect(game.awaiting(act(s0, 'b', playCard('JH')).state)).toEqual(['b']);
  });

  it('King: the next player draws 2 and loses their turn, no stacking', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['KH', '2C', '3C']);
    give(s0, 'c', ['KS', '2D']);
    stack(s0, ['8C', '9C']);
    const r = act(s0, 'b', playCard('KH'));
    expect(types(r.events)).toEqual(['play', 'draw', 'draw', 'skip']);
    expect(r.events.slice(1, 3)).toEqual([
      { type: 'draw', seat: 'c', card: card('8C'), source: 'draw2' },
      { type: 'draw', seat: 'c', card: card('9C'), source: 'draw2' },
    ]);
    expect(r.events[3]).toEqual({ type: 'skip', seat: 'c', cause: 'draw2', count: 2 });
    expect(ids(r.state, 'c')).toEqual(['KS', '2D', '8C', '9C']);
    // c can't answer with their own King: it's already a's turn.
    expect(game.awaiting(r.state)).toEqual(['a']);
    expect(game.validate(r.state, 'c', playCard('KS'))).toBe('not_your_turn');
  });

  it('Ace: changes the suit to the one chosen', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['AS', '2C', '3C']);
    give(s0, 'c', ['9H', '9C']);
    const r = act(s0, 'b', playCard('AS', { suit: 'clubs' }));
    expect(r.events).toEqual([expect.objectContaining({ type: 'play' }), { type: 'suit', seat: 'b', suit: 'clubs' }]);
    expect(r.state.suit).toBe('clubs');
    expect(game.awaiting(r.state)).toEqual(['c']);
    expect(game.validate(r.state, 'c', playCard('9H'))).toBe('cannot_play');
    expect(game.validate(r.state, 'c', playCard('9C'))).toBeNull();
  });

  it('Joker: +4 for the next player, who loses their turn, and a new suit', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['JK0', '2C', '3C']);
    stack(s0, ['8C', '9C', '10C', '2S']);
    const r = act(s0, 'b', playCard('JK0', { suit: 'diamonds' }));
    expect(types(r.events)).toEqual(['play', 'suit', 'draw', 'draw', 'draw', 'draw', 'skip']);
    expect(r.events.filter((e) => e.type === 'draw').every((e) => e.type === 'draw' && e.seat === 'c' && e.source === 'draw4')).toBe(true);
    expect(r.state.suit).toBe('diamonds');
    expect(ids(r.state, 'c').slice(-4)).toEqual(['8C', '9C', '10C', '2S']);
    expect(game.awaiting(r.state)).toEqual(['a']);
  });
});

describe('drawing', () => {
  it('a playable card drawn may be played right away, and only that card', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['2C', '3C', 'AS']);
    stack(s0, ['8H']);
    const r = act(s0, 'b', { type: 'draw' });
    expect(r.events).toEqual([{ type: 'draw', seat: 'b', card: card('8H'), source: 'draw' }]);
    expect(r.state.drawn).toBe('8H');
    expect(game.awaiting(r.state)).toEqual(['b']);
    expect(game.view(r.state, 'b').drawn).toEqual({ seat: 'b', card: card('8H') });
    expect(game.view(r.state, 'b').playable).toEqual(['8H']);
    expect(game.view(r.state, 'c').drawn).toEqual({ seat: 'b', card: null });
    expect(game.validate(r.state, 'b', playCard('AS', { suit: 'clubs' }))).toBe('only_drawn_card');
    expect(game.validate(r.state, 'b', { type: 'draw' })).toBe('already_drew');
    const p = act(r.state, 'b', playCard('8H'));
    expect(top(p.state)).toBe('8H');
    expect(p.state.drawn).toBeNull();
    expect(game.awaiting(p.state)).toEqual(['c']);
  });

  it('…or kept, with a pass', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['2C', '3C']);
    stack(s0, ['8H']);
    const { state } = act(s0, 'b', { type: 'draw' });
    const r = act(state, 'b', { type: 'pass' });
    expect(r.events).toEqual([{ type: 'pass', seat: 'b', reason: 'kept' }]);
    expect(ids(r.state, 'b')).toEqual(['2C', '3C', '8H']);
    expect(r.state.drawn).toBeNull();
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('a card that can’t be played ends the turn', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['2C', '3C']);
    stack(s0, ['9C']);
    const r = act(s0, 'b', { type: 'draw' });
    expect(types(r.events)).toEqual(['draw']);
    expect(r.state.drawn).toBeNull();
    expect(ids(r.state, 'b')).toEqual(['2C', '3C', '9C']);
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('may draw even with a playable card in hand', () => {
    const { state } = rigged();
    give(state, 'b', ['9H', '2C']);
    expect(game.validate(state, 'b', { type: 'draw' })).toBeNull();
  });

  it('shuffles the discard pile (but its top card) into a new deck when it runs out', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['2C', '3C']);
    s0.discard = [...s0.deck, ...s0.discard];
    s0.deck = [];
    const count = s0.discard.length - 1;
    const r = act(s0, 'b', { type: 'draw' });
    expect(r.events[0]).toEqual({ type: 'reshuffle', count });
    expect(types(r.events)).toEqual(['reshuffle', 'draw']);
    expect(r.state.discard.map((c) => c.id)).toEqual(['5H']);
    expect(r.state.deck).toHaveLength(count - 1);
  });

  it('with nothing at all to draw, the player draws nothing and play goes on', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['2C', '3C', 'KH']);
    player(s0, 'a').hand.push(...s0.deck.splice(0)); // every other card is in a's hand
    const r = act(s0, 'b', { type: 'draw' });
    expect(r.events).toEqual([{ type: 'pass', seat: 'b', reason: 'empty' }]);
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('a +2 draws whatever is left and still costs the next player their turn', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['KH', '2C', '3C']);
    player(s0, 'a').hand.push(...s0.deck.splice(0));
    const before = ids(s0, 'c').length;
    // The discard pile holds 5H only: after the King lands, 5H is shuffled back and drawn.
    const r = act(s0, 'b', playCard('KH'));
    expect(types(r.events)).toEqual(['play', 'reshuffle', 'draw', 'skip']);
    expect(ids(r.state, 'c')).toHaveLength(before + 1);
    expect(r.state.discard.map((c) => c.id)).toEqual(['KH']);
    expect(game.awaiting(r.state)).toEqual(['a']);
  });
});

describe('Dernière carte !', () => {
  it('announcing the last card avoids the penalty', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['9H', '3C']);
    const r = act(s0, 'b', playCard('9H', { announce: true }));
    expect(r.events).toEqual([expect.objectContaining({ type: 'play' }), { type: 'announce', seat: 'b' }]);
    expect(player(r.state, 'b').announced).toBe(true);
    expect(game.view(r.state, 'c').players.find((p) => p.seat === 'b')).toMatchObject({ cards: 1, announced: true });
  });

  it('forgetting it costs two penalty cards', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['9H', '3C']);
    stack(s0, ['8C', '9C']);
    const r = act(s0, 'b', playCard('9H'));
    expect(types(r.events)).toEqual(['play', 'forgot', 'draw', 'draw']);
    expect(r.events.slice(2).every((e) => e.type === 'draw' && e.seat === 'b' && e.source === 'penalty')).toBe(true);
    expect(ids(r.state, 'b')).toEqual(['3C', '8C', '9C']);
    expect(player(r.state, 'b').announced).toBe(false);
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('also applies when playing a card just drawn', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['3C']);
    stack(s0, ['8H', '8C', '9C']);
    const { state } = act(s0, 'b', { type: 'draw' });
    const r = act(state, 'b', playCard('8H'));
    expect(types(r.events)).toEqual(['play', 'forgot', 'draw', 'draw']);
    expect(ids(r.state, 'b')).toHaveLength(3);
  });

  it('can only be said when one card is left after the play', () => {
    const { state } = rigged();
    give(state, 'b', ['9H', '3C', '4C']);
    expect(game.validate(state, 'b', playCard('9H', { announce: true }))).toBe('cannot_announce');
    expect(game.validate(state, 'b', playCard('9H', { announce: false }))).toBeNull();
  });

  it('the flag goes away when the player gets cards again', () => {
    let { state } = rigged();
    give(state, 'b', ['9H', '3C']);
    give(state, 'c', ['KH', '2D', '3D']);
    state = act(state, 'b', playCard('9H', { announce: true })).state;
    state = act(state, 'c', playCard('KH')).state; // a draws two and is skipped
    expect(player(state, 'b').announced).toBe(true);
    const r = act(state, 'b', { type: 'draw' });
    expect(player(r.state, 'b').announced).toBe(false);
  });
});

describe('end of round and scoring', () => {
  it('playing the last card wins the round and the points left in the other hands', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['9H']);
    give(s0, 'c', ['KS', '2D']); // 20 + 2
    give(s0, 'a', ['AS', 'JK0', '10C']); // 50 + 50 + 10
    const r = act(s0, 'b', playCard('9H'));
    expect(types(r.events)).toEqual(['play', 'roundEnd']);
    expect(r.events[1]).toEqual({
      type: 'roundEnd',
      winner: 'b',
      scores: [
        { seat: 'a', left: 110, score: 0, total: 0 },
        { seat: 'b', left: 0, score: 132, total: 132 },
        { seat: 'c', left: 22, score: 0, total: 0 },
      ],
    });
    expect(r.state.phase).toBe('roundEnd');
    expect(player(r.state, 'b').total).toBe(132);
    const v = game.view(r.state, 'b');
    expect(v.roundWinner).toBe('b');
    expect(v.players.find((p) => p.seat === 'a')!.revealed!.map((c) => c.id)).toEqual(['AS', '10C', 'JK0']);
    expect(v.turn).toBeNull();
  });

  it('a King as the last card still makes the next player draw, and those cards count', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['KH']);
    give(s0, 'c', ['2D']);
    give(s0, 'a', ['3D']);
    stack(s0, ['4C', '5C']);
    const r = act(s0, 'b', playCard('KH'));
    expect(types(r.events)).toEqual(['play', 'draw', 'draw', 'roundEnd']);
    expect(player(r.state, 'b').roundScore).toBe(2 + 4 + 5 + 3);
  });

  it('a Joker as the last card needs no suit and still gives +4', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['JK0']);
    give(s0, 'c', ['2D']);
    give(s0, 'a', ['3D']);
    stack(s0, ['4C', '5C', '6C', '7C']);
    const r = act(s0, 'b', playCard('JK0'));
    expect(types(r.events)).toEqual(['play', 'draw', 'draw', 'draw', 'draw', 'roundEnd']);
    expect(player(r.state, 'b').roundScore).toBe(2 + 4 + 5 + 6 + 7 + 3);
  });

  it('a Jack, Queen or Ace as the last card just ends the round', () => {
    for (const last of ['JH', 'QH', 'AH']) {
      const { state: s0 } = rigged();
      give(s0, 'b', [last]);
      const r = act(s0, 'b', playCard(last));
      expect(types(r.events)).toEqual(['play', 'roundEnd']);
    }
  });

  it('the game ends when someone reaches the target', () => {
    const { state: s0 } = rigged({ target: 100 });
    player(s0, 'b').total = 95;
    player(s0, 'c').total = 60;
    give(s0, 'b', ['9H']);
    give(s0, 'c', ['2D']);
    give(s0, 'a', ['3D']);
    const r = act(s0, 'b', playCard('9H'));
    expect(types(r.events)).toEqual(['play', 'roundEnd', 'gameEnd']);
    expect(r.state.phase).toBe('gameEnd');
    expect(r.state.winners).toEqual(['b']);
    expect(game.isOver(r.state)).toBe(true);
    expect(game.awaiting(r.state)).toEqual([]);
    expect(game.standings(r.state)).toEqual([
      { seat: 'b', score: 100, place: 1 },
      { seat: 'c', score: 60, place: 2 },
      { seat: 'a', score: 0, place: 3 },
    ]);
  });

  it('below the target, everyone gets ready and the next round starts with the next dealer', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['9H']);
    let { state } = act(s0, 'b', playCard('9H'));
    expect(game.awaiting(state).sort()).toEqual(['a', 'b', 'c']);
    expect(game.timeLimit!(state, 'a')).toBe(20_000);
    expect(game.validate(state, 'a', { type: 'draw' })).toBe('not_your_turn');
    state = act(state, 'a', { type: 'next' }).state;
    state = act(state, 'b', { type: 'next' }).state;
    expect(game.validate(state, 'b', { type: 'next' })).toBe('not_now');
    expect(game.awaiting(state)).toEqual(['c']);
    const r = act(state, 'c', { type: 'next' });
    expect(types(r.events).slice(0, 2)).toEqual(['ready', 'roundStart']);
    expect(r.state.round).toBe(2);
    expect(r.state.dealer).toBe(1);
    expect(r.state.phase).toBe('play');
    expect(r.state.direction).toBe(1);
    expect(game.awaiting(r.state)).toEqual(['c']);
    // Every card was gathered and shuffled again before the deal.
    for (const seat of SEATS) expect(ids(r.state, seat)).toHaveLength(7);
    expect(r.state.discard).toHaveLength(1);
    expect(r.state.deck).toHaveLength(54 - 22);
    expect(player(r.state, 'b')).toMatchObject({ total: player(state, 'b').total, roundScore: null, announced: false });
    expect(game.timeLimit!(r.state, 'c')).toBeNull();
  });
});

describe('secrecy and view', () => {
  it('shows my hand sorted, only counts for the others, and never the deck', () => {
    const { state } = rigged();
    const v = game.view(state, 'a');
    expect(v).not.toHaveProperty('deck');
    expect(v.hand.map((c) => c.id).sort()).toEqual(ids(state, 'a').sort());
    expect(v.hand).toEqual(sortHand(player(state, 'a').hand));
    expect(v.players.map((p) => [p.seat, p.cards, p.revealed])).toEqual([
      ['a', 7, null],
      ['b', 7, null],
      ['c', 7, null],
    ]);
    const text = JSON.stringify(v);
    for (const id of [...ids(state, 'b'), ...ids(state, 'c')]) expect(text).not.toContain(`"${id}"`);
    expect(v).toMatchObject({ top: card('5H'), suit: 'hearts', direction: 1, deckCount: 32, discardCount: 1, round: 1, dealer: 'a', turn: 'b', phase: 'play' });
    expect(v.playable).toEqual([]);
    const mine = game.view(state, 'b');
    expect(mine.playable.sort()).toEqual(
      mine.hand
        .filter((c) => canPlay(c, card('5H'), 'hearts'))
        .map((c) => c.id)
        .sort(),
    );
    expect(mine.playable.length).toBeGreaterThan(0);
    expect(game.view(state, null).hand).toEqual([]);
  });

  it('a card dealt or drawn is only shown to its new owner', () => {
    const { events } = rigged();
    const deal = events[1] as Extract<DcEvent, { type: 'draw' }>;
    expect(deal.seat).toBe('b');
    expect(game.redactEvent!(deal, 'b')).toEqual(deal);
    expect(game.redactEvent!(deal, 'a')).toEqual({ ...deal, card: null });
    expect(game.redactEvent!(deal, null)).toEqual({ ...deal, card: null });
    const turnUp = events[events.length - 1];
    expect(game.redactEvent!(turnUp, null)).toEqual(turnUp);
  });
});

describe('bots', () => {
  it('always find a valid action: draw, play the drawn card or pass, next at the round end', () => {
    const { state: s0 } = rigged();
    give(s0, 'b', ['2C', '3C']);
    expect(game.bot(s0, 'b', 'normal', seededRandom(4))).toEqual({ type: 'draw' });
    stack(s0, ['8H']);
    const { state } = act(s0, 'b', { type: 'draw' });
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const a = game.bot(state, 'b', level, seededRandom(4));
      expect(game.validate(state, 'b', a)).toBeNull();
    }
    const { state: s1 } = rigged();
    give(s1, 'b', ['9H']);
    const end = act(s1, 'b', playCard('9H')).state;
    for (const seat of SEATS) expect(game.bot(end, seat, 'hard', seededRandom(5))).toEqual({ type: 'next' });
  });

  it('pick a suit for wild cards and announce their last card (hard never forgets)', () => {
    const { state } = rigged();
    give(state, 'b', ['AS', '9C']);
    for (let seed = 1; seed <= 20; seed++) {
      const a = game.bot(state, 'b', 'hard', seededRandom(seed));
      expect(game.validate(state, 'b', a)).toBeNull();
      expect(a).toMatchObject({ type: 'play', announce: true });
    }
  });

  it('hard keeps its Ace for the last card and attacks a player about to go out', () => {
    const { state } = rigged();
    give(state, 'b', ['AS', '9H']);
    expect(game.bot(state, 'b', 'hard', seededRandom(1))).toMatchObject({ card: '9H' });
    give(state, 'b', ['KH', '9H', '2C', '3C']);
    give(state, 'c', ['4D']);
    expect(game.bot(state, 'b', 'hard', seededRandom(1))).toMatchObject({ card: 'KH' });
  });
});

describe('stacking (lobby option)', () => {
  const penaltyOf = (s: DcState, seat: string) => (game.view(s, seat) as DcView).penalty;

  it('a +2 can be answered with a +2: the next player then faces 4', () => {
    const { state: s0 } = rigged({ stacking: true });
    give(s0, 'b', ['KH', '2C', '3C']);
    give(s0, 'c', ['KS', '2D']);
    give(s0, 'a', ['KD', '4D']);
    const r1 = act(s0, 'b', playCard('KH'));
    expect(r1.events.slice(1)).toEqual([{ type: 'stack', seat: 'c', count: 2, role: 'draw2' }]);
    expect(game.awaiting(r1.state)).toEqual(['c']);
    expect(penaltyOf(r1.state, 'c')).toEqual({ count: 2, role: 'draw2' });
    // Only the King answers; the 2 of diamonds would be a normal play.
    expect((game.view(r1.state, 'c') as DcView).playable).toEqual(['KS']);
    expect(game.validate(r1.state, 'c', playCard('2D'))).toBe('answer_or_draw');
    const r2 = act(r1.state, 'c', playCard('KS', { announce: true }));
    expect(r2.events.slice(1)).toEqual([
      { type: 'announce', seat: 'c' },
      { type: 'stack', seat: 'a', count: 4, role: 'draw2' },
    ]);
    expect(game.awaiting(r2.state)).toEqual(['a']);
  });

  it('drawing takes the whole stack and loses the turn', () => {
    const { state: s0 } = rigged({ stacking: true });
    give(s0, 'b', ['KH', '2C', '3C']);
    give(s0, 'c', ['KS', '2D']);
    give(s0, 'a', ['KD', '4D']);
    let s = act(s0, 'b', playCard('KH')).state;
    s = act(s, 'c', playCard('KS', { announce: true })).state;
    stack(s, ['8C', '9C', '10C', '2S']);
    const r = act(s, 'a', { type: 'draw' });
    expect(types(r.events)).toEqual(['draw', 'draw', 'draw', 'draw', 'skip']);
    expect(r.events.every((e) => e.type !== 'draw' || e.source === 'draw2')).toBe(true);
    expect(r.events[4]).toEqual({ type: 'skip', seat: 'a', cause: 'draw2', count: 4 });
    expect(ids(r.state, 'a')).toEqual(['KD', '4D', '8C', '9C', '10C', '2S']);
    expect(r.state.penalty).toBeNull();
    // a lost their turn: back to b.
    expect(game.awaiting(r.state)).toEqual(['b']);
  });

  it('a +4 answers a +2, but only a +4 answers a +4', () => {
    const { state: s0 } = rigged({ stacking: true });
    give(s0, 'b', ['KH', '2C', '3C']);
    give(s0, 'c', ['JK0', '2D']);
    give(s0, 'a', ['KD', 'JK1', '4D']);
    const r1 = act(act(s0, 'b', playCard('KH')).state, 'c', playCard('JK0', { suit: 'spades', announce: true }));
    expect(r1.events.filter((e) => e.type === 'stack')).toEqual([{ type: 'stack', seat: 'a', count: 6, role: 'draw4' }]);
    expect(game.validate(r1.state, 'a', playCard('KD'))).toBe('answer_or_draw');
    expect(game.validate(r1.state, 'a', playCard('JK1', { suit: 'hearts' }))).toBeNull();
  });

  it('a player with nothing to answer draws right away, as without stacking', () => {
    const { state: s0 } = rigged({ stacking: true });
    give(s0, 'b', ['KH', '2C', '3C']);
    give(s0, 'c', ['2D', '3D']);
    const r = act(s0, 'b', playCard('KH'));
    expect(types(r.events)).toEqual(['play', 'draw', 'draw', 'skip']);
    expect(game.awaiting(r.state)).toEqual(['a']);
  });

  it('going out on a stack still makes the next player draw the total', () => {
    const { state: s0 } = rigged({ stacking: true });
    give(s0, 'b', ['KH', '2C', '3C']);
    give(s0, 'c', ['KS']);
    player(s0, 'c').announced = true;
    give(s0, 'a', ['KD', '4D']);
    const s = act(s0, 'b', playCard('KH')).state;
    const r = act(s, 'c', playCard('KS'));
    expect(types(r.events)).toEqual(['play', 'draw', 'draw', 'draw', 'draw', 'roundEnd']);
    expect(player(r.state, 'a').hand).toHaveLength(6);
  });

  it('is off by default', () => {
    expect(game.defaultConfig.stacking).toBe(false);
  });
});

describe('config', () => {
  it('keeps a known target and the stacking choice, and falls back to the defaults otherwise', () => {
    expect(game.sanitizeConfig({ target: 500 })).toEqual({ target: 500, stacking: false });
    expect(game.sanitizeConfig({ target: 'auto', stacking: true })).toEqual({ target: 'auto', stacking: true });
    expect(game.sanitizeConfig({ target: 123, stacking: 'yes' })).toEqual({ target: 'auto', stacking: false });
    expect(game.sanitizeConfig(null)).toEqual({ target: 'auto', stacking: false });
    expect(game.sanitizeConfig('x')).toEqual({ target: 'auto', stacking: false });
  });

  it('auto: 100 points per opponent, at least 200', () => {
    expect([2, 3, 4, 5, 6, 7, 8].map(autoTarget)).toEqual([200, 200, 300, 400, 500, 600, 700]);
    const { state } = rigged({ target: 'auto', seats: ['a', 'b', 'c', 'd', 'e'] });
    expect(state.target).toBe(400);
    expect((game.view(state, 'a') as DcView).target).toBe(400);
    expect(rigged({ target: 300 }).state.target).toBe(300);
  });
});
