import type { BotLevel, Card, Random, SeatId } from '@atout/engine';
import { pick, randomInt } from '@atout/engine';
import { cardValue, indexOf } from './rules';
import type { EscAction, EscMove, EscState } from './types';
import { DISCARD_PILES, TOP_VALUE } from './types';

/**
 * Bots plan with what the player can see: their hand, the top of their stock,
 * their discard piles and the building piles. They never peek at the draw pile
 * or under their stock, so a plan stops at the first card turned up (a stock
 * card played, a hand refilled): the bot thinks again with the new cards.
 *
 * The search works on values: 1–12, and WILD for Kings and jokers.
 */
const WILD = 0;
const val = (c: Card) => cardValue(c) ?? WILD;
/** A card of value `v` fits on a pile of value `b`. */
const fits = (v: number, b: number) => b < TOP_VALUE && (v === WILD || v === b + 1);
/** Value of a pile of value `b` after one more card: a pile that reaches 12 is cleared. */
const raise = (b: number) => (b + 1 === TOP_VALUE ? 0 : b + 1);

/** A position in the bot's plan. */
interface Node {
  hand: Card[];
  /** Cards left on each of the bot's discard piles (only the top is playable). */
  heights: number[];
  /** Value of each building pile. */
  builds: number[];
  /** Drawing would bring cards (draw pile, completed piles, or a pile completed during the plan). */
  drawable: boolean;
  moves: EscMove[];
  /** Wilds played from the hand. */
  wilds: number;
  /** Other cards played from the hand. */
  fromHand: number;
  fromDiscards: number;
}

interface Params {
  /** Search budget (positions explored). */
  nodes: number;
  /** Cost of each wild spent on the way to the stock card. */
  wildForStock: number;
  /** Cost of each wild spent for anything else. */
  wildWaste: number;
  handCard: number;
  discardCard: number;
  /** Emptying the hand brings 5 fresh cards. */
  refill: number;
  /** Cost of leaving a building pile where an opponent's stock card fits. */
  danger: number;
  /** When discarding, keeps the cards that lead up to the stock card and prefers a card held twice. */
  smartDiscard: boolean;
}

const PARAMS: Record<'normal' | 'hard', Params> = {
  normal: { nodes: 300, wildForStock: 1, wildWaste: 6, handCard: 2, discardCard: 2, refill: 10, danger: 0, smartDiscard: false },
  hard: { nodes: 4000, wildForStock: 12, wildWaste: 45, handCard: 3, discardCard: 6, refill: 25, danger: 30, smartDiscard: true },
};

const STOCK = 1000;
const WIN = 1_000_000;

/** What the bot knows that does not change while it plans. */
interface Table {
  discards: Card[][];
  stock: Card;
  stockLeft: number;
  /** Opponents' visible stock values (wilds left out: they always fit), the next player weighing most. */
  rivals: { value: number; weight: number }[];
  p: Params;
}

const RIVAL_WEIGHTS = [1, 0.6, 0.4, 0.3, 0.25];

function tableFor(s: EscState, i: number, p: Params): Table {
  const me = s.players[i];
  const n = s.players.length;
  const rivals: Table['rivals'] = [];
  for (let k = 1; k < n; k++) {
    const top = s.players[(i + k) % n].stock.at(-1);
    if (top && cardValue(top) !== null) rivals.push({ value: cardValue(top)!, weight: RIVAL_WEIGHTS[k - 1] });
  }
  return { discards: me.discards, stock: me.stock.at(-1)!, stockLeft: me.stock.length, rivals, p };
}

function rootNode(s: EscState, i: number): Node {
  const me = s.players[i];
  return {
    hand: me.hand,
    heights: me.discards.map((d) => d.length),
    builds: s.builds.map((b) => b.length),
    drawable: s.deck.length + s.completed.length > 0,
    moves: [],
    wilds: 0,
    fromHand: 0,
    fromDiscards: 0,
  };
}

const discardTop = (t: Table, node: Node, k: number) => (node.heights[k] ? t.discards[k][node.heights[k] - 1] : null);

/** The position after playing `card` (from `source`) on pile `to`. */
function child(node: Node, source: 'hand' | number, card: Card, to: number): Node {
  const builds = [...node.builds];
  builds[to] = raise(builds[to]);
  const next: Node = {
    ...node,
    builds,
    drawable: node.drawable || builds[to] === 0,
    moves: [...node.moves, { type: 'play', source: source === 'hand' ? card.id : source, to }],
  };
  if (source === 'hand') {
    next.hand = node.hand.filter((c) => c !== card);
    if (val(card) === WILD) next.wilds++;
    else next.fromHand++;
  } else {
    next.heights = [...node.heights];
    next.heights[source]--;
    next.fromDiscards++;
  }
  return next;
}

/** Piles a card of value `v` may go on, one per distinct pile value (same value, same outcome). */
function targets(builds: number[], v: number): number[] {
  const out: number[] = [];
  builds.forEach((b, k) => {
    if (fits(v, b) && !out.some((o) => builds[o] === b)) out.push(k);
  });
  return out;
}

/** Whether the bot could still put something on a building pile without its hand (stock or discard tops). */
function canPlayWithoutHand(t: Table, node: Node): boolean {
  const cards = [t.stock, ...node.heights.map((_, k) => discardTop(t, node, k))];
  return cards.some((c) => c && node.builds.some((b) => fits(val(c), b)));
}

/** How much the building piles help the next players play their stock card. */
function danger(t: Table, builds: number[]): number {
  return t.rivals.reduce((sum, r) => sum + (builds.some((b) => b + 1 === r.value) ? r.weight : 0), 0);
}

/** Values that would carry a building pile up to the stock card (keep them in hand). */
function bridges(t: Table, builds: number[]): Set<number> {
  const s = val(t.stock);
  const out = new Set<number>();
  if (s === WILD) return out;
  // The pile closest below the stock card is the one worth climbing.
  const below = builds.filter((b) => b < s).sort((a, b) => b - a)[0];
  if (below === undefined) return out;
  for (let v = below + 1; v < s; v++) out.add(v);
  return out;
}

/**
 * How good it is to put `card` on discard pile `k`. Same value on top, or one
 * above (a descending run that will later come off in the right order) is
 * best; burying a lower card under a higher one is worst.
 */
function discardScore(t: Table, node: Node, card: Card, k: number, keep: Set<number>): number {
  const v = val(card);
  if (v === WILD) return -100;
  const top = discardTop(t, node, k);
  let score: number;
  if (!top) score = t.p.smartDiscard ? 1 + v * 0.3 : 2;
  else {
    const tv = val(top);
    if (tv === WILD) score = -12;
    else if (tv === v) score = 8;
    else if (tv === v + 1) score = 10;
    else if (tv > v) score = -1 - (tv - v) * 0.3;
    else score = -4 - (v - tv);
  }
  if (t.p.smartDiscard) {
    if (keep.has(v)) score -= 6;
    if (node.hand.some((c) => c !== card && val(c) === v)) score += 3;
  }
  return score;
}

function bestDiscard(t: Table, node: Node): { move: EscMove; score: number } {
  const keep = t.p.smartDiscard ? bridges(t, node.builds) : new Set<number>();
  let best: { move: EscMove; score: number } | null = null;
  for (const card of node.hand) {
    for (let k = 0; k < DISCARD_PILES; k++) {
      const score = discardScore(t, node, card, k, keep);
      if (!best || score > best.score) best = { move: { type: 'discard', card: card.id, pile: k }, score };
    }
  }
  return best!;
}

function pathScore(t: Table, node: Node, towardStock: boolean): number {
  const wildCost = towardStock ? t.p.wildForStock : t.p.wildWaste;
  return node.fromHand * t.p.handCard + node.fromDiscards * t.p.discardCard - node.wilds * wildCost;
}

/** Depth-first search over the cards the bot can play, keeping the best way to stop. */
function search(s: EscState, i: number, p: Params): EscMove[] {
  const t = tableFor(s, i, p);
  const stockValue = val(t.stock);
  let best = { score: -Infinity, moves: [] as EscMove[] };
  const consider = (score: number, moves: EscMove[]) => {
    if (score > best.score) best = { score, moves };
  };
  const seen = new Set<string>();
  let budget = p.nodes;

  const visit = (node: Node) => {
    if (budget-- <= 0) return;
    const key = `${node.hand
      .map(val)
      .sort((a, b) => a - b)
      .join()}|${node.heights.join()}|${[...node.builds].sort((a, b) => a - b).join()}|${node.drawable}`;
    if (seen.has(key)) return;
    seen.add(key);

    // Hand emptied with cards to draw: the plan stops at the refill
    // (the stock card, if it fits now, will still fit after it).
    if (!node.hand.length && node.drawable) {
      const stockFits = node.builds.some((b) => fits(stockValue, b));
      const score = p.refill + (stockFits ? STOCK : 0) + pathScore(t, node, stockFits) - p.danger * danger(t, node.builds);
      consider(score, node.moves);
      return;
    }

    // Play the stock card: the plan stops there (a new stock card turns up).
    for (const to of targets(node.builds, stockValue)) {
      const builds = [...node.builds];
      builds[to] = raise(builds[to]);
      const score = t.stockLeft === 1 ? WIN : STOCK + pathScore(t, node, true) - p.danger * danger(t, builds);
      consider(score, [...node.moves, { type: 'play', source: 'stock', to }]);
    }

    // Stop here: discard to end the turn, or pass with an empty hand.
    const settled = pathScore(t, node, false) - p.danger * danger(t, node.builds);
    if (node.hand.length) {
      const d = bestDiscard(t, node);
      consider(settled + d.score, [...node.moves, d.move]);
    } else if (canPlayWithoutHand(t, node)) {
      consider(settled, [...node.moves, { type: 'pass' }]);
    } else if (node.moves.length) {
      // Nothing left to play: the turn passes by itself after the last play.
      consider(settled, node.moves);
    }

    // Go deeper: discard tops first (freeing them is good), then hand cards, wilds last.
    for (let k = 0; k < DISCARD_PILES; k++) {
      const card = discardTop(t, node, k);
      if (card) for (const to of targets(node.builds, val(card))) visit(child(node, k, card, to));
    }
    const tried = new Set<number>();
    const hand = [...node.hand].sort((a, b) => (val(a) === WILD ? 1 : 0) - (val(b) === WILD ? 1 : 0));
    for (const card of hand) {
      const v = val(card);
      if (tried.has(v)) continue;
      tried.add(v);
      for (const to of targets(node.builds, v)) visit(child(node, 'hand', card, to));
    }
  };

  visit(rootNode(s, i));
  return best.moves;
}

/**
 * Easy: plays its stock card when it fits right away and, now and then, a card
 * that fits as it is (from its hand, wilds aside, or the top of a discard
 * pile). Never sets up its stock card, and discards at random.
 */
function easyMoves(s: EscState, i: number, random: Random): EscMove[] {
  const t = tableFor(s, i, PARAMS.normal);
  let node = rootNode(s, i);
  for (let guard = 0; guard < 30; guard++) {
    const stockTo = node.builds.findIndex((b) => fits(val(t.stock), b));
    if (stockTo >= 0) return [...node.moves, { type: 'play', source: 'stock', to: stockTo }];
    const fitting = (c: Card | null) => c !== null && node.builds.some((b) => fits(val(c), b));
    const options: { source: 'hand' | number; card: Card }[] = [
      ...node.hand.filter((c) => val(c) !== WILD && fitting(c)).map((card) => ({ source: 'hand' as const, card })),
      ...node.heights.flatMap((_, k) => (fitting(discardTop(t, node, k)) ? [{ source: k, card: discardTop(t, node, k)! }] : [])),
    ];
    if (!options.length || random() < 0.4) break;
    const { source, card } = pick(options, random);
    node = child(
      node,
      source,
      card,
      node.builds.findIndex((b) => fits(val(card), b)),
    );
    if (!node.hand.length && node.drawable) return node.moves;
  }
  if (node.hand.length) return [...node.moves, { type: 'discard', card: pick(node.hand, random).id, pile: randomInt(random, DISCARD_PILES) }];
  // Empty hand, nothing to draw: pass, unless the game already passes by itself.
  if (canPlayWithoutHand(t, node) || !node.moves.length) return [...node.moves, { type: 'pass' }];
  return node.moves;
}

/** The rest of the bot's turn, up to the first card it cannot see yet. */
export function botAction(s: EscState, seat: SeatId, level: BotLevel, random: Random): EscAction {
  const i = indexOf(s, seat);
  const moves = level === 'easy' ? easyMoves(s, i, random) : search(s, i, PARAMS[level]);
  if (moves.length) return { type: 'turn', moves };
  // Not reachable while the seat is awaited (it then always has a discard, a pass or a play), but never send nothing.
  const card = s.players[i].hand[0];
  return { type: 'turn', moves: [card ? { type: 'discard', card: card.id, pile: 0 } : { type: 'pass' }] };
}
