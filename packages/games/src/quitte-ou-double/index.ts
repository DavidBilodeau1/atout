import type { GameDefinition } from '@atout/engine';
import { placesByScore } from '@atout/engine';
import { botAction } from './bot';
import { advance, chooseTarget, createState, deckCounts, hit, indexOf, markReady, startRound, stay } from './rules';
import type { QodAction, QodConfig, QodEvent, QodState, QodView } from './types';
import { DEFAULT_TARGET, GAME_ID, ROUND_SUMMARY_MS, TARGET_OPTIONS } from './types';

export * from './types';
export { bustChance } from './bot';
export { cardRole, handScore, numberValue, cardFace } from './rules';

/**
 * "Quitte ou Double": flip cards one at a time and stop before you get a
 * value twice. Seven different values end the round with a bonus.
 */
export const quitteOuDouble: GameDefinition<QodState, QodAction, QodEvent, QodView, QodConfig> = {
  id: GAME_ID,
  minPlayers: 2,
  maxPlayers: 8,
  defaultConfig: { target: DEFAULT_TARGET },

  sanitizeConfig(raw) {
    const target = (raw as Partial<QodConfig> | null)?.target;
    return { target: (TARGET_OPTIONS as readonly unknown[]).includes(target) ? (target as number) : DEFAULT_TARGET };
  },

  setup: (seats, config, random) => createState(seats, config, random),

  start(state, ctx) {
    startRound(state, ctx);
    advance(state, ctx);
  },

  awaiting(s) {
    if (s.phase === 'roundEnd') return s.players.filter((p) => !s.ready.includes(p.seat)).map((p) => p.seat);
    if (s.phase !== 'play') return [];
    if (s.choice) return [s.choice.from];
    return s.turn === null ? [] : [s.players[s.turn].seat];
  },

  validate(s, seat, raw) {
    const a = raw as Partial<QodAction> | null;
    if (!a || typeof a !== 'object') return 'malformed';
    const i = indexOf(s, seat);
    if (i < 0) return 'not_a_player';
    switch (a.type) {
      case 'hit':
      case 'stay':
        return s.phase === 'play' && !s.choice && s.turn === i ? null : 'not_your_turn';
      case 'target':
        if (s.phase !== 'play' || s.choice?.from !== seat) return 'no_choice';
        return typeof a.target === 'string' && s.choice.options.includes(a.target) ? null : 'bad_target';
      case 'next':
        return s.phase === 'roundEnd' && !s.ready.includes(seat) ? null : 'not_now';
      default:
        return 'malformed';
    }
  },

  apply(s, seat, action, ctx) {
    const i = indexOf(s, seat);
    switch (action.type) {
      case 'hit':
        return hit(s, i, ctx);
      case 'stay':
        return stay(s, i, ctx);
      case 'target':
        return chooseTarget(s, action.target, ctx);
      case 'next':
        return markReady(s, seat, ctx);
    }
  },

  view(s) {
    const flip3 = [...s.jobs].reverse().find((j) => j.kind === 'flip3');
    return {
      config: s.config,
      players: s.players,
      deckCount: s.deck.length,
      remaining: deckCounts(s.deck.length ? s.deck : s.discard),
      discardCount: s.discard.length,
      discardTop: s.discard[s.discard.length - 1] ?? null,
      round: s.round,
      dealer: s.players[s.dealer].seat,
      turn: s.turn === null ? null : s.players[s.turn].seat,
      choice: s.choice,
      flip3: flip3?.kind === 'flip3' ? { seat: s.players[flip3.player].seat, left: flip3.left } : null,
      phase: s.phase,
      ready: s.ready,
      winners: s.winners,
    };
  },

  bot: botAction,

  timeLimit: (s) => (s.phase === 'roundEnd' ? ROUND_SUMMARY_MS : null),

  // Long enough to see who drew what before the next player moves.
  eventDuration(e) {
    switch (e.type) {
      case 'draw':
        return e.source === 'deal' ? 520 : 950;
      case 'bust':
      case 'saved':
        return 1500;
      case 'seven':
        return 2600;
      case 'freeze':
      case 'flip3':
      case 'giveSecond':
        return 1400;
      case 'reshuffle':
        return 1200;
      case 'roundStart':
        return 900;
      case 'roundEnd':
        return 1200;
      case 'ready':
        return 0;
      default:
        return 800;
    }
  },

  isOver: (s) => s.phase === 'gameEnd',

  standings: (s) => placesByScore(s.players.map((p) => ({ seat: p.seat, score: p.total }))),
};
