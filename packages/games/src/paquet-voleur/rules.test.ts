import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, runAction, runStart, seededRandom } from '@atout/engine';
import { paquetVoleur as game, targetGain, targetsFor } from './index';
import { createState, newDeck } from './rules';
import type { PvCard, PvEvent, PvState } from './types';
import { HAND_SIZE } from './types';

const SEATS = ['a', 'b', 'c'];
const DECK = new Map(newDeck().map((c) => [c.id, c]));

/** A card by id: rank then suit letter, e.g. "7S", "10H", "QC". */
function card(id: string): PvCard {
  const c = DECK.get(id);
  if (!c) throw new Error(`no card ${id}`);
  return c;
}

/** A started game whose deck deals `ids` in this order, then the rest of the deck. Seat "a" deals, so "b" gets the first card. */
function rigged(ids: string[], seats = SEATS) {
  const state = createState(seats, {}, seededRandom(1));
  const rest = state.deck.filter((c) => !ids.includes(c.id));
  // The deck deals from the end.
  state.deck = [...rest, ...ids.map(card).reverse()];
  state.dealer = 0;
  const r = runStart(game, state, seededRandom(2));
  return { state: r.state, events: r.steps.map((s) => s.event) };
}

/** The opening deal giving these hands (dealt one card at a time from b) and these middle cards. */
function opening(hands: Record<string, string[]>, middle: string[], seats = SEATS) {
  const order = seats.map((_, k) => seats[(1 + k) % seats.length]);
  const ids: string[] = [];
  for (let r = 0; r < HAND_SIZE; r++) for (const seat of order) ids.push(hands[seat][r]);
  return rigged([...ids, ...middle], seats);
}

interface TableSpec {
  hands: Record<string, string[]>;
  piles?: Record<string, string[]>;
  middle?: string[];
  /** Cards left to deal, first dealt first. */
  deck?: string[];
  turn?: string;
  seats?: string[];
}

/** A game in progress with exactly these cards on the table (a deals, b plays unless `turn` says otherwise). */
function table(spec: TableSpec): PvState {
  const seats = spec.seats ?? SEATS;
  return {
    config: {},
    players: seats.map((seat) => ({ seat, hand: (spec.hands[seat] ?? []).map(card), pile: (spec.piles?.[seat] ?? []).map(card) })),
    deck: (spec.deck ?? []).map(card).reverse(),
    middle: (spec.middle ?? []).map(card),
    played: null,
    dealer: 0,
    deal: 1,
    turn: seats.indexOf(spec.turn ?? 'b'),
    next: 0,
    phase: 'play',
    winners: [],
  };
}

function act(state: PvState, seat: string, action: unknown) {
  const err = game.validate(state, seat, action);
  if (err) throw new Error(`${seat} ${JSON.stringify(action)}: ${err}`);
  const r = runAction(game, state, seat, action as never, seededRandom(3));
  return { state: r.state, steps: r.steps, events: r.steps.map((s) => s.event) };
}

const player = (s: PvState, seat: string) => s.players.find((p) => p.seat === seat)!;
const ids = (cards: PvCard[]) => cards.map((c) => c.id);
const hand = (s: PvState, seat: string) => ids(player(s, seat).hand);
const pile = (s: PvState, seat: string) => ids(player(s, seat).pile);
const types = (events: PvEvent[]) => events.map((e) => e.type);
const play = (cardId: string, target?: string) => (target === undefined ? { type: 'play', card: cardId } : { type: 'play', card: cardId, target });

describe('opening deal', () => {
  const deal = () => opening({ b: ['2S', '3S', '4S', '5S'], c: ['2H', '3H', '4H', '5H'], a: ['2D', '3D', '4D', '5D'] }, ['7S', '8S', '9S', '10S']);

  it('deals four cards each, one at a time from the dealer’s left, then four in the middle; b starts', () => {
    const { state, events } = deal();
    expect(hand(state, 'b')).toEqual(['2S', '3S', '4S', '5S']);
    expect(hand(state, 'c')).toEqual(['2H', '3H', '4H', '5H']);
    expect(hand(state, 'a')).toEqual(['2D', '3D', '4D', '5D']);
    expect(ids(state.middle)).toEqual(['7S', '8S', '9S', '10S']);
    expect(state.deck).toHaveLength(52 - 12 - 4);
    expect(game.awaiting(state)).toEqual(['b']);
    expect(types(events)).toEqual(['dealStart', ...Array(12).fill('dealCard'), ...Array(4).fill('dealMiddle')]);
    expect(events[0]).toEqual({ type: 'dealStart', deal: 1, dealer: 'a', count: 12, last: false });
    expect(events.slice(1, 4)).toEqual([
      { type: 'dealCard', seat: 'b', card: card('2S') },
      { type: 'dealCard', seat: 'c', card: card('2H') },
      { type: 'dealCard', seat: 'a', card: card('2D') },
    ]);
  });

  it('snapshots each dealt card as it lands', () => {
    const state = createState(SEATS, {}, seededRandom(1));
    const { steps } = runStart(game, state, seededRandom(2));
    const first = steps[1];
    expect(first.event.type).toBe('dealCard');
    const seat = (first.event as { seat: string }).seat;
    expect(first.state.players.map((p) => p.hand.length)).toEqual(SEATS.map((s) => (s === seat ? 1 : 0)));
    expect(steps[steps.length - 1].state.middle).toHaveLength(4);
  });

  it('uses one 52-card deck without jokers, every card once', () => {
    const { state } = deal();
    const all = [...state.deck, ...state.middle, ...state.players.flatMap((p) => [...p.hand, ...p.pile])];
    expect(all).toHaveLength(52);
    expect(new Set(all.map((c) => c.id)).size).toBe(52);
    expect(all.every((c) => c.kind === 'standard')).toBe(true);
  });

  it('a dealt card is only shown to the player who gets it', () => {
    const { events } = deal();
    const toB = events.find((e) => e.type === 'dealCard' && e.seat === 'b')!;
    expect(game.redactEvent!(toB, 'b')).toEqual(toB);
    expect(game.redactEvent!(toB, 'c')).toEqual({ ...toB, card: null });
    expect(game.redactEvent!(toB, null)).toEqual({ ...toB, card: null });
    const middle = events.find((e) => e.type === 'dealMiddle')!;
    expect(game.redactEvent!(middle, 'c')).toEqual(middle);
  });

  it('the view shows the own hand, counts for the others, and never the deck', () => {
    const { state } = deal();
    const v = game.view(state, 'b');
    expect(v).not.toHaveProperty('deck');
    expect(v.deckCount).toBe(36);
    expect(v.dealsLeft).toBe(3);
    expect(v.dealer).toBe('a');
    expect(v.turn).toBe('b');
    expect(ids(v.middle)).toEqual(['7S', '8S', '9S', '10S']);
    const me = v.players.find((p) => p.seat === 'b')!;
    expect(ids(me.hand!)).toEqual(['2S', '3S', '4S', '5S']);
    for (const p of v.players.filter((x) => x.seat !== 'b')) {
      expect(p.hand).toBeNull();
      expect(p.handCount).toBe(4);
    }
    const json = JSON.stringify(v);
    for (const id of [...hand(state, 'a'), ...hand(state, 'c'), ...ids(state.deck)]) expect(json).not.toContain(`"${id}"`);
    expect(game.view(state, null).players.every((p) => p.hand === null)).toBe(true);
  });

  it('two identical cards dealt to the middle are captured together', () => {
    const { state } = opening({ b: ['7D', '3S', '4S', '5S'], c: ['2H', '3H', '4H', '5H'], a: ['2D', '3D', '4D', '5D'] }, ['7S', 'KS', '7H', 'QS']);
    const r = act(state, 'b', play('7D'));
    expect(pile(r.state, 'b')).toEqual(['7S', '7H', '7D']);
    expect(ids(r.state.middle)).toEqual(['KS', 'QS']);
  });
});

describe('capturing and stealing', () => {
  it('a card takes every middle card of its rank onto the pile, itself on top, and the turn passes', () => {
    const s = table({ hands: { b: ['7D', 'KS'], c: ['2C'], a: ['3C'] }, piles: { b: ['QS'] }, middle: ['7S', '2H', '7H'] });
    expect(targetsFor(game.view(s, 'b'), 'b', card('7D'))).toEqual(['middle']);
    const r = act(s, 'b', play('7D'));
    expect(pile(r.state, 'b')).toEqual(['QS', '7S', '7H', '7D']);
    expect(ids(r.state.middle)).toEqual(['2H']);
    expect(r.events).toEqual([
      { type: 'play', seat: 'b', card: card('7D'), target: 'middle' },
      { type: 'capture', seat: 'b', card: card('7D'), cards: [card('7S'), card('7H')] },
    ]);
    // One card per turn, even after a capture.
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('the played card is shown on its own before it takes anything', () => {
    const s = table({ hands: { b: ['7D', 'KS'], c: ['2C'], a: ['3C'] }, middle: ['7S'] });
    const { steps } = act(s, 'b', play('7D'));
    expect(steps[0].state.played).toEqual({ seat: 'b', card: card('7D') });
    expect(hand(steps[0].state, 'b')).toEqual(['KS']);
    expect(pile(steps[0].state, 'b')).toEqual([]);
    expect(game.view(steps[0].state, 'c').played).toEqual({ seat: 'b', card: card('7D') });
    expect(steps[1].state.played).toBeNull();
    expect(pile(steps[1].state, 'b')).toEqual(['7S', '7D']);
  });

  it('a card matching the top of an opponent’s pile steals the whole pile', () => {
    const s = table({ hands: { b: ['9S', 'KS'], c: ['2C'], a: ['3C'] }, piles: { b: ['QS'], c: ['4H', '5H', '9H'] }, middle: ['6D'] });
    const r = act(s, 'b', play('9S'));
    expect(pile(r.state, 'b')).toEqual(['QS', '4H', '5H', '9H', '9S']);
    expect(pile(r.state, 'c')).toEqual([]);
    expect(r.events).toEqual([
      { type: 'play', seat: 'b', card: card('9S'), target: 'c' },
      { type: 'steal', seat: 'b', from: 'c', card: card('9S'), count: 3, top: card('9H') },
    ]);
    const v = game.view(r.state, 'a');
    expect(v.players.find((p) => p.seat === 'c')).toMatchObject({ pileCount: 0, pileTop: null });
    expect(v.players.find((p) => p.seat === 'b')).toMatchObject({ pileCount: 5, pileTop: card('9S') });
    expect(game.awaiting(r.state)).toEqual(['c']);
  });

  it('with several possible captures the player must choose one, and only that one happens', () => {
    const s = table({ hands: { b: ['5S', 'KS'], c: ['2C'], a: ['3C'] }, piles: { a: ['8C', '5C'], c: ['5D'] }, middle: ['5H', '2D'] });
    const v = game.view(s, 'b');
    expect(targetsFor(v, 'b', card('5S'))).toEqual(['middle', 'a', 'c']);
    expect(targetGain(v, 'middle', card('5S'))).toBe(1);
    expect(targetGain(v, 'a', card('5S'))).toBe(2);
    expect(targetGain(v, 'c', card('5S'))).toBe(1);
    expect(game.validate(s, 'b', play('5S'))).toBe('target_required');
    expect(game.validate(s, 'b', play('5S', 'b'))).toBe('bad_target');
    expect(game.validate(s, 'b', play('5S', 's9'))).toBe('bad_target');

    const fromA = act(s, 'b', play('5S', 'a'));
    expect(pile(fromA.state, 'b')).toEqual(['8C', '5C', '5S']);
    expect(pile(fromA.state, 'c')).toEqual(['5D']);
    expect(ids(fromA.state.middle)).toEqual(['5H', '2D']);

    const fromMiddle = act(s, 'b', play('5S', 'middle'));
    expect(pile(fromMiddle.state, 'b')).toEqual(['5H', '5S']);
    expect(pile(fromMiddle.state, 'a')).toEqual(['8C', '5C']);
  });

  it('a card that can capture must capture: it cannot be dropped in the middle', () => {
    const s = table({ hands: { b: ['6S', 'KS'], c: ['2C'], a: ['3C'] }, piles: { c: ['6H'] }, middle: ['2D'] });
    expect(game.validate(s, 'b', play('6S', 'middle'))).toBe('bad_target');
    expect(game.validate(s, 'b', play('6S', 'a'))).toBe('bad_target');
    // With one possible capture, no target is needed.
    const r = act(s, 'b', play('6S'));
    expect(types(r.events)).toEqual(['play', 'steal']);
    expect(pile(r.state, 'b')).toEqual(['6H', '6S']);

    const middleOnly = table({ hands: { b: ['7D', 'KS'] }, piles: { c: ['4H'] }, middle: ['7S'] });
    expect(game.validate(middleOnly, 'b', play('7D', 'c'))).toBe('bad_target');
    expect(game.validate(middleOnly, 'b', play('7D', 'middle'))).toBeNull();
  });

  it('a card matching only its own pile top just drops into the middle', () => {
    const s = table({ hands: { b: ['8S', 'KS'], c: ['2C'], a: ['3C'] }, piles: { b: ['3H', '8H'] }, middle: ['2D'] });
    expect(targetsFor(game.view(s, 'b'), 'b', card('8S'))).toEqual([]);
    expect(game.validate(s, 'b', play('8S', 'b'))).toBe('bad_target');
    // "middle" is accepted for a plain drop (the card was dragged there).
    expect(game.validate(s, 'b', play('8S', 'middle'))).toBeNull();
    const r = act(s, 'b', play('8S'));
    expect(r.events).toEqual([
      { type: 'play', seat: 'b', card: card('8S'), target: null },
      { type: 'drop', seat: 'b', card: card('8S') },
    ]);
    expect(ids(r.state.middle)).toEqual(['2D', '8S']);
    expect(pile(r.state, 'b')).toEqual(['3H', '8H']);
    // The next player with an 8 may now take the middle 8 or steal b's pile.
    expect(targetsFor(game.view(r.state, 'c'), 'c', card('8C'))).toEqual(['middle', 'b']);
  });
});

describe('turns and deals', () => {
  it('a player without cards is skipped', () => {
    let s = table({ hands: { b: ['7D'], c: [], a: ['3C', '4C'] }, middle: ['7S'] });
    s = act(s, 'b', play('7D')).state;
    expect(game.awaiting(s)).toEqual(['a']);
    s = act(s, 'a', play('3C')).state;
    expect(game.awaiting(s)).toEqual(['a']);
  });

  it('deals four new cards each, without middle cards, once every hand is empty', () => {
    let s = table({ hands: { b: ['2S'], c: ['3S'], a: ['4S'] }, deck: ['5S', '6S', '7S', '8S', '9S', '10S', 'JS', 'QS', 'KS', '5H', '6H', '7H', 'AC'] });
    s = act(s, 'b', play('2S')).state;
    s = act(s, 'c', play('3S')).state;
    const r = act(s, 'a', play('4S'));
    expect(types(r.events)).toEqual(['play', 'drop', 'dealStart', ...Array(12).fill('dealCard')]);
    expect(r.events[2]).toEqual({ type: 'dealStart', deal: 2, dealer: 'a', count: 12, last: false });
    expect(hand(r.state, 'b')).toEqual(['5S', '8S', 'JS', '5H']);
    expect(hand(r.state, 'c')).toEqual(['6S', '9S', 'QS', '6H']);
    expect(hand(r.state, 'a')).toEqual(['7S', '10S', 'KS', '7H']);
    expect(ids(r.state.middle)).toEqual(['2S', '3S', '4S']);
    expect(ids(r.state.deck)).toEqual(['AC']);
    expect(game.awaiting(r.state)).toEqual(['b']);
    expect(game.view(r.state, 'b').deal).toBe(2);
  });

  it('a short last deal goes round the table one card at a time; players out of cards are skipped', () => {
    const seats = ['a', 'b', 'c', 'd', 'e'];
    let s = table({ seats, hands: { b: ['2S'] }, deck: ['3S', '4S', '5S', '6S', '7S', '8S', '9S', '10S'] });
    expect(game.view(s, 'b').dealsLeft).toBe(1);
    const r = act(s, 'b', play('2S'));
    expect(r.events[2]).toEqual({ type: 'dealStart', deal: 2, dealer: 'a', count: 8, last: true });
    expect(r.events.slice(3).map((e) => (e as { seat: string }).seat)).toEqual(['b', 'c', 'd', 'e', 'a', 'b', 'c', 'd']);
    s = r.state;
    expect(seats.map((seat) => player(s, seat).hand.length)).toEqual([1, 2, 2, 2, 1]);
    expect(game.view(s, 'b').dealsLeft).toBe(0);
    const order: string[] = [];
    while (!game.isOver(s)) {
      const seat = game.awaiting(s)[0];
      order.push(seat);
      s = act(s, seat, play(hand(s, seat)[0])).state;
    }
    expect(order).toEqual(['b', 'c', 'd', 'e', 'a', 'b', 'c', 'd']);
  });
});

describe('end of the game', () => {
  it('ends when the deck and every hand are empty: the biggest pile wins, the middle belongs to nobody', () => {
    const s = table({ hands: { b: ['5S'] }, piles: { a: ['KS', 'KH'], b: ['QS'], c: ['JS'] }, middle: ['5C', '2D'] });
    const r = act(s, 'b', play('5S'));
    expect(types(r.events)).toEqual(['play', 'capture', 'gameEnd']);
    expect(r.events[2]).toEqual({
      type: 'gameEnd',
      winners: ['b'],
      scores: [
        { seat: 'a', score: 2 },
        { seat: 'b', score: 3 },
        { seat: 'c', score: 1 },
      ],
    });
    expect(game.isOver(r.state)).toBe(true);
    expect(game.awaiting(r.state)).toEqual([]);
    expect(ids(r.state.middle)).toEqual(['2D']);
    expect(game.standings(r.state)).toEqual([
      { seat: 'b', score: 3, place: 1 },
      { seat: 'a', score: 2, place: 2 },
      { seat: 'c', score: 1, place: 3 },
    ]);
    expect(game.validate(r.state, 'b', play('5S'))).toBe('not_your_turn');
  });

  it('equal piles share the win and the place', () => {
    const s = table({ hands: { b: ['2S'] }, piles: { a: ['KS', 'KH'], b: ['QS'], c: ['JS', 'JH'] }, middle: ['5C'] });
    const r = act(s, 'b', play('2S'));
    expect(r.state.winners).toEqual(['a', 'c']);
    expect(game.view(r.state, 'b')).toMatchObject({ phase: 'gameEnd', winners: ['a', 'c'], turn: null });
    expect(game.standings(r.state).map((x) => [x.seat, x.place])).toEqual([
      ['a', 1],
      ['c', 1],
      ['b', 3],
    ]);
  });
});

describe('invalid actions', () => {
  const s = table({ hands: { b: ['7D', 'KS'], c: ['2C'], a: ['3C'] }, middle: ['7S'] });

  it('rejects malformed actions with a code and never throws', () => {
    const junk: unknown[] = [
      null,
      undefined,
      42,
      'play',
      [],
      ['play', '7D'],
      {},
      Object.create(null),
      { type: 'hit' },
      { type: 'play' },
      { type: 'play', card: 7 },
      { type: 'play', card: null },
      { type: 'play', card: { id: '7D' } },
      { type: 'play', card: '7D', target: 5 },
      { type: 'play', card: '7D', target: {} },
    ];
    for (const raw of junk) expect(game.validate(s, 'b', raw)).toBe('malformed');
  });

  it('rejects cards the player does not hold, players out of turn and strangers', () => {
    expect(game.validate(s, 'b', play('ZZ'))).toBe('not_in_hand');
    expect(game.validate(s, 'b', play('__proto__'))).toBe('not_in_hand');
    expect(game.validate(s, 'b', play('2C'))).toBe('not_in_hand');
    expect(game.validate(s, 'c', play('2C'))).toBe('not_your_turn');
    expect(game.validate(s, 'zz', play('7D'))).toBe('not_a_player');
    expect(game.validate(s, 'b', play('7D', '__proto__'))).toBe('bad_target');
    expect(game.validate(s, 'b', play('7D'))).toBeNull();
  });
});

describe('bots', () => {
  it('every level returns a valid action, including when a target must be chosen', () => {
    // 5S can take the middle, a's pile or c's pile; 2S must take the middle 2; KS drops.
    const s = table({ hands: { b: ['5S', '2S', 'KS'], c: ['2C'], a: ['3C'] }, piles: { a: ['8C', '5C'], c: ['5H'] }, middle: ['5D', '2D'] });
    for (const level of BOT_LEVELS) {
      for (let seed = 1; seed <= 20; seed++) expect(game.validate(s, 'b', game.bot(s, 'b', level, seededRandom(seed)))).toBeNull();
    }
  });

  it('normal steals the biggest pile first', () => {
    const s = table({ hands: { b: ['5S', '9S', 'KS'], c: ['2C'], a: ['3C'] }, piles: { a: ['5C'], c: ['2H', '3H', '9H'] }, middle: ['KD', 'KH'] });
    expect(game.bot(s, 'b', 'normal', seededRandom(1))).toEqual({ type: 'play', card: '9S', target: 'c' });
  });

  it('hard leaves a top card nobody else can still hold', () => {
    // The other two 9s are in a's pile (seen), two 4s are still unseen: capturing with the 9 keeps b's big pile safe.
    const s = table({
      hands: { b: ['9S', '4S'], c: ['2C', '3C'], a: ['10C', 'AC'] },
      piles: { b: ['2S', '3S', '5S', '6S', '7S', '8S'], a: ['9D', '9C', 'JD'], c: ['QC'] },
      middle: ['9H', '4H'],
      deck: ['4D', '4C', 'KD', 'KC', 'AD', 'AH'],
    });
    for (let seed = 1; seed <= 10; seed++) expect(game.bot(s, 'b', 'hard', seededRandom(seed))).toEqual({ type: 'play', card: '9S', target: 'middle' });
  });
});

describe('definition', () => {
  it('has no options yet', () => {
    expect(game.sanitizeConfig({ junk: 1 })).toEqual({});
    expect(game.sanitizeConfig(null)).toEqual({});
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(6);
  });

  it('paces animations: quick deals, a steal lingers longest', () => {
    const d = (e: PvEvent) => game.eventDuration!(e);
    const c = card('7S');
    const dealt = d({ type: 'dealCard', seat: 'a', card: null });
    expect(dealt).toBeGreaterThanOrEqual(160);
    expect(dealt).toBeLessThanOrEqual(220);
    const steal = d({ type: 'steal', seat: 'a', from: 'b', card: c, count: 3, top: c });
    const capture = d({ type: 'capture', seat: 'a', card: c, cards: [c] });
    const played = d({ type: 'play', seat: 'a', card: c, target: null });
    const drop = d({ type: 'drop', seat: 'a', card: c });
    expect(steal).toBeGreaterThan(capture);
    expect(capture).toBeGreaterThan(played);
    expect(played).toBeGreaterThan(drop);
  });
});
