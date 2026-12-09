import type { GameDefinition } from '@atout/engine';
import { SUITS, placesByScore } from '@atout/engine';
import { botAction } from './bot';
import {
  announceNeeded,
  canPlay,
  canStack,
  createState,
  draw,
  indexOf,
  isWild,
  markReady,
  pass,
  play,
  playableCards,
  sortHand,
  startRound,
  suitNeeded,
  topCard,
} from './rules';
import type { DcAction, DcConfig, DcEvent, DcState, DcView, PlayAction, TargetChoice } from './types';
import { DEFAULT_TARGET, GAME_ID, ROUND_SUMMARY_MS, TARGET_OPTIONS } from './types';

export * from './types';
export {
  announceNeeded,
  autoTarget,
  canPlay,
  canStack,
  cardPoints,
  cardRole,
  handPoints,
  isWild,
  newDeck,
  playableCards,
  resolveTarget,
  sortHand,
  suitNeeded,
} from './rules';

/** Error code for a play, or null if it is legal. `a` is untrusted. */
function playError(s: DcState, i: number, a: Partial<PlayAction>): string | null {
  if (s.phase !== 'play' || s.turn !== i) return 'not_your_turn';
  if (typeof a.card !== 'string') return 'malformed';
  const hand = s.players[i].hand;
  const card = hand.find((c) => c.id === a.card);
  if (!card) return 'not_in_hand';
  if (s.drawn !== null && card.id !== s.drawn) return 'only_drawn_card';
  if (s.penalty) {
    if (!canStack(card, s.penalty.role)) return 'answer_or_draw';
  } else if (!canPlay(card, topCard(s), s.suit)) return 'cannot_play';
  // null counts as "not given", as JSON clients may send it.
  if (a.suit != null) {
    if (!(SUITS as readonly unknown[]).includes(a.suit) || !isWild(card)) return 'bad_suit';
  } else if (suitNeeded(card, hand.length)) {
    return 'choose_suit';
  }
  if (a.announce != null && typeof a.announce !== 'boolean') return 'malformed';
  if (a.announce && !announceNeeded(hand.length)) return 'cannot_announce';
  return null;
}

/**
 * "Dernière carte": get rid of all your cards by following the suit or the
 * rank of the top card. Jacks skip, Queens reverse, Kings make the next
 * player draw two, Aces change the suit, Jokers change it too and make the
 * next player draw four. Say "Dernière carte !" when one card is left, or
 * draw two.
 */
export const derniereCarte: GameDefinition<DcState, DcAction, DcEvent, DcView, DcConfig> = {
  id: GAME_ID,
  minPlayers: 2,
  maxPlayers: 8,
  defaultConfig: { target: DEFAULT_TARGET, stacking: false },

  sanitizeConfig(raw) {
    const c = (raw as Partial<DcConfig> | null) ?? {};
    return {
      target: (TARGET_OPTIONS as readonly unknown[]).includes(c.target) ? (c.target as TargetChoice) : DEFAULT_TARGET,
      stacking: c.stacking === true,
    };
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
    switch (a.type) {
      case 'play':
        return playError(s, i, a as Partial<PlayAction>);
      case 'draw':
        if (s.phase !== 'play' || s.turn !== i) return 'not_your_turn';
        return s.drawn === null ? null : 'already_drew';
      case 'pass':
        if (s.phase !== 'play' || s.turn !== i) return 'not_your_turn';
        return s.drawn === null ? 'cannot_pass' : null;
      case 'next':
        return s.phase === 'roundEnd' && !s.ready.includes(seat) ? null : 'not_now';
      default:
        return 'malformed';
    }
  },

  apply(s, seat, action, ctx) {
    const i = indexOf(s, seat);
    switch (action.type) {
      case 'play':
        return play(s, i, action, ctx);
      case 'draw':
        return draw(s, i, ctx);
      case 'pass':
        return pass(s, i, ctx);
      case 'next':
        return markReady(s, seat, ctx);
    }
  },

  view(s, viewer) {
    const me = s.players.find((p) => p.seat === viewer);
    const top = topCard(s);
    const current = s.turn === null ? null : s.players[s.turn];
    const myTurn = !!me && me === current && s.phase === 'play';
    // Hands are shown from the moment someone goes out, so the round end can show what each one held.
    const shown = s.out !== null;
    return {
      config: s.config,
      target: s.target,
      penalty: s.penalty,
      players: s.players.map((p) => ({
        seat: p.seat,
        cards: p.hand.length,
        total: p.total,
        roundScore: p.roundScore,
        announced: p.announced,
        revealed: shown ? sortHand(p.hand) : null,
      })),
      hand: me ? sortHand(me.hand) : [],
      playable: myTurn ? playableCards(me.hand, top, s.suit, s.drawn, s.penalty).map((c) => c.id) : [],
      top,
      discardCount: s.discard.length,
      suit: s.suit,
      direction: s.direction,
      deckCount: s.deck.length,
      round: s.round,
      dealer: s.players[s.dealer].seat,
      turn: current?.seat ?? null,
      drawn: s.drawn !== null && current ? { seat: current.seat, card: current === me ? (current.hand.find((c) => c.id === s.drawn) ?? null) : null } : null,
      roundWinner: s.out === null ? null : s.players[s.out].seat,
      phase: s.phase,
      ready: s.ready,
      winners: s.winners,
    };
  },

  // A card going into a hand is only shown to that hand's owner.
  redactEvent: (e, viewer) => (e.type === 'draw' && e.seat !== viewer ? { ...e, card: null } : e),

  bot: botAction,

  timeLimit: (s) => (s.phase === 'roundEnd' ? ROUND_SUMMARY_MS : null),

  // Dealing 7 cards to up to 8 players must stay short; plays and effects long enough to follow.
  eventDuration(e) {
    switch (e.type) {
      case 'draw':
        return e.source === 'deal' ? 140 : e.source === 'draw' ? 700 : 450;
      case 'play':
        return 800;
      case 'turnUp':
        return 800;
      case 'putBack':
        return 700;
      case 'skip':
        // After a +2/+4 the cards already flew: the lost turn only needs a short mark.
        return e.cause === 'draw2' || e.cause === 'draw4' ? 600 : 1100;
      case 'reverse':
        return 1100;
      case 'stack':
        return 1000;
      case 'suit':
      case 'announce':
      case 'forgot':
        return 1200;
      case 'pass':
        return 600;
      case 'reshuffle':
        return 1200;
      case 'roundStart':
        return 600;
      case 'roundEnd':
      case 'gameEnd':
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
