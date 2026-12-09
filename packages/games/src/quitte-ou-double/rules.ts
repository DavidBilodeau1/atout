import type { Card, GameContext, Random, SeatId } from '@atout/engine';
import { buildDeck, randomInt, shuffle } from '@atout/engine';
import type { ActionKind, CardRole, DeckCounts, Job, QodConfig, QodEvent, QodPlayer, QodState } from './types';
import { DECK_COUNTS, FLIP_THREE_COUNT, JOKERS, SEVEN, SEVEN_BONUS } from './types';

type Ctx = GameContext<QodEvent>;

/** A–10 are values (as many copies as their value), J/Q/K are actions, jokers double the score. */
export function newDeck(): Card[] {
  return buildDeck({ counts: DECK_COUNTS, jokers: JOKERS });
}

export function cardRole(card: Card): CardRole {
  if (card.kind === 'joker') return { type: 'multiplier', factor: 2 };
  if (card.kind === 'standard') {
    switch (card.rank) {
      case 'J':
        return { type: 'action', action: 'flip3' };
      case 'Q':
        return { type: 'action', action: 'freeze' };
      case 'K':
        return { type: 'action', action: 'second' };
      case 'A':
        return { type: 'number', value: 1 };
      default:
        return { type: 'number', value: Number(card.rank) };
    }
  }
  throw new Error(`Unexpected card ${card.id}`);
}

export function numberValue(card: Card): number | null {
  const role = cardRole(card);
  return role.type === 'number' ? role.value : null;
}

/** "A"…"10", "J", "Q", "K" or "JK": what matters for counting, regardless of suit. */
export function cardFace(card: Card): string {
  return card.kind === 'standard' ? card.rank : 'JK';
}

/** Score of the cards in front of a player, if the round ended now and they had not busted. */
export function handScore(p: Pick<QodPlayer, 'numbers' | 'jokers' | 'status'>): number {
  const sum = p.numbers.reduce((acc, c) => acc + (numberValue(c) ?? 0), 0);
  return sum * 2 ** p.jokers.length + (p.status === 'seven' ? SEVEN_BONUS : 0);
}

export function deckCounts(cards: Card[]): DeckCounts {
  const counts: DeckCounts = {};
  for (const c of cards) counts[cardFace(c)] = (counts[cardFace(c)] ?? 0) + 1;
  return counts;
}

export function newPlayer(seat: SeatId): QodPlayer {
  return {
    seat,
    total: 0,
    status: 'active',
    numbers: [],
    jokers: [],
    second: null,
    held: [],
    hit: [],
    duplicate: null,
    roundScore: null,
  };
}

export function createState(seats: SeatId[], config: QodConfig, random: Random): QodState {
  return {
    config,
    players: seats.map(newPlayer),
    deck: shuffle(newDeck(), random),
    discard: [],
    round: 0,
    dealer: randomInt(random, seats.length),
    turn: null,
    next: 0,
    jobs: [],
    choice: null,
    stop: null,
    phase: 'play',
    ready: [],
    winners: [],
  };
}

const seatOf = (s: QodState, i: number) => s.players[i].seat;
export const indexOf = (s: QodState, seat: SeatId) => s.players.findIndex((p) => p.seat === seat);

/** Clears the table into the discard pile, moves the dealer and queues the deal. */
export function startRound(s: QodState, ctx: Ctx) {
  for (const p of s.players) {
    s.discard.push(...p.numbers, ...p.jokers, ...p.held, ...p.hit);
    if (p.second) s.discard.push(p.second);
    if (p.duplicate) s.discard.push(p.duplicate);
    Object.assign(p, { status: 'active', numbers: [], jokers: [], second: null, held: [], hit: [], duplicate: null, roundScore: null });
  }
  const n = s.players.length;
  if (s.round > 0) s.dealer = (s.dealer + 1) % n;
  s.round++;
  s.phase = 'play';
  s.ready = [];
  s.turn = null;
  s.choice = null;
  s.stop = null;
  s.next = (s.dealer + 1) % n;
  const order = Array.from({ length: n }, (_, k) => (s.dealer + 1 + k) % n);
  s.jobs = [{ kind: 'turns' }, { kind: 'deal', order }];
  ctx.emit({ type: 'roundStart', round: s.round, dealer: seatOf(s, s.dealer) });
}

function draw(s: QodState, ctx: Ctx): Card | null {
  if (s.deck.length === 0) {
    if (s.discard.length === 0) return null;
    s.deck = shuffle(s.discard, ctx.random);
    s.discard = [];
    ctx.emit({ type: 'reshuffle', count: s.deck.length });
  }
  return s.deck.pop() ?? null;
}

function topFlip3For(s: QodState, i: number) {
  const top = s.jobs[s.jobs.length - 1];
  return top?.kind === 'flip3' && top.player === i ? top : null;
}

/** Gives the next card of the deck to player `i` and applies its effect. */
function drawTo(s: QodState, i: number, ctx: Ctx, source: 'deal' | 'hit' | 'flip3') {
  const card = draw(s, ctx);
  if (!card) {
    s.stop = 'empty';
    return;
  }
  const p = s.players[i];
  const role = cardRole(card);
  switch (role.type) {
    case 'number': {
      const isDuplicate = p.numbers.some((c) => numberValue(c) === role.value);
      if (!isDuplicate) {
        p.numbers.push(card);
        ctx.emit({ type: 'draw', seat: p.seat, card, source });
        if (p.numbers.length >= SEVEN) {
          p.status = 'seven';
          s.stop = 'seven';
          ctx.emit({ type: 'seven', seat: p.seat });
        }
        return;
      }
      p.duplicate = card;
      ctx.emit({ type: 'draw', seat: p.seat, card, source });
      if (p.second) {
        const second = p.second;
        p.second = null;
        p.duplicate = null;
        s.discard.push(card, second);
        ctx.emit({ type: 'saved', seat: p.seat, card, second });
      } else {
        p.status = 'busted';
        ctx.emit({ type: 'bust', seat: p.seat, card });
      }
      return;
    }
    case 'multiplier':
      p.jokers.push(card);
      ctx.emit({ type: 'draw', seat: p.seat, card, source });
      return;
    case 'action': {
      if (role.action === 'second' && !p.second) {
        p.second = card;
        ctx.emit({ type: 'draw', seat: p.seat, card, source });
        return;
      }
      p.held.push(card);
      ctx.emit({ type: 'draw', seat: p.seat, card, source });
      const flip3 = topFlip3For(s, i);
      if (flip3 && role.action !== 'second') {
        // Freeze / Flip Three revealed during a Flip Three wait until the three cards are out.
        flip3.deferred.push(card);
      } else {
        s.jobs.push({ kind: 'resolve', action: role.action, card, from: i });
      }
    }
  }
}

/** Players who may receive an action card played by `from`. */
export function targetsFor(s: QodState, action: ActionKind, from: number): number[] {
  const out: number[] = [];
  s.players.forEach((p, k) => {
    if (p.status !== 'active') return;
    if (action === 'second' && (k === from || p.second)) return;
    out.push(k);
  });
  return out;
}

function removeHeld(p: QodPlayer, card: Card) {
  p.held = p.held.filter((c) => c.id !== card.id);
}

/** Plays a held action card on player `target`. */
export function resolveTarget(s: QodState, job: Extract<Job, { kind: 'resolve' }>, target: number, ctx: Ctx) {
  const from = s.players[job.from];
  const to = s.players[target];
  removeHeld(from, job.card);
  switch (job.action) {
    case 'freeze':
      to.hit.push(job.card);
      to.status = 'frozen';
      ctx.emit({ type: 'freeze', from: from.seat, target: to.seat, card: job.card });
      return;
    case 'flip3':
      to.hit.push(job.card);
      ctx.emit({ type: 'flip3', from: from.seat, target: to.seat, card: job.card });
      s.jobs.push({ kind: 'flip3', player: target, left: FLIP_THREE_COUNT, deferred: [] });
      return;
    case 'second':
      to.second = job.card;
      ctx.emit({ type: 'giveSecond', from: from.seat, target: to.seat, card: job.card });
  }
}

function nextActive(s: QodState, start: number): number | null {
  const n = s.players.length;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (s.players[i].status === 'active') return i;
  }
  return null;
}

/** Runs everything that needs no decision, until a player must act or the round ends. */
export function advance(s: QodState, ctx: Ctx) {
  for (let guard = 0; guard < 10_000; guard++) {
    if (s.phase !== 'play' || s.choice || s.turn !== null) return;
    if (s.stop) return endRound(s, ctx);
    const job = s.jobs[s.jobs.length - 1];
    if (!job) return endRound(s, ctx);
    switch (job.kind) {
      case 'deal': {
        const i = job.order.shift();
        if (i === undefined) s.jobs.pop();
        else if (s.players[i].status === 'active') drawTo(s, i, ctx, 'deal');
        break;
      }
      case 'flip3': {
        const p = s.players[job.player];
        if (p.status !== 'active' || job.left === 0) {
          s.jobs.pop();
          if (p.status === 'active') {
            for (const card of [...job.deferred].reverse()) {
              s.jobs.push({ kind: 'resolve', action: (cardRole(card) as { action: ActionKind }).action, card, from: job.player });
            }
          } else {
            for (const card of job.deferred) {
              removeHeld(p, card);
              s.discard.push(card);
              ctx.emit({ type: 'discard', seat: p.seat, card });
            }
          }
          break;
        }
        job.left--;
        drawTo(s, job.player, ctx, 'flip3');
        break;
      }
      case 'resolve': {
        const from = s.players[job.from];
        const options = from.status === 'active' || job.action === 'second' ? targetsFor(s, job.action, job.from) : [];
        if (options.length === 0) {
          s.jobs.pop();
          removeHeld(from, job.card);
          s.discard.push(job.card);
          ctx.emit({ type: 'discard', seat: from.seat, card: job.card });
        } else if (options.length === 1) {
          s.jobs.pop();
          resolveTarget(s, job, options[0], ctx);
        } else {
          s.choice = { from: from.seat, action: job.action, card: job.card, options: options.map((k) => seatOf(s, k)) };
          return;
        }
        break;
      }
      case 'turns': {
        const i = nextActive(s, s.next);
        if (i === null) return endRound(s, ctx);
        s.turn = i;
        return;
      }
    }
  }
  throw new Error('advance() did not settle');
}

function endRound(s: QodState, ctx: Ctx) {
  for (const p of s.players) {
    p.roundScore = p.status === 'busted' ? 0 : handScore(p);
    p.total += p.roundScore;
  }
  s.turn = null;
  s.choice = null;
  s.jobs = [];
  s.stop = null;
  ctx.emit({
    type: 'roundEnd',
    scores: s.players.map((p) => ({ seat: p.seat, score: p.roundScore ?? 0, total: p.total })),
  });
  const best = Math.max(...s.players.map((p) => p.total));
  const leaders = s.players.filter((p) => p.total === best);
  if (best >= s.config.target && leaders.length === 1) {
    s.phase = 'gameEnd';
    s.winners = [leaders[0].seat];
    ctx.emit({ type: 'gameEnd', winners: s.winners });
  } else {
    // Below the target, or tied at the top: play another round.
    s.phase = 'roundEnd';
    s.ready = [];
  }
}

export function hit(s: QodState, i: number, ctx: Ctx) {
  s.turn = null;
  s.next = (i + 1) % s.players.length;
  drawTo(s, i, ctx, 'hit');
  advance(s, ctx);
}

export function stay(s: QodState, i: number, ctx: Ctx) {
  const p = s.players[i];
  p.status = 'stayed';
  s.turn = null;
  s.next = (i + 1) % s.players.length;
  ctx.emit({ type: 'stay', seat: p.seat });
  advance(s, ctx);
}

export function chooseTarget(s: QodState, target: SeatId, ctx: Ctx) {
  const job = s.jobs.pop();
  if (job?.kind !== 'resolve') throw new Error('No action card to resolve');
  s.choice = null;
  resolveTarget(s, job, indexOf(s, target), ctx);
  advance(s, ctx);
}

export function markReady(s: QodState, seat: SeatId, ctx: Ctx) {
  s.ready.push(seat);
  ctx.emit({ type: 'ready', seat });
  if (s.ready.length >= s.players.length) {
    startRound(s, ctx);
    advance(s, ctx);
  }
}
