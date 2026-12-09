import { derniereCarteUI } from './derniere-carte';
import { escalierUI } from './escalier';
import { paquetVoleurUI } from './paquet-voleur';
import { quitteOuDoubleUI } from './quitte-ou-double';
import type { GameUI } from './types';

/** Games shown in the app, in home-screen order. Rules: @atout/games. */
export const GAME_UIS: GameUI[] = [quitteOuDoubleUI, derniereCarteUI, escalierUI, paquetVoleurUI];

export function gameUI(id: string): GameUI | undefined {
  return GAME_UIS.find((g) => g.id === id);
}
