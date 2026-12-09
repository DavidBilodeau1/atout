import { useSyncExternalStore } from 'react';
import type { BotLevel, ErrorCode, GameDefinition, RoomConfig, RoomMeta, SeatId, SeatMeta, ServerMsg, StepMsg } from '@atout/engine';
import type { Connection, ConnStatus } from '@/net/connection';

export interface Timer {
  seat: SeatId;
  endsAt: number;
  total: number;
}

export interface Emote {
  id: number;
  seat: SeatId;
  emoji: string;
}

export interface RoomState {
  conn: ConnStatus;
  /** Why the room can't be shown at all. */
  fatal: ErrorCode | 'kicked' | null;
  you: SeatId | null;
  meta: RoomMeta | null;
  /** The game as currently displayed (may lag behind the server while animating). */
  view: unknown | null;
  /** The view before the current step, to tell what just moved. Null after a resync. */
  prevView: unknown | null;
  /** Event of the step on screen, and a counter that changes with every step. */
  event: unknown | null;
  eventId: number;
  /** Animations are still being played. */
  busy: boolean;
  /** An action was sent and the server hasn't answered yet. */
  pending: boolean;
  timers: Timer[];
  emotes: Emote[];
  /** Public lobby: when bots take the empty seats (local clock), or null. */
  fillEndsAt: number | null;
}

const INITIAL: RoomState = {
  conn: 'connecting',
  fatal: null,
  you: null,
  meta: null,
  view: null,
  prevView: null,
  event: null,
  eventId: 0,
  busy: false,
  pending: false,
  timers: [],
  emotes: [],
  fillEndsAt: null,
};

/**
 * Client side of a room. Plays the server's steps one at a time, each for as
 * long as its animation lasts, so every player sees the story unfold in order.
 */
export class RoomStore {
  private state: RoomState = INITIAL;
  private listeners = new Set<() => void>();
  private stepListeners = new Set<(event: unknown, id: number) => void>();
  private queue: StepMsg[] = [];
  /** How long the last batch from the server takes to play: more than that queued means we fell behind. */
  private batchMs = 0;
  private finalView: unknown = null;
  private stepTimer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;
  private emoteId = 0;
  private stopped = false;

  /** Rules of the game being played, known once the server says which one. */
  private def: GameDefinition | null = null;

  constructor(
    private conn: Connection,
    private resolveGame: (id: string) => GameDefinition | undefined,
    /** Names a human in a room that is or was public (the server sends no names there). */
    private alias: (seat: SeatMeta, seats: readonly SeatMeta[]) => string = () => '?',
  ) {}

  /** The meta as shown: aliases filled in, and the bot countdown on our clock. */
  private withMeta(meta: RoomMeta): Pick<RoomState, 'meta' | 'fillEndsAt'> {
    const seats = meta.aliases ? meta.seats.map((x) => (x.bot ? x : { ...x, name: this.alias(x, meta.seats) })) : meta.seats;
    return { meta: { ...meta, seats }, fillEndsAt: meta.fillInMs == null ? null : Date.now() + meta.fillInMs };
  }

  get local() {
    return this.conn.local;
  }

  connect() {
    this.conn.start(
      (msg) => this.receive(msg),
      (conn) => this.set({ conn }),
    );
  }

  /** Leaving the screen without leaving the room (e.g. app closed). */
  dispose() {
    this.stopped = true;
    if (this.stepTimer) clearTimeout(this.stepTimer);
    this.conn.dispose();
  }

  leave() {
    this.stopped = true;
    if (this.stepTimer) clearTimeout(this.stepTimer);
    this.conn.leave();
  }

  // ─── commands ───

  act(action: unknown) {
    if (this.state.busy || this.state.pending) return;
    this.set({ pending: true });
    this.conn.send({ t: 'act', seq: this.seq, action });
  }

  startGame() {
    this.conn.send({ t: 'start' });
  }

  rematch() {
    this.conn.send({ t: 'rematch' });
  }

  addBot(level: BotLevel) {
    this.conn.send({ t: 'addBot', level });
  }

  kick(seat: SeatId) {
    this.conn.send({ t: 'kick', seat });
  }

  configure(config: Partial<RoomConfig>) {
    this.conn.send({ t: 'config', config });
  }

  emote(emoji: string) {
    this.conn.send({ t: 'emote', emoji });
  }

  // ─── store plumbing ───

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  /** Called once for every step as it starts playing on screen: sounds, haptics, banners. */
  onStep = (listener: (event: unknown, id: number) => void) => {
    this.stepListeners.add(listener);
    return () => {
      this.stepListeners.delete(listener);
    };
  };

  private set(patch: Partial<RoomState>) {
    if (this.stopped && !('conn' in patch)) return;
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  private timersFrom(list: { seat: SeatId; ms: number; total: number }[]): Timer[] {
    const now = Date.now();
    return list.map((t) => ({ seat: t.seat, endsAt: now + t.ms, total: t.total }));
  }

  private receive(msg: ServerMsg) {
    switch (msg.t) {
      case 'welcome':
        this.def = this.resolveGame(msg.meta.gameId) ?? null;
        // Full resync: drop whatever was animating.
        this.queue = [];
        if (this.stepTimer) clearTimeout(this.stepTimer);
        this.stepTimer = null;
        this.seq = msg.seq;
        this.finalView = msg.view;
        return this.set({
          you: msg.you,
          ...this.withMeta(msg.meta),
          view: msg.view,
          prevView: null,
          event: null,
          busy: false,
          pending: false,
          fatal: null,
          timers: this.timersFrom(msg.timers),
        });
      case 'meta': {
        const back = msg.meta.status === 'lobby' && this.state.meta?.status !== 'lobby';
        return this.set(back ? { ...this.withMeta(msg.meta), view: null, prevView: null } : this.withMeta(msg.meta));
      }
      case 'steps':
        this.seq = msg.seq;
        this.finalView = msg.view;
        this.queue.push(...msg.steps);
        this.batchMs = msg.steps.reduce((sum, st) => sum + this.duration(st.event), 0);
        this.set({ pending: false, timers: this.timersFrom(msg.timers) });
        if (!msg.steps.length && !this.stepTimer) this.set({ view: msg.view, prevView: this.state.view });
        return this.pump();
      case 'timers':
        return this.set({ timers: this.timersFrom(msg.timers) });
      case 'emote': {
        const emote = { id: ++this.emoteId, seat: msg.seat, emoji: msg.emoji };
        this.set({ emotes: [...this.state.emotes, emote] });
        setTimeout(() => this.set({ emotes: this.state.emotes.filter((e) => e.id !== emote.id) }), 2600);
        return;
      }
      case 'error':
        if (['not_found', 'version', 'in_progress', 'room_full'].includes(msg.code)) {
          return this.set({ fatal: msg.code, pending: false });
        }
        return this.set({ pending: false });
      case 'kicked':
        return this.set({ fatal: 'kicked' });
      case 'pong':
        return;
    }
  }

  private duration(event: unknown) {
    return this.def?.eventDuration?.(event) ?? 450;
  }

  private pump() {
    if (this.stepTimer) return;
    const step = this.queue.shift();
    if (!step) {
      this.set({ busy: false, view: this.finalView ?? this.state.view });
      return;
    }
    // Play each batch at its own pace; catch up only if older batches are still
    // queued behind it (the app was in the background, the network stalled…).
    const behind = this.queue.reduce((sum, st) => sum + this.duration(st.event), this.duration(step.event)) - this.batchMs;
    const speed = behind > 6000 ? 0.25 : behind > 1500 ? 0.6 : 1;
    const ms = this.duration(step.event) * speed;
    const id = this.state.eventId + 1;
    this.set({
      prevView: this.state.view,
      view: step.view,
      event: step.event,
      eventId: id,
      busy: true,
    });
    for (const l of this.stepListeners) l(step.event, id);
    this.stepTimer = setTimeout(() => {
      this.stepTimer = null;
      this.pump();
    }, ms);
  }
}

export function useRoom(store: RoomStore): RoomState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
