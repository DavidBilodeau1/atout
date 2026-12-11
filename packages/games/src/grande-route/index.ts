import type { GameDefinition } from '@atout/engine';
import { placesByScore } from '@atout/engine';
import { botAction } from './bot';
import {
  blockedPlays,
  canCoup,
  counterPass,
  counterSeats,
  coup,
  createState,
  deckSize,
  discard,
  extend,
  indexOf,
  isLimited,
  isRolling,
  kmOf,
  legalPlays,
  markReady,
  play,
  playError,
  sortHand,
  startHand,
  stop,
  teamsActive,
  topOf,
  twoHundredsOf,
} from './rules';
import type { GrAction, GrConfig, GrEvent, GrState, GrTeam, GrTeamView, GrView, TargetChoice } from './types';
import { COUNTER_MS, DEFAULT_TARGET, EXTENSION_MS, GAME_ID, HAND_SUMMARY_MS, TARGET_OPTIONS } from './types';

export * from './types';
export {
  blockedPlays,
  HAND_ORDER,
  HAZARD_FOR,
  attackError,
  canCoup,
  canProgress,
  cardType,
  counterSafety,
  deckSize,
  hasSafety,
  isLimited,
  isRolling,
  kmOf,
  legalPlays,
  newDeck,
  playError,
  routeKey,
  scoreSide,
  sortHand,
  tableRules,
  teamsActive,
  topKey,
  twoHundredsOf,
} from './rules';
export type { TableRules } from './rules';

function teamView(t: GrTeam): GrTeamView {
  return {
    id: t.id,
    seats: t.seats,
    battle: topOf(t.battle),
    speed: topOf(t.speed),
    distance: t.distance,
    km: kmOf(t),
    twoHundreds: twoHundredsOf(t),
    safeties: t.safeties,
    rolling: isRolling(t),
    limited: isLimited(t),
    total: t.total,
    handScore: t.handScore,
  };
}

/** Error code for a card played or discarded by player `i`, or null. `a` is untrusted. */
function cardError(s: GrState, i: number, a: Record<string, unknown>): string | null {
  if (s.phase !== 'play' || s.turn !== i) return 'not_your_turn';
  if (typeof a.card !== 'string') return 'malformed';
  const card = s.players[i].hand.find((c) => c.id === a.card);
  if (!card) return 'not_in_hand';
  if (a.type === 'discard') return null;
  // null counts as "not given", as JSON clients may send it.
  let target: number | null = null;
  if (a.target != null) {
    if (typeof a.target !== 'number' || !Number.isInteger(a.target) || a.target < 0 || a.target >= s.teams.length) return 'bad_target';
    target = a.target;
  }
  return playError(s, i, card, target);
}

/**
 * "La Grande Route": be the first side to drive exactly the trip (1000 km, or
 * 700 / 600 km on some tables, which an allonge may stretch to 1000). Distance cards
 * need a green light; hazards (accident, out of fuel, flat tyre, red light,
 * speed limit) stop the other sides until they play the remedy. Safeties
 * protect from a hazard for the whole hand, and played right after that hazard
 * hits ("coup fourré") they send it back and earn 300 points.
 */
export const grandeRoute: GameDefinition<GrState, GrAction, GrEvent, GrView, GrConfig> = {
  id: GAME_ID,
  minPlayers: 2,
  maxPlayers: 6,
  defaultConfig: { target: DEFAULT_TARGET, teams: false },

  sanitizeConfig(raw) {
    const c = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof GrConfig, unknown>>;
    return {
      target: (TARGET_OPTIONS as readonly unknown[]).includes(c.target) ? (c.target as TargetChoice) : DEFAULT_TARGET,
      teams: c.teams === true,
    };
  },

  setup: (seats, config, random) => createState(seats, config, random),

  start: (state, ctx) => startHand(state, ctx),

  awaiting(s) {
    switch (s.phase) {
      case 'handEnd':
        return s.players.filter((p) => !s.ready.includes(p.seat)).map((p) => p.seat);
      case 'counter':
        return counterSeats(s);
      case 'extension':
        return s.decision ? [s.players[s.decision.player].seat] : [];
      case 'play':
        return s.turn === null ? [] : [s.players[s.turn].seat];
      default:
        return [];
    }
  },

  validate(s, seat, raw) {
    if (!raw || typeof raw !== 'object') return 'malformed';
    const a = raw as Record<string, unknown>;
    const i = indexOf(s, seat);
    if (i < 0) return 'not_a_player';
    switch (a.type) {
      case 'play':
      case 'discard':
        return cardError(s, i, a);
      case 'coup':
        if (s.phase !== 'counter' || !counterSeats(s).includes(seat)) return 'not_now';
        return canCoup(s, i) ? null : 'no_safety';
      case 'pass':
        return s.phase === 'counter' && counterSeats(s).includes(seat) ? null : 'not_now';
      case 'extend':
      case 'stop':
        return s.phase === 'extension' && s.decision?.player === i ? null : 'not_now';
      case 'next':
        return s.phase === 'handEnd' && !s.ready.includes(seat) ? null : 'not_now';
      default:
        return 'malformed';
    }
  },

  apply(s, seat, action, ctx) {
    const i = indexOf(s, seat);
    switch (action.type) {
      case 'play':
        return play(s, i, action.card, action.target ?? null, ctx);
      case 'discard':
        return discard(s, i, action.card, ctx);
      case 'coup':
        return coup(s, i, ctx);
      case 'pass':
        return counterPass(s, seat, ctx);
      case 'extend':
        return extend(s, ctx);
      case 'stop':
        return stop(s, ctx);
      case 'next':
        return markReady(s, seat, ctx);
    }
  },

  view(s, viewer) {
    const i = viewer === null ? -1 : indexOf(s, viewer);
    const me = i >= 0 ? s.players[i] : null;
    const c = s.counter;
    const d = s.decision;
    return {
      config: s.config,
      target: s.target,
      trip: s.trip,
      baseTrip: s.baseTrip,
      deckSize: deckSize(s.counts),
      extension: s.extension,
      decision: d ? { team: d.team, seat: s.players[d.player].seat, canExtend: i === d.player } : null,
      teams: teamsActive(s.config, s.players.length),
      sides: s.teams.map(teamView),
      players: s.players.map((p) => ({ seat: p.seat, team: p.team, cards: p.hand.length })),
      hand: me ? sortHand(me.hand) : [],
      mySide: me ? me.team : null,
      playable: me && s.phase === 'play' && s.turn === i ? legalPlays(s, i) : [],
      blocked: me && (s.phase === 'play' || s.phase === 'counter' || s.phase === 'extension') ? blockedPlays(s, i) : [],
      deckCount: s.deck.length,
      discardTop: topOf(s.discard),
      discardCount: s.discard.length,
      handNo: s.handNo,
      dealer: s.players[s.dealer].seat,
      turn: s.turn === null ? null : s.players[s.turn].seat,
      counter: c ? { team: c.team, hazard: c.hazard, canCoup: !!me && canCoup(s, i) } : null,
      deckOut: s.deckOut,
      finished: s.finished,
      phase: s.phase,
      ready: s.ready,
      winners: s.winners,
    };
  },

  // A card going into a hand is only shown to that hand's owner.
  redactEvent: (e, viewer) => (e.type === 'draw' && e.seat !== viewer ? { ...e, card: null } : e),

  bot: botAction,

  // In the pause after an attack, a human who doesn't answer lets it pass (the bot would answer for them);
  // one who doesn't call the allonge stops at the short trip.
  timeoutAction: (s) => (s.phase === 'counter' ? { type: 'pass' } : s.phase === 'extension' ? { type: 'stop' } : null),

  timeLimit: (s) =>
    s.phase === 'counter' ? COUNTER_MS : s.phase === 'extension' ? EXTENSION_MS : s.phase === 'handEnd' ? HAND_SUMMARY_MS : null,

  // Dealing six cards to up to six players stays short; attacks and coups long enough to follow.
  eventDuration(e) {
    switch (e.type) {
      case 'handStart':
        return 600;
      case 'draw':
        return e.source === 'deal' ? 120 : e.source === 'coup' ? 500 : 450;
      case 'play':
        return 800;
      case 'attack':
        return 900;
      case 'coup':
        return 1600;
      case 'noCoup':
        return 250;
      case 'discard':
        return 600;
      case 'again':
        return 900;
      case 'pass':
        return 500;
      case 'deckOut':
        return 1200;
      case 'extend':
        return 1600;
      case 'stalled':
        return 1600;
      case 'trip':
        return 1500;
      case 'handEnd':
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

  standings: (s) => placesByScore(s.players.map((p) => ({ seat: p.seat, score: s.teams[p.team].total }))),
};
