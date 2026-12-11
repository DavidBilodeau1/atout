import type { BonusCard, Card, GameContext, Random, SeatId } from '@atout/engine';
import { buildDeck, randomInt, shuffle } from '@atout/engine';
import type {
  Blocked,
  CardType,
  DistanceKey,
  DrawSource,
  GrConfig,
  GrEvent,
  GrState,
  GrTeam,
  HandScore,
  HazardKey,
  Playable,
  RemedyKey,
  RouteKey,
  SafetyKey,
} from './types';
import {
  ALL_SAFETIES_POINTS,
  COUP_FOURRE_POINTS,
  DECK_COUNTS,
  DELAYED_POINTS,
  DISTANCES,
  EXTENSION_POINTS,
  FULL_TRIP_KM,
  HAND_SIZE,
  HAZARDS,
  KM,
  LIMIT_KM,
  MAX_200,
  REMEDIES,
  REMEDY_FOR,
  SAFE_TRIP_POINTS,
  SAFETIES,
  SAFETY_FOR,
  SAFETY_POINTS,
  SHUTOUT_POINTS,
  TEAM_SIZES,
  TRIP_POINTS,
} from './types';

type Ctx = GameContext<GrEvent>;

/**
 * The cards of a table's deck (the classic 106 by default), unshuffled. Ids look
 * like "B:d25.0"; each card's `bonus` is its RouteKey. A smaller make-up just has
 * fewer copies: "B:accident.0" is the same card in every deck.
 */
export function newDeck(counts: Record<RouteKey, number> = DECK_COUNTS): Card[] {
  return buildDeck({ ranks: [], bonus: (Object.keys(counts) as RouteKey[]).map((bonus) => ({ bonus, count: counts[bonus] })) });
}

export function deckSize(counts: Record<RouteKey, number>): number {
  return Object.values(counts).reduce((a, b) => a + b, 0);
}

export interface TableRules {
  /** Each hand's trip, km. */
  trip: number;
  counts: Record<RouteKey, number>;
}

/** The classic make-up with `fewer` copies of each hazard taken out (at least one of each left). */
function fewerHazards(fewer: number): Record<RouteKey, number> {
  const counts = { ...DECK_COUNTS };
  for (const h of HAZARDS) counts[h] = Math.max(1, counts[h] - fewer);
  return counts;
}

/**
 * Trip and deck for a table: the official rules where they say something, our
 * own adjustment where they don't.
 * - Official: teams at 4 play 1000 km with the full deck; teams at 6 play 700 km
 *   with the full deck; 2 or 3 players play 700 km with one fewer of each hazard
 *   (13 hazards). On a 700 km trip, the side that gets there may call an allonge.
 * - Ours (the rules have no "everyone for themselves" with 4 to 6, and with that
 *   many rivals the hazards rarely let a trip end): 4 players play 700 km, 5 and
 *   6 players 600 km, all with two fewer of each hazard, one at least (8 hazards).
 */
export function tableRules(players: number, teams: boolean): TableRules {
  if (teams) return { trip: players === 4 ? FULL_TRIP_KM : 700, counts: { ...DECK_COUNTS } };
  if (players <= 3) return { trip: 700, counts: fewerHazards(1) };
  return { trip: players === 4 ? 700 : 600, counts: fewerHazards(2) };
}

export function routeKey(card: Card): RouteKey {
  return (card as BonusCard).bonus as RouteKey;
}

const TYPE_OF = Object.fromEntries([
  ...DISTANCES.map((k) => [k, 'distance']),
  ...HAZARDS.map((k) => [k, 'hazard']),
  ...REMEDIES.map((k) => [k, 'remedy']),
  ...SAFETIES.map((k) => [k, 'safety']),
]) as Record<RouteKey, CardType>;

export function cardType(key: RouteKey): CardType {
  return TYPE_OF[key];
}

/** The hazard each remedy clears (the inverse of REMEDY_FOR). */
export const HAZARD_FOR = Object.fromEntries(HAZARDS.map((h) => [REMEDY_FOR[h], h])) as Record<RemedyKey, HazardKey>;

/**
 * Display order of a hand: distances ascending, then remedies (green light first),
 * then hazards in the same order as their remedies, then safeties.
 */
export const HAND_ORDER: readonly RouteKey[] = [
  'd25',
  'd50',
  'd75',
  'd100',
  'd200',
  'go',
  'repair',
  'fuel',
  'spare',
  'unlimited',
  'stop',
  'accident',
  'empty',
  'flat',
  'limit',
  'ace',
  'tanker',
  'proof',
  'priority',
];

/** Sorted copy of `cards` in HAND_ORDER (ties by id). Ids are untouched. */
export function sortHand(cards: Card[]): Card[] {
  const order = (c: Card) => HAND_ORDER.indexOf(routeKey(c));
  return [...cards].sort((a, b) => order(a) - order(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const topOf = (pile: Card[]): Card | null => pile[pile.length - 1] ?? null;

/** Key of the top card of a pile, or null when it is empty. */
export function topKey(pile: Card[]): RouteKey | null {
  const top = topOf(pile);
  return top ? routeKey(top) : null;
}

const isHazardKey = (key: RouteKey | null): key is HazardKey => key !== null && cardType(key) === 'hazard';

export function hasSafety(team: GrTeam, key: SafetyKey): boolean {
  return team.safeties.some((x) => routeKey(x.card) === key);
}

/** Distance cards can be played: no hazard on the battle pile, and a green light (or the emergency vehicle). */
export function isRolling(team: GrTeam): boolean {
  const top = topKey(team.battle);
  if (isHazardKey(top)) return false;
  return top === 'go' || hasSafety(team, 'priority');
}

/** Under a speed limit (and no emergency vehicle): only distances up to LIMIT_KM. */
export function isLimited(team: GrTeam): boolean {
  return topKey(team.speed) === 'limit' && !hasSafety(team, 'priority');
}

export function kmOf(team: GrTeam): number {
  return team.distance.reduce((sum, c) => sum + KM[routeKey(c) as DistanceKey], 0);
}

/** 200 km cards the side played this hand. */
export function twoHundredsOf(team: GrTeam): number {
  return team.distance.filter((c) => routeKey(c) === 'd200').length;
}

/** Teams of two are in play: the option is on and the table has 4 or 6 players. */
export function teamsActive(config: GrConfig, players: number): boolean {
  return config.teams && (TEAM_SIZES as readonly number[]).includes(players);
}

export function createState(seats: SeatId[], config: GrConfig, random: Random): GrState {
  const n = seats.length;
  const teams = teamsActive(config, n);
  // With teams, partners sit across the table: seat k plays with seat k + n/2.
  const sides = teams ? n / 2 : n;
  const rules = tableRules(n, teams);
  return {
    config,
    target: config.target,
    counts: rules.counts,
    baseTrip: rules.trip,
    trip: rules.trip,
    extension: null,
    decision: null,
    teams: Array.from({ length: sides }, (_, id) => ({
      id,
      seats: seats.filter((_, k) => k % sides === id),
      battle: [],
      speed: [],
      distance: [],
      safeties: [],
      total: 0,
      handScore: null,
    })),
    players: seats.map((seat, k) => ({ seat, hand: [], team: k % sides })),
    deck: shuffle(newDeck(rules.counts), random),
    discard: [],
    handNo: 0,
    dealer: randomInt(random, n),
    turn: null,
    counter: null,
    deckOut: false,
    finished: null,
    phase: 'play',
    ready: [],
    winners: [],
  };
}

export const indexOf = (s: GrState, seat: SeatId) => s.players.findIndex((p) => p.seat === seat);

/** The player after `i` around the table. */
export const nextPlayer = (s: GrState, i: number) => (i + 1) % s.players.length;

/** Gives player `i` the top card of the draw pile, if any. The last card drawn runs the pile out. */
function drawCard(s: GrState, i: number, source: DrawSource, ctx: Ctx): Card | null {
  const card = s.deck.pop();
  if (!card) return null;
  const p = s.players[i];
  p.hand.push(card);
  ctx.emit({ type: 'draw', seat: p.seat, card, source });
  if (s.deck.length === 0 && !s.deckOut) {
    s.deckOut = true;
    ctx.emit({ type: 'deckOut' });
  }
  return card;
}

/**
 * Could side `t` ever add distance again, using only the cards it may still get:
 * its players' hands and the draw pile? It must get rolling (fix the hazard on
 * its battle pile with the remedy or the safety, then a green light unless it
 * has the emergency vehicle), then hold a distance card that fits. Hazards still
 * to come only make it harder, so a "no" is certain.
 */
export function canProgress(s: GrState, t: GrTeam): boolean {
  const avail = new Set<RouteKey>();
  for (const p of s.players) if (p.team === t.id) for (const c of p.hand) avail.add(routeKey(c));
  for (const c of s.deck) avail.add(routeKey(c));
  const has = (k: RouteKey) => avail.has(k);
  const priority = hasSafety(t, 'priority') || has('priority');
  const go = has('go') || priority;
  let canRoll = isRolling(t);
  if (!canRoll) {
    const top = topKey(t.battle);
    if (top === 'stop' || !isHazardKey(top)) canRoll = go;
    else {
      // The safety sends the hazard away, uncovering what was under it (a green light, usually).
      const under = t.battle.length > 1 ? routeKey(t.battle[t.battle.length - 2]) : null;
      canRoll = (has(SAFETY_FOR[top]) && (under === 'go' || go)) || (has(REMEDY_FOR[top]) && go);
    }
  }
  if (!canRoll) return false;
  const limited = topKey(t.speed) === 'limit' && !priority && !has('unlimited');
  const km = kmOf(t);
  return DISTANCES.some(
    (d) => has(d) && km + KM[d] <= s.trip && (d !== 'd200' || twoHundredsOf(t) < MAX_200) && (!limited || KM[d] <= LIMIT_KM),
  );
}

/**
 * Starts the turn of player `i`: they draw a card if any are left. Once the draw
 * pile is out, a player with an empty hand passes; when every hand is empty the
 * hand is over. If no side can ever add distance again, the hand is over at once.
 */
function beginTurn(s: GrState, i: number, ctx: Ctx) {
  const n = s.players.length;
  const cardsLeft = s.deck.length > 0 || s.players.some((p) => p.hand.length > 0);
  if (cardsLeft && !s.teams.some((t) => canProgress(s, t))) {
    s.turn = null;
    ctx.emit({ type: 'stalled' });
    return endHand(s, ctx);
  }
  for (let k = 0; k < n; k++) {
    const j = (i + k) % n;
    if (s.deck.length > 0) {
      s.turn = j;
      drawCard(s, j, 'turn', ctx);
      return;
    }
    if (s.players.every((p) => p.hand.length === 0)) return endHand(s, ctx);
    if (s.players[j].hand.length > 0) {
      s.turn = j;
      return;
    }
    ctx.emit({ type: 'pass', seat: s.players[j].seat });
  }
}

/** Gathers every card for a fresh shuffle (from hand 2), moves the dealer, clears the roads and deals. */
export function startHand(s: GrState, ctx: Ctx) {
  const n = s.players.length;
  if (s.handNo > 0) {
    for (const p of s.players) s.deck.push(...p.hand);
    for (const t of s.teams) s.deck.push(...t.battle, ...t.speed, ...t.distance, ...t.safeties.map((x) => x.card));
    s.deck.push(...s.discard);
    s.discard = [];
    shuffle(s.deck, ctx.random);
    s.dealer = (s.dealer + 1) % n;
  }
  for (const p of s.players) p.hand = [];
  for (const t of s.teams) Object.assign(t, { battle: [], speed: [], distance: [], safeties: [], handScore: null });
  s.handNo++;
  Object.assign(s, {
    phase: 'play',
    ready: [],
    turn: null,
    counter: null,
    deckOut: false,
    finished: null,
    winners: [],
    trip: s.baseTrip,
    extension: null,
    decision: null,
  });
  ctx.emit({ type: 'handStart', hand: s.handNo, dealer: s.players[s.dealer].seat });
  // One card at a time around the table, starting at the dealer's left, who then plays first.
  for (let k = 0; k < HAND_SIZE; k++) {
    for (let j = 1; j <= n; j++) drawCard(s, (s.dealer + j) % n, 'deal', ctx);
  }
  beginTurn(s, (s.dealer + 1) % n, ctx);
}

/** Why side `from` may not put hazard `h` on side `target`, or null. */
export function attackError(s: GrState, from: number, h: HazardKey, target: number): string | null {
  if (target === from) return 'own_side';
  const u = s.teams[target];
  if (hasSafety(u, SAFETY_FOR[h])) return 'protected';
  // A speed limit needs no rolling target, just no limit already there.
  if (h === 'limit') return topKey(u.speed) === 'limit' ? 'already_limited' : null;
  // A red light goes on a green light only.
  if (h === 'stop') return topKey(u.battle) === 'go' ? null : 'target_not_rolling';
  return isRolling(u) ? null : 'target_not_rolling';
}

/** Why side `t` may not play remedy `key` on its own road, or null. */
function remedyError(t: GrTeam, key: RemedyKey): string | null {
  if (key === 'unlimited') return topKey(t.speed) === 'limit' ? null : 'nothing_to_fix';
  const top = topKey(t.battle);
  if (key === 'go') {
    if (hasSafety(t, 'priority')) return 'no_need';
    // On an empty pile, a repair, fuel or spare wheel, or a red light: not on a hazard, nor on another green light.
    return top === null || top === 'stop' || top === 'repair' || top === 'fuel' || top === 'spare' ? null : 'cannot_go';
  }
  return isHazardKey(top) && REMEDY_FOR[top] === key ? null : 'nothing_to_fix';
}

/** Why side `t` may not play distance `key` on a trip of `trip` km, or null. */
function distanceError(t: GrTeam, key: DistanceKey, trip: number): string | null {
  if (!isRolling(t)) return 'not_rolling';
  if (kmOf(t) + KM[key] > trip) return 'too_far';
  if (key === 'd200' && twoHundredsOf(t) >= MAX_200) return 'max_200';
  if (isLimited(t) && KM[key] > LIMIT_KM) return 'speed_limit';
  return null;
}

/**
 * Why player `i` may not play `card` (on side `target` for a hazard), or null.
 * Does not check whose turn it is. Discarding is always allowed instead.
 */
export function playError(s: GrState, i: number, card: Card, target: number | null): string | null {
  const own = s.players[i].team;
  const key = routeKey(card);
  const type = cardType(key);
  if (type === 'hazard') return target === null ? 'choose_target' : attackError(s, own, key as HazardKey, target);
  if (target !== null) return 'no_target';
  const t = s.teams[own];
  switch (type) {
    case 'distance':
      return distanceError(t, key as DistanceKey, s.trip);
    case 'remedy':
      return remedyError(t, key as RemedyKey);
    default:
      // A safety can always be played.
      return null;
  }
}

/**
 * Cards of player `i` the rules allow now (whether or not it is their turn), in
 * hand order; hazards list the sides they can hit. Discarding is not listed: any card may be discarded.
 */
export function legalPlays(s: GrState, i: number): Playable[] {
  const own = s.players[i].team;
  const out: Playable[] = [];
  for (const card of sortHand(s.players[i].hand)) {
    const key = routeKey(card);
    if (cardType(key) === 'hazard') {
      const targets = s.teams.filter((u) => attackError(s, own, key as HazardKey, u.id) === null).map((u) => u.id);
      if (targets.length) out.push({ card: card.id, targets });
    } else if (playError(s, i, card, null) === null) {
      out.push({ card: card.id, targets: null });
    }
  }
  return out;
}

/** The cards of player `i` the rules don't allow now, each with why (whether or not it is their turn). */
export function blockedPlays(s: GrState, i: number): Blocked[] {
  const own = s.players[i].team;
  const out: Blocked[] = [];
  for (const card of s.players[i].hand) {
    const key = routeKey(card);
    if (cardType(key) === 'hazard') {
      if (!s.teams.some((u) => attackError(s, own, key as HazardKey, u.id) === null)) out.push({ card: card.id, reason: 'no_target' });
    } else {
      const reason = playError(s, i, card, null);
      if (reason) out.push({ card: card.id, reason });
    }
  }
  return out;
}

function takeFromHand(s: GrState, i: number, id: string): Card {
  const p = s.players[i];
  const card = p.hand.find((c) => c.id === id)!;
  p.hand = p.hand.filter((c) => c !== card);
  return card;
}

/** Sends to the discard pile the hazards on top of side `t`'s piles that `safety` protects from. */
function clearHazards(s: GrState, t: GrTeam, safety: SafetyKey): Card[] {
  const cleared: Card[] = [];
  for (const pile of [t.battle, t.speed]) {
    const top = topKey(pile);
    if (isHazardKey(top) && SAFETY_FOR[top] === safety) {
      const card = pile.pop()!;
      s.discard.push(card);
      cleared.push(card);
    }
  }
  return cleared;
}

/** Plays a validated card: onto the player's road, or a hazard onto side `target` (then the pause for a coup fourré). */
export function play(s: GrState, i: number, id: string, target: number | null, ctx: Ctx) {
  const p = s.players[i];
  const card = takeFromHand(s, i, id);
  const key = routeKey(card);
  const t = s.teams[p.team];
  s.turn = null;
  switch (cardType(key)) {
    case 'distance':
      t.distance.push(card);
      ctx.emit({ type: 'play', seat: p.seat, card, team: t.id });
      if (kmOf(t) === s.trip) {
        // A short trip (no allonge yet): the player decides whether to stretch it.
        if (s.trip < FULL_TRIP_KM) {
          s.phase = 'extension';
          s.decision = { team: t.id, player: i };
          return;
        }
        return completeTrip(s, t.id, ctx);
      }
      return beginTurn(s, nextPlayer(s, i), ctx);
    case 'remedy':
      (key === 'unlimited' ? t.speed : t.battle).push(card);
      ctx.emit({ type: 'play', seat: p.seat, card, team: t.id });
      return beginTurn(s, nextPlayer(s, i), ctx);
    case 'safety': {
      t.safeties.push({ card, coup: false });
      const cleared = clearHazards(s, t, key as SafetyKey);
      ctx.emit({ type: 'play', seat: p.seat, card, team: t.id, ...(cleared.length ? { cleared } : {}) });
      // A safety gives its player another turn.
      ctx.emit({ type: 'again', seat: p.seat });
      return beginTurn(s, i, ctx);
    }
    case 'hazard': {
      const u = s.teams[target!];
      (key === 'limit' ? u.speed : u.battle).push(card);
      ctx.emit({ type: 'attack', seat: p.seat, card, team: u.id });
      // Always a pause, whether or not anyone can answer, so it gives nothing away.
      s.phase = 'counter';
      s.counter = { team: u.id, hazard: card, by: i, passed: [] };
      return;
    }
  }
}

function completeTrip(s: GrState, team: number, ctx: Ctx) {
  s.finished = team;
  ctx.emit({ type: 'trip', team });
  endHand(s, ctx);
}

/** The deciding player calls an allonge: every side now drives to FULL_TRIP_KM, and play goes on. */
export function extend(s: GrState, ctx: Ctx) {
  const d = s.decision!;
  s.decision = null;
  s.phase = 'play';
  s.trip = FULL_TRIP_KM;
  s.extension = d.team;
  ctx.emit({ type: 'extend', seat: s.players[d.player].seat, team: d.team });
  beginTurn(s, nextPlayer(s, d.player), ctx);
}

/** The deciding player stops at the short trip: their side completes it. */
export function stop(s: GrState, ctx: Ctx) {
  const d = s.decision!;
  s.decision = null;
  s.phase = 'play';
  completeTrip(s, d.team, ctx);
}

export function discard(s: GrState, i: number, id: string, ctx: Ctx) {
  const card = takeFromHand(s, i, id);
  s.turn = null;
  s.discard.push(card);
  ctx.emit({ type: 'discard', seat: s.players[i].seat, card });
  beginTurn(s, nextPlayer(s, i), ctx);
}

/** The safety that answers the hazard of the current pause. */
export function counterSafety(s: GrState): SafetyKey | null {
  return s.counter ? SAFETY_FOR[routeKey(s.counter.hazard) as HazardKey] : null;
}

/** Seats of the attacked side who may still answer the current attack. */
export function counterSeats(s: GrState): SeatId[] {
  const c = s.counter;
  return c ? s.teams[c.team].seats.filter((x) => !c.passed.includes(x)) : [];
}

/** May player `i` answer the current attack with a coup fourré? */
export function canCoup(s: GrState, i: number): boolean {
  const safety = counterSafety(s);
  const p = s.players[i];
  return s.phase === 'counter' && safety !== null && counterSeats(s).includes(p.seat) && p.hand.some((c) => routeKey(c) === safety);
}

/**
 * Coup fourré: player `j` answers the attack with its safety. The hazard goes to
 * the discard pile (with the emergency vehicle, a red light or speed limit left on
 * the other pile goes too), `j` draws a replacement, then it is their turn.
 */
export function coup(s: GrState, j: number, ctx: Ctx) {
  const c = s.counter!;
  const safety = counterSafety(s)!;
  const p = s.players[j];
  const u = s.teams[c.team];
  const card = takeFromHand(s, j, p.hand.find((x) => routeKey(x) === safety)!.id);
  u.battle = u.battle.filter((x) => x.id !== c.hazard.id);
  u.speed = u.speed.filter((x) => x.id !== c.hazard.id);
  s.discard.push(c.hazard);
  u.safeties.push({ card, coup: true });
  const cleared = clearHazards(s, u, safety);
  s.phase = 'play';
  s.counter = null;
  ctx.emit({ type: 'coup', seat: p.seat, card, hazard: c.hazard, team: u.id, ...(cleared.length ? { cleared } : {}) });
  drawCard(s, j, 'coup', ctx);
  // Players between the attacker and `j` are skipped; the turn starts with its usual draw.
  beginTurn(s, j, ctx);
}

/** A seat of the attacked side lets the attack pass. Once all have, the hazard stays and play goes on after the attacker. */
export function counterPass(s: GrState, seat: SeatId, ctx: Ctx) {
  const c = s.counter!;
  c.passed.push(seat);
  if (counterSeats(s).length > 0) return;
  s.phase = 'play';
  s.counter = null;
  ctx.emit({ type: 'noCoup', team: c.team });
  beginTurn(s, nextPlayer(s, c.by), ctx);
}

/** What side `t` earned this hand. */
export function scoreSide(s: GrState, t: GrTeam): HandScore {
  const count = t.safeties.length;
  const won = s.finished === t.id;
  // An allonge pays its caller if they complete the full trip, else every other side.
  const extended = s.extension !== null && (s.extension === t.id ? s.finished === t.id : s.finished !== s.extension);
  const score: HandScore = {
    km: kmOf(t),
    safeties: count * SAFETY_POINTS,
    allSafeties: count === SAFETIES.length ? ALL_SAFETIES_POINTS : 0,
    coups: t.safeties.filter((x) => x.coup).length * COUP_FOURRE_POINTS,
    trip: won ? TRIP_POINTS : 0,
    delayed: won && s.deckOut ? DELAYED_POINTS : 0,
    safeTrip: won && twoHundredsOf(t) === 0 ? SAFE_TRIP_POINTS : 0,
    shutout: won && s.teams.every((o) => o === t || kmOf(o) === 0) ? SHUTOUT_POINTS : 0,
    extension: extended ? EXTENSION_POINTS : 0,
    total: 0,
  };
  score.total =
    score.km + score.safeties + score.allSafeties + score.coups + score.trip + score.delayed + score.safeTrip + score.shutout + score.extension;
  return score;
}

/**
 * Scores the hand. With a target of 0 the game ends now; otherwise it ends once
 * a single side leads with at least the target (a tie at the top plays another hand).
 */
function endHand(s: GrState, ctx: Ctx) {
  s.turn = null;
  s.counter = null;
  s.decision = null;
  for (const t of s.teams) {
    t.handScore = scoreSide(s, t);
    t.total += t.handScore.total;
  }
  const best = Math.max(...s.teams.map((t) => t.total));
  const leaders = s.teams.filter((t) => t.total === best);
  const over = s.target === 0 || (best >= s.target && leaders.length === 1);
  s.phase = over ? 'gameEnd' : 'handEnd';
  s.ready = [];
  s.winners = over ? leaders.flatMap((t) => t.seats) : [];
  ctx.emit({ type: 'handEnd', scores: s.teams.map((t) => ({ team: t.id, score: t.handScore!, total: t.total })) });
  if (over) ctx.emit({ type: 'gameEnd', winners: s.winners });
}

export function markReady(s: GrState, seat: SeatId, ctx: Ctx) {
  s.ready.push(seat);
  ctx.emit({ type: 'ready', seat });
  if (s.ready.length >= s.players.length) startHand(s, ctx);
}
