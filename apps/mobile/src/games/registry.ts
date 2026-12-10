import type { Card } from '@atout/engine';
import { derniereCarteUI } from './derniere-carte';
import { escalierUI } from './escalier';
import { grandeRouteUI } from './grande-route';
import { paquetVoleurUI } from './paquet-voleur';
import { quitteOuDoubleUI } from './quitte-ou-double';
import { ramiMissionUI } from './rami-mission';
import type { GameUI } from './types';

/** Games shown in the app, in home-screen order. Rules: @atout/games. */
export const GAME_UIS: GameUI[] = [quitteOuDoubleUI, derniereCarteUI, grandeRouteUI, ramiMissionUI, escalierUI, paquetVoleurUI];

/** The three cards fanned out on the home screen, from three games (the middle one stands up). */
export const HOME_FAN: { ui: GameUI; card: Card }[] = [
  { ui: quitteOuDoubleUI, card: quitteOuDoubleUI.showcase[0] },
  { ui: grandeRouteUI, card: grandeRouteUI.showcase[1] },
  { ui: derniereCarteUI, card: derniereCarteUI.showcase[2] },
];

export function gameUI(id: string): GameUI | undefined {
  return GAME_UIS.find((g) => g.id === id);
}
