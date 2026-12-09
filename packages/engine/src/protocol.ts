import type { BotLevel, SeatId } from './game';
import { BOT_LEVELS } from './game';

/** Bump when client and server can no longer talk to each other. */
export const PROTOCOL_VERSION = 1;

export const AVATAR_EMOJIS = [
  '🦊',
  '🐼',
  '🐸',
  '🐯',
  '🦁',
  '🐨',
  '🐙',
  '🦉',
  '🐧',
  '🐢',
  '🦄',
  '🐝',
  '🐳',
  '🦋',
  '🐰',
  '🐻',
  '🐶',
  '🐱',
  '🦖',
  '🐲',
  '🦩',
  '🦔',
  '🐞',
  '🦜',
] as const;
export const AVATAR_COLOR_COUNT = 10;

export const EMOTES = ['👍', '😂', '😱', '🔥', '😭', '🎉', '😏', '🙏'] as const;

export const NAME_MAX_LENGTH = 16;
export const TURN_SECONDS_OPTIONS = [null, 20, 45] as const;

/** A public table waits this long for someone new, then bots take the empty seats and the game starts. */
export const PUBLIC_FILL_MS = 30_000;
/** Size of a public table until its host picks another (capped by the game). */
export const DEFAULT_PUBLIC_SIZE = 4;

export interface Avatar {
  emoji: string;
  /** Index into the app's avatar palette. */
  color: number;
}

export interface SeatMeta {
  id: SeatId;
  name: string;
  avatar: Avatar;
  bot: boolean;
  botLevel?: BotLevel;
  /** Has a live connection (always true for bots). */
  connected: boolean;
  /** A human who left during the game; a bot now plays for them. */
  left: boolean;
}

export interface RoomConfig {
  /** Time limit per decision, or null for none. */
  turnSeconds: number | null;
  /** Options of the game itself; each game sanitizes its own. */
  game: Record<string, unknown>;
  /** Open to quick match: strangers may be sent here. */
  public: boolean;
  /** Seats of a public table: when they are all taken, the game starts. */
  size: number;
}

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export interface RoomMeta {
  code: string;
  gameId: string;
  status: RoomStatus;
  /** Seat allowed to change options, add bots and start. */
  host: SeatId | null;
  /**
   * Seats. Once a room has been public, humans' names are never sent (empty):
   * each app names them after their avatar (see `aliasOf`), so nothing a
   * player typed reaches a stranger.
   */
  seats: SeatMeta[];
  config: RoomConfig;
  /** Names are hidden (the room is or was public). */
  aliases: boolean;
  /** Public table in the lobby: bots fill the empty seats in this many ms (from when the message was sent). */
  fillInMs: number | null;
}

/** A visible turn timer: `ms` left (from when the message was sent) out of `total`. */
export interface Countdown {
  seat: SeatId;
  ms: number;
  total: number;
}

export interface StepMsg {
  event: unknown;
  view: unknown;
}

export type ClientMsg =
  | { t: 'hello'; proto: number; token: string; name: string; avatar: Avatar }
  | { t: 'start' }
  | { t: 'config'; config: Partial<RoomConfig> }
  | { t: 'addBot'; level?: BotLevel }
  | { t: 'kick'; seat: SeatId }
  | { t: 'act'; action: unknown; seq: number }
  | { t: 'rematch' }
  | { t: 'leave' }
  | { t: 'emote'; emoji: string }
  | { t: 'ping' };

export type ErrorCode =
  'bad_message' | 'version' | 'not_found' | 'room_full' | 'in_progress' | 'not_host' | 'not_enough_players' | 'invalid_action' | 'stale' | 'wrong_state';

export type ServerMsg =
  | { t: 'welcome'; you: SeatId; meta: RoomMeta; seq: number; view: unknown | null; timers: Countdown[] }
  | { t: 'meta'; meta: RoomMeta }
  /** Game progressed: animate `steps` in order, then settle on `view` (the current state). */
  | { t: 'steps'; seq: number; steps: StepMsg[]; view: unknown; timers: Countdown[] }
  | { t: 'timers'; timers: Countdown[] }
  | { t: 'emote'; seat: SeatId; emoji: string }
  | { t: 'error'; code: ErrorCode; detail?: string }
  | { t: 'kicked' }
  | { t: 'pong' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

export function isValidAvatar(v: unknown): v is Avatar {
  return (
    isObj(v) &&
    typeof v.emoji === 'string' &&
    (AVATAR_EMOJIS as readonly string[]).includes(v.emoji) &&
    Number.isInteger(v.color) &&
    (v.color as number) >= 0 &&
    (v.color as number) < AVATAR_COLOR_COUNT
  );
}

// Control characters, zero-width characters and bidirectional overrides.
const CONTROL_CHARS = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]', 'g');

/** Trims, removes control characters and caps the length. Returns '' if nothing is left. */
export function cleanName(raw: string): string {
  return Array.from(raw.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX_LENGTH).join('').trim();
}

/** Validates the shape of an untrusted client message. Returns null if malformed. */
export function parseClientMsg(raw: unknown): ClientMsg | null {
  if (!isObj(raw) || typeof raw.t !== 'string') return null;
  switch (raw.t) {
    case 'hello':
      return typeof raw.proto === 'number' && isStr(raw.token, 64) && raw.token.length >= 16 && isStr(raw.name, 64) && isValidAvatar(raw.avatar)
        ? { t: 'hello', proto: raw.proto, token: raw.token, name: raw.name, avatar: raw.avatar }
        : null;
    case 'start':
    case 'rematch':
    case 'leave':
    case 'ping':
      return { t: raw.t };
    case 'config': {
      if (!isObj(raw.config)) return null;
      const config: Partial<RoomConfig> = {};
      if ('turnSeconds' in raw.config) {
        const ts = raw.config.turnSeconds;
        if (!(TURN_SECONDS_OPTIONS as readonly unknown[]).includes(ts)) return null;
        config.turnSeconds = ts as number | null;
      }
      if ('game' in raw.config) {
        if (!isObj(raw.config.game)) return null;
        config.game = raw.config.game;
      }
      if ('public' in raw.config) {
        if (typeof raw.config.public !== 'boolean') return null;
        config.public = raw.config.public;
      }
      if ('size' in raw.config) {
        if (!Number.isInteger(raw.config.size)) return null;
        config.size = raw.config.size as number;
      }
      return { t: 'config', config };
    }
    case 'addBot':
      if (raw.level !== undefined && !BOT_LEVELS.includes(raw.level as BotLevel)) return null;
      return { t: 'addBot', level: raw.level as BotLevel | undefined };
    case 'kick':
      return isStr(raw.seat, 16) ? { t: 'kick', seat: raw.seat } : null;
    case 'act':
      return typeof raw.seq === 'number' && 'action' in raw ? { t: 'act', action: raw.action, seq: raw.seq } : null;
    case 'emote':
      return (EMOTES as readonly unknown[]).includes(raw.emoji) ? { t: 'emote', emoji: raw.emoji as string } : null;
    default:
      return null;
  }
}

/** Room codes: 4 consonants (no vowels, so no accidental words), easy to read aloud and type. */
export const ROOM_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const ROOM_CODE_LENGTH = 4;

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '');
}

export function isValidRoomCode(code: string): boolean {
  return code.length === ROOM_CODE_LENGTH && [...code].every((c) => ROOM_CODE_ALPHABET.includes(c));
}

export function randomRoomCode(random: () => number): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * The name a human goes by in a room that is or was public: their avatar's
 * animal and colour ("Renard corail"), numbered when two look alike. Indexes
 * into AVATAR_EMOJIS and the avatar palette; each app words them.
 */
export function aliasOf(seat: Pick<SeatMeta, 'id' | 'avatar'>, seats: readonly Pick<SeatMeta, 'id' | 'avatar' | 'bot'>[]): { animal: number; color: number; n: number } {
  const same = seats.filter((x) => !x.bot && x.avatar.emoji === seat.avatar.emoji && x.avatar.color === seat.avatar.color);
  const k = same.findIndex((x) => x.id === seat.id);
  return {
    animal: Math.max(0, (AVATAR_EMOJIS as readonly string[]).indexOf(seat.avatar.emoji)),
    color: seat.avatar.color,
    n: same.length > 1 && k > 0 ? k + 1 : 0,
  };
}
