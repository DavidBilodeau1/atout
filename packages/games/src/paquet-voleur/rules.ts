import type { GameContext, Random, SeatId } from '@atout/engine';
import { buildDeck, isStandard, randomInt, shuffle } from '@atout/engine';
import type { PvCard, PvConfig, PvEvent, PvPlayer, PvState, PvTable, PvTarget } from './types';
import { HAND_SIZE, MIDDLE_START } from './types';

type Ctx = GameContext<PvEvent>;

/** One classic 52-card deck, no jokers. */
export function newDeck(): PvCard[] {
  return buildDeck().filter(isStandard);
}

export function newPlayer(seat: SeatId): PvPlayer {
  return { seat, hand: [], pile: [] };
}

export function createState(seats: SeatId[], config: PvConfig, random: Random): PvState {
  return {
    config,
    players: seats.map(newPlayer),
    deck: shuffle(newDeck(), random),
    middle: [],
    played: null,
    dealer: randomInt(random, seats.length),
    deal: 0,
    turn: null,
    next: 0,
    phase: 'play',
    winners: [],
  };
}

const seatOf = (s: PvState, i: number) => s.players[i].seat;
export const indexOf = (s: PvState, seat: SeatId) => s.players.findIndex((p) => p.seat === seat);
export const pileTop = (pile: readonly PvCard[]): PvCard | null => pile[pile.length - 1] ?? null;

/** The public table of a state, in the same shape as the view (so both share `targetsFor`). */
export function tableOf(s: PvState): PvTable {
  return { middle: s.middle, players: s.players.map((p) => ({ seat: p.seat, pileCount: p.pile.length, pileTop: pileTop(p.pile) })) };
}

/** Middle cards that `card` would capture: every one of the same rank. */
export function matchingMiddle(middle: readonly PvCard[], card: PvCard): PvCard[] {
  return middle.filter((c) => c.rank === card.rank);
}

/**
 * Where `card`, played by `seat`, can capture: "middle" when it matches middle
 * cards, plus every opponent whose pile top has its rank. Empty: the card just
 * drops into the middle. A capture is compulsory, and the player picks one
 * target when there are several. Matching one's own pile top does nothing.
 */
export function targetsFor(table: PvTable, seat: SeatId, card: PvCard): PvTarget[] {
  const out: PvTarget[] = [];
  if (table.middle.some((c) => c.rank === card.rank)) out.push('middle');
  for (const p of table.players) {
    if (p.seat !== seat && p.pileTop?.rank === card.rank) out.push(p.seat);
  }
  return out;
}

/** How many cards `target` would add to the player's pile, not counting the card played. */
export function targetGain(table: PvTable, target: PvTarget, card: PvCard): number {
  if (target === 'middle') return matchingMiddle(table.middle, card).length;
  return table.players.find((p) => p.seat === target)?.pileCount ?? 0;
}

/**
 * Checks the `target` of an action against the possible targets of its card.
 * Without a target, a card that can capture in exactly one place captures
 * there; with several, the player must say which.
 */
export function targetError(targets: readonly PvTarget[], requested: unknown): string | null {
  if (requested === undefined || requested === null) return targets.length > 1 ? 'target_required' : null;
  if (typeof requested !== 'string') return 'malformed';
  // "middle" for a card that matches nothing is just a drop (e.g. dragged onto the middle).
  if (targets.length === 0) return requested === 'middle' ? null : 'bad_target';
  return targets.includes(requested) ? null : 'bad_target';
}

/** The target a validated action resolves to (null: the card drops into the middle). */
export function resolveTarget(targets: readonly PvTarget[], requested: PvTarget | null | undefined): PvTarget | null {
  if (targets.length === 0) return null;
  return requested != null && targets.includes(requested) ? requested : targets[0];
}

/**
 * Deals up to HAND_SIZE cards to each player, one at a time from the dealer's
 * left. When the deck runs short, the remaining cards still go round the table
 * one by one, so the first players get one more than the others.
 */
export function dealHands(s: PvState, ctx: Ctx) {
  const n = s.players.length;
  const count = Math.min(s.deck.length, HAND_SIZE * n);
  s.deal++;
  ctx.emit({ type: 'dealStart', deal: s.deal, dealer: seatOf(s, s.dealer), count, last: s.deck.length === count });
  for (let k = 0; k < count; k++) {
    const p = s.players[(s.dealer + 1 + k) % n];
    p.hand.push(s.deck.pop()!);
    ctx.emit({ type: 'dealCard', seat: p.seat, card: p.hand[p.hand.length - 1] });
  }
  // Play always resumes at the dealer's left (who would play next anyway: full deals leave the dealer last).
  s.next = (s.dealer + 1) % n;
}

/** The opening: hands first, then the middle cards, one at a time. */
export function openingDeal(s: PvState, ctx: Ctx) {
  dealHands(s, ctx);
  for (let k = 0; k < MIDDLE_START && s.deck.length; k++) {
    s.middle.push(s.deck.pop()!);
    ctx.emit({ type: 'dealMiddle', card: s.middle[s.middle.length - 1] });
  }
}

/** Finds who plays next: deals again when every hand is empty, ends the game when the deck is empty too. */
export function advance(s: PvState, ctx: Ctx) {
  if (s.phase !== 'play') return;
  if (s.players.every((p) => p.hand.length === 0)) {
    if (s.deck.length === 0) return endGame(s, ctx);
    dealHands(s, ctx);
  }
  const n = s.players.length;
  for (let k = 0; k < n; k++) {
    const i = (s.next + k) % n;
    // A player who got fewer cards on a short deal is skipped once out of cards.
    if (s.players[i].hand.length) {
      s.turn = i;
      return;
    }
  }
  throw new Error('advance() found nobody to play');
}

/** Plays a card from player `i`'s hand onto `target` (already resolved), then passes the turn. */
export function playCard(s: PvState, i: number, cardId: string, target: PvTarget | null, ctx: Ctx) {
  const p = s.players[i];
  const card = p.hand.splice(
    p.hand.findIndex((c) => c.id === cardId),
    1,
  )[0];
  s.turn = null;
  s.played = { seat: p.seat, card };
  ctx.emit({ type: 'play', seat: p.seat, card, target });
  s.played = null;
  if (target === 'middle') {
    const cards = matchingMiddle(s.middle, card);
    s.middle = s.middle.filter((c) => c.rank !== card.rank);
    p.pile.push(...cards, card);
    ctx.emit({ type: 'capture', seat: p.seat, card, cards });
  } else if (target !== null) {
    const victim = s.players[indexOf(s, target)];
    const stolen = victim.pile;
    victim.pile = [];
    p.pile.push(...stolen, card);
    ctx.emit({ type: 'steal', seat: p.seat, from: victim.seat, card, count: stolen.length, top: stolen[stolen.length - 1] });
  } else {
    s.middle.push(card);
    ctx.emit({ type: 'drop', seat: p.seat, card });
  }
  // One card per turn, even after a capture.
  s.next = (i + 1) % s.players.length;
  advance(s, ctx);
}

/** Biggest pile wins; cards left in the middle belong to nobody. */
function endGame(s: PvState, ctx: Ctx) {
  s.phase = 'gameEnd';
  s.turn = null;
  const best = Math.max(...s.players.map((p) => p.pile.length));
  s.winners = s.players.filter((p) => p.pile.length === best).map((p) => p.seat);
  ctx.emit({ type: 'gameEnd', winners: s.winners, scores: s.players.map((p) => ({ seat: p.seat, score: p.pile.length })) });
}

/** Deals still to come after the current one, given what is left in the deck. */
export function dealsLeft(deckCount: number, players: number): number {
  return Math.ceil(deckCount / (HAND_SIZE * players));
}
