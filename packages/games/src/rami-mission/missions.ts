import type { Rank, Suit } from '@atout/engine';
import type { Mission, Req } from './types';

/**
 * The mission cards: our own list, from easy (a set of four) to hard (a run of
 * ten), plus three bonus cards. Each is in the deck once.
 */

const set = (size: number, rank?: Rank): Req => (rank ? { kind: 'set', size, rank } : { kind: 'set', size });
const run = (length: number, suit: 'same' | 'any' | Suit = 'same'): Req => ({ kind: 'run', length, suit });
/** An imposed run: exactly these ranks, in this suit. */
const fixed = (from: Rank, length: number, suit: Suit): Req => ({ kind: 'run', length, suit, from });

export const MISSIONS: readonly Mission[] = [
  // Sets
  { id: 'm01', reqs: [set(3), set(3)] },
  { id: 'm02', reqs: [set(4)] },
  { id: 'm03', reqs: [set(3), set(3), set(3)] },
  { id: 'm04', reqs: [set(4), set(3)] },
  { id: 'm05', reqs: [set(4), set(4)] },
  { id: 'm06', reqs: [set(5)] },
  { id: 'm07', reqs: [set(6)] },
  { id: 'm08', reqs: [set(3, 'K')] },
  { id: 'm09', reqs: [set(3, '7')] },
  { id: 'm10', reqs: [set(4, 'A')] },
  { id: 'm11', reqs: [set(3, 'Q'), set(3, 'J')] },
  { id: 'm12', reqs: [set(5), set(3)] },
  // Runs in one suit
  { id: 'm13', reqs: [run(4)] },
  { id: 'm14', reqs: [run(5)] },
  { id: 'm15', reqs: [run(6)] },
  { id: 'm16', reqs: [run(7)] },
  { id: 'm17', reqs: [run(4), run(4)] },
  { id: 'm18', reqs: [run(5), set(3)] },
  { id: 'm19', reqs: [run(4), set(3)] },
  { id: 'm20', reqs: [run(4), set(4)] },
  { id: 'm21', reqs: [run(4), set(3), set(3)] },
  { id: 'm22', reqs: [run(8)] },
  // Mixed runs
  { id: 'm23', reqs: [run(6, 'any')] },
  { id: 'm24', reqs: [run(7, 'any')] },
  { id: 'm25', reqs: [run(8, 'any')] },
  { id: 'm26', reqs: [run(9, 'any')] },
  { id: 'm27', reqs: [run(10, 'any')] },
  { id: 'm28', reqs: [run(5, 'any'), set(3)] },
  { id: 'm29', reqs: [run(5, 'any'), run(5, 'any')] },
  { id: 'm30', reqs: [run(6, 'any'), set(4)] },
  // Runs in a given suit
  { id: 'm31', reqs: [run(5, 'diamonds')] },
  { id: 'm32', reqs: [run(5, 'hearts')] },
  { id: 'm33', reqs: [run(6, 'spades')] },
  { id: 'm34', reqs: [run(6, 'clubs')] },
  // Imposed runs: these exact cards
  { id: 'm35', reqs: [fixed('8', 4, 'spades')] },
  { id: 'm36', reqs: [fixed('10', 5, 'hearts')] },
  { id: 'm37', reqs: [fixed('3', 5, 'clubs')] },
  { id: 'm38', reqs: [fixed('A', 4, 'diamonds')] },
  { id: 'm39', reqs: [fixed('5', 4, 'hearts'), set(3)] },
  { id: 'm40', reqs: [run(4, 'any'), run(4, 'any'), run(4, 'any')] },
  { id: 'm41', reqs: [set(3, '10'), run(4)] },
  { id: 'm42', reqs: [set(4, '9')] },
  // Bonus cards
  { id: 'p1', reqs: [], prime: true },
  { id: 'p2', reqs: [], prime: true },
  { id: 'p3', reqs: [], prime: true },
];

const BY_ID = new Map(MISSIONS.map((m) => [m.id, m]));

export function missionById(id: string): Mission | undefined {
  return BY_ID.get(id);
}
