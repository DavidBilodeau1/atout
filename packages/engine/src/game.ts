import type { Random } from './random';

/** Opaque id of a seat at the table ("s0", "s1", …). Stable for the life of a room. */
export type SeatId = string;

export type BotLevel = 'easy' | 'normal' | 'hard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];

/** Passed to a game while it changes its state. */
export interface GameContext<E> {
  random: Random;
  /**
   * Records something that happened, for clients to animate. The host takes a
   * snapshot of the state at this moment, so clients can animate event by event
   * and always land on a consistent view.
   */
  emit(event: E): void;
}

export interface Standing {
  seat: SeatId;
  score: number;
  /** 1 = winner. Ties share a place. */
  place: number;
}

/**
 * Everything the framework needs to host a game. Implement this (pure logic,
 * no UI, no I/O) and register it in @atout/games: the same code then runs on
 * the server for online rooms and on the phone for solo games.
 *
 * S = full state (secret parts included), A = player action, E = event,
 * V = what one player is allowed to see, C = game options chosen in the lobby.
 * All of them must be plain JSON-serializable data.
 */
export interface GameDefinition<S = any, A = any, E = any, V = any, C = any> {
  id: string;
  minPlayers: number;
  maxPlayers: number;
  defaultConfig: C;
  /** Turns untrusted lobby options into valid ones (fills defaults, clamps values). */
  sanitizeConfig(raw: unknown): C;

  /** Creates the initial state. No events here: put the opening (deal…) in `start`. */
  setup(seats: SeatId[], config: C, random: Random): S;
  /** Runs the opening automatically (dealing, first turn…), emitting events. Mutates `state`. */
  start(state: S, ctx: GameContext<E>): void;

  /** Seats the game is waiting on right now (usually one; several for "ready?" phases). */
  awaiting(state: S): SeatId[];
  /** Returns an error code if `action` (untrusted) is not legal for `seat` now, else null. */
  validate(state: S, seat: SeatId, action: unknown): string | null;
  /** Applies a validated action. Mutates `state` and emits events. */
  apply(state: S, seat: SeatId, action: A, ctx: GameContext<E>): void;

  /** What `viewer` may see. Hide secret information (deck order, other hands…). */
  view(state: S, viewer: SeatId | null): V;
  /** Hides secret parts of an event for `viewer`. Default: events are public. */
  redactEvent?(event: E, viewer: SeatId | null): E;

  /** Chooses an action for a bot, or for a human who timed out or dropped. */
  bot(state: S, seat: SeatId, level: BotLevel, random: Random): A;
  /**
   * What a human who let their timer run out (or dropped) does, when it isn't
   * what a bot would play: e.g. letting a short "coup fourré?" window pass.
   * Null (or no function): the bot plays for them.
   */
  timeoutAction?(state: S, seat: SeatId): A | null;
  /** Optional time limit (ms) the game itself imposes on `seat` now, e.g. a round summary. */
  timeLimit?(state: S, seat: SeatId): number | null;
  /** How long clients take to animate this event (ms). Lets the host pace bots. Default 450. */
  eventDuration?(event: E): number;

  isOver(state: S): boolean;
  standings(state: S): Standing[];
}

export interface Step<S, E> {
  event: E;
  state: S;
}

const nativeClone = (globalThis as { structuredClone?: <T>(v: T) => T }).structuredClone;

/** Deep copy of plain JSON data. */
export function clone<T>(value: T): T {
  return nativeClone ? nativeClone(value) : JSON.parse(JSON.stringify(value));
}

function run<S, E>(state: S, random: Random, body: (work: S, ctx: GameContext<E>) => void) {
  const work = clone(state);
  const steps: Step<S, E>[] = [];
  body(work, { random, emit: (event) => steps.push({ event, state: clone(work) }) });
  return { state: work, steps };
}

/** Runs `start` on a fresh copy of `state` and returns the result with one snapshot per event. */
export function runStart<S, E>(def: GameDefinition<S, any, E>, state: S, random: Random) {
  return run<S, E>(state, random, (work, ctx) => def.start(work, ctx));
}

/** Applies `action` to a copy of `state`. The input state is never modified, even on error. */
export function runAction<S, A, E>(def: GameDefinition<S, A, E>, state: S, seat: SeatId, action: A, random: Random) {
  return run<S, E>(state, random, (work, ctx) => def.apply(work, seat, action, ctx));
}

/** Gives places from scores (highest first). Equal scores share a place. */
export function placesByScore(scores: { seat: SeatId; score: number }[]): Standing[] {
  const sorted = [...scores].sort((a, b) => b.score - a.score);
  return sorted.map((s) => ({ ...s, place: sorted.findIndex((o) => o.score === s.score) + 1 }));
}
