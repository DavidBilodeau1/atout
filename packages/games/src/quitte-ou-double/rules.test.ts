import { describe, expect, it } from 'vitest';
import type { Card } from '@atout/engine';
import { runAction, runStart, seededRandom } from '@atout/engine';
import { quitteOuDouble as game } from './index';
import { cardFace, createState, deckCounts, handScore, newDeck } from './rules';
import type { QodAction, QodEvent, QodState } from './types';

const SEATS = ['a', 'b', 'c'];

/** A started game whose deck gives `faces` in this order (then the rest of the deck). Seat "a" deals, so "b" plays first. */
function rigged(faces: string[], seats = SEATS, target = 200) {
  const state = createState(seats, { target }, seededRandom(1));
  const pool = newDeck();
  const top: Card[] = [];
  for (const face of faces) {
    const k = pool.findIndex((c) => cardFace(c) === face);
    if (k < 0) throw new Error(`no more ${face}`);
    top.push(pool.splice(k, 1)[0]);
  }
  // Deck draws from the end: the remaining cards go at the bottom.
  state.deck = [...pool, ...top.reverse()];
  state.dealer = 0;
  const r = runStart(game, state, seededRandom(2));
  return { state: r.state, events: r.steps.map((s) => s.event) };
}

function act(state: QodState, seat: string, action: QodAction) {
  const err = game.validate(state, seat, action);
  if (err) throw new Error(`${seat} ${JSON.stringify(action)}: ${err}`);
  const r = runAction(game, state, seat, action, seededRandom(3));
  return { state: r.state, events: r.steps.map((s) => s.event) };
}

const p = (s: QodState, seat: string) => s.players.find((x) => x.seat === seat)!;
const values = (s: QodState, seat: string) => p(s, seat).numbers.map(cardFace);
const types = (events: QodEvent[]) => events.map((e) => e.type);

describe('deal and turns', () => {
  it('deals one card to each player, starting left of the dealer, then b plays', () => {
    const { state, events } = rigged(['2', '3', '4']);
    expect(values(state, 'b')).toEqual(['2']);
    expect(values(state, 'c')).toEqual(['3']);
    expect(values(state, 'a')).toEqual(['4']);
    expect(game.awaiting(state)).toEqual(['b']);
    expect(types(events)).toEqual(['roundStart', 'draw', 'draw', 'draw']);
  });

  it('rejects actions out of turn', () => {
    const { state } = rigged(['2', '3', '4']);
    expect(game.validate(state, 'c', { type: 'hit' })).toBe('not_your_turn');
    expect(game.validate(state, 'b', { type: 'target', target: 'c' })).toBe('no_choice');
    expect(game.validate(state, 'b', { type: 'nope' })).toBe('malformed');
  });

  it('passes the turn around and skips players who stayed', () => {
    let { state } = rigged(['2', '3', '4', '5']);
    state = act(state, 'b', { type: 'stay' }).state;
    expect(game.awaiting(state)).toEqual(['c']);
    state = act(state, 'c', { type: 'hit' }).state;
    expect(values(state, 'c')).toEqual(['3', '5']);
    expect(game.awaiting(state)).toEqual(['a']);
    state = act(state, 'a', { type: 'stay' }).state;
    expect(game.awaiting(state)).toEqual(['c']);
  });
});

describe('busting and Second Chance', () => {
  it('busts on a duplicate value and scores 0', () => {
    let { state } = rigged(['5', '3', '4', '5']);
    const r = act(state, 'b', { type: 'hit' });
    state = r.state;
    expect(p(state, 'b').status).toBe('busted');
    expect(types(r.events)).toEqual(['draw', 'bust']);
    state = act(state, 'c', { type: 'stay' }).state;
    const end = act(state, 'a', { type: 'stay' });
    expect(end.state.phase).toBe('roundEnd');
    expect(p(end.state, 'b').roundScore).toBe(0);
    expect(p(end.state, 'c').roundScore).toBe(3);
    expect(p(end.state, 'a').total).toBe(4);
  });

  it('a Second Chance cancels the duplicate and is used up', () => {
    let { state } = rigged(['5', '3', '4', 'K', '5']);
    state = act(state, 'b', { type: 'hit' }).state; // K → Second Chance
    expect(p(state, 'b').second).not.toBeNull();
    state = act(state, 'c', { type: 'stay' }).state;
    state = act(state, 'a', { type: 'stay' }).state;
    const r = act(state, 'b', { type: 'hit' }); // 5 again
    expect(types(r.events)).toEqual(['draw', 'saved']);
    expect(p(r.state, 'b').status).toBe('active');
    expect(p(r.state, 'b').second).toBeNull();
    expect(p(r.state, 'b').duplicate).toBeNull();
    expect(values(r.state, 'b')).toEqual(['5']);
  });

  it('a second King must be given to another player without one', () => {
    let { state } = rigged(['K', '3', '4', 'K']);
    state = act(state, 'b', { type: 'hit' }).state;
    expect(state.choice).toMatchObject({ from: 'b', action: 'second', options: ['a', 'c'] });
    const r = act(state, 'b', { type: 'target', target: 'c' });
    expect(p(r.state, 'c').second).not.toBeNull();
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('a King is discarded when every other active player already has one', () => {
    const { state } = rigged(['K', 'K', 'K'], ['a', 'b']);
    // b: K, a: K, b's turn: b draws a 2nd K and a already has one.
    const r = act(state, 'b', { type: 'hit' });
    expect(types(r.events)).toEqual(['draw', 'discard']);
    expect(r.state.discard.length).toBe(1);
    expect(p(r.state, 'b').held).toEqual([]);
  });
});

describe('Seven and scoring', () => {
  it('seven different values end the round with +15, others still score', () => {
    let { state } = rigged(['A', '9', '8', '2', '3', '4', '5', '6', '7']);
    // b: A ; c: 9 ; a: 8
    state = act(state, 'b', { type: 'hit' }).state; // 2
    state = act(state, 'c', { type: 'stay' }).state;
    state = act(state, 'a', { type: 'stay' }).state;
    for (let k = 0; k < 4; k++) state = act(state, 'b', { type: 'hit' }).state; // 3,4,5,6
    const r = act(state, 'b', { type: 'hit' }); // 7 → seven cards
    expect(types(r.events)).toEqual(['draw', 'seven', 'roundEnd']);
    expect(p(r.state, 'b').roundScore).toBe(1 + 2 + 3 + 4 + 5 + 6 + 7 + 15);
    expect(p(r.state, 'c').roundScore).toBe(9);
    expect(p(r.state, 'a').roundScore).toBe(8);
  });

  it('a joker doubles the values, two jokers quadruple them', () => {
    expect(
      handScore({
        numbers: newDeck()
          .filter((c) => cardFace(c) === '5')
          .slice(0, 1),
        jokers: [],
        status: 'stayed',
      }),
    ).toBe(5);
    const five = newDeck().find((c) => cardFace(c) === '5')!;
    const ten = newDeck().find((c) => cardFace(c) === '10')!;
    const jk = newDeck().filter((c) => c.kind === 'joker');
    expect(handScore({ numbers: [five, ten], jokers: [jk[0]], status: 'stayed' })).toBe(30);
    expect(handScore({ numbers: [five, ten], jokers: jk, status: 'stayed' })).toBe(60);
  });

  it('the game ends when someone reaches the target with a clear lead', () => {
    let { state } = rigged(['2', '3', '10'], SEATS, 100); // b: 2, c: 3, a: 10
    state.players[0].total = 95; // a
    state = act(state, 'b', { type: 'stay' }).state;
    state = act(state, 'c', { type: 'stay' }).state;
    const r = act(state, 'a', { type: 'stay' });
    expect(r.state.phase).toBe('gameEnd');
    expect(r.state.winners).toEqual(['a']);
    expect(game.isOver(r.state)).toBe(true);
  });

  it('a tie at the top above the target plays another round', () => {
    let { state } = rigged(['5', '2', '3'], SEATS, 100);
    state.players[0].total = 97; // a will reach 100
    state.players[1].total = 95; // b will reach 100
    state = act(state, 'b', { type: 'stay' }).state;
    state = act(state, 'c', { type: 'stay' }).state;
    const r = act(state, 'a', { type: 'stay' });
    expect(r.state.phase).toBe('roundEnd');
  });

  it('starts the next round when everyone is ready, with the next dealer', () => {
    let { state } = rigged(['5', '2', '3']);
    state = act(state, 'b', { type: 'stay' }).state;
    state = act(state, 'c', { type: 'stay' }).state;
    state = act(state, 'a', { type: 'stay' }).state;
    expect(game.awaiting(state).sort()).toEqual(['a', 'b', 'c']);
    expect(game.timeLimit!(state, 'a')).toBeGreaterThan(0);
    state = act(state, 'a', { type: 'next' }).state;
    state = act(state, 'b', { type: 'next' }).state;
    expect(game.validate(state, 'b', { type: 'next' })).toBe('not_now');
    const r = act(state, 'c', { type: 'next' });
    expect(r.state.round).toBe(2);
    expect(r.state.dealer).toBe(1);
    expect(game.awaiting(r.state)).toEqual(['c']);
    // Cards of round 1 went to the discard pile.
    expect(r.state.discard.length).toBe(3);
  });
});

describe('Freeze and Flip Three', () => {
  it('Freeze: the drawer picks a target, who banks their points and is out', () => {
    let { state } = rigged(['6', '3', '4', 'Q']);
    state = act(state, 'b', { type: 'hit' }).state;
    expect(state.choice).toMatchObject({ from: 'b', action: 'freeze', options: ['a', 'b', 'c'] });
    expect(game.awaiting(state)).toEqual(['b']);
    const r = act(state, 'b', { type: 'target', target: 'c' });
    expect(p(r.state, 'c').status).toBe('frozen');
    expect(game.awaiting(r.state)).toEqual(['a']);
  });

  it('a Freeze dealt during the opening deal is resolved before the deal goes on', () => {
    const { state } = rigged(['Q', '3', '4']);
    expect(state.choice).toMatchObject({ from: 'b' });
    const r = act(state, 'b', { type: 'target', target: 'a' });
    // a was frozen before getting a card: the deal skips them.
    expect(values(r.state, 'c')).toEqual(['3']);
    expect(values(r.state, 'a')).toEqual([]);
    expect(p(r.state, 'a').status).toBe('frozen');
    expect(game.awaiting(r.state)).toEqual(['b']);
  });

  it('Flip Three: the target flips three cards, actions found meanwhile wait', () => {
    let { state } = rigged(['6', '3', '4', 'J', '7', 'Q', '8']);
    state = act(state, 'b', { type: 'hit' }).state; // J
    const r = act(state, 'b', { type: 'target', target: 'c' });
    expect(values(r.state, 'c')).toEqual(['3', '7', '8']);
    // The Queen found during the Flip Three is now played by c.
    expect(r.state.choice).toMatchObject({ from: 'c', action: 'freeze' });
    expect(types(r.events)).toEqual(['flip3', 'draw', 'draw', 'draw']);
  });

  it('Flip Three stops at a bust and the waiting actions are discarded', () => {
    let { state } = rigged(['6', '3', '4', 'J', 'Q', '3', '8']);
    state = act(state, 'b', { type: 'hit' }).state;
    const r = act(state, 'b', { type: 'target', target: 'c' });
    expect(p(r.state, 'c').status).toBe('busted');
    expect(p(r.state, 'c').held).toEqual([]);
    expect(types(r.events)).toEqual(['flip3', 'draw', 'draw', 'bust', 'discard']);
    expect(game.awaiting(r.state)).toEqual(['a']);
  });

  it('the only active player must take their own action card', () => {
    let { state } = rigged(['6', '3', '4', '2', 'J', '7', '8', '9'], ['a', 'b']);
    state = act(state, 'b', { type: 'hit' }).state; // 4
    state = act(state, 'a', { type: 'stay' }).state;
    state = act(state, 'b', { type: 'hit' }).state; // 2
    const r = act(state, 'b', { type: 'hit' }); // J, played on b automatically
    expect(types(r.events)).toEqual(['draw', 'flip3', 'draw', 'draw', 'draw']);
    expect(values(r.state, 'b')).toEqual(['6', '4', '2', '7', '8', '9']);
    expect(r.state.choice).toBeNull();
    expect(game.awaiting(r.state)).toEqual(['b']);
  });
});

describe('deck', () => {
  it('reshuffles the discard pile when the deck runs out', () => {
    let { state } = rigged(['2', '3', '4']);
    state.discard = state.deck.splice(0, state.deck.length - 1); // leave one card
    state = act(state, 'b', { type: 'hit' }).state;
    state = act(state, 'c', { type: 'stay' }).state;
    const r = act(state, 'a', { type: 'hit' });
    expect(types(r.events)[0]).toBe('reshuffle');
  });

  it('view hides the deck order but tells what is left', () => {
    const { state } = rigged(['2', '3', '4']);
    const v = game.view(state, 'a');
    expect(v).not.toHaveProperty('deck');
    expect(v.deckCount).toBe(63);
    expect(Object.values(v.remaining).reduce((a, b) => a + b, 0)).toBe(63);
    expect(v.remaining['2']).toBe(1);
    expect(v.remaining['10']).toBe(10);
  });

  it('holds one Ace, two 2s… ten 10s, three of each action card and two jokers', () => {
    const deck = newDeck();
    expect(deck).toHaveLength(66);
    expect(new Set(deck.map((c) => c.id)).size).toBe(66);
    const counts = deckCounts(deck);
    expect(counts).toEqual({ A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 3, Q: 3, K: 3, JK: 2 });
    // Suits take turns, so the ten 10s show every suit.
    const tens = deck.filter((c) => cardFace(c) === '10' && c.kind === 'standard');
    expect(new Set(tens.map((c) => (c.kind === 'standard' ? c.suit : '')))).toEqual(new Set(['spades', 'hearts', 'diamonds', 'clubs']));
  });
});
