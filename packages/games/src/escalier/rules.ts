import type { Card, GameContext, Random, SeatId } from '@atout/engine';
import { buildDeck, clone, randomInt, rankValue, shuffle } from '@atout/engine';
import type { CardOrigin, EndReason, EscConfig, EscEvent, EscMove, EscPlayer, EscState, EscView, PlaySource } from './types';
import {
  BIG_TABLE,
  BIG_TABLE_MAX_STOCK,
  BUILD_PILES,
  DECKS,
  DISCARD_PILES,
  HAND_SIZE,
  JOKERS_PER_DECK,
  MAX_TURN_MOVES,
  STALL_ROUNDS,
  TOP_VALUE,
} from './types';

type Ctx = GameContext<EscEvent>;

export function newDeck(): Card[] {
  return buildDeck({ decks: DECKS, jokers: JOKERS_PER_DECK });
}

/** Kings and jokers are wild: they stand for whatever value the pile needs. */
export function isWild(card: Card): boolean {
  return card.kind === 'joker' || (card.kind === 'standard' && card.rank === 'K');
}

/** Ace to Queen count 1 to 12. Null for a wild, whose value depends on where it goes. */
export function cardValue(card: Card): number | null {
  if (card.kind !== 'standard' || card.rank === 'K') return null;
  return rankValue(card.rank);
}

/** Value of a building pile: 0 when empty, else the value of its top card. A pile holds one card per value, so it is its size. */
export function pileValue(pile: readonly Card[]): number {
  return pile.length;
}

/** The value a building pile expects next (1 on an empty pile). */
export function nextValue(pile: readonly Card[]): number {
  return pile.length + 1;
}

export function canBuild(card: Card, pile: readonly Card[]): boolean {
  if (pile.length >= TOP_VALUE) return false;
  return isWild(card) || cardValue(card) === nextValue(pile);
}

/** Building piles (indexes) where `card` may go. */
export function buildTargets(card: Card, builds: readonly (readonly Card[])[]): number[] {
  return builds.flatMap((pile, k) => (canBuild(card, pile) ? [k] : []));
}

/** Stock size actually dealt: the lobby option, capped on big tables (see BIG_TABLE_MAX_STOCK). */
export function stockSizeFor(requested: number, players: number): number {
  return players >= BIG_TABLE ? Math.min(requested, BIG_TABLE_MAX_STOCK) : requested;
}

const top = <T>(pile: readonly T[]): T | undefined => pile[pile.length - 1];

export function newPlayer(seat: SeatId): EscPlayer {
  return { seat, stock: [], hand: [], discards: Array.from({ length: DISCARD_PILES }, () => []) };
}

export function createState(seats: SeatId[], config: EscConfig, random: Random): EscState {
  return {
    config,
    stockSize: stockSizeFor(config.stock, seats.length),
    players: seats.map(newPlayer),
    deck: shuffle(newDeck(), random),
    completed: [],
    builds: Array.from({ length: BUILD_PILES }, () => []),
    first: randomInt(random, seats.length),
    turn: null,
    phase: 'play',
    idle: 0,
    still: 0,
    moved: false,
    winners: [],
    end: null,
  };
}

export const indexOf = (s: EscState, seat: SeatId) => s.players.findIndex((p) => p.seat === seat);

/** Deals every stock, starting with the first player, then starts the first turn. */
export function startGame(s: EscState, ctx: Ctx) {
  const n = s.players.length;
  for (let k = 0; k < n; k++) {
    const p = s.players[(s.first + k) % n];
    for (let c = 0; c < s.stockSize; c++) p.stock.push(s.deck.pop()!);
    ctx.emit({ type: 'deal', seat: p.seat, count: p.stock.length, top: top(p.stock)! });
  }
  beginTurn(s, s.first, ctx);
}

/** Next card of the draw pile, shuffling the completed piles in when it runs out. */
function draw(s: EscState, ctx: Ctx): Card | null {
  if (!s.deck.length) {
    if (!s.completed.length) return null;
    s.deck = shuffle(s.completed, ctx.random);
    s.completed = [];
    ctx.emit({ type: 'reshuffle', count: s.deck.length });
  }
  return s.deck.pop() ?? null;
}

/** Draws until player `i` holds HAND_SIZE cards, or nothing is left to draw. */
function fillHand(s: EscState, i: number, ctx: Ctx) {
  const p = s.players[i];
  while (p.hand.length < HAND_SIZE) {
    const card = draw(s, ctx);
    if (!card) return;
    p.hand.push(card);
    s.moved = true;
    ctx.emit({ type: 'draw', seat: p.seat, card });
  }
}

/** Card that `source` designates for player `p`, if any. Never throws on untrusted input. */
function sourceCard(p: EscPlayer, source: PlaySource): Card | undefined {
  if (source === 'stock') return top(p.stock);
  if (typeof source === 'number') return top(p.discards[source]);
  return p.hand.find((c) => c.id === source);
}

/** Whether player `i` can put any card on a building pile now. */
export function hasPlay(s: EscState, i: number): boolean {
  const p = s.players[i];
  const cards = [top(p.stock), ...p.discards.map(top), ...p.hand];
  return cards.some((c) => c && s.builds.some((pile) => canBuild(c, pile)));
}

function beginTurn(s: EscState, i: number, ctx: Ctx) {
  const p = s.players[i];
  s.turn = i;
  s.moved = false;
  ctx.emit({ type: 'turn', seat: p.seat });
  fillHand(s, i, ctx);
  if (!p.hand.length && !hasPlay(s, i)) {
    ctx.emit({ type: 'pass', seat: p.seat, forced: true });
    endTurn(s, i, ctx);
  }
}

function endTurn(s: EscState, i: number, ctx: Ctx) {
  const n = s.players.length;
  s.idle++;
  s.still = s.moved ? 0 : s.still + 1;
  if (s.idle >= STALL_ROUNDS * n) return endGame(s, 'stalemate', ctx);
  // A full round without a single card moving: every hand is empty, nothing is
  // left to draw and nobody could play. Everyone's discards go back into play.
  if (s.still >= n) {
    if (!recycle(s, ctx)) return endGame(s, 'stalemate', ctx);
    s.still = 0;
  }
  beginTurn(s, (i + 1) % n, ctx);
}

/** Shuffles every discard pile (and any completed staircase) into the draw pile. False when there was nothing to shuffle. */
function recycle(s: EscState, ctx: Ctx): boolean {
  const cards = [...s.completed, ...s.players.flatMap((p) => p.discards.flat())];
  if (!cards.length) return false;
  for (const p of s.players) p.discards = p.discards.map(() => []);
  s.completed = [];
  s.deck = shuffle([...s.deck, ...cards], ctx.random);
  ctx.emit({ type: 'recycle', count: cards.length });
  return true;
}

function endGame(s: EscState, reason: EndReason, ctx: Ctx) {
  const fewest = Math.min(...s.players.map((p) => p.stock.length));
  s.phase = 'gameEnd';
  s.turn = null;
  s.end = reason;
  s.winners = s.players.filter((p) => p.stock.length === fewest).map((p) => p.seat);
  ctx.emit({ type: 'gameEnd', winners: s.winners, reason });
}

function completePile(s: EscState, k: number, ctx: Ctx) {
  const cards = s.builds[k];
  s.completed.push(...cards);
  s.builds[k] = [];
  ctx.emit({ type: 'complete', pile: k, count: cards.length });
}

function take(p: EscPlayer, source: PlaySource): { card: Card; from: CardOrigin } {
  if (source === 'stock') return { card: p.stock.pop()!, from: { kind: 'stock' } };
  if (typeof source === 'number') return { card: p.discards[source].pop()!, from: { kind: 'discard', pile: source } };
  const k = p.hand.findIndex((c) => c.id === source);
  return { card: p.hand.splice(k, 1)[0], from: { kind: 'hand' } };
}

/**
 * After a play: an empty hand draws 5 more; a player left with an empty hand
 * and nothing to play passes. Returns true when the turn ended or new cards
 * came into the hand.
 */
function settle(s: EscState, i: number, ctx: Ctx): boolean {
  const p = s.players[i];
  if (p.hand.length) return false;
  fillHand(s, i, ctx);
  if (p.hand.length) return true;
  if (hasPlay(s, i)) return false;
  ctx.emit({ type: 'pass', seat: p.seat, forced: true });
  endTurn(s, i, ctx);
  return true;
}

/** Plays a card on building pile `to`. Returns true when the player now knows something new or the turn is over. */
export function play(s: EscState, i: number, source: PlaySource, to: number, ctx: Ctx): boolean {
  const p = s.players[i];
  const pile = s.builds[to];
  const value = nextValue(pile);
  const { card, from } = take(p, source);
  const fromStock = from.kind === 'stock';
  pile.push(card);
  s.moved = true;
  if (fromStock) s.idle = 0;
  ctx.emit({ type: 'play', seat: p.seat, card, from, pile: to, value, revealed: fromStock ? (top(p.stock) ?? null) : null });
  if (value === TOP_VALUE) completePile(s, to, ctx);
  if (fromStock && !p.stock.length) {
    endGame(s, 'stock', ctx);
    return true;
  }
  const refilledOrOver = settle(s, i, ctx);
  return refilledOrOver || fromStock;
}

export function discard(s: EscState, i: number, cardId: string, pile: number, ctx: Ctx) {
  const p = s.players[i];
  const card = p.hand.splice(
    p.hand.findIndex((c) => c.id === cardId),
    1,
  )[0];
  p.discards[pile].push(card);
  s.moved = true;
  ctx.emit({ type: 'discard', seat: p.seat, card, pile });
  endTurn(s, i, ctx);
}

export function pass(s: EscState, i: number, ctx: Ctx) {
  ctx.emit({ type: 'pass', seat: s.players[i].seat, forced: false });
  endTurn(s, i, ctx);
}

/** Applies one validated move. Returns true when a `turn` action must stop here (see EscAction). */
export function applyMove(s: EscState, i: number, m: EscMove, ctx: Ctx): boolean {
  switch (m.type) {
    case 'play':
      return play(s, i, m.source, m.to, ctx);
    case 'discard':
      discard(s, i, m.card, m.pile, ctx);
      return true;
    case 'pass':
      pass(s, i, ctx);
      return true;
  }
}

const isIndex = (x: unknown, size: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < size;

/** Error code if `raw` (untrusted) is not a legal single move for player `i` now, else null. Assumes it is their turn. */
export function checkMove(s: EscState, i: number, raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return 'malformed';
  const m = raw as Record<string, unknown>;
  const p = s.players[i];
  switch (m.type) {
    case 'play': {
      if (!isIndex(m.to, BUILD_PILES)) return 'bad_pile';
      const source = m.source;
      if (typeof source === 'number' && !isIndex(source, DISCARD_PILES)) return 'bad_source';
      if (typeof source !== 'number' && typeof source !== 'string') return 'bad_source';
      const card = sourceCard(p, source);
      if (!card) return typeof source === 'number' ? 'empty_pile' : source === 'stock' ? 'bad_source' : 'not_in_hand';
      return canBuild(card, s.builds[m.to]) ? null : 'cannot_build';
    }
    case 'discard':
      if (typeof m.card !== 'string' || !p.hand.some((c) => c.id === m.card)) return 'not_in_hand';
      return isIndex(m.pile, DISCARD_PILES) ? null : 'bad_pile';
    case 'pass':
      return p.hand.length ? 'hand_not_empty' : null;
    default:
      return 'malformed';
  }
}

/**
 * Checks a `turn` action by playing it on a throwaway copy. Every move must be
 * legal where it comes, and nothing may follow a move that ends the turn or
 * reveals something new: the player could not have planned past it.
 */
export function checkTurn(s: EscState, i: number, moves: unknown): string | null {
  if (!Array.isArray(moves) || !moves.length) return 'malformed';
  if (moves.length > MAX_TURN_MOVES) return 'too_many_moves';
  const work = clone(s);
  const dry: Ctx = { random: () => 0, emit: () => {} };
  for (let k = 0; k < moves.length; k++) {
    const err = checkMove(work, i, moves[k]);
    if (err) return err;
    const stop = applyMove(work, i, moves[k] as EscMove, dry);
    if (stop && k < moves.length - 1) return 'must_stop';
  }
  return null;
}

export function viewFor(s: EscState, viewer: SeatId | null): EscView {
  return {
    config: s.config,
    stockSize: s.stockSize,
    players: s.players.map((p) => ({
      seat: p.seat,
      stockCount: p.stock.length,
      stockTop: top(p.stock) ?? null,
      handCount: p.hand.length,
      hand: p.seat === viewer ? p.hand : null,
      discards: p.discards,
    })),
    builds: s.builds,
    deckCount: s.deck.length,
    completedCount: s.completed.length,
    turn: s.turn === null ? null : s.players[s.turn].seat,
    phase: s.phase,
    winners: s.winners,
    end: s.end,
  };
}

/** Cards played from the stock: the score used for standings. */
export function stockPlayed(s: Pick<EscState, 'stockSize'>, p: Pick<EscPlayer, 'stock'>): number {
  return s.stockSize - p.stock.length;
}
