import type { Card, Rank, SeatId, Suit } from '@atout/engine';

export const GAME_ID = 'rami-mission';

/**
 * "Rami Mission": a rummy where each player has a secret mission (two sets of
 * three, a run of seven…). Lay your whole mission down at once, then get rid of
 * your cards on the table. Complete the number of missions chosen in the lobby
 * to win. 2s and jokers are wild.
 */

export const HAND_SIZE = 13;
/** Two 54-card decks (jokers included) up to 5 players, three from 6. */
export const JOKERS_PER_DECK = 2;
export const THREE_DECKS_FROM = 6;

/** Missions to complete to win, chosen in the lobby. */
export const MISSION_OPTIONS = [3, 5, 7] as const;
export const DEFAULT_MISSIONS = 7;

export const ROUND_SUMMARY_MS = 20_000;
/**
 * Safety rule so a round can't go on forever: the draw pile is rebuilt from the
 * discards at most this many times; when it runs out again, the round ends.
 */
export const MAX_RESHUFFLES = 3;
/** Smallest new set laid after the mission (and smallest set in a mission). */
export const MIN_SET = 3;

/**
 * One part of a mission.
 * - set: `size` cards (or more) of one rank, any suits; `rank` fixes which.
 * - run: `length` cards (or more) in a row. `suit`: 'same' = one suit of the
 *   player's choice, 'any' = suits mixed, or a given suit. `from` fixes the
 *   ranks exactly (an "imposed" run, e.g. 8 9 10 J of spades).
 * Aces are low (A 2 3) or high (Q K A), never both (no K A 2).
 */
export type Req = { kind: 'set'; size: number; rank?: Rank } | { kind: 'run'; length: number; suit: 'same' | 'any' | Suit; from?: Rank };

export interface Mission {
  id: string;
  reqs: Req[];
  /** A bonus mission card: completed as soon as it is dealt, and replaced. */
  prime?: boolean;
}

/** A group of cards laid on the table. */
export interface Meld {
  id: string;
  owner: SeatId;
  kind: 'set' | 'run';
  /** Set: its rank. */
  rank: Rank | null;
  /** Run: the suit every natural card follows, or null for a mixed run. */
  suit: Suit | null;
  /** Run: value of the first card (1 = Ace low … 14 = Ace high). */
  start: number;
  /** In order (runs from low to high). A wild stands for whatever its place needs. */
  cards: Card[];
}

export interface RmConfig {
  missions: number;
}

export interface RmPlayer {
  seat: SeatId;
  /** Secret. */
  hand: Card[];
  /** Id of the mission held (secret until laid). */
  mission: string;
  /** Ids of the missions completed, in order. */
  done: string[];
  /** Laid the mission down this round. */
  laid: boolean;
  /**
   * Public: the last cards this player took from the discard pile this round
   * (everyone saw them). Hard bots avoid feeding a player what they collect.
   */
  taken: Card[];
}

export interface RmState {
  config: RmConfig;
  players: RmPlayer[];
  /** Secret. Top = last. */
  deck: Card[];
  /** Face up. Top = last. */
  discard: Card[];
  /** Secret. Mission ids still to be handed out. Top = last. */
  missionDeck: string[];
  melds: Meld[];
  /** Counter for meld ids. */
  nextMeld: number;
  round: number;
  dealer: number;
  turn: number | null;
  /** The current player must draw first, then may lay down and must discard. */
  step: 'draw' | 'play';
  /** Times the draw pile was rebuilt this round. */
  reshuffles: number;
  /** Player who emptied their hand (null while playing, or if the round ran out of cards). */
  out: number | null;
  phase: 'play' | 'roundEnd' | 'gameEnd';
  ready: SeatId[];
  winners: SeatId[];
}

export type RmAction =
  | { type: 'draw'; from: 'stock' | 'discard' }
  /**
   * Lay the whole mission down: one group of card ids per requirement, in the
   * mission's order. The order inside a group doesn't matter: the game arranges
   * runs and gives each wild its place.
   */
  | { type: 'mission'; groups: string[][] }
  /** After your mission: a new set of 3 or more. */
  | { type: 'set'; cards: string[] }
  /** After your mission: one card onto any meld on the table. `end` says where a wild goes on a run. */
  | { type: 'add'; card: string; meld: string; end?: 'low' | 'high' }
  | { type: 'discard'; card: string }
  /** Ready for the next round. */
  | { type: 'next' };

export type RmEvent =
  | { type: 'roundStart'; round: number; dealer: SeatId }
  /** A mission card handed to `seat`. `mission` is null for everyone else. `kept`: the one not completed last round. */
  | { type: 'mission'; seat: SeatId; mission: string | null; kept: boolean }
  /** A bonus mission: completed at once; a new one follows (unless it won the game). */
  | { type: 'prime'; seat: SeatId; mission: string }
  /** One card into a hand. `card` is null for everyone but its owner, except from the discard pile (everyone saw it). */
  | { type: 'draw'; seat: SeatId; card: Card | null; from: 'deal' | 'stock' | 'discard' }
  /** First card of the discard pile. */
  | { type: 'turnUp'; card: Card }
  /** `seat` lays its mission down (now public). */
  | { type: 'laid'; seat: SeatId; mission: string; melds: Meld[] }
  | { type: 'set'; seat: SeatId; meld: Meld }
  /** `card` added to meld `meld` (shown as it is now). */
  | { type: 'add'; seat: SeatId; card: Card; meld: Meld }
  | { type: 'discard'; seat: SeatId; card: Card }
  | { type: 'reshuffle'; count: number }
  /** `out` emptied their hand (null: the cards ran out, or everyone laid). `completed`: who laid their mission. */
  | { type: 'roundEnd'; out: SeatId | null; completed: SeatId[] }
  | { type: 'gameEnd'; winners: SeatId[] }
  | { type: 'ready'; seat: SeatId };

export interface RmPlayerView {
  seat: SeatId;
  cards: number;
  /** Missions completed. */
  done: number;
  laid: boolean;
  /** Their mission, once laid (and always the viewer's own). */
  mission: Mission | null;
}

export interface RmView {
  config: RmConfig;
  /** Missions to complete to win. */
  target: number;
  players: RmPlayerView[];
  /** The viewer's cards, sorted (empty for a spectator). */
  hand: Card[];
  /** The viewer's mission. */
  mission: Mission | null;
  melds: Meld[];
  deckCount: number;
  discardTop: Card | null;
  discardCount: number;
  round: number;
  dealer: SeatId;
  turn: SeatId | null;
  step: RmState['step'];
  /** The viewer may take the top discard now (their turn, drawing, more than one card in hand). */
  canTakeDiscard: boolean;
  phase: RmState['phase'];
  /** Who emptied their hand, once the round is over. */
  roundOut: SeatId | null;
  ready: SeatId[];
  winners: SeatId[];
}
