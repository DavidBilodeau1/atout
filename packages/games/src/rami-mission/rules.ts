import type { Card, GameContext, Random, Rank, SeatId, StandardCard, Suit } from '@atout/engine';
import { SUITS, buildDeck, clone, randomInt, rankValue, shuffle } from '@atout/engine';
import { MISSIONS, missionById } from './missions';
import type { Meld, Mission, Req, RmConfig, RmEvent, RmPlayer, RmState } from './types';
import { HAND_SIZE, JOKERS_PER_DECK, MAX_RESHUFFLES, MIN_SET, THREE_DECKS_FROM } from './types';

type Ctx = GameContext<RmEvent>;

/** Places in a run: 1 = Ace low, 2…13 = 2…King, 14 = Ace high. */
export const ACE_LOW = 1;
export const ACE_HIGH = 14;
/** Cards remembered in `RmPlayer.taken`. */
const TAKEN_MEMORY = 4;

/** Two 54-card decks (108 cards) up to five players, three (162) from six. */
export function newDeck(players: number): Card[] {
  return buildDeck({ decks: players >= THREE_DECKS_FROM ? 3 : 2, jokers: JOKERS_PER_DECK });
}

/** 2s and jokers stand for any card. A 2 is always wild, even between an Ace and a 3. */
export function isWild(card: Card): boolean {
  return card.kind === 'joker' || (card.kind === 'standard' && card.rank === '2');
}

/** A card that stands for itself: any standard card but a 2. */
export function isNatural(card: Card): card is StandardCard {
  return card.kind === 'standard' && card.rank !== '2';
}

// ───────────────────────────── sets ─────────────────────────────

/** The rank shared by every natural card of `cards`; null with no natural, mixed ranks or a card that can't be laid. */
export function setRank(cards: Card[]): Rank | null {
  let rank: Rank | null = null;
  for (const c of cards) {
    if (isWild(c)) continue;
    if (!isNatural(c) || (rank !== null && c.rank !== rank)) return null;
    rank = c.rank;
  }
  return rank;
}

/** A valid new set: at least MIN_SET cards, the naturals all of one rank (at least one), wilds as needed. */
export function canSet(cards: Card[]): boolean {
  return cards.length >= MIN_SET && setRank(cards) !== null;
}

/** Naturals first (by suit), wilds last. */
function orderSet(cards: Card[]): Card[] {
  const key = (c: Card) => (isNatural(c) ? SUITS.indexOf(c.suit) : SUITS.length);
  return [...cards].sort((a, b) => key(a) - key(b));
}

// ───────────────────────────── runs ─────────────────────────────

/** What a run's natural cards must follow: one suit of the player's choice, any suits, or a given suit. */
export type SuitRule = 'same' | 'any' | Suit;

export interface RunShape {
  /** Place of the first card (1 = Ace low … 14 = Ace high). */
  start: number;
  /** The suit of every natural, or null for a mixed ('any') run. */
  suit: Suit | null;
  /** From low to high; each wild takes the place its position needs. */
  cards: Card[];
}

/**
 * Lays `cards` out as one run, or returns null if they can't make one. All
 * the cards are used; wilds fill the gaps or extend it. `length` is the
 * least number of cards (exactly that many when `from` fixes the first rank).
 * Aces go low (A 2 3) or high (Q K A), never around (no K A 2).
 *
 * When several places are possible, the one with the fewest wilds below the
 * first natural wins (wilds go at the high end), then the lowest.
 */
export function arrangeRun(cards: Card[], rule: SuitRule, length?: number, from?: Rank): RunShape | null {
  const len = cards.length;
  if (len === 0 || (length !== undefined && len < length) || (from !== undefined && length !== undefined && len !== length)) return null;
  const aces: StandardCard[] = [];
  const others: StandardCard[] = [];
  const wilds: Card[] = [];
  for (const c of cards) {
    if (isWild(c)) wilds.push(c);
    else if (!isNatural(c)) return null;
    else (c.rank === 'A' ? aces : others).push(c);
  }
  const naturals = [...aces, ...others];
  if (naturals.length === 0) return null;
  let suit: Suit | null = null;
  if (rule !== 'any') {
    suit = rule === 'same' ? naturals[0].suit : rule;
    if (naturals.some((c) => c.suit !== suit)) return null;
  }
  const first = from !== undefined ? rankValue(from) : ACE_LOW;
  const last = from !== undefined ? first : ACE_HIGH - len + 1;
  let best: { start: number; slots: (Card | null)[]; below: number } | null = null;
  for (let start = first; start <= last; start++) {
    const end = start + len - 1;
    if (start < ACE_LOW || end > ACE_HIGH) continue;
    const slots: (Card | null)[] = new Array(len).fill(null);
    let ok = true;
    for (const c of others) {
      const k = rankValue(c.rank) - start;
      if (k < 0 || k >= len || slots[k]) {
        ok = false;
        break;
      }
      slots[k] = c;
    }
    // An Ace takes the low place if the run starts there, else the high one.
    const acePlaces = [ACE_LOW, ACE_HIGH].filter((v) => v >= start && v <= end);
    if (!ok || aces.length > acePlaces.length) continue;
    aces.forEach((c, j) => (slots[acePlaces[j] - start] = c));
    const below = slots.findIndex((c) => c !== null);
    if (!best || below < best.below) best = { start, slots, below };
  }
  if (!best) return null;
  let w = 0;
  return { start: best.start, suit, cards: best.slots.map((c) => c ?? wilds[w++]) };
}

// ───────────────────────────── groups and melds ─────────────────────────────

/** A meld before it gets an id and an owner. */
export type MeldShape = Omit<Meld, 'id' | 'owner'>;

/**
 * The meld `cards` make for one requirement of a mission, or null if they
 * don't meet it. A set needs at least `size` cards, a run at least `length`
 * (exactly `length` from the imposed rank); every group needs a natural card.
 */
export function groupFor(cards: Card[], req: Req): MeldShape | null {
  if (req.kind === 'set') {
    const rank = setRank(cards);
    if (cards.length < req.size || rank === null || (req.rank !== undefined && rank !== req.rank)) return null;
    return { kind: 'set', rank, suit: null, start: 0, cards: orderSet(cards) };
  }
  const run = arrangeRun(cards, req.suit, req.length, req.from);
  return run && { kind: 'run', rank: null, suit: run.suit, start: run.start, cards: run.cards };
}

/** Do `cards` meet this requirement of a mission? */
export function meetsReq(cards: Card[], req: Req): boolean {
  return groupFor(cards, req) !== null;
}

/**
 * Where `card` may be added to `meld`: for a set, ['high'] if it is a natural
 * of that rank or a wild ([] otherwise); for a run, the ends it fits (the
 * natural just below or above, in the run's suit, or a wild at either end
 * that isn't past an Ace).
 */
export function addEnds(meld: Meld, card: Card): ('low' | 'high')[] {
  if (meld.kind === 'set') return isWild(card) || (isNatural(card) && card.rank === meld.rank) ? ['high'] : [];
  const low = meld.start - 1;
  const high = meld.start + meld.cards.length;
  const ends: ('low' | 'high')[] = [];
  if (isWild(card)) {
    if (low >= ACE_LOW) ends.push('low');
    if (high <= ACE_HIGH) ends.push('high');
  } else if (isNatural(card) && (meld.suit === null || card.suit === meld.suit)) {
    const places = card.rank === 'A' ? [ACE_LOW, ACE_HIGH] : [rankValue(card.rank)];
    if (low >= ACE_LOW && places.includes(low)) ends.push('low');
    if (high <= ACE_HIGH && places.includes(high)) ends.push('high');
  }
  return ends;
}

/** The end an `add` uses: the one asked for, else 'high' when it fits there, else the only one. */
export function chooseEnd(ends: ('low' | 'high')[], asked?: 'low' | 'high' | null): 'low' | 'high' {
  if (asked && ends.includes(asked)) return asked;
  return ends.includes('high') ? 'high' : 'low';
}

/** Display order: suits alternate colours, 3…10 J Q K A, then the wilds (2s by suit, jokers last). Ids are untouched. */
const SORT_SUITS: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

export function sortHand(cards: Card[]): Card[] {
  const key = (c: Card) => {
    if (c.kind !== 'standard') return 2000;
    if (c.rank === '2') return 1000 + SORT_SUITS.indexOf(c.suit);
    return SORT_SUITS.indexOf(c.suit) * 100 + rankValue(c.rank, true);
  };
  return [...cards].sort((a, b) => key(a) - key(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// ───────────────────────────── state ─────────────────────────────

export function newPlayer(seat: SeatId): RmPlayer {
  return { seat, hand: [], mission: '', done: [], laid: false, taken: [] };
}

export function createState(seats: SeatId[], config: RmConfig, random: Random): RmState {
  return {
    config,
    players: seats.map(newPlayer),
    deck: shuffle(newDeck(seats.length), random),
    discard: [],
    missionDeck: shuffle(
      MISSIONS.map((m) => m.id),
      random,
    ),
    melds: [],
    nextMeld: 1,
    round: 0,
    dealer: randomInt(random, seats.length),
    turn: null,
    step: 'draw',
    reshuffles: 0,
    out: null,
    phase: 'play',
    ready: [],
    winners: [],
  };
}

export const indexOf = (s: RmState, seat: SeatId) => s.players.findIndex((p) => p.seat === seat);

export const topDiscard = (s: RmState): Card | null => s.discard[s.discard.length - 1] ?? null;

/** The mission `p` holds (null before the first deal, or after a bonus card won the game). */
export function missionOf(p: RmPlayer): Mission | null {
  return p.mission ? (missionById(p.mission) ?? null) : null;
}

/** The draw pile may still be rebuilt from the discards this round. */
export function canRebuild(s: RmState): boolean {
  return s.reshuffles < MAX_RESHUFFLES && s.discard.length > 1;
}

/** Player `i` may take the top discard now: their turn to draw, a card to take, and more than one card in hand. */
export function canTakeDiscard(s: RmState, i: number): boolean {
  return s.phase === 'play' && s.turn === i && s.step === 'draw' && s.discard.length > 0 && s.players[i].hand.length !== 1;
}

/** The discard pile but its top card, shuffled, becomes the draw pile. */
function rebuild(s: RmState, ctx: Ctx) {
  const top = s.discard.pop()!;
  s.deck = shuffle(s.discard, ctx.random);
  s.discard = [top];
  s.reshuffles++;
  ctx.emit({ type: 'reshuffle', count: s.deck.length });
}

function newMeld(s: RmState, owner: SeatId, shape: MeldShape): Meld {
  return { id: `meld${s.nextMeld++}`, owner, ...shape };
}

/** Removes the cards with these ids from `hand` (they must be there) and returns them in the order asked. */
function takeFromHand(p: RmPlayer, ids: string[]): Card[] {
  const cards = ids.map((id) => p.hand.find((c) => c.id === id)!);
  p.hand = p.hand.filter((c) => !ids.includes(c.id));
  return cards;
}

// ───────────────────────────── round flow ─────────────────────────────

/** Next mission id; an empty mission deck is rebuilt from every mission nobody holds (completed ones too). */
function drawMissionId(s: RmState, random: Random): string {
  if (s.missionDeck.length === 0) {
    const held = new Set(s.players.map((p) => p.mission).filter(Boolean));
    s.missionDeck = shuffle(
      MISSIONS.map((m) => m.id).filter((id) => !held.has(id)),
      random,
    );
  }
  return s.missionDeck.pop()!;
}

/**
 * Hands player `i` a new mission. A bonus card is completed at once and
 * replaced. Returns true if that won the game.
 */
function dealMission(s: RmState, i: number, ctx: Ctx): boolean {
  const p = s.players[i];
  for (;;) {
    const id = drawMissionId(s, ctx.random);
    if (missionById(id)?.prime) {
      p.done.push(id);
      ctx.emit({ type: 'prime', seat: p.seat, mission: id });
      if (p.done.length >= s.config.missions) {
        endGame(s, i, ctx);
        return true;
      }
      continue;
    }
    p.mission = id;
    ctx.emit({ type: 'mission', seat: p.seat, mission: id, kept: false });
    return false;
  }
}

/**
 * Starts a round: every card back into one shuffled deck (from round 2, with
 * the next dealer), missions handed out, 13 cards dealt one at a time from
 * the dealer's left and the first discard turned up.
 */
export function startRound(s: RmState, ctx: Ctx) {
  const n = s.players.length;
  if (s.round > 0) {
    s.deck.push(...s.discard, ...s.melds.flatMap((m) => m.cards), ...s.players.flatMap((p) => p.hand));
    shuffle(s.deck, ctx.random);
    s.dealer = (s.dealer + 1) % n;
  }
  // Whoever laid their mission (or has none yet) gets a new one; the others keep theirs.
  const fresh = s.players.map((p) => p.laid || !p.mission);
  s.players.forEach((p, k) => Object.assign(p, { hand: [], laid: false, taken: [], mission: fresh[k] ? '' : p.mission }));
  Object.assign(s, { discard: [], melds: [], reshuffles: 0, out: null, turn: null, step: 'draw', phase: 'play', ready: [] });
  s.round++;
  ctx.emit({ type: 'roundStart', round: s.round, dealer: s.players[s.dealer].seat });
  for (let j = 1; j <= n; j++) {
    const k = (s.dealer + j) % n;
    if (!fresh[k]) ctx.emit({ type: 'mission', seat: s.players[k].seat, mission: s.players[k].mission, kept: true });
    else if (dealMission(s, k, ctx)) return;
  }
  for (let c = 0; c < HAND_SIZE; c++) {
    for (let j = 1; j <= n; j++) {
      const p = s.players[(s.dealer + j) % n];
      const card = s.deck.pop()!;
      p.hand.push(card);
      ctx.emit({ type: 'draw', seat: p.seat, card, from: 'deal' });
    }
  }
  const up = s.deck.pop()!;
  s.discard.push(up);
  ctx.emit({ type: 'turnUp', card: up });
  s.turn = (s.dealer + 1) % n;
}

/** Draws one card from the draw pile (rebuilt first if empty) or the top of the discard pile. */
export function draw(s: RmState, i: number, from: 'stock' | 'discard', ctx: Ctx) {
  const p = s.players[i];
  let card: Card;
  if (from === 'discard') {
    card = s.discard.pop()!;
    p.taken = [...p.taken, card].slice(-TAKEN_MEMORY);
  } else {
    if (s.deck.length === 0) rebuild(s, ctx);
    card = s.deck.pop()!;
  }
  p.hand.push(card);
  s.step = 'play';
  ctx.emit({ type: 'draw', seat: p.seat, card, from });
}

/** Lays the whole mission (validated groups, one per requirement). May end the round, or the game. */
export function layMission(s: RmState, i: number, groups: string[][], ctx: Ctx) {
  const p = s.players[i];
  const mission = missionOf(p)!;
  const melds = groups.map((ids, k) => newMeld(s, p.seat, groupFor(takeFromHand(p, ids), mission.reqs[k])!));
  s.melds.push(...melds);
  p.laid = true;
  p.done.push(mission.id);
  ctx.emit({ type: 'laid', seat: p.seat, mission: mission.id, melds: clone(melds) });
  const out = p.hand.length === 0 ? i : null;
  if (p.done.length >= s.config.missions) return endRound(s, out, ctx, i);
  if (out !== null || s.players.every((q) => q.laid)) endRound(s, out, ctx);
}

/** Adds one card to a meld (validated). Emptying the hand ends the round. */
export function addCard(s: RmState, i: number, cardId: string, meldId: string, end: 'low' | 'high' | undefined | null, ctx: Ctx) {
  const p = s.players[i];
  const meld = s.melds.find((m) => m.id === meldId)!;
  const [card] = takeFromHand(p, [cardId]);
  if (meld.kind === 'run' && chooseEnd(addEnds(meld, card), end) === 'low') {
    meld.cards.unshift(card);
    meld.start--;
  } else {
    meld.cards.push(card);
  }
  ctx.emit({ type: 'add', seat: p.seat, card, meld: clone(meld) });
  if (p.hand.length === 0) endRound(s, i, ctx);
}

/** Lays a new set (validated). Emptying the hand ends the round. */
export function laySet(s: RmState, i: number, ids: string[], ctx: Ctx) {
  const p = s.players[i];
  const cards = takeFromHand(p, ids);
  const meld = newMeld(s, p.seat, { kind: 'set', rank: setRank(cards), suit: null, start: 0, cards: orderSet(cards) });
  s.melds.push(meld);
  ctx.emit({ type: 'set', seat: p.seat, meld: clone(meld) });
  if (p.hand.length === 0) endRound(s, i, ctx);
}

/** Discards one card, which ends the turn (and the round if the hand is empty). */
export function discard(s: RmState, i: number, cardId: string, ctx: Ctx) {
  const p = s.players[i];
  const [card] = takeFromHand(p, [cardId]);
  s.discard.push(card);
  ctx.emit({ type: 'discard', seat: p.seat, card });
  if (p.hand.length === 0) return endRound(s, i, ctx);
  // The next player needs something to draw: rebuild the pile, or stop the round once that was done too often.
  if (s.deck.length === 0) {
    if (!canRebuild(s)) return endRound(s, null, ctx);
    rebuild(s, ctx);
  }
  s.turn = (i + 1) % s.players.length;
  s.step = 'draw';
}

/** Ends the round (`out` emptied their hand, or null). `winner`: the mission just laid won the game. */
function endRound(s: RmState, out: number | null, ctx: Ctx, winner: number | null = null) {
  s.turn = null;
  s.out = out;
  ctx.emit({ type: 'roundEnd', out: out === null ? null : s.players[out].seat, completed: s.players.filter((p) => p.laid).map((p) => p.seat) });
  if (winner !== null) return endGame(s, winner, ctx);
  s.phase = 'roundEnd';
  s.ready = [];
}

function endGame(s: RmState, winner: number, ctx: Ctx) {
  s.turn = null;
  s.phase = 'gameEnd';
  s.ready = [];
  s.winners = [s.players[winner].seat];
  ctx.emit({ type: 'gameEnd', winners: s.winners });
}

export function markReady(s: RmState, seat: SeatId, ctx: Ctx) {
  s.ready.push(seat);
  ctx.emit({ type: 'ready', seat });
  if (s.ready.length >= s.players.length) startRound(s, ctx);
}

// ───────────────────────────── validation ─────────────────────────────

/** The cards of `p` with these (untrusted) ids, or an error code. */
function cardsFromIds(p: RmPlayer, ids: unknown): Card[] | string {
  if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== 'string')) return 'malformed';
  if (new Set(ids).size !== ids.length) return 'duplicate_card';
  const cards: Card[] = [];
  for (const id of ids as string[]) {
    const card = p.hand.find((c) => c.id === id);
    if (!card) return 'not_in_hand';
    cards.push(card);
  }
  return cards;
}

export function drawError(s: RmState, i: number, from: unknown): string | null {
  if (s.step !== 'draw') return 'already_drew';
  if (from === 'stock') return s.deck.length > 0 || canRebuild(s) ? null : 'empty_stock';
  if (from !== 'discard') return 'malformed';
  if (s.discard.length === 0) return 'empty_discard';
  return canTakeDiscard(s, i) ? null : 'one_card_left';
}

export function missionError(s: RmState, i: number, groups: unknown): string | null {
  if (s.step !== 'play') return 'draw_first';
  const p = s.players[i];
  if (p.laid) return 'already_laid';
  const mission = missionOf(p);
  if (!mission || mission.prime) return 'no_mission';
  if (!Array.isArray(groups) || groups.some((g) => !Array.isArray(g))) return 'malformed';
  if (groups.length !== mission.reqs.length) return 'wrong_groups';
  // Checks every id at once, so a card can't be used in two groups.
  const all = cardsFromIds(p, (groups as unknown[][]).flat());
  if (typeof all === 'string') return all;
  let k = 0;
  for (let g = 0; g < groups.length; g++) {
    const cards = all.slice(k, k + groups[g].length);
    k += groups[g].length;
    if (!groupFor(cards, mission.reqs[g])) return 'bad_group';
  }
  return null;
}

export function setError(s: RmState, i: number, ids: unknown): string | null {
  if (s.step !== 'play') return 'draw_first';
  const p = s.players[i];
  if (!p.laid) return 'lay_mission_first';
  const cards = cardsFromIds(p, ids);
  if (typeof cards === 'string') return cards;
  return canSet(cards) ? null : 'bad_set';
}

export function addError(s: RmState, i: number, a: { card?: unknown; meld?: unknown; end?: unknown }): string | null {
  if (s.step !== 'play') return 'draw_first';
  const p = s.players[i];
  if (!p.laid) return 'lay_mission_first';
  if (typeof a.card !== 'string' || typeof a.meld !== 'string') return 'malformed';
  // null counts as "not given", as JSON clients may send it.
  if (a.end != null && a.end !== 'low' && a.end !== 'high') return 'malformed';
  const card = p.hand.find((c) => c.id === a.card);
  if (!card) return 'not_in_hand';
  const meld = s.melds.find((m) => m.id === a.meld);
  if (!meld) return 'no_meld';
  const ends = addEnds(meld, card);
  if (ends.length === 0) return 'cannot_add';
  // A set has no ends: `end` is ignored there.
  if (meld.kind === 'run' && a.end != null && !ends.includes(a.end)) return 'bad_end';
  return null;
}

export function discardError(s: RmState, i: number, card: unknown): string | null {
  if (s.step !== 'play') return 'draw_first';
  if (typeof card !== 'string') return 'malformed';
  return s.players[i].hand.some((c) => c.id === card) ? null : 'not_in_hand';
}
