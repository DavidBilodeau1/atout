import type { SeatId, StandardCard } from '@atout/engine';

export const GAME_ID = 'paquet-voleur';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Cards dealt to each player at the start and at every new deal (fewer on a short last deal). */
export const HAND_SIZE = 4;
/** Cards dealt face up in the middle, at the start only. */
export const MIDDLE_START = 4;
/** One classic deck, no jokers. */
export const DECK_SIZE = 52;

/** Every card of the game is a plain A–K card, so it always has a rank. */
export type PvCard = StandardCard;

/** No lobby option yet. */
export type PvConfig = Record<string, never>;

export interface PvPlayer {
  seat: SeatId;
  /** Secret: only this player sees these cards. */
  hand: PvCard[];
  /** Face-up pile ("paquet"), bottom first: the last card is the top, the only one that matters. Its size is the score. */
  pile: PvCard[];
}

/** A card being played: shown face up between the "play" event and what it does. */
export interface PvPlayed {
  seat: SeatId;
  card: PvCard;
}

export interface PvState {
  config: PvConfig;
  players: PvPlayer[];
  /** Secret. The top of the deck is the last element. */
  deck: PvCard[];
  /** Face-up cards in the middle, in the order they arrived. */
  middle: PvCard[];
  /** Only set while a play is being animated (never between two actions). */
  played: PvPlayed | null;
  dealer: number;
  /** 1 for the opening deal, then 2, 3… */
  deal: number;
  /** Player who must play a card now. */
  turn: number | null;
  /** Where to look for the next turn. */
  next: number;
  phase: 'play' | 'gameEnd';
  /** Biggest piles at the end (several on a tie). */
  winners: SeatId[];
}

/**
 * Where a card goes: "middle" captures the middle cards of its rank, a seat id
 * steals that player's pile. Seat ids are "s0", "s1"…, so they never read "middle".
 */
export type PvTarget = 'middle' | SeatId;

/**
 * Plays one card of the hand (by id). `target` is required only when the card
 * can capture in more than one place. A card that captures nothing just drops
 * into the middle: leave `target` out (or send "middle", e.g. after a drag there).
 */
export type PvAction = { type: 'play'; card: string; target?: PvTarget | null };

export type PvEvent =
  /** A deal starts: `count` cards are about to be dealt to the players. `last`: the deck is empty afterwards. */
  | { type: 'dealStart'; deal: number; dealer: SeatId; count: number; last: boolean }
  /** One card dealt into a hand. Redacted to `card: null` for everyone but `seat`. */
  | { type: 'dealCard'; seat: SeatId; card: PvCard | null }
  /** One card dealt face up into the middle (opening deal only). */
  | { type: 'dealMiddle'; card: PvCard }
  /** A card leaves `seat`'s hand, face up. `target`: what it is about to take (null: it will drop into the middle). */
  | { type: 'play'; seat: SeatId; card: PvCard; target: PvTarget | null }
  /** `cards` (the middle cards of the same rank) go onto `seat`'s pile, then `card` on top. */
  | { type: 'capture'; seat: SeatId; card: PvCard; cards: PvCard[] }
  /** The whole pile of `from` (`count` cards, `top` was its top) goes onto `seat`'s pile, then `card` on top. */
  | { type: 'steal'; seat: SeatId; from: SeatId; card: PvCard; count: number; top: PvCard }
  /** `card` matched nothing and stays face up in the middle. */
  | { type: 'drop'; seat: SeatId; card: PvCard }
  | { type: 'gameEnd'; winners: SeatId[]; scores: { seat: SeatId; score: number }[] };

export interface PvPlayerView {
  seat: SeatId;
  /** Everyone knows how many cards a player holds. */
  handCount: number;
  /** The cards themselves: only in the viewer's own view, null for everyone else. */
  hand: PvCard[] | null;
  /** Size of the pile, which is also the score. */
  pileCount: number;
  /** The only card of a pile that matters (null while it is empty). */
  pileTop: PvCard | null;
}

/**
 * The face-up part of the table: enough to know what a card would take.
 * A PvView is one, so the UI can pass its view straight to `targetsFor`.
 */
export interface PvTable {
  middle: readonly PvCard[];
  players: readonly Pick<PvPlayerView, 'seat' | 'pileCount' | 'pileTop'>[];
}

export interface PvView {
  players: PvPlayerView[];
  middle: PvCard[];
  played: PvPlayed | null;
  deckCount: number;
  dealer: SeatId;
  deal: number;
  /** Deals still to come (0 during the last one). */
  dealsLeft: number;
  turn: SeatId | null;
  phase: PvState['phase'];
  winners: SeatId[];
}
