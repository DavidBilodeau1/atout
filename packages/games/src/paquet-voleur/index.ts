import type { GameDefinition } from '@atout/engine';
import { placesByScore } from '@atout/engine';
import { botAction } from './bot';
import { advance, createState, dealsLeft, indexOf, openingDeal, playCard, resolveTarget, tableOf, targetError, targetsFor } from './rules';
import type { PvAction, PvConfig, PvEvent, PvState, PvView } from './types';
import { GAME_ID, MAX_PLAYERS, MIN_PLAYERS } from './types';

export * from './types';
export { matchingMiddle, pileTop, targetGain, targetsFor } from './rules';

/**
 * "Paquet voleur" (Steal the Pile), a traditional Québec game: play a card to
 * take the middle cards of its rank, or the whole pile of an opponent whose top
 * card has its rank. When the deck and every hand are empty, the biggest pile wins.
 */
export const paquetVoleur: GameDefinition<PvState, PvAction, PvEvent, PvView, PvConfig> = {
  id: GAME_ID,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  defaultConfig: {},

  sanitizeConfig: () => ({}),

  setup: (seats, config, random) => createState(seats, config, random),

  start(state, ctx) {
    openingDeal(state, ctx);
    advance(state, ctx);
  },

  awaiting: (s) => (s.phase === 'play' && s.turn !== null ? [s.players[s.turn].seat] : []),

  validate(s, seat, raw) {
    const a = raw as Partial<PvAction> | null;
    if (!a || typeof a !== 'object' || Array.isArray(a) || a.type !== 'play') return 'malformed';
    const i = indexOf(s, seat);
    if (i < 0) return 'not_a_player';
    if (s.phase !== 'play' || s.turn !== i) return 'not_your_turn';
    if (typeof a.card !== 'string') return 'malformed';
    const card = s.players[i].hand.find((c) => c.id === a.card);
    if (!card) return 'not_in_hand';
    return targetError(targetsFor(tableOf(s), seat, card), a.target);
  },

  apply(s, seat, action, ctx) {
    const i = indexOf(s, seat);
    const card = s.players[i].hand.find((c) => c.id === action.card)!;
    const target = resolveTarget(targetsFor(tableOf(s), seat, card), action.target);
    playCard(s, i, card.id, target, ctx);
  },

  view(s, viewer) {
    return {
      players: s.players.map((p) => ({
        seat: p.seat,
        handCount: p.hand.length,
        hand: p.seat === viewer ? p.hand : null,
        pileCount: p.pile.length,
        pileTop: p.pile[p.pile.length - 1] ?? null,
      })),
      middle: s.middle,
      played: s.played,
      deckCount: s.deck.length,
      dealer: s.players[s.dealer].seat,
      deal: s.deal,
      dealsLeft: dealsLeft(s.deck.length, s.players.length),
      turn: s.turn === null ? null : s.players[s.turn].seat,
      phase: s.phase,
      winners: s.winners,
    };
  },

  // A dealt card is only seen by the player who gets it.
  redactEvent(e, viewer) {
    return e.type === 'dealCard' && e.seat !== viewer ? { ...e, card: null } : e;
  },

  bot: botAction,

  // Dealing is quick; a steal is the dramatic moment, so it gets the longest beat.
  eventDuration(e) {
    switch (e.type) {
      case 'dealStart':
        return 800;
      case 'dealCard':
        return 180;
      case 'dealMiddle':
        return 220;
      case 'play':
        return 700;
      case 'capture':
        return 1000;
      case 'steal':
        return 1400;
      case 'drop':
        return 600;
      case 'gameEnd':
        return 1500;
    }
  },

  isOver: (s) => s.phase === 'gameEnd',

  standings: (s) => placesByScore(s.players.map((p) => ({ seat: p.seat, score: p.pile.length }))),
};
