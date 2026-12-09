import type { Card, SeatId } from '@atout/engine';

export const GAME_ID = 'quitte-ou-double';

/** Flip this many different values to end the round with a bonus. */
export const SEVEN = 7;
export const SEVEN_BONUS = 15;
export const TARGET_OPTIONS = [100, 150, 200, 250, 300] as const;
export const DEFAULT_TARGET = 200;
export const FLIP_THREE_COUNT = 3;

/**
 * The deck, as in the classic push-your-luck game: one Ace, two 2s, three 3s…
 * ten 10s (55 numbers, so big values come out more often and bust more), three
 * of each action card and two jokers. 66 cards, from three classic decks.
 */
export const DECK_COUNTS = { A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 3, Q: 3, K: 3 } as const;
export const JOKERS = 2;
export const DECK_SIZE = Object.values(DECK_COUNTS).reduce((a, b) => a + b, 0) + JOKERS;
export const ROUND_SUMMARY_MS = 20_000;

/** J = Flip Three, Q = Freeze, K = Second Chance. */
export type ActionKind = 'flip3' | 'freeze' | 'second';

export type CardRole = { type: 'number'; value: number } | { type: 'action'; action: ActionKind } | { type: 'multiplier'; factor: number };

export type PlayerStatus = 'active' | 'stayed' | 'frozen' | 'busted' | 'seven';

export interface QodPlayer {
  seat: SeatId;
  /** Game score, not counting the round in progress. */
  total: number;
  status: PlayerStatus;
  /** A–10 in front of the player, all different values. */
  numbers: Card[];
  /** Jokers (×2 each). */
  jokers: Card[];
  /** Second Chance kept in reserve (at most one). */
  second: Card | null;
  /** Action cards this player drew and must still play on someone. */
  held: Card[];
  /** Freeze / Flip Three cards played on this player (shown in front of them). */
  hit: Card[];
  /** Duplicate that busted the player, or that a Second Chance is about to cancel. */
  duplicate: Card | null;
  /** Points scored in the last finished round (null during a round). */
  roundScore: number | null;
}

export type Job =
  | { kind: 'deal'; order: number[] }
  | { kind: 'flip3'; player: number; left: number; deferred: Card[] }
  | { kind: 'resolve'; action: ActionKind; card: Card; from: number }
  | { kind: 'turns' };

export interface QodConfig {
  target: number;
}

export interface Choice {
  from: SeatId;
  action: ActionKind;
  card: Card;
  options: SeatId[];
}

export interface QodState {
  config: QodConfig;
  players: QodPlayer[];
  /** Secret. The top of the deck is the last element. */
  deck: Card[];
  discard: Card[];
  round: number;
  dealer: number;
  /** Player who must hit or stay now. */
  turn: number | null;
  /** Where to look for the next turn. */
  next: number;
  /** Work still to do this round, last item first. */
  jobs: Job[];
  choice: Choice | null;
  stop: 'seven' | 'empty' | null;
  phase: 'play' | 'roundEnd' | 'gameEnd';
  /** Players who are ready for the next round. */
  ready: SeatId[];
  winners: SeatId[];
}

export type QodAction = { type: 'hit' } | { type: 'stay' } | { type: 'target'; target: SeatId } | { type: 'next' };

export type QodEvent =
  | { type: 'roundStart'; round: number; dealer: SeatId }
  | { type: 'draw'; seat: SeatId; card: Card; source: 'deal' | 'hit' | 'flip3' }
  | { type: 'bust'; seat: SeatId; card: Card }
  | { type: 'saved'; seat: SeatId; card: Card; second: Card }
  | { type: 'seven'; seat: SeatId }
  | { type: 'stay'; seat: SeatId }
  | { type: 'freeze'; from: SeatId; target: SeatId; card: Card }
  | { type: 'flip3'; from: SeatId; target: SeatId; card: Card }
  | { type: 'giveSecond'; from: SeatId; target: SeatId; card: Card }
  | { type: 'discard'; seat: SeatId; card: Card }
  | { type: 'reshuffle'; count: number }
  | { type: 'roundEnd'; scores: { seat: SeatId; score: number; total: number }[] }
  | { type: 'gameEnd'; winners: SeatId[] }
  | { type: 'ready'; seat: SeatId };

/** Counts of the cards still in the deck, by face ("A"…"10", "J", "Q", "K", "JK"). Public: everything else is face up. */
export type DeckCounts = Record<string, number>;

export interface QodView {
  config: QodConfig;
  players: QodPlayer[];
  deckCount: number;
  remaining: DeckCounts;
  discardCount: number;
  discardTop: Card | null;
  round: number;
  dealer: SeatId;
  turn: SeatId | null;
  choice: Choice | null;
  /** A Flip Three in progress: who flips, and how many cards are left. */
  flip3: { seat: SeatId; left: number } | null;
  phase: QodState['phase'];
  ready: SeatId[];
  winners: SeatId[];
}
