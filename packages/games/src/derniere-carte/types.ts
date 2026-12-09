import type { Card, SeatId, Suit } from '@atout/engine';

export const GAME_ID = 'derniere-carte';

export const HAND_SIZE = 7;
/** Points to reach: 'auto' grows with the table (see autoTarget), or a fixed number. */
export type TargetChoice = 'auto' | number;
export const TARGET_OPTIONS = ['auto', 100, 200, 300, 500] as const satisfies readonly TargetChoice[];
export const DEFAULT_TARGET: TargetChoice = 'auto';
/** Auto target: 100 points per opponent, at least 200. Every table size then plays 4 to 6 rounds. */
export const AUTO_POINTS_PER_OPPONENT = 100;
export const AUTO_MIN_TARGET = 200;
export const ROUND_SUMMARY_MS = 20_000;

/** From this many players, two decks are shuffled together (108 cards instead of 54). */
export const TWO_DECKS_FROM = 5;
export const JOKERS_PER_DECK = 2;

/** Cards the next player draws for a King (+2) and a Joker (+4). */
export const DRAW_TWO = 2;
export const DRAW_FOUR = 4;
/** Cards drawn for reaching one card without announcing it. */
export const PENALTY_CARDS = 2;

/** Points a card left in hand gives to the round winner: 2–10 at face value. */
export const FACE_POINTS = 20;
export const ACE_POINTS = 50;
export const JOKER_POINTS = 50;

/**
 * What a card does when played. Only faces and jokers are special:
 * J = skip, Q = reverse, K = +2, A = change suit, Joker = +4 and change suit.
 */
export type CardRole = 'plain' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'draw4';

/** 1 = clockwise (increasing seat index), -1 = counter-clockwise. */
export type Direction = 1 | -1;

/** Why a card goes into a hand: the deal, a turn spent drawing, a +2/+4, or a forgotten announce. */
export type DrawSource = 'deal' | 'draw' | 'draw2' | 'draw4' | 'penalty';

/** What made a player lose their turn: a Jack, a Queen with two players, a +2 or a +4. */
export type SkipCause = 'skip' | 'reverse' | 'draw2' | 'draw4';

export interface DcPlayer {
  seat: SeatId;
  /** Secret: only its owner sees it, until everyone shows their cards at the end of the round. */
  hand: Card[];
  /** Game score, not counting the round in progress. */
  total: number;
  /** Points scored in the last finished round (null during a round). */
  roundScore: number | null;
  /** Said "Dernière carte !" and still holds that one card. */
  announced: boolean;
  /**
   * Suits this player was seen drawing on, so probably lacks. Anyone at the
   * table can work this out; hard bots use it to block the next player.
   */
  lacks: Suit[];
}

export interface DcConfig {
  target: TargetChoice;
  /** A +2 may be answered with a +2 or a +4, a +4 with a +4: the next player draws the total. */
  stacking: boolean;
}

/** With stacking, the cards waiting for the current player: they answer with a +2/+4 or draw them all. */
export interface Penalty {
  count: number;
  /** The last card played on the stack: after a +4, only a +4 answers. */
  role: 'draw2' | 'draw4';
}

export interface DcState {
  config: DcConfig;
  /** Points to reach, the config's choice resolved for this table. */
  target: number;
  /** With stacking, the +2/+4 the current player must answer or draw. */
  penalty: Penalty | null;
  players: DcPlayer[];
  /** Secret. The top of the draw pile is the last element. */
  deck: Card[];
  /** Face up. The top card is the last element. */
  discard: Card[];
  /** Suit to follow: the top card's suit, or the one chosen with an Ace or a Joker. */
  suit: Suit | null;
  direction: Direction;
  round: number;
  dealer: number;
  /** Player who must act now. */
  turn: number | null;
  /** Id of the playable card the current player just drew: they play it or pass. */
  drawn: string | null;
  /** Player who emptied their hand and won the round. */
  out: number | null;
  phase: 'play' | 'roundEnd' | 'gameEnd';
  /** Players who are ready for the next round. */
  ready: SeatId[];
  winners: SeatId[];
}

export type PlayAction = {
  type: 'play';
  /** Id of a card in the player's hand. */
  card: string;
  /** New suit, required for an Ace or a Joker unless it is the player's last card. */
  suit?: Suit;
  /** "Dernière carte !": required when the play leaves exactly one card. */
  announce?: boolean;
};

export type DcAction = PlayAction | { type: 'draw' } | { type: 'pass' } | { type: 'next' };

export type DcEvent =
  | { type: 'roundStart'; round: number; dealer: SeatId }
  /** One card into a hand. `card` is null for everyone but its new owner (see redactEvent). */
  | { type: 'draw'; seat: SeatId; card: Card | null; source: DrawSource }
  /** A card turned up from the deck to start the discard pile. */
  | { type: 'turnUp'; card: Card }
  /** A special card can't start the pile: it goes back into the deck. */
  | { type: 'putBack'; card: Card }
  | { type: 'play'; seat: SeatId; card: Card }
  | { type: 'announce'; seat: SeatId }
  /** Down to one card without announcing it: two penalty draws follow. */
  | { type: 'forgot'; seat: SeatId }
  | { type: 'suit'; seat: SeatId; suit: Suit }
  /** `seat` loses their turn. After a +2/+4, `count` cards were drawn (more than 4 when stacked). */
  | { type: 'skip'; seat: SeatId; cause: SkipCause; count?: number }
  /** With stacking: `seat` must answer with a +2/+4 or draw `count` cards. */
  | { type: 'stack'; seat: SeatId; count: number; role: Penalty['role'] }
  | { type: 'reverse'; seat: SeatId; direction: Direction }
  /** Turn over without playing: kept the card just drawn, or there was nothing left to draw. */
  | { type: 'pass'; seat: SeatId; reason: 'kept' | 'empty' }
  /** The discard pile (but its top card) became the new draw pile. */
  | { type: 'reshuffle'; count: number }
  /** `left` = points of the cards left in that hand; the winner scores all of them. */
  | { type: 'roundEnd'; winner: SeatId; scores: { seat: SeatId; left: number; score: number; total: number }[] }
  | { type: 'gameEnd'; winners: SeatId[] }
  | { type: 'ready'; seat: SeatId };

export interface DcPlayerView {
  seat: SeatId;
  /** Number of cards in hand. */
  cards: number;
  total: number;
  roundScore: number | null;
  announced: boolean;
  /** Everyone's remaining cards, shown once someone went out (null while the round is played). */
  revealed: Card[] | null;
}

export interface DcView {
  config: DcConfig;
  /** Points to reach. */
  target: number;
  /** With stacking: the +2/+4 the current player must answer or draw. */
  penalty: Penalty | null;
  players: DcPlayerView[];
  /** The viewer's own cards, sorted by suit then rank (empty for a spectator). */
  hand: Card[];
  /** Ids of the viewer's cards that may be played now (empty unless it is their turn). */
  playable: string[];
  top: Card | null;
  discardCount: number;
  suit: Suit | null;
  direction: Direction;
  deckCount: number;
  round: number;
  dealer: SeatId;
  turn: SeatId | null;
  /** The current player drew a playable card and must play it or pass. `card` is only shown to them. */
  drawn: { seat: SeatId; card: Card | null } | null;
  /** Who went out, once the round is over. */
  roundWinner: SeatId | null;
  phase: DcState['phase'];
  ready: SeatId[];
  winners: SeatId[];
}
