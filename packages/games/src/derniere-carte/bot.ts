import type { BotLevel, Card, Random, SeatId, Suit } from '@atout/engine';
import { SUITS, pick } from '@atout/engine';
import { announceNeeded, cardPoints, cardRole, indexOf, isWild, playableCards, step, topCard } from './rules';
import type { CardRole, DcAction, DcState, PlayAction } from './types';
import { TWO_DECKS_FROM } from './types';

/** How often a bot forgets to say "Dernière carte !" (and draws the penalty). */
const FORGET_ANNOUNCE: Record<BotLevel, number> = { easy: 0.25, normal: 0.05, hard: 0 };

interface Move {
  card: Card;
  /** Suit chosen with an Ace or a Joker. */
  suit: Suit | null;
}

function suitCounts(cards: Card[]): Record<Suit, number> {
  const counts = { spades: 0, hearts: 0, diamonds: 0, clubs: 0 };
  for (const c of cards) if (c.kind === 'standard') counts[c.suit]++;
  return counts;
}

/** The suit `cards` hold most (first in SUITS order on a tie). */
function mostHeld(cards: Card[]): Suit {
  const counts = suitCounts(cards);
  return SUITS.reduce((a, b) => (counts[b] > counts[a] ? b : a));
}

const without = (cards: Card[], card: Card) => cards.filter((c) => c !== card);

/** Easy: any legal card, any suit. */
function easyMove(legal: Card[], random: Random): Move {
  const card = pick(legal, random);
  return { card, suit: isWild(card) ? pick(SUITS, random) : null };
}

const NORMAL_ORDER: Record<CardRole, number> = { plain: 0, skip: 1, reverse: 1, draw2: 1, wild: 2, draw4: 3 };

/** Normal: plain cards first, then faces, Aces and Jokers last; stays in (or picks) the suit it holds most. */
function normalMove(hand: Card[], legal: Card[]): Move {
  const counts = suitCounts(hand);
  const held = (c: Card) => (c.kind === 'standard' ? counts[c.suit] : 0);
  const [card] = [...legal].sort((a, b) => NORMAL_ORDER[cardRole(a)] - NORMAL_ORDER[cardRole(b)] || held(b) - held(a) || cardPoints(b) - cardPoints(a));
  return { card, suit: isWild(card) ? mostHeld(without(hand, card)) : null };
}

/**
 * Cards of each suit `seat` has not seen yet: the whole deck minus their own
 * hand and everything played since the last reshuffle (the discard pile).
 * Hard bots remember what was played; this is exactly that memory.
 */
export function unseenBySuit(s: DcState, i: number): Record<Suit, number> {
  const perSuit = 13 * (s.players.length >= TWO_DECKS_FROM ? 2 : 1);
  const seen = suitCounts([...s.players[i].hand, ...s.discard]);
  return { spades: perSuit - seen.spades, hearts: perSuit - seen.hearts, diamonds: perSuit - seen.diamonds, clubs: perSuit - seen.clubs };
}

/** Hard: weighs every legal card (and every suit for wild cards) with what the table shows. */
function scoreMove(s: DcState, i: number, card: Card, suit: Suit, unseen: Record<Suit, number>): number {
  const me = s.players[i];
  const rest = without(me.hand, card);
  if (rest.length === 0) return 1000;
  const n = s.players.length;
  const role = cardRole(card);
  const others = s.players.filter((_, k) => k !== i);
  // Someone is about to go out: what stays in hand will soon count against me.
  const danger = Math.min(...others.map((p) => p.hand.length)) <= 2;
  let v = 0;

  // Wild cards (and to a lesser extent attacks) are worth more kept for later…
  if (role === 'wild') v -= 25;
  else if (role === 'draw4') v -= 18;
  else if (role !== 'plain') v -= 4;
  // …unless it's time to unload points.
  v += cardPoints(card) * (danger ? 0.8 : 0.1);

  // Cards I could follow with next time on this suit (or rank).
  const followUps = rest.filter((c) => !isWild(c) && c.kind === 'standard' && (c.suit === suit || (card.kind === 'standard' && c.rank === card.rank)));
  v += followUps.length * 4;
  // Keep a wild card for the very end: it can always be played.
  if (rest.length === 1 && isWild(rest[0])) v += 25;

  const victim = step(s, i);
  let next = victim;
  if (role === 'skip' || role === 'draw2' || role === 'draw4') {
    next = step(s, i, 2);
    const left = s.players[victim].hand.length;
    // Attack the next player when they are close to going out.
    if (left <= 2) v += 30 + (role === 'draw4' ? 20 : role === 'draw2' ? 10 : 0);
  } else if (role === 'reverse') {
    next = n === 2 ? i : step(s, i, -1);
    if (n > 2) {
      const ahead = s.players[victim].hand.length;
      const behind = s.players[next].hand.length;
      // Turn away from a player about to go out, never towards one.
      if (ahead <= 2 && behind > ahead) v += 25;
      if (behind <= 2 && ahead > behind) v -= 25;
    }
  }

  if (next === i) {
    v += 10;
  } else {
    // Block the next player: a suit they were seen lacking, or one that is mostly gone.
    const np = s.players[next];
    const total = SUITS.reduce((sum, x) => sum + unseen[x], 0) || 1;
    const blocked = np.lacks.includes(suit) ? 1 : (1 - unseen[suit] / total) ** np.hand.length;
    v += blocked * 10 * (np.hand.length <= 2 ? 3 : 1);
  }
  return v;
}

function hardMove(s: DcState, i: number, legal: Card[], random: Random): Move | null {
  const unseen = unseenBySuit(s, i);
  let best: Move | null = null;
  let bestScore = -Infinity;
  for (const card of legal) {
    const suits: readonly Suit[] = card.kind === 'standard' && !isWild(card) ? [card.suit] : SUITS;
    for (const suit of suits) {
      // A tiny bit of noise breaks ties without favouring the first card.
      const v = scoreMove(s, i, card, suit, unseen) + random() * 0.01;
      if (v > bestScore) {
        bestScore = v;
        best = { card, suit: isWild(card) ? suit : null };
      }
    }
  }
  return best;
}

export function botAction(s: DcState, seat: SeatId, level: BotLevel, random: Random): DcAction {
  if (s.phase !== 'play') return { type: 'next' };
  const i = indexOf(s, seat);
  const me = s.players[i];
  // Facing a stacked +2/+4, only the cards that answer it (every level answers when it can).
  const legal = playableCards(me.hand, topCard(s), s.suit, s.drawn, s.penalty);
  if (legal.length === 0) return s.drawn ? { type: 'pass' } : { type: 'draw' };
  const move = level === 'easy' ? easyMove(legal, random) : level === 'normal' ? normalMove(me.hand, legal) : hardMove(s, i, legal, random);
  if (!move) return s.drawn ? { type: 'pass' } : { type: 'draw' };
  const action: PlayAction = { type: 'play', card: move.card.id };
  if (isWild(move.card)) action.suit = move.suit ?? mostHeld(without(me.hand, move.card));
  if (announceNeeded(me.hand.length)) action.announce = random() >= FORGET_ANNOUNCE[level];
  return action;
}
