import { AppState, type NativeEventSubscription } from 'react-native';
import type { BotLevel, ClientMsg, ErrorCode, HostDeps, ServerMsg } from '@atout/engine';
import { PROTOCOL_VERSION, RoomHost } from '@atout/engine';
import { getGame } from '@atout/games';
import type { Profile } from '@/state/prefs';
import { socketUrl } from './server';

export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** How the room screen talks to a room, wherever it runs. */
export interface Connection {
  readonly local: boolean;
  start(onMessage: (msg: ServerMsg) => void, onStatus: (status: ConnStatus) => void): void;
  send(msg: ClientMsg): void;
  /** Leaves the room for good. */
  leave(): void;
  /** Closes the connection without leaving (the seat stays ours). */
  dispose(): void;
}

const FATAL: ErrorCode[] = ['not_found', 'version', 'in_progress', 'room_full'];

function helloOf(profile: Profile): ClientMsg {
  return { t: 'hello', proto: PROTOCOL_VERSION, token: profile.token, name: profile.name, avatar: profile.avatar };
}

/** A room on the server, over a WebSocket that reconnects by itself. */
export class OnlineConnection implements Connection {
  readonly local = false;
  private ws: WebSocket | null = null;
  private stopped = false;
  private attempts = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private ping: ReturnType<typeof setInterval> | null = null;
  private appState: NativeEventSubscription | null = null;
  private onMessage: (msg: ServerMsg) => void = () => {};
  private onStatus: (status: ConnStatus) => void = () => {};

  constructor(
    private code: string,
    private profile: Profile,
  ) {}

  start(onMessage: (msg: ServerMsg) => void, onStatus: (status: ConnStatus) => void) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.appState = AppState.addEventListener('change', (state) => {
      // Coming back to the app: don't wait for the backoff.
      if (state === 'active' && !this.stopped && this.ws?.readyState !== WebSocket.OPEN) this.connect();
    });
    this.connect();
  }

  private connect() {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.ws?.close();
    this.onStatus(this.attempts === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(socketUrl(this.code));
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify(helloOf(this.profile)));
    };
    ws.onmessage = (e) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(e.data)) as ServerMsg;
      } catch {
        return;
      }
      if (msg.t === 'welcome') {
        this.attempts = 0;
        this.onStatus('open');
        this.startPing();
      }
      if ((msg.t === 'error' && FATAL.includes(msg.code)) || msg.t === 'kicked') this.stop();
      this.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopPing();
      if (this.stopped) return;
      this.attempts++;
      this.onStatus('reconnecting');
      const delay = Math.min(8000, 400 * 2 ** Math.min(this.attempts, 5));
      this.retry = setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => {
      // onclose follows and schedules the retry.
    };
  }

  private startPing() {
    this.stopPing();
    this.ping = setInterval(() => this.send({ t: 'ping' }), 20_000);
  }

  private stopPing() {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
  }

  send(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private stop() {
    this.stopped = true;
    this.stopPing();
    if (this.retry) clearTimeout(this.retry);
    this.appState?.remove();
    this.onStatus('closed');
  }

  leave() {
    this.send({ t: 'leave' });
    this.dispose();
  }

  dispose() {
    this.stop();
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}

/**
 * A room that runs on the phone itself (solo against bots). It uses the very
 * same RoomHost as the server, so rules, bots and pacing are identical.
 */
export class LocalConnection implements Connection {
  readonly local = true;
  private host: RoomHost;
  private seat: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private onMessage: (msg: ServerMsg) => void = () => {};
  private disposed = false;

  constructor(
    gameId: string,
    private profile: Profile,
    private bots: BotLevel[],
  ) {
    const def = getGame(gameId);
    if (!def) throw new Error(`Unknown game ${gameId}`);
    const deps: HostDeps = {
      now: () => Date.now(),
      random: Math.random,
      send: (_seat, msg) => {
        // Deliver asynchronously, like a network would, in order.
        queueMicrotask(() => {
          if (!this.disposed) this.onMessage(msg);
        });
      },
    };
    this.host = RoomHost.create(def, 'SOLO', deps);
  }

  start(onMessage: (msg: ServerMsg) => void, onStatus: (status: ConnStatus) => void) {
    this.onMessage = onMessage;
    onStatus('open');
    const hello = helloOf(this.profile);
    if (hello.t === 'hello') this.host.hello(hello, (seat) => (this.seat = seat));
    for (const level of this.bots) this.send({ t: 'addBot', level });
  }

  send(msg: ClientMsg) {
    if (!this.seat || this.disposed) return;
    try {
      this.host.handle(this.seat, msg);
    } finally {
      this.schedule();
    }
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const at = this.host.nextWakeAt();
    if (at === null || this.disposed) return;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        try {
          this.host.tick();
        } finally {
          this.schedule();
        }
      },
      Math.max(0, at - Date.now()),
    );
  }

  leave() {
    this.dispose();
  }

  dispose() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
