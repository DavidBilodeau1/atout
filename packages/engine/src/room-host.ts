import type { BotLevel, GameDefinition, SeatId, Step } from './game';
import { runAction, runStart } from './game';
import type { Random } from './random';
import { pick, randomInt } from './random';
import type { ClientMsg, Countdown, ErrorCode, RoomConfig, RoomMeta, RoomStatus, SeatMeta, ServerMsg } from './protocol';
import { AVATAR_COLOR_COUNT, AVATAR_EMOJIS, DEFAULT_PUBLIC_SIZE, NAME_MAX_LENGTH, PROTOCOL_VERSION, PUBLIC_FILL_MS, cleanName } from './protocol';

/**
 * Transport-agnostic room: lobby, seats, bots, turn timers and the game itself.
 * The Cloudflare Durable Object wraps it with WebSockets for online rooms, and
 * the app wraps it in-process for solo games, so both behave the same.
 *
 * The host never reads the clock or schedules anything by itself: the
 * transport calls `tick()` at (or after) `nextWakeAt()`.
 */
export interface HostDeps {
  now(): number;
  random: Random;
  /** Delivers a message to every live connection of `seat`. */
  send(seat: SeatId, msg: ServerMsg): void;
  /** Closes every live connection of `seat` (kicked or left). */
  drop?(seat: SeatId): void;
}

interface SeatRecord extends SeatMeta {
  /** Secret the client proves its identity with; never sent to anyone. */
  token: string | null;
  /** `seq` at which an action was last applied for this seat (by them, a timer or a bot). */
  acted?: number;
}

interface Timer {
  at: number;
  seat: SeatId;
  /** bot: a bot plays; grace: a disconnected human is auto-played; turn: visible turn timer. */
  kind: 'bot' | 'grace' | 'turn';
  total?: number;
}

export interface RoomSnapshot {
  v: 1;
  code: string;
  gameId: string;
  status: RoomStatus;
  host: SeatId | null;
  seats: SeatRecord[];
  config: RoomConfig;
  game: unknown | null;
  seq: number;
  timers: Timer[];
  nextSeat: number;
  lastActivity: number;
  /** The room is or was public: humans' names are never sent. */
  aliases?: boolean;
  /** Public lobby: when it opened to quick match. */
  openedAt?: number | null;
  /** Public lobby: when bots take the empty seats. */
  fillAt?: number | null;
  /** Public lobby, table complete: when the game starts by itself. */
  startAt?: number | null;
}

/** What quick match needs to know about an open public table. Nothing about the players. */
export interface Listing {
  gameId: string;
  seats: number;
  size: number;
  openedAt: number;
}

export type HelloResult = { ok: true; seat: SeatId } | { ok: false; code: ErrorCode };

export const BOT_NAMES = ['Margo', 'Léon', 'Zoé', 'Hugo', 'Nina', 'Oscar', 'Lina', 'Félix', 'Rosa', 'Victor', 'Jade', 'Arthur'];
export const DISCONNECT_GRACE_MS = 10_000;
/** A bot "thinks" this long (after the animations), so people can follow the table. */
const BOT_THINK_MS: [number, number] = [1400, 2400];
const DEFAULT_EVENT_MS = 450;
const EMOTE_COOLDOWN_MS = 800;
/** A complete public table starts after this pause, so everyone sees who sat down. */
const PUBLIC_START_MS = 1500;
/** A public table just opened (its creator still connecting) is listed even with nobody connected yet. */
const LISTING_GRACE_MS = 15_000;

/** Public table size: the default, within the game's limits. */
function defaultSize(def: GameDefinition): number {
  return Math.min(def.maxPlayers, Math.max(def.minPlayers, DEFAULT_PUBLIC_SIZE));
}

export class RoomHost {
  private lastEmote = new Map<SeatId, number>();

  private constructor(
    readonly def: GameDefinition,
    private s: RoomSnapshot,
    private deps: HostDeps,
  ) {}

  static create(def: GameDefinition, code: string, deps: HostDeps): RoomHost {
    return new RoomHost(
      def,
      {
        v: 1,
        code,
        gameId: def.id,
        status: 'lobby',
        host: null,
        seats: [],
        config: { turnSeconds: null, game: def.sanitizeConfig(def.defaultConfig), public: false, size: defaultSize(def) },
        game: null,
        seq: 0,
        timers: [],
        nextSeat: 0,
        lastActivity: deps.now(),
      },
      deps,
    );
  }

  static restore(def: GameDefinition, snapshot: RoomSnapshot, deps: HostDeps): RoomHost {
    // Rooms saved before public tables existed.
    const saved: Partial<RoomConfig> = snapshot.config;
    snapshot.config = { ...snapshot.config, public: saved.public ?? false, size: saved.size ?? defaultSize(def) };
    return new RoomHost(def, snapshot, deps);
  }

  /** Plain data; store it to survive restarts and pass it to `restore`. */
  snapshot(): RoomSnapshot {
    return this.s;
  }

  get code() {
    return this.s.code;
  }

  get status() {
    return this.s.status;
  }

  get lastActivity() {
    return this.s.lastActivity;
  }

  connectedHumans(): number {
    return this.s.seats.filter((x) => !x.bot && x.connected).length;
  }

  /** Humans still part of the room (connected or not), i.e. not gone for good. */
  activeHumans(): number {
    return this.s.seats.filter((x) => !x.bot && !x.left).length;
  }

  meta(): RoomMeta {
    const aliases = !!this.s.aliases;
    const fillAt = this.openLobby() ? this.s.fillAt : null;
    return {
      code: this.s.code,
      gameId: this.s.gameId,
      status: this.s.status,
      host: this.effectiveHost(),
      // Once public, a human's name never leaves the server: apps show their avatar's alias.
      seats: this.s.seats.map(({ token: _token, acted: _acted, ...seat }) => (aliases && !seat.bot ? { ...seat, name: '' } : seat)),
      config: this.s.config,
      aliases,
      fillInMs: fillAt != null ? Math.max(0, fillAt - this.deps.now()) : null,
    };
  }

  /** For quick match: this table while it is public, in the lobby and has a free seat; otherwise null. */
  listing(): Listing | null {
    if (!this.openLobby() || this.s.startAt != null || this.s.seats.length >= this.s.config.size) return null;
    const openedAt = this.s.openedAt ?? this.s.lastActivity;
    if (this.connectedHumans() === 0 && this.deps.now() - openedAt >= LISTING_GRACE_MS) return null;
    return { gameId: this.s.gameId, seats: this.s.seats.length, size: this.s.config.size, openedAt };
  }

  /** Opens the room to quick match (a table quick match just created). */
  openPublic(): void {
    this.setPublic(true);
  }

  /**
   * First message of every connection. On success, `bind` is called with the
   * seat (so the transport can route messages to this connection), then the
   * seat is sent a welcome.
   */
  hello(msg: Extract<ClientMsg, { t: 'hello' }>, bind?: (seat: SeatId) => void): HelloResult {
    if (msg.proto !== PROTOCOL_VERSION) return { ok: false, code: 'version' };
    const name = cleanName(msg.name) || '?';
    let joined = false;
    let seat = this.s.seats.find((x) => !x.bot && x.token === msg.token);
    if (seat) {
      seat.connected = true;
      seat.left = false;
      seat.name = this.uniqueName(name, seat.id);
      seat.avatar = msg.avatar;
    } else {
      if (this.s.status !== 'lobby') return { ok: false, code: 'in_progress' };
      if (this.s.seats.length >= this.def.maxPlayers) return { ok: false, code: 'room_full' };
      if (this.openLobby() && (this.s.seats.length >= this.s.config.size || this.s.startAt != null)) return { ok: false, code: 'room_full' };
      joined = true;
      seat = {
        id: `s${this.s.nextSeat++}`,
        token: msg.token,
        name: this.uniqueName(name, null),
        avatar: msg.avatar,
        bot: false,
        connected: true,
        left: false,
      };
      this.s.seats.push(seat);
      if (!this.s.seats.some((x) => x.id === this.s.host && !x.bot)) this.s.host = seat.id;
    }
    this.touch();
    // Someone new at a public table: the bots wait another 30 s. Someone back at
    // one whose timers ran out while nobody was there: they start again.
    const open = this.openLobby();
    const restart = open && !joined && this.s.fillAt == null && this.s.startAt == null;
    if (open && (joined || restart)) this.s.fillAt = this.deps.now() + PUBLIC_FILL_MS;
    this.reschedule(0, false);
    bind?.(seat.id);
    this.deps.send(seat.id, {
      t: 'welcome',
      you: seat.id,
      meta: this.meta(),
      seq: this.s.seq,
      view: this.s.game ? this.def.view(this.s.game, seat.id) : null,
      timers: this.countdowns(),
    });
    this.broadcastMeta(seat.id);
    this.broadcastTimers(seat.id);
    if (joined || restart) this.checkComplete();
    return { ok: true, seat: seat.id };
  }

  /** Two "David" at the table become "David" and "David 2". */
  private uniqueName(name: string, self: SeatId | null): string {
    const taken = new Set(this.s.seats.filter((x) => x.id !== self).map((x) => x.name.toLocaleLowerCase()));
    if (!taken.has(name.toLocaleLowerCase())) return name;
    for (let n = 2; ; n++) {
      const suffix = ` ${n}`;
      const candidate =
        Array.from(name)
          .slice(0, NAME_MAX_LENGTH - suffix.length)
          .join('')
          .trimEnd() + suffix;
      if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
    }
  }

  /** The connection of `seat` closed (network loss, app killed…). The seat is kept. */
  disconnected(seatId: SeatId): void {
    const seat = this.seat(seatId);
    if (!seat || seat.bot || !seat.connected) return;
    seat.connected = false;
    this.reschedule(0, false);
    this.broadcastMeta();
    this.broadcastTimers();
  }

  handle(seatId: SeatId, msg: ClientMsg): void {
    const seat = this.seat(seatId);
    if (!seat || seat.bot) return;
    if (msg.t !== 'ping') this.touch();
    const isHost = this.effectiveHost() === seatId;
    const fail = (code: ErrorCode, detail?: string) => this.deps.send(seatId, { t: 'error', code, detail });

    switch (msg.t) {
      case 'hello':
        return;
      case 'ping':
        return this.deps.send(seatId, { t: 'pong' });
      case 'emote': {
        const now = this.deps.now();
        if (now - (this.lastEmote.get(seatId) ?? 0) < EMOTE_COOLDOWN_MS) return;
        this.lastEmote.set(seatId, now);
        return this.broadcast({ t: 'emote', seat: seatId, emoji: msg.emoji });
      }
      case 'leave':
        return this.leave(seatId);
      case 'act':
        if (this.s.status !== 'playing' || !this.s.game) return fail('wrong_state');
        // `seq` is the state the player saw. Several players may act on the same
        // state (e.g. "ready" after a round), but a seat may not act twice on it:
        // that would be a double tap, or a timer that already played for them.
        if (msg.seq > this.s.seq || (seat.acted ?? -1) >= msg.seq) return fail('stale');
        {
          const err = this.def.validate(this.s.game, seatId, msg.action);
          if (err) return fail('invalid_action', err);
        }
        return this.applyAction(seatId, msg.action);
    }

    // Everything below is for the host only.
    if (!isHost) return fail('not_host');
    switch (msg.t) {
      case 'start':
        if (this.s.status !== 'lobby') return fail('wrong_state');
        if (this.s.seats.length < this.def.minPlayers) return fail('not_enough_players');
        return this.startGame();
      case 'rematch':
        if (this.s.status !== 'finished') return fail('wrong_state');
        this.s.seats = this.s.seats.filter((x) => !x.left);
        if (this.s.seats.length < this.def.minPlayers) {
          this.s.status = 'lobby';
          this.s.game = null;
          if (this.s.config.public) this.s.fillAt = this.deps.now() + PUBLIC_FILL_MS;
          return this.broadcastMeta();
        }
        return this.startGame();
      case 'config':
        if (this.s.status !== 'lobby') return fail('wrong_state');
        if (msg.config.turnSeconds !== undefined) this.s.config.turnSeconds = msg.config.turnSeconds;
        if (msg.config.game) {
          this.s.config.game = this.def.sanitizeConfig({ ...this.s.config.game, ...msg.config.game });
        }
        if (msg.config.size !== undefined) {
          // Never fewer seats than people already seated.
          const least = Math.max(this.def.minPlayers, this.s.seats.length);
          this.s.config.size = Math.min(this.def.maxPlayers, Math.max(least, msg.config.size));
        }
        if (msg.config.public !== undefined) this.setPublic(msg.config.public);
        this.broadcastMeta();
        return this.checkComplete();
      case 'addBot':
        if (this.s.status !== 'lobby') return fail('wrong_state');
        if (this.s.seats.length >= this.def.maxPlayers) return fail('room_full');
        if (this.openLobby() && this.s.seats.length >= this.s.config.size) return fail('room_full');
        this.addBot(msg.level ?? 'normal');
        this.broadcastMeta();
        return this.checkComplete();
      case 'kick': {
        if (this.s.status !== 'lobby') return fail('wrong_state');
        const target = this.seat(msg.seat);
        if (!target || target.id === seatId) return;
        this.s.seats = this.s.seats.filter((x) => x.id !== target.id);
        if (!target.bot) {
          this.deps.send(target.id, { t: 'kicked' });
          this.deps.drop?.(target.id);
        }
        return this.broadcastMeta();
      }
    }
  }

  /** Runs every timer that is due. Call it when `nextWakeAt()` is reached. */
  tick(): void {
    const now = this.deps.now();
    if (this.s.status === 'lobby') return this.tickLobby(now);
    for (let guard = 0; guard < 64; guard++) {
      if (this.s.status !== 'playing' || !this.s.game) return;
      const due = this.s.timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)[0];
      if (!due) return;
      const seat = this.seat(due.seat);
      const game = this.s.game;
      if (!seat || !this.def.awaiting(game).includes(due.seat)) {
        this.s.timers = this.s.timers.filter((t) => t !== due);
        continue;
      }
      const level: BotLevel = seat.bot ? (seat.botLevel ?? 'normal') : 'normal';
      // A human still at the table who let the clock run out: the game may say what that means.
      const timedOut = due.kind === 'bot' ? null : (this.def.timeoutAction?.(game, due.seat) ?? null);
      const action = timedOut ?? this.def.bot(game, due.seat, level, this.deps.random);
      const err = this.def.validate(game, due.seat, action);
      if (err) {
        // A bot must never stall the table: drop the timer and surface the bug.
        this.s.timers = this.s.timers.filter((t) => t !== due);
        throw new Error(`Bot for ${this.def.id} chose an invalid action (${err}): ${JSON.stringify(action)}`);
      }
      this.applyAction(due.seat, action);
    }
  }

  nextWakeAt(): number | null {
    const times = this.s.timers.map((t) => t.at);
    if (this.openLobby()) for (const at of [this.s.fillAt, this.s.startAt]) if (at != null) times.push(at);
    return times.length ? Math.min(...times) : null;
  }

  // ───────────────────────────── internals ─────────────────────────────

  private seat(id: SeatId) {
    return this.s.seats.find((x) => x.id === id);
  }

  private touch() {
    this.s.lastActivity = this.deps.now();
  }

  /** A public table still waiting for players. */
  private openLobby(): boolean {
    return this.s.status === 'lobby' && this.s.config.public;
  }

  private setPublic(on: boolean) {
    if (on === this.s.config.public) return;
    this.s.config.public = on;
    if (on) {
      // From now on, names stay hidden in this room, even if it goes private again.
      this.s.aliases = true;
      this.s.openedAt = this.deps.now();
      this.s.fillAt = this.deps.now() + PUBLIC_FILL_MS;
    } else {
      this.s.openedAt = null;
      this.s.fillAt = null;
      this.s.startAt = null;
    }
  }

  /** A public table with every seat taken starts by itself, after a short pause. */
  private checkComplete() {
    if (!this.openLobby() || this.s.startAt != null || this.s.seats.length < this.s.config.size) return;
    this.s.fillAt = null;
    this.s.startAt = this.deps.now() + PUBLIC_START_MS;
    this.broadcastMeta();
  }

  /** Public lobby timers: bots take the empty seats, then the game starts. */
  private tickLobby(now: number) {
    if (!this.s.config.public) return;
    if (this.s.startAt != null && this.s.startAt <= now) {
      this.s.startAt = null;
      // Nobody left to play with: the room will expire on its own.
      if (this.connectedHumans() === 0) return;
      while (this.s.seats.length < Math.max(this.s.config.size, this.def.minPlayers)) this.addBot('normal');
      return this.startGame();
    }
    if (this.s.fillAt != null && this.s.fillAt <= now) {
      this.s.fillAt = null;
      if (this.connectedHumans() === 0) return;
      while (this.s.seats.length < this.s.config.size) this.addBot('normal');
      this.broadcastMeta();
      this.checkComplete();
    }
  }

  /** The chosen host while connected; otherwise the first connected human acts as host. */
  private effectiveHost(): SeatId | null {
    const humans = this.s.seats.filter((x) => !x.bot && !x.left);
    const chosen = humans.find((x) => x.id === this.s.host);
    if (chosen?.connected) return chosen.id;
    return humans.find((x) => x.connected)?.id ?? chosen?.id ?? null;
  }

  private leave(seatId: SeatId) {
    const seat = this.seat(seatId);
    if (!seat) return;
    if (this.s.status === 'lobby') {
      this.s.seats = this.s.seats.filter((x) => x.id !== seatId);
    } else {
      seat.left = true;
      seat.connected = false;
    }
    if (this.s.host === seatId) {
      this.s.host = this.s.seats.find((x) => !x.bot && !x.left && x.id !== seatId)?.id ?? null;
    }
    this.deps.drop?.(seatId);
    this.reschedule(0, false);
    this.broadcastMeta();
    this.broadcastTimers();
  }

  private addBot(level: BotLevel) {
    const usedNames = new Set(this.s.seats.map((x) => x.name));
    const usedEmojis = new Set(this.s.seats.map((x) => x.avatar.emoji));
    const names = BOT_NAMES.filter((n) => !usedNames.has(n));
    const emojis = AVATAR_EMOJIS.filter((e) => !usedEmojis.has(e));
    this.s.seats.push({
      id: `s${this.s.nextSeat++}`,
      token: null,
      name: names.length ? pick(names, this.deps.random) : `Bot ${this.s.nextSeat}`,
      avatar: {
        emoji: pick(emojis.length ? emojis : AVATAR_EMOJIS, this.deps.random),
        color: randomInt(this.deps.random, AVATAR_COLOR_COUNT),
      },
      bot: true,
      botLevel: level,
      connected: true,
      left: false,
    });
  }

  private startGame() {
    this.s.fillAt = null;
    this.s.startAt = null;
    const config = this.def.sanitizeConfig(this.s.config.game);
    const initial = this.def.setup(
      this.s.seats.map((x) => x.id),
      config,
      this.deps.random,
    );
    this.s.status = 'playing';
    this.s.game = initial;
    for (const seat of this.s.seats) delete seat.acted;
    this.broadcastMeta();
    const { state, steps } = runStart(this.def, initial, this.deps.random);
    this.commit(state, steps);
  }

  private applyAction(seatId: SeatId, action: unknown) {
    const seat = this.seat(seatId);
    if (seat) seat.acted = this.s.seq;
    const { state, steps } = runAction(this.def, this.s.game, seatId, action, this.deps.random);
    this.commit(state, steps);
  }

  private commit(state: unknown, steps: Step<unknown, unknown>[]) {
    this.s.game = state;
    this.s.seq++;
    const animMs = steps.reduce((sum, st) => sum + (this.def.eventDuration?.(st.event) ?? DEFAULT_EVENT_MS), 0);
    const over = this.def.isOver(state);
    if (over) {
      this.s.status = 'finished';
      this.s.timers = [];
    } else {
      this.reschedule(animMs, true);
    }
    const timers = this.countdowns();
    for (const seat of this.s.seats) {
      if (seat.bot || !seat.connected) continue;
      const redact = this.def.redactEvent;
      this.deps.send(seat.id, {
        t: 'steps',
        seq: this.s.seq,
        steps: steps.map((st) => ({
          event: redact ? redact(st.event, seat.id) : st.event,
          view: this.def.view(st.state, seat.id),
        })),
        view: this.def.view(state, seat.id),
        timers,
      });
    }
    if (over) this.broadcastMeta();
  }

  /**
   * Recomputes who gets a timer. `reset` after the game moved on; otherwise
   * timers that still fit (same seat, same kind) are kept as they are.
   */
  private reschedule(animMs: number, reset: boolean) {
    const game = this.s.game;
    if (this.s.status !== 'playing' || !game || this.connectedHumans() === 0) {
      // Nobody is watching: pause the table until someone comes back.
      this.s.timers = [];
      return;
    }
    const base = this.deps.now() + animMs;
    const previous = reset ? [] : this.s.timers;
    const timers: Timer[] = [];
    for (const seatId of this.def.awaiting(game)) {
      const seat = this.seat(seatId);
      if (!seat) continue;
      const kind: Timer['kind'] = seat.bot || seat.left ? 'bot' : seat.connected ? 'turn' : 'grace';
      const kept = previous.find((t) => t.seat === seatId && t.kind === kind);
      if (kept) {
        timers.push(kept);
      } else if (kind === 'bot') {
        const [min, max] = BOT_THINK_MS;
        timers.push({ seat: seatId, kind, at: base + min + randomInt(this.deps.random, max - min) });
      } else if (kind === 'grace') {
        // A game's own short limit (a 4 s window) isn't stretched for someone offline.
        const own = this.def.timeLimit?.(game, seatId) ?? null;
        timers.push({ seat: seatId, kind, at: base + Math.min(DISCONNECT_GRACE_MS, own ?? DISCONNECT_GRACE_MS) });
      } else {
        const limit = this.def.timeLimit?.(game, seatId) ?? (this.s.config.turnSeconds ? this.s.config.turnSeconds * 1000 : null);
        if (limit) timers.push({ seat: seatId, kind, at: base + limit, total: limit });
      }
    }
    this.s.timers = timers;
  }

  private countdowns(): Countdown[] {
    const now = this.deps.now();
    return this.s.timers.filter((t) => t.kind === 'turn').map((t) => ({ seat: t.seat, ms: Math.max(0, t.at - now), total: t.total ?? 0 }));
  }

  private broadcast(msg: ServerMsg, except?: SeatId) {
    for (const seat of this.s.seats) {
      if (!seat.bot && seat.connected && seat.id !== except) this.deps.send(seat.id, msg);
    }
  }

  private broadcastMeta(except?: SeatId) {
    this.broadcast({ t: 'meta', meta: this.meta() }, except);
  }

  private broadcastTimers(except?: SeatId) {
    if (this.s.status === 'playing') this.broadcast({ t: 'timers', timers: this.countdowns() }, except);
  }
}
