import type { Card, SeatId } from '@atout/engine';

export const GAME_ID = 'escalier';

/** Three 54-card decks (jokers included) shuffled together. */
export const DECKS = 3;
export const JOKERS_PER_DECK = 2;
export const DECK_SIZE = DECKS * (52 + JOKERS_PER_DECK);

/** Stock pile size per player, chosen in the lobby. */
export const STOCK_OPTIONS = [10, 20, 30] as const;
export const DEFAULT_STOCK = 20;
/**
 * Big tables get smaller stocks so enough cards stay in play: with 4 to 6
 * players a stock holds at most 20 cards. (With 120 cards in the stocks and
 * only 42 left to circulate, bot games locked up in about 1 game out of 20.)
 */
export const BIG_TABLE = 4;
export const BIG_TABLE_MAX_STOCK = 20;

export const HAND_SIZE = 5;
export const DISCARD_PILES = 4;
export const BUILD_PILES = 4;
/** A building pile goes from 1 (Ace) to 12 (Queen), then it is complete and cleared. */
export const TOP_VALUE = 12;

/**
 * Safety rule so a game can never go on forever: when this many rounds in a
 * row go by without anybody playing a stock card, the game ends and the
 * player with the fewest stock cards left wins. (A full round in which no card
 * moves does not end the game: the discard piles go back into the draw pile.)
 */
export const STALL_ROUNDS = 30;

/** Longest `turn` action accepted: more than any real turn can hold. */
export const MAX_TURN_MOVES = 200;

export interface EscConfig {
  /** Requested stock size, one of STOCK_OPTIONS. The state holds the size actually dealt. */
  stock: number;
}

export interface EscPlayer {
  seat: SeatId;
  /** Face down except its top card (the last element), which everyone sees. */
  stock: Card[];
  /** Secret: only its owner sees it. */
  hand: Card[];
  /** Four personal discard piles, spread face up. The top is the last element. */
  discards: Card[][];
}

export type EndReason = 'stock' | 'stalemate';

export interface EscState {
  config: EscConfig;
  /** Cards dealt to each stock (the option, capped for big tables). */
  stockSize: number;
  players: EscPlayer[];
  /** Secret. The top of the draw pile is the last element. */
  deck: Card[];
  /** Cards of completed building piles, shuffled back in when the draw pile runs out. */
  completed: Card[];
  /** The four shared building piles. A pile holds one card per value from 1, so its value is its size. */
  builds: Card[][];
  /** Player who plays first. */
  first: number;
  /** Player whose turn it is (null once the game is over). */
  turn: number | null;
  phase: 'play' | 'gameEnd';
  /** Turns ended since the last turn in which a stock card was played (see STALL_ROUNDS). */
  idle: number;
  /** Turns in a row in which no card moved at all (no draw, no play, no discard). */
  still: number;
  /** Some card moved during the current turn. */
  moved: boolean;
  winners: SeatId[];
  end: EndReason | null;
}

/**
 * Where a card is played from: the id of a card in your hand, 'stock' (the top
 * of your stock) or the index (0–3) of one of your discard piles (its top card).
 */
export type PlaySource = string | number;

export type EscMove =
  /** Puts a card on building pile `to` (0–3). */
  | { type: 'play'; source: PlaySource; to: number }
  /** Puts a card from your hand on your discard pile `pile` (0–3). Ends your turn. */
  | { type: 'discard'; card: string; pile: number }
  /** Ends your turn when your hand is empty and nothing is left to draw. */
  | { type: 'pass' };

/**
 * A single move (what a person does, one card at a time), or several moves in
 * one go (`turn`: what bots send, and what a player who timed out gets). A
 * `turn` stops at the first move that ends the turn or reveals something new
 * (a stock card turned up, a hand refilled): the rest is decided afterwards.
 */
export type EscAction = EscMove | { type: 'turn'; moves: EscMove[] };

export type CardOrigin = { kind: 'hand' } | { kind: 'stock' } | { kind: 'discard'; pile: number };

export type EscEvent =
  /** A stock pile was dealt face down; its top card is turned face up. */
  | { type: 'deal'; seat: SeatId; count: number; top: Card }
  | { type: 'turn'; seat: SeatId }
  /** A card drawn into a hand. `card` is null for everyone but the player who drew it. */
  | { type: 'draw'; seat: SeatId; card: Card | null }
  /** The completed piles were shuffled to make a new draw pile. */
  | { type: 'reshuffle'; count: number }
  /** A full round went by without a card moving: every discard pile was shuffled into the draw pile. */
  | { type: 'recycle'; count: number }
  /**
   * A card went on building pile `pile`, where it counts as `value` (what a wild
   * stands for). From the stock, `revealed` is the stock card now face up.
   */
  | { type: 'play'; seat: SeatId; card: Card; from: CardOrigin; pile: number; value: number; revealed: Card | null }
  /** Building pile `pile` reached 12: its cards were set aside and the slot is empty again. */
  | { type: 'complete'; pile: number; count: number }
  /** Ends the turn. */
  | { type: 'discard'; seat: SeatId; card: Card; pile: number }
  /** Turn passed with an empty hand. `forced`: the player had nothing at all to play. */
  | { type: 'pass'; seat: SeatId; forced: boolean }
  | { type: 'gameEnd'; winners: SeatId[]; reason: EndReason };

export interface EscPlayerView {
  seat: SeatId;
  stockCount: number;
  stockTop: Card | null;
  handCount: number;
  /** The viewer's own hand; null for everyone else's. */
  hand: Card[] | null;
  discards: Card[][];
}

export interface EscView {
  config: EscConfig;
  stockSize: number;
  players: EscPlayerView[];
  /** Building piles; the value of a pile is its size (see pileValue / nextValue). */
  builds: Card[][];
  deckCount: number;
  completedCount: number;
  turn: SeatId | null;
  phase: EscState['phase'];
  winners: SeatId[];
  end: EndReason | null;
}
