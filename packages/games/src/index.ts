import type { GameDefinition } from '@atout/engine';
import { derniereCarte } from './derniere-carte';
import { escalier } from './escalier';
import { grandeRoute } from './grande-route';
import { paquetVoleur } from './paquet-voleur';
import { quitteOuDouble } from './quitte-ou-double';
import { ramiMission } from './rami-mission';

/**
 * Every game the app and the server know about. To add a game: implement a
 * GameDefinition in its own folder and add it here (and its UI in the app).
 */
export const GAMES: Record<string, GameDefinition> = {
  [quitteOuDouble.id]: quitteOuDouble,
  [derniereCarte.id]: derniereCarte,
  [escalier.id]: escalier,
  [paquetVoleur.id]: paquetVoleur,
  [ramiMission.id]: ramiMission,
  [grandeRoute.id]: grandeRoute,
};

export function getGame(id: string): GameDefinition | undefined {
  return Object.prototype.hasOwnProperty.call(GAMES, id) ? GAMES[id] : undefined;
}

export * as qod from './quitte-ou-double';
export * as pv from './paquet-voleur';
export * as dc from './derniere-carte';
export * as esc from './escalier';
export * as rm from './rami-mission';
export * as gr from './grande-route';
