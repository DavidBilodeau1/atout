import type { GameDefinition } from '@atout/engine';
import { placesByScore } from '@atout/engine';
import { botAction } from './bot';
import { applyMove, checkMove, checkTurn, createState, indexOf, startGame, stockPlayed, viewFor } from './rules';
import type { EscAction, EscConfig, EscEvent, EscState, EscView } from './types';
import { DEFAULT_STOCK, GAME_ID, STOCK_OPTIONS } from './types';

export * from './types';
export { buildTargets, canBuild, cardValue, isWild, nextValue, pileValue, stockSizeFor } from './rules';

/**
 * "L'Escalier": get rid of your stock pile first by building shared piles from
 * Ace to Queen, with Kings and jokers standing for any value.
 */
export const escalier: GameDefinition<EscState, EscAction, EscEvent, EscView, EscConfig> = {
  id: GAME_ID,
  minPlayers: 2,
  maxPlayers: 6,
  defaultConfig: { stock: DEFAULT_STOCK },

  sanitizeConfig(raw) {
    const stock = (raw as Partial<EscConfig> | null)?.stock;
    return { stock: (STOCK_OPTIONS as readonly unknown[]).includes(stock) ? (stock as number) : DEFAULT_STOCK };
  },

  setup: (seats, config, random) => createState(seats, config, random),

  start: (state, ctx) => startGame(state, ctx),

  awaiting: (s) => (s.phase === 'play' && s.turn !== null ? [s.players[s.turn].seat] : []),

  validate(s, seat, raw) {
    const a = raw as { type?: unknown; moves?: unknown } | null;
    if (!a || typeof a !== 'object') return 'malformed';
    const i = indexOf(s, seat);
    if (i < 0) return 'not_a_player';
    if (s.phase !== 'play' || s.turn !== i) return 'not_your_turn';
    return a.type === 'turn' ? checkTurn(s, i, a.moves) : checkMove(s, i, a);
  },

  apply(s, seat, action, ctx) {
    const i = indexOf(s, seat);
    const moves = action.type === 'turn' ? action.moves : [action];
    for (const m of moves) applyMove(s, i, m, ctx);
  },

  view: viewFor,

  // A drawn card is only seen by the player who drew it.
  redactEvent: (e, viewer) => (e.type === 'draw' && e.seat !== viewer ? { ...e, card: null } : e),

  bot: botAction,

  // Draws are quick (a hand fills five at a time), plays slow enough to follow every card.
  eventDuration(e) {
    switch (e.type) {
      case 'deal':
        return 600;
      case 'turn':
        return 350;
      case 'draw':
        return 250;
      case 'reshuffle':
        return 1000;
      case 'recycle':
        return 1600;
      case 'play':
        return 720;
      case 'complete':
        return 1000;
      case 'discard':
        return 700;
      case 'pass':
        return 800;
      case 'gameEnd':
        return 1500;
      default:
        return 450;
    }
  },

  isOver: (s) => s.phase === 'gameEnd',

  standings: (s) => placesByScore(s.players.map((p) => ({ seat: p.seat, score: stockPlayed(s, p) }))),
};
