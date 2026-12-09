import type { BotLevel, Random, SeatId } from '@atout/engine';
import { pick } from '@atout/engine';
import { cardRole, handScore, indexOf, numberValue } from './rules';
import type { QodAction, QodPlayer, QodState } from './types';
import { FLIP_THREE_COUNT, SEVEN, SEVEN_BONUS } from './types';

/**
 * What a player can work out from the table: the deck holds every card that is
 * not face up, so its composition (not its order) is public knowledge.
 */
export function odds(s: QodState, p: QodPlayer) {
  const pool = s.deck.length ? s.deck : s.discard;
  const owned = new Set(p.numbers.map((c) => numberValue(c)));
  let dup = 0;
  let safeCount = 0;
  let safeSum = 0;
  for (const c of pool) {
    const v = numberValue(c);
    if (v === null) continue;
    if (owned.has(v)) dup++;
    else {
      safeCount++;
      safeSum += v;
    }
  }
  const n = Math.max(pool.length, 1);
  return {
    /** Chance that the next card busts this player (ignoring a Second Chance). */
    bust: dup / n,
    /** Average value gained when the next card is a new number. */
    gain: safeCount ? safeSum / safeCount : 0,
    safeShare: safeCount / n,
  };
}

/** Expected change of this player's round score if they take one more card. */
export function hitValue(s: QodState, p: QodPlayer): number {
  const hand = handScore(p);
  const { bust, gain, safeShare } = odds(s, p);
  const mult = 2 ** p.jokers.length;
  const sevenBonus = p.numbers.length === SEVEN - 1 ? SEVEN_BONUS : 0;
  const loss = p.second ? 0 : bust * hand;
  return safeShare * (gain * mult + sevenBonus) - loss;
}

function decideHit(s: QodState, me: QodPlayer, level: BotLevel, random: Random): boolean {
  const hand = handScore(me);
  if (me.numbers.length === 0) return true;
  const { bust } = odds(s, me);
  const target = s.config.target;
  const others = s.players.filter((p) => p !== me);
  const bestOther = Math.max(0, ...others.map((p) => p.total + (p.status === 'busted' ? 0 : handScore(p))));

  if (level === 'easy') {
    const comfort = 14 + random() * 18;
    return hand < comfort && bust < 0.45;
  }

  // Staying now wins the game outright: take it.
  if (me.total + hand >= target && me.total + hand > bestOther) return false;

  const margin = hitValue(s, me);
  if (level === 'hard') {
    // One-card expected value undervalues the cards after it: simulations show a
    // slightly bolder line (and chasing the Seven bonus) wins more often.
    return margin + (me.numbers.length >= SEVEN - 2 ? 3 : 0) > -3;
  }
  if (me.second) return margin > -2 || bust < 0.6;
  return margin + (random() - 0.5) * 4 > 0;
}

/** How much it hurts `p` to be stopped now (they lose the gains they would have made). */
function freezeValue(s: QodState, p: QodPlayer) {
  return Math.max(0, hitValue(s, p)) * 3;
}

/** Expected loss for `p` when forced to flip three cards. */
function flip3Value(s: QodState, p: QodPlayer) {
  const { bust, gain } = odds(s, p);
  const risk = p.second ? 0 : 1 - (1 - bust) ** FLIP_THREE_COUNT;
  return risk * handScore(p) - (1 - risk) * gain * FLIP_THREE_COUNT * 0.6;
}

function threat(s: QodState, p: QodPlayer) {
  return 1 + p.total / s.config.target;
}

function chooseTarget(s: QodState, me: QodPlayer, level: BotLevel, random: Random): SeatId {
  const choice = s.choice!;
  if (level === 'easy') return pick(choice.options, random);
  const players = choice.options.map((seat) => s.players[indexOf(s, seat)]);
  const others = players.filter((p) => p !== me);
  const best = (score: (p: QodPlayer) => number) => others.reduce((a, b) => (score(b) > score(a) ? b : a), others[0]).seat;

  switch (choice.action) {
    case 'second':
      // Help whoever is the least dangerous.
      return others.reduce((a, b) => (b.total < a.total ? b : a), others[0]).seat;
    case 'freeze': {
      const mine = handScore(me);
      const { bust } = odds(s, me);
      const stopMyself = players.includes(me) && (bust > 0.3 || mine >= 30) && mine >= 12;
      if (stopMyself || others.length === 0) return me.seat;
      return best((p) => freezeValue(s, p) * threat(s, p));
    }
    case 'flip3': {
      if (others.length === 0) return me.seat;
      const target = best((p) => flip3Value(s, p) * threat(s, p));
      const t = s.players[indexOf(s, target)];
      // Nobody has much to lose: take the cards myself if I'm still early in the round.
      if (players.includes(me) && flip3Value(s, t) <= 0 && me.numbers.length <= 2 && !me.second) return me.seat;
      return target;
    }
  }
}

export function botAction(s: QodState, seat: SeatId, level: BotLevel, random: Random): QodAction {
  if (s.phase === 'roundEnd') return { type: 'next' };
  const me = s.players[indexOf(s, seat)];
  if (s.choice && s.choice.from === seat) return { type: 'target', target: chooseTarget(s, me, level, random) };
  return decideHit(s, me, level, random) ? { type: 'hit' } : { type: 'stay' };
}

/** Exposed for the UI: chance (0–1) that the next card busts this player. */
export function bustChance(remaining: Record<string, number>, p: Pick<QodPlayer, 'numbers' | 'second'>): number {
  const total = Object.values(remaining).reduce((a, b) => a + b, 0);
  if (!total) return 0;
  let dup = 0;
  for (const c of p.numbers) {
    const role = cardRole(c);
    if (role.type === 'number') dup += remaining[role.value === 1 ? 'A' : String(role.value)] ?? 0;
  }
  return dup / total;
}
