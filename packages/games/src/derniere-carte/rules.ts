import type { Card, GameContext, Random, SeatId, Suit } from '@atout/engine';
import { buildDeck, randomInt, rankValue, shuffle } from '@atout/engine';
import type { CardRole, DcConfig, DcEvent, DcPlayer, DcState, DrawSource, Penalty, PlayAction, TargetChoice } from './types';
import {
  ACE_POINTS,
  AUTO_MIN_TARGET,
  AUTO_POINTS_PER_OPPONENT,
  DRAW_FOUR,
  DRAW_TWO,
  FACE_POINTS,
  HAND_SIZE,
  JOKER_POINTS,
  JOKERS_PER_DECK,
  PENALTY_CARDS,
  TWO_DECKS_FROM,
} from './types';

type Ctx = GameContext<DcEvent>;

/** One 54-card deck (52 + 2 jokers) up to four players, two shuffled together (108) from five. */
export function newDeck(players: number): Card[] {
  return buildDeck({ decks: players >= TWO_DECKS_FROM ? 2 : 1, jokers: JOKERS_PER_DECK });
}

export function cardRole(card: Card): CardRole {
  if (card.kind === 'joker') return 'draw4';
  if (card.kind !== 'standard') return 'plain';
  switch (card.rank) {
    case 'J':
      return 'skip';
    case 'Q':
      return 'reverse';
    case 'K':
      return 'draw2';
    case 'A':
      return 'wild';
    default:
      return 'plain';
  }
}

/** Points to reach with 'auto': 100 per opponent, at least 200 (a round is worth about 50 per opponent). */
export function autoTarget(players: number): number {
  return Math.max(AUTO_MIN_TARGET, AUTO_POINTS_PER_OPPONENT * (players - 1));
}

export function resolveTarget(choice: TargetChoice, players: number): number {
  return choice === 'auto' ? autoTarget(players) : choice;
}

/** May `card` answer a waiting +2/+4? A +2 takes a +2 or a +4; a +4 only a +4. */
export function canStack(card: Card, role: Penalty['role']): boolean {
  const r = cardRole(card);
  return r === 'draw4' || (r === 'draw2' && role === 'draw2');
}

/** Aces and Jokers: playable on anything, and their player picks the next suit. */
export function isWild(card: Card): boolean {
  const role = cardRole(card);
  return role === 'wild' || role === 'draw4';
}

/** What a card left in hand is worth to the round winner. */
export function cardPoints(card: Card): number {
  if (card.kind === 'joker') return JOKER_POINTS;
  if (card.kind !== 'standard') return 0;
  switch (card.rank) {
    case 'A':
      return ACE_POINTS;
    case 'J':
    case 'Q':
    case 'K':
      return FACE_POINTS;
    default:
      return Number(card.rank);
  }
}

export function handPoints(cards: Card[]): number {
  return cards.reduce((sum, c) => sum + cardPoints(c), 0);
}

/** May `card` go on `top` when `suit` is the suit to follow? Same suit, same rank, or a wild card. */
export function canPlay(card: Card, top: Card | null, suit: Suit | null): boolean {
  if (isWild(card)) return true;
  if (card.kind !== 'standard') return false;
  if (!top) return true;
  if (card.suit === suit) return true;
  return top.kind === 'standard' && top.rank === card.rank;
}

/**
 * Cards of `hand` that may be played now. After drawing a playable card, only
 * that card; facing a stacked +2/+4, only the cards that answer it.
 */
export function playableCards(hand: Card[], top: Card | null, suit: Suit | null, drawn: string | null = null, penalty: Penalty | null = null): Card[] {
  if (penalty) return hand.filter((c) => canStack(c, penalty.role));
  return hand.filter((c) => (drawn === null || c.id === drawn) && canPlay(c, top, suit));
}

/** Playing a card that leaves exactly one in hand must come with "Dernière carte !". */
export function announceNeeded(handSize: number): boolean {
  return handSize === 2;
}

/** An Ace or a Joker needs a suit, except as the last card (the round is over, the suit no longer matters). */
export function suitNeeded(card: Card, handSize: number): boolean {
  return isWild(card) && handSize > 1;
}

/** Display order: suits alternate colours, 2…10 J Q K A, jokers last. Ids are untouched. */
const SORT_SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

export function sortHand(cards: Card[]): Card[] {
  const key = (c: Card) => (c.kind === 'standard' ? SORT_SUITS.indexOf(c.suit) * 100 + rankValue(c.rank, true) : 1000);
  return [...cards].sort((a, b) => key(a) - key(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function newPlayer(seat: SeatId): DcPlayer {
  return { seat, hand: [], total: 0, roundScore: null, announced: false, lacks: [] };
}

export function createState(seats: SeatId[], config: DcConfig, random: Random): DcState {
  return {
    config,
    target: resolveTarget(config.target, seats.length),
    penalty: null,
    players: seats.map(newPlayer),
    deck: shuffle(newDeck(seats.length), random),
    discard: [],
    suit: null,
    direction: 1,
    round: 0,
    dealer: randomInt(random, seats.length),
    turn: null,
    drawn: null,
    out: null,
    phase: 'play',
    ready: [],
    winners: [],
  };
}

export const indexOf = (s: DcState, seat: SeatId) => s.players.findIndex((p) => p.seat === seat);

export const topCard = (s: DcState): Card | null => s.discard[s.discard.length - 1] ?? null;

/** The player `k` places after `i` in the current direction. */
export function step(s: DcState, i: number, k = 1): number {
  const n = s.players.length;
  return (((i + s.direction * k) % n) + n) % n;
}

/** Takes the top card of the draw pile; when it is empty, the discard pile (but its top card) is shuffled into a new one. */
function takeTop(s: DcState, ctx: Ctx): Card | null {
  if (s.deck.length === 0 && s.discard.length > 1) {
    const top = s.discard.pop()!;
    s.deck = shuffle(s.discard, ctx.random);
    s.discard = [top];
    ctx.emit({ type: 'reshuffle', count: s.deck.length });
  }
  return s.deck.pop() ?? null;
}

/** Gives player `i` up to `count` cards, one event each. With nothing left to draw, they get what exists. */
function giveCards(s: DcState, i: number, count: number, source: DrawSource, ctx: Ctx): Card[] {
  const p = s.players[i];
  const got: Card[] = [];
  for (let k = 0; k < count; k++) {
    const card = takeTop(s, ctx);
    if (!card) break;
    p.hand.push(card);
    p.announced = false;
    got.push(card);
    ctx.emit({ type: 'draw', seat: p.seat, card, source });
  }
  // A handful of unknown cards: whatever suit they seemed to lack, they may have it now.
  if (got.length > 1) p.lacks = [];
  return got;
}

/** Turns up the first discard. Specials can't open the pile: they go back into the deck until a 2–10 comes up. */
function turnUp(s: DcState, ctx: Ctx) {
  for (let guard = 0; guard < 1000; guard++) {
    const card = s.deck.pop();
    if (!card) break;
    s.discard.push(card);
    if (card.kind === 'standard' && cardRole(card) === 'plain') {
      s.suit = card.suit;
      ctx.emit({ type: 'turnUp', card });
      return;
    }
    ctx.emit({ type: 'turnUp', card });
    s.discard.pop();
    // Anywhere under the current top card, so the next one turned up is a different card.
    s.deck.splice(randomInt(ctx.random, s.deck.length), 0, card);
    ctx.emit({ type: 'putBack', card });
  }
  throw new Error('No plain card to turn up');
}

/** Gathers every card for a fresh shuffle (from round 2), moves the dealer, deals and turns up the first discard. */
export function startRound(s: DcState, ctx: Ctx) {
  const n = s.players.length;
  if (s.round > 0) {
    for (const p of s.players) s.deck.push(...p.hand);
    s.deck.push(...s.discard);
    s.discard = [];
    shuffle(s.deck, ctx.random);
    s.dealer = (s.dealer + 1) % n;
  }
  for (const p of s.players) Object.assign(p, { hand: [], roundScore: null, announced: false, lacks: [] });
  s.round++;
  Object.assign(s, { phase: 'play', ready: [], turn: null, drawn: null, out: null, direction: 1, suit: null, penalty: null });
  ctx.emit({ type: 'roundStart', round: s.round, dealer: s.players[s.dealer].seat });
  // One card at a time around the table, starting at the dealer's left.
  for (let k = 0; k < HAND_SIZE; k++) {
    for (let j = 1; j <= n; j++) giveCards(s, (s.dealer + j) % n, 1, 'deal', ctx);
  }
  turnUp(s, ctx);
  s.turn = (s.dealer + 1) % n;
}

/** Plays a validated card, then applies the announce, the new suit and the card's effect. */
export function play(s: DcState, i: number, a: PlayAction, ctx: Ctx) {
  const p = s.players[i];
  const n = s.players.length;
  const card = p.hand.find((c) => c.id === a.card)!;
  p.hand = p.hand.filter((c) => c !== card);
  p.announced = false;
  s.discard.push(card);
  s.drawn = null;
  s.turn = null;
  if (card.kind === 'standard') {
    // They had this suit after all.
    p.lacks = p.lacks.filter((x) => x !== card.suit);
    if (!isWild(card)) s.suit = card.suit;
  }
  ctx.emit({ type: 'play', seat: p.seat, card });

  if (p.hand.length === 1) {
    if (a.announce) {
      p.announced = true;
      ctx.emit({ type: 'announce', seat: p.seat });
    } else {
      ctx.emit({ type: 'forgot', seat: p.seat });
      giveCards(s, i, PENALTY_CARDS, 'penalty', ctx);
    }
  }

  // Going out ends the round, but a +2/+4 still hits the next player first (their cards count for scoring).
  const out = p.hand.length === 0;
  if (isWild(card) && !out) {
    s.suit = a.suit!;
    ctx.emit({ type: 'suit', seat: p.seat, suit: s.suit });
  }
  const victim = step(s, i);
  let next = victim;
  const role = cardRole(card);
  switch (role) {
    case 'skip':
      next = step(s, i, 2);
      if (!out) ctx.emit({ type: 'skip', seat: s.players[victim].seat, cause: 'skip' });
      break;
    case 'reverse':
      if (out) break;
      if (n === 2) {
        // Reversing between two players gives the turn straight back: a skip.
        next = i;
        ctx.emit({ type: 'skip', seat: s.players[victim].seat, cause: 'reverse' });
      } else {
        s.direction = s.direction === 1 ? -1 : 1;
        next = step(s, i);
        ctx.emit({ type: 'reverse', seat: p.seat, direction: s.direction });
      }
      break;
    case 'draw2':
    case 'draw4': {
      const count = (s.penalty?.count ?? 0) + (role === 'draw2' ? DRAW_TWO : DRAW_FOUR);
      s.penalty = null;
      // With stacking, the victim may answer if they hold a card that can (otherwise they just draw, as without).
      if (s.config.stacking && !out && s.players[victim].hand.some((c) => canStack(c, role))) {
        s.penalty = { count, role };
        ctx.emit({ type: 'stack', seat: s.players[victim].seat, count, role });
        break;
      }
      giveCards(s, victim, count, role, ctx);
      next = step(s, i, 2);
      if (!out) ctx.emit({ type: 'skip', seat: s.players[victim].seat, cause: role, count });
      break;
    }
  }
  if (out) return endRound(s, i, ctx);
  s.turn = next;
}

/** Draws one card. A playable one may be played right away (or kept with a pass); otherwise the turn is over. */
export function draw(s: DcState, i: number, ctx: Ctx) {
  const p = s.players[i];
  s.turn = null;
  if (s.penalty) {
    // Facing a stacked +2/+4: draw the whole stack and lose the turn.
    const { count, role } = s.penalty;
    s.penalty = null;
    giveCards(s, i, count, role, ctx);
    ctx.emit({ type: 'skip', seat: p.seat, cause: role, count });
    s.turn = step(s, i);
    return;
  }
  // Drawing instead of playing tells the table they (probably) have nothing in this suit.
  if (s.suit && !p.lacks.includes(s.suit)) p.lacks.push(s.suit);
  const [card] = giveCards(s, i, 1, 'draw', ctx);
  if (!card) {
    ctx.emit({ type: 'pass', seat: p.seat, reason: 'empty' });
    s.turn = step(s, i);
  } else if (canPlay(card, topCard(s), s.suit)) {
    s.drawn = card.id;
    s.turn = i;
  } else {
    s.turn = step(s, i);
  }
}

/** Keeps the playable card just drawn and ends the turn. */
export function pass(s: DcState, i: number, ctx: Ctx) {
  const p = s.players[i];
  // The card kept is playable, so it may well be of the suit they seemed to lack.
  p.lacks = p.lacks.filter((x) => x !== s.suit);
  s.drawn = null;
  ctx.emit({ type: 'pass', seat: p.seat, reason: 'kept' });
  s.turn = step(s, i);
}

/** The round winner scores the points of every card left in the other hands. */
function endRound(s: DcState, winner: number, ctx: Ctx) {
  const points = s.players.reduce((sum, p, k) => (k === winner ? sum : sum + handPoints(p.hand)), 0);
  s.players.forEach((p, k) => {
    p.roundScore = k === winner ? points : 0;
    p.total += p.roundScore;
  });
  s.turn = null;
  s.drawn = null;
  s.out = winner;
  ctx.emit({
    type: 'roundEnd',
    winner: s.players[winner].seat,
    scores: s.players.map((p) => ({ seat: p.seat, left: handPoints(p.hand), score: p.roundScore ?? 0, total: p.total })),
  });
  const best = Math.max(...s.players.map((p) => p.total));
  const leaders = s.players.filter((p) => p.total === best);
  if (best >= s.target && leaders.length === 1) {
    s.phase = 'gameEnd';
    s.winners = [leaders[0].seat];
    ctx.emit({ type: 'gameEnd', winners: s.winners });
  } else {
    // Only the round winner scores, so a tie at the top can't happen; if it ever did, play on.
    s.phase = 'roundEnd';
    s.ready = [];
  }
}

export function markReady(s: DcState, seat: SeatId, ctx: Ctx) {
  s.ready.push(seat);
  ctx.emit({ type: 'ready', seat });
  if (s.ready.length >= s.players.length) startRound(s, ctx);
}
