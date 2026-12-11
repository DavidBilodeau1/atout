import type { Card, SeatId } from '@atout/engine';

export const GAME_ID = 'grande-route';

/**
 * "La Grande Route": a road-trip race on its own illustrated cards (a royalty-free
 * take on the classic French racing card game). Every card is a `bonus` card whose
 * `bonus` is one of the keys below.
 */

export type DistanceKey = 'd25' | 'd50' | 'd75' | 'd100' | 'd200';
/** Accident, out of fuel, flat tyre, speed limit, red light. */
export type HazardKey = 'accident' | 'empty' | 'flat' | 'limit' | 'stop';
/** Repairs, fuel, spare wheel, end of limit, green light. */
export type RemedyKey = 'repair' | 'fuel' | 'spare' | 'unlimited' | 'go';
/** Expert driver, tanker truck, puncture-proof tyres, emergency vehicle. */
export type SafetyKey = 'ace' | 'tanker' | 'proof' | 'priority';
export type RouteKey = DistanceKey | HazardKey | RemedyKey | SafetyKey;
export type CardType = 'distance' | 'hazard' | 'remedy' | 'safety';

export const DISTANCES: readonly DistanceKey[] = ['d25', 'd50', 'd75', 'd100', 'd200'];
export const HAZARDS: readonly HazardKey[] = ['accident', 'empty', 'flat', 'limit', 'stop'];
export const REMEDIES: readonly RemedyKey[] = ['repair', 'fuel', 'spare', 'unlimited', 'go'];
export const SAFETIES: readonly SafetyKey[] = ['ace', 'tanker', 'proof', 'priority'];

/** 106 cards, the classic make-up (the full deck; some tables play with fewer hazards, see tableRules). */
export const DECK_COUNTS: Record<RouteKey, number> = {
  d25: 10,
  d50: 10,
  d75: 10,
  d100: 12,
  d200: 4,
  accident: 3,
  empty: 3,
  flat: 3,
  limit: 4,
  stop: 5,
  repair: 6,
  fuel: 6,
  spare: 6,
  unlimited: 6,
  go: 14,
  ace: 1,
  tanker: 1,
  proof: 1,
  priority: 1,
};
/** Size of the classic deck. A table's own deck may be smaller (see tableRules). */
export const DECK_SIZE = 106;

export const KM: Record<DistanceKey, number> = { d25: 25, d50: 50, d75: 75, d100: 100, d200: 200 };
/** The remedy that clears each hazard (a green light clears a red light). */
export const REMEDY_FOR: Record<HazardKey, RemedyKey> = { accident: 'repair', empty: 'fuel', flat: 'spare', limit: 'unlimited', stop: 'go' };
/** The safety that protects from each hazard for the rest of the hand. */
export const SAFETY_FOR: Record<HazardKey, SafetyKey> = { accident: 'ace', empty: 'tanker', flat: 'proof', limit: 'priority', stop: 'priority' };

export const HAND_SIZE = 6;
/**
 * The longest trip. A hand's trip is exactly its distance (a distance card that
 * would go past it can't be played): 1000 km, or shorter on some tables (see
 * tableRules), where an "allonge" may stretch it back to this.
 */
export const FULL_TRIP_KM = 1000;
/** Under a speed limit, only distance cards up to this many km. */
export const LIMIT_KM = 50;
/** 200 km cards a team may play in one hand. */
export const MAX_200 = 2;

/** After every attack, the attacked side has this long to answer with a "coup fourré". */
export const COUNTER_MS = 4000;
/** A side that reaches a short trip has this long to call an allonge (else it stops there). */
export const EXTENSION_MS = 8000;
export const HAND_SUMMARY_MS = 25_000;

/** Points, scored at the end of each hand. */
export const SAFETY_POINTS = 100;
export const ALL_SAFETIES_POINTS = 300;
export const COUP_FOURRE_POINTS = 300;
export const TRIP_POINTS = 400;
/** Trip completed after the draw pile ran out. */
export const DELAYED_POINTS = 300;
/** Trip completed without any 200 km card. */
export const SAFE_TRIP_POINTS = 300;
/** Trip completed while every other side is still at 0 km. */
export const SHUTOUT_POINTS = 500;
/** Allonge: to the side that called it if it completes the full trip, else to every other side. */
export const EXTENSION_POINTS = 200;

/** Points to win; 0 = a single hand. */
export type TargetChoice = 0 | 2500 | 5000;
export const TARGET_OPTIONS = [0, 2500, 5000] as const satisfies readonly TargetChoice[];
export const DEFAULT_TARGET: TargetChoice = 5000;

/** Teams of two are possible with exactly these numbers of players. */
export const TEAM_SIZES = [4, 6] as const;

export interface GrConfig {
  target: TargetChoice;
  /** Play in pairs when the table has 4 or 6 players (ignored otherwise). */
  teams: boolean;
}

export interface Safety {
  card: Card;
  /** Played as a "coup fourré" (out of turn, in answer to its hazard): shown sideways, +300. */
  coup: boolean;
}

/** What one hand earned a side, line by line. */
export interface HandScore {
  km: number;
  safeties: number;
  allSafeties: number;
  coups: number;
  trip: number;
  delayed: number;
  safeTrip: number;
  shutout: number;
  /** Allonge bonus (see EXTENSION_POINTS). */
  extension: number;
  total: number;
}

/**
 * A side of the race: one player, or a team of two sharing one road. Teammates
 * sit across from each other (with 4: seats 0 & 2, 1 & 3; with 6: 0 & 3, 1 & 4, 2 & 5).
 */
export interface GrTeam {
  id: number;
  seats: SeatId[];
  /** Battle pile: green/red lights, hazards and their remedies. Top = last. */
  battle: Card[];
  /** Speed pile: speed limits and their ends. Top = last. */
  speed: Card[];
  /** Distance cards played this hand. */
  distance: Card[];
  safeties: Safety[];
  /** Game score, not counting the hand in progress. */
  total: number;
  /** What the last finished hand earned (null during a hand). */
  handScore: HandScore | null;
}

export interface GrPlayer {
  seat: SeatId;
  /** Secret: only its owner sees it. */
  hand: Card[];
  /** Index into `teams`. */
  team: number;
}

/** A side reached a short trip: the player who got it there decides whether to call an allonge. */
export interface Decision {
  team: number;
  /** Index (into `players`) of the player deciding. */
  player: number;
}

/** The short pause after an attack, during which the attacked side may answer with its safety. */
export interface Counter {
  /** Attacked side. */
  team: number;
  hazard: Card;
  /** Index (into `players`) of the attacker. */
  by: number;
  /** Seats of the attacked side who let it pass. */
  passed: SeatId[];
}

export interface GrState {
  config: GrConfig;
  /** Points to win (0 = one hand). */
  target: number;
  /** This table's deck make-up (see tableRules). */
  counts: Record<RouteKey, number>;
  /** This table's trip, km: each hand starts with it as its goal. */
  baseTrip: number;
  /** The goal of the hand being played, km: `baseTrip`, or FULL_TRIP_KM after an allonge. */
  trip: number;
  /** Side that called an allonge this hand, or null. */
  extension: number | null;
  /** The pending allonge decision (phase 'extension'). */
  decision: Decision | null;
  teams: GrTeam[];
  players: GrPlayer[];
  /** Secret. Top of the draw pile = last. */
  deck: Card[];
  /** Face up. Top = last. */
  discard: Card[];
  /** Number of the hand being played (1, 2…). */
  handNo: number;
  dealer: number;
  /** Index of the player who must play or discard (they already drew). */
  turn: number | null;
  counter: Counter | null;
  /** The draw pile ran out during this hand. */
  deckOut: boolean;
  /** Side that completed the trip this hand. */
  finished: number | null;
  phase: 'play' | 'counter' | 'extension' | 'handEnd' | 'gameEnd';
  ready: SeatId[];
  winners: SeatId[];
}

export type GrAction =
  /** Play a card on your own road, or a hazard on side `target`. */
  | { type: 'play'; card: string; target?: number }
  | { type: 'discard'; card: string }
  /** During the pause after an attack on your side: play the matching safety as a coup fourré. */
  | { type: 'coup' }
  /** During that pause: let it pass (what a timer does). */
  | { type: 'pass' }
  /** Your side just reached a short trip: stretch it to FULL_TRIP_KM (an allonge)… */
  | { type: 'extend' }
  /** …or stop there and complete the trip (what a timer does). */
  | { type: 'stop' }
  /** Ready for the next hand. */
  | { type: 'next' };

export type DrawSource = 'deal' | 'turn' | 'coup';

export type GrEvent =
  | { type: 'handStart'; hand: number; dealer: SeatId }
  /** One card into a hand. `card` is null for everyone but its owner (see redactEvent). */
  | { type: 'draw'; seat: SeatId; card: Card | null; source: DrawSource }
  /**
   * A card onto the player's own road (distance, remedy, light, end of limit, safety).
   * A safety played while its hazard is on the road sends that hazard to the discard
   * pile: `cleared` (the emergency vehicle may clear a red light and a speed limit at once).
   */
  | { type: 'play'; seat: SeatId; card: Card; team: number; cleared?: Card[] }
  /** A hazard onto side `team`. The pause for a coup fourré follows. */
  | { type: 'attack'; seat: SeatId; card: Card; team: number }
  /**
   * Coup fourré! `seat` plays `card` (the safety) out of turn; `hazard` goes to the
   * discard pile (with an emergency vehicle, a speed limit already there goes too: `cleared`).
   * `seat` then draws a card to replace it, and it becomes their turn.
   */
  | { type: 'coup'; seat: SeatId; card: Card; hazard: Card; team: number; cleared?: Card[] }
  /** Nobody answered the attack: the hazard stays. */
  | { type: 'noCoup'; team: number }
  | { type: 'discard'; seat: SeatId; card: Card }
  /** A safety gives its player another turn. */
  | { type: 'again'; seat: SeatId }
  /** Nothing left in hand (after the draw pile ran out): turn over. */
  | { type: 'pass'; seat: SeatId }
  | { type: 'deckOut' }
  /** `seat` called an allonge for side `team`: the goal is now FULL_TRIP_KM for every side. */
  | { type: 'extend'; seat: SeatId; team: number }
  /** Side `team` completed the trip: the hand is over. */
  | { type: 'trip'; team: number }
  /** No side can add distance any more with the cards left: the hand is over (cards in hand count nothing). */
  | { type: 'stalled' }
  | { type: 'handEnd'; scores: { team: number; score: HandScore; total: number }[] }
  | { type: 'gameEnd'; winners: SeatId[] }
  | { type: 'ready'; seat: SeatId };

export interface GrTeamView {
  id: number;
  seats: SeatId[];
  /** Top of the battle pile. */
  battle: Card | null;
  /** Top of the speed pile. */
  speed: Card | null;
  /** Every distance card played, oldest first. */
  distance: Card[];
  km: number;
  /** 200 km cards played this hand. */
  twoHundreds: number;
  safeties: Safety[];
  /** Distance cards can be played now (green light, or emergency vehicle and no hazard). */
  rolling: boolean;
  /** Under a speed limit (and no emergency vehicle). */
  limited: boolean;
  total: number;
  handScore: HandScore | null;
}

export interface GrPlayerView {
  seat: SeatId;
  team: number;
  cards: number;
}

/** A card of yours that can be played now; hazards list the sides they can hit. */
export interface Playable {
  card: string;
  targets: number[] | null;
}

export interface Blocked {
  card: string;
  reason: string;
}

export interface GrView {
  config: GrConfig;
  target: number;
  /** Goal of the hand being played, km (the table's trip, or FULL_TRIP_KM after an allonge). */
  trip: number;
  /** The table's trip, km. */
  baseTrip: number;
  /** Cards in this table's deck. */
  deckSize: number;
  /** Side that called an allonge this hand, or null. */
  extension: number | null;
  /**
   * A side reached a short trip and `seat` decides on an allonge. `canExtend` is
   * true only for that viewer.
   */
  decision: { team: number; seat: SeatId; canExtend: boolean } | null;
  /** Teams are in play (4 or 6 players with the option on). */
  teams: boolean;
  sides: GrTeamView[];
  players: GrPlayerView[];
  /** The viewer's cards (empty for a spectator), sorted by type. */
  hand: Card[];
  /** Side of the viewer, or null. */
  mySide: number | null;
  /** What the viewer may play now (empty unless it is their turn). Discarding is always allowed on your turn. */
  playable: Playable[];
  /**
   * Why each other card of the viewer's hand can't be played now, whoever's
   * turn it is (a rule code: 'not_rolling', 'too_far', 'no_target'…). Any card
   * can still be discarded.
   */
  blocked: Blocked[];
  deckCount: number;
  discardTop: Card | null;
  discardCount: number;
  /** Number of the hand being played (1, 2…). */
  handNo: number;
  dealer: SeatId;
  turn: SeatId | null;
  /**
   * The pause after an attack, for everyone. `canCoup` is true only for a viewer
   * of the attacked side who holds the matching safety.
   */
  counter: { team: number; hazard: Card; canCoup: boolean } | null;
  deckOut: boolean;
  /** Side that completed the trip this hand. */
  finished: number | null;
  phase: GrState['phase'];
  ready: SeatId[];
  winners: SeatId[];
}
