import { pv } from '@atout/games';
import type { GameUI } from '@/games/types';
import { PvRules } from './Rules';
import { PvTable } from './Table';

export const paquetVoleurUI: GameUI = {
  id: pv.GAME_ID,
  name: 'pv.name',
  tagline: 'pv.tagline',
  showcase: [
    { id: 'show-9h', kind: 'standard', rank: '9', suit: 'hearts' },
    { id: 'show-9s', kind: 'standard', rank: '9', suit: 'spades' },
    { id: 'show-9c', kind: 'standard', rank: '9', suit: 'clubs' },
  ],
  tokens: [
    { icon: 'cards', accent: 'mint' },
    { icon: 'steal', accent: 'coral' },
  ],
  Table: PvTable,
  Rules: PvRules,
};
