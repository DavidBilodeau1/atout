import type { GameDefinition } from '@atout/engine';
import { placesByScore } from '@atout/engine';
import { botAction } from './bot';
import {
  addCard,
  addError,
  canTakeDiscard,
  createState,
  discard,
  discardError,
  draw,
  drawError,
  indexOf,
  layMission,
  laySet,
  markReady,
  missionError,
  missionOf,
  setError,
  sortHand,
  startRound,
  topDiscard,
} from './rules';
import type { RmAction, RmConfig, RmEvent, RmState, RmView } from './types';
import { DEFAULT_MISSIONS, GAME_ID, MISSION_OPTIONS, ROUND_SUMMARY_MS } from './types';

export * from './types';
export * from './missions';
export { findMission, missingFor, planMission } from './plan';
export type { MissionPlan } from './plan';
export { ACE_HIGH, ACE_LOW, addEnds, arrangeRun, canSet, chooseEnd, groupFor, isNatural, isWild, meetsReq, newDeck, setRank, sortHand } from './rules';
export type { MeldShape, RunShape, SuitRule } from './rules';

/**
 * "Rami Mission": a rummy with secret missions. Draw, lay your whole mission
 * at once, then get rid of your cards on the table (on anyone's melds) and
 * discard. Emptying your hand ends the round; missions not laid are kept for
 * the next one. The first to complete the chosen number of missions wins.
 * 2s and jokers are wild.
 */
export const ramiMission: GameDefinition<RmState, RmAction, RmEvent, RmView, RmConfig> = {
  id: GAME_ID,
  minPlayers: 2,
  maxPlayers: 6,
  defaultConfig: { missions: DEFAULT_MISSIONS },

  sanitizeConfig(raw) {
    const missions = (raw as Partial<RmConfig> | null)?.missions;
    return { missions: (MISSION_OPTIONS as readonly unknown[]).includes(missions) ? (missions as number) : DEFAULT_MISSIONS };
  },

  setup: (seats, config, random) => createState(seats, config, random),

  start: (state, ctx) => startRound(state, ctx),

  awaiting(s) {
    if (s.phase === 'roundEnd') return s.players.filter((p) => !s.ready.includes(p.seat)).map((p) => p.seat);
    if (s.phase !== 'play' || s.turn === null) return [];
    return [s.players[s.turn].seat];
  },

  validate(s, seat, raw) {
    if (!raw || typeof raw !== 'object') return 'malformed';
    const a = raw as Partial<Record<string, unknown>>;
    const i = indexOf(s, seat);
    if (i < 0) return 'not_a_player';
    if (a.type === 'next') return s.phase === 'roundEnd' && !s.ready.includes(seat) ? null : 'not_now';
    if (!['draw', 'mission', 'set', 'add', 'discard'].includes(a.type as string)) return 'malformed';
    if (s.phase !== 'play' || s.turn !== i) return 'not_your_turn';
    switch (a.type) {
      case 'draw':
        return drawError(s, i, a.from);
      case 'mission':
        return missionError(s, i, a.groups);
      case 'set':
        return setError(s, i, a.cards);
      case 'add':
        return addError(s, i, a);
      default:
        return discardError(s, i, a.card);
    }
  },

  apply(s, seat, action, ctx) {
    const i = indexOf(s, seat);
    switch (action.type) {
      case 'draw':
        return draw(s, i, action.from, ctx);
      case 'mission':
        return layMission(s, i, action.groups, ctx);
      case 'set':
        return laySet(s, i, action.cards, ctx);
      case 'add':
        return addCard(s, i, action.card, action.meld, action.end, ctx);
      case 'discard':
        return discard(s, i, action.card, ctx);
      case 'next':
        return markReady(s, seat, ctx);
    }
  },

  view(s, viewer) {
    const i = indexOf(s, viewer ?? '');
    const me = i >= 0 ? s.players[i] : null;
    return {
      config: s.config,
      target: s.config.missions,
      // Missions stay secret until laid (a mission not laid is kept for the next round, still secret).
      players: s.players.map((p) => ({
        seat: p.seat,
        cards: p.hand.length,
        done: p.done.length,
        laid: p.laid,
        mission: p === me || p.laid ? missionOf(p) : null,
      })),
      hand: me ? sortHand(me.hand) : [],
      mission: me ? missionOf(me) : null,
      melds: s.melds,
      deckCount: s.deck.length,
      discardTop: topDiscard(s),
      discardCount: s.discard.length,
      round: s.round,
      dealer: s.players[s.dealer].seat,
      turn: s.turn === null ? null : s.players[s.turn].seat,
      step: s.step,
      canTakeDiscard: i >= 0 && canTakeDiscard(s, i),
      phase: s.phase,
      roundOut: s.out === null ? null : s.players[s.out].seat,
      ready: s.ready,
      winners: s.winners,
    };
  },

  // Cards from the deal and the draw pile, and missions, are only shown to their owner. Discard draws were seen by all.
  redactEvent(e, viewer) {
    if (e.type === 'draw' && e.from !== 'discard' && e.seat !== viewer) return { ...e, card: null };
    if (e.type === 'mission' && e.seat !== viewer) return { ...e, mission: null };
    return e;
  },

  bot: botAction,

  timeLimit: (s) => (s.phase === 'roundEnd' ? ROUND_SUMMARY_MS : null),

  eventDuration(e) {
    switch (e.type) {
      case 'roundStart':
        return 600;
      case 'mission':
        return 500;
      case 'prime':
        return 1400;
      case 'draw':
        return e.from === 'deal' ? 70 : e.from === 'stock' ? 500 : 600;
      case 'turnUp':
        return 700;
      case 'laid':
        return 1600;
      case 'set':
        return 900;
      case 'add':
        return 700;
      case 'discard':
        return 650;
      case 'reshuffle':
        return 1200;
      case 'roundEnd':
        return 1500;
      case 'gameEnd':
        return 1200;
      case 'ready':
        return 0;
      default:
        return 450;
    }
  },

  isOver: (s) => s.phase === 'gameEnd',

  standings: (s) => placesByScore(s.players.map((p) => ({ seat: p.seat, score: p.done.length }))),
};
