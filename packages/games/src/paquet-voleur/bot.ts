import type { BotLevel, Random, Rank } from '@atout/engine';
import { RANKS, pick } from '@atout/engine';
import { matchingMiddle, pileTop, tableOf, targetsFor } from './rules';
import type { PvAction, PvCard, PvState, PvTarget } from './types';
import { DECK_SIZE, HAND_SIZE } from './types';

/** One legal way to play: a card of the hand and where it goes (null: dropped into the middle). */
export interface Move {
  card: PvCard;
  target: PvTarget | null;
}

/** Every legal move of player `i`: each capture of each card, or a drop for a card that captures nothing. */
export function legalMoves(s: PvState, i: number): Move[] {
  const table = tableOf(s);
  const seat = s.players[i].seat;
  const moves: Move[] = [];
  for (const card of s.players[i].hand) {
    const targets = targetsFor(table, seat, card);
    if (targets.length === 0) moves.push({ card, target: null });
    for (const target of targets) moves.push({ card, target });
  }
  return moves;
}

function toAction(m: Move): PvAction {
  return m.target === null ? { type: 'play', card: m.card.id } : { type: 'play', card: m.card.id, target: m.target };
}

/** Picks one of the moves with the highest score, at random among ties. */
function bestOf(moves: Move[], score: (m: Move) => number, random: Random): Move {
  const scored = moves.map((m) => ({ m, v: score(m) }));
  const top = Math.max(...scored.map((x) => x.v));
  return pick(
    scored.filter((x) => x.v >= top - 1e-9),
    random,
  ).m;
}

const pileOf = (s: PvState, target: PvTarget) => s.players.find((p) => p.seat === target)?.pile.length ?? 0;

/**
 * What player `i` can work out: every card in a pile or in the middle was face
 * up when it got there, so a player who pays attention has seen it. The cards
 * not seen yet are in the deck or in the other hands.
 */
export function unseenCounts(s: PvState, i: number): { unseen: Record<Rank, number>; total: number } {
  const unseen = Object.fromEntries(RANKS.map((r) => [r, 4])) as Record<Rank, number>;
  const seen = [...s.players[i].hand, ...s.middle, ...s.players.flatMap((p) => p.pile)];
  if (s.played) seen.push(s.played.card);
  for (const c of seen) unseen[c.rank]--;
  return { unseen, total: DECK_SIZE - seen.length };
}

/** Chance that at least one of `copies` cards, hidden among `pool` unseen cards, is in a given `cards` of them. */
export function chanceAmong(copies: number, pool: number, cards: number): number {
  if (copies <= 0 || cards <= 0) return 0;
  if (cards >= pool) return 1;
  let none = 1;
  for (let k = 0; k < copies; k++) none *= Math.max(0, pool - cards - k) / (pool - k);
  return 1 - none;
}

/**
 * Unseen cards the opponents will hold before player `i` plays again. With
 * cards left after this one, each opponent plays once and anything in their
 * hand may hit. With none left, the others play out their hands and a new deal
 * comes before `i` is back: roughly their share of it is added.
 */
function opponentCards(s: PvState, i: number): number {
  const n = s.players.length;
  let cards = s.players.reduce((sum, p, k) => (k === i ? sum : sum + p.hand.length), 0);
  if (s.players[i].hand.length <= 1 && s.deck.length) cards += (Math.min(s.deck.length, HAND_SIZE * n) * (n - 1)) / n;
  return cards;
}

function easyMove(s: PvState, i: number, random: Random): Move {
  const card = pick(s.players[i].hand, random);
  const targets = targetsFor(tableOf(s), s.players[i].seat, card);
  return { card, target: targets.length ? pick(targets, random) : null };
}

/**
 * Greedy, from what is on the table right now: steal the biggest pile, else
 * capture the most middle cards, else drop the card others are least likely to
 * match (a rank it holds several of: fewer copies are left for them).
 */
function normalMove(s: PvState, i: number, random: Random): Move {
  const moves = legalMoves(s, i);
  const steals = moves.filter((m) => m.target !== null && m.target !== 'middle');
  if (steals.length) return bestOf(steals, (m) => pileOf(s, m.target!), random);
  const captures = moves.filter((m) => m.target === 'middle');
  if (captures.length) return bestOf(captures, (m) => matchingMiddle(s.middle, m.card).length, random);
  const hand = s.players[i].hand;
  return bestOf(moves, (m) => hand.filter((c) => c.rank === m.card.rank).length, random);
}

/**
 * Expected value of each move, in cards, from what has been seen:
 * - what it takes now (a stolen pile also counts as the opponent's loss, more so for the leader);
 * - minus the risk that its own pile is stolen before its next turn, given the
 *   rank left on top and how many copies of it are still unseen;
 * - for a drop, minus the cards it hands the next players if they match it
 *   (plus a little when it holds another copy and may take it back).
 */
function hardMove(s: PvState, i: number, random: Random): Move {
  const me = s.players[i];
  const n = s.players.length;
  const { unseen, total } = unseenCounts(s, i);
  const cards = opponentCards(s, i);
  const hit = (rank: Rank) => chanceAmong(unseen[rank], total, cards);
  const others = s.players.filter((p) => p !== me);
  const leader = Math.max(...others.map((p) => p.pile.length));
  // With two players every card taken from the opponent counts fully; with more, mostly when it is the leader's.
  const share = n === 2 ? 1 : 1 / (n - 1);
  const lossWeight = (pile: number) => (n === 2 ? 1 : share + (pile === leader ? 0.4 : 0));
  // Losing my pile also makes someone else bigger. And a pile stays exposed until
  // its owner captures again, often for more than one round, so the chance for
  // the next round is counted twice (simulations favour 2× over 1× or 4×).
  const stolenCost = 2 * (1 + (n === 2 ? 1 : 0.5));

  const value = (m: Move): number => {
    let pile = me.pile.length;
    let top = pileTop(me.pile)?.rank ?? null;
    let gain = 0;
    if (m.target === 'middle') {
      const taken = matchingMiddle(s.middle, m.card).length;
      gain = taken + 1;
      pile += taken + 1;
      top = m.card.rank;
    } else if (m.target !== null) {
      const stolen = pileOf(s, m.target);
      gain = stolen + 1 + lossWeight(stolen) * stolen;
      pile += stolen + 1;
      top = m.card.rank;
    } else {
      const keepsPair = me.hand.some((c) => c !== m.card && c.rank === m.card.rank);
      gain = -hit(m.card.rank) * 2 * share + (keepsPair ? 1 : 0);
    }
    const risk = top && pile ? hit(top) * pile * stolenCost : 0;
    return gain - risk;
  };

  return bestOf(legalMoves(s, i), value, random);
}

export function botAction(s: PvState, seat: string, level: BotLevel, random: Random): PvAction {
  const i = s.players.findIndex((p) => p.seat === seat);
  switch (level) {
    case 'easy':
      return toAction(easyMove(s, i, random));
    case 'normal':
      return toAction(normalMove(s, i, random));
    case 'hard':
      return toAction(hardMove(s, i, random));
  }
}
