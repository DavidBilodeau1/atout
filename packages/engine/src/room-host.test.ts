import { describe, expect, it } from 'vitest';
import { GAMES } from '@atout/games';
import { seededRandom } from './random';
import type { ServerMsg } from './protocol';
import { PROTOCOL_VERSION, PUBLIC_FILL_MS, aliasOf, parseClientMsg, cleanName, isValidRoomCode, randomRoomCode } from './protocol';
import { DISCONNECT_GRACE_MS, RoomHost } from './room-host';
import { LISTING_TTL_MS, MatchRegistry } from './matchmaking';

const game = GAMES['quitte-ou-double'];

function setup() {
  let now = 1_000;
  const inbox: Record<string, ServerMsg[]> = {};
  const dropped: string[] = [];
  const host = RoomHost.create(game, 'BCDF', {
    now: () => now,
    random: seededRandom(7),
    send: (seat, msg) => (inbox[seat] ??= []).push(JSON.parse(JSON.stringify(msg))),
    drop: (seat) => dropped.push(seat),
  });
  const hello = (token: string, name = 'Ana', avatar = { emoji: '🦊', color: 1 }) =>
    host.hello({ t: 'hello', proto: PROTOCOL_VERSION, token: token.padEnd(16, '-'), name, avatar });
  const last = (seat: string, t: ServerMsg['t']) => [...(inbox[seat] ?? [])].reverse().find((m) => m.t === t);
  /** Advances the fake clock to each timer in turn, like an alarm would. */
  const runTimers = (maxMs = 10 * 60_000) => {
    const end = now + maxMs;
    while (host.nextWakeAt() !== null && host.nextWakeAt()! <= end) {
      now = Math.max(now, host.nextWakeAt()!);
      host.tick();
    }
  };
  return { host, inbox, dropped, hello, last, runTimers, advance: (ms: number) => (now += ms) };
}

describe('protocol', () => {
  it('validates client messages', () => {
    expect(parseClientMsg({ t: 'start' })).toEqual({ t: 'start' });
    expect(parseClientMsg({ t: 'emote', emoji: '💩' })).toBeNull();
    expect(parseClientMsg({ t: 'hello', proto: 1, token: 'short', name: 'x', avatar: { emoji: '🦊', color: 0 } })).toBeNull();
    expect(parseClientMsg({ t: 'config', config: { turnSeconds: 999 } })).toBeNull();
    expect(parseClientMsg('nope')).toBeNull();
  });

  it('cleans names', () => {
    expect(cleanName('  Bob \n  Léa  ')).toBe('Bob Léa');
    expect(cleanName('‮evil')).toBe('evil');
    expect(cleanName('x'.repeat(40))).toHaveLength(16);
  });

  it('makes valid room codes', () => {
    const r = seededRandom(3);
    for (let k = 0; k < 50; k++) expect(isValidRoomCode(randomRoomCode(r))).toBe(true);
    expect(isValidRoomCode('ABCD')).toBe(false); // vowels are never used
  });
});

describe('RoomHost', () => {
  it('first human is host; others join; tokens stay secret', () => {
    const { host, hello, last } = setup();
    expect(hello('alice')).toEqual({ ok: true, seat: 's0' });
    expect(hello('bob', 'Bob')).toEqual({ ok: true, seat: 's1' });
    const meta = host.meta();
    expect(meta.host).toBe('s0');
    expect(meta.seats.map((s) => s.name)).toEqual(['Ana', 'Bob']);
    expect(JSON.stringify(last('s0', 'meta'))).not.toContain('alice');
  });

  it('tells same-named players apart, and keeps a name on reconnect', () => {
    const { host, hello } = setup();
    hello('alice', 'David');
    hello('bob', 'david');
    hello('carol', 'Davidovitch-Lefebvre');
    hello('dan', 'Davidovitch-Lefebvre');
    hello('bob', 'david');
    expect(host.meta().seats.map((s) => s.name)).toEqual(['David', 'david 2', 'Davidovitch-Lefe', 'Davidovitch-Le 2']);
  });

  it('only the host can start, add bots or kick', () => {
    const { host, hello, last } = setup();
    hello('alice');
    hello('bob');
    host.handle('s1', { t: 'addBot' });
    expect(last('s1', 'error')).toMatchObject({ code: 'not_host' });
    host.handle('s0', { t: 'addBot', level: 'hard' });
    expect(host.meta().seats).toHaveLength(3);
    host.handle('s0', { t: 'kick', seat: 's1' });
    expect(last('s1', 'kicked')).toBeTruthy();
    expect(host.meta().seats.map((s) => s.id)).toEqual(['s0', 's2']);
  });

  it('refuses newcomers once the game started, but lets players reconnect', () => {
    const { host, hello, last } = setup();
    hello('alice');
    host.handle('s0', { t: 'addBot' });
    host.handle('s0', { t: 'start' });
    expect(host.status).toBe('playing');
    expect(hello('carol')).toEqual({ ok: false, code: 'in_progress' });
    host.disconnected('s0');
    expect(hello('alice')).toEqual({ ok: true, seat: 's0' });
    expect(last('s0', 'welcome')).toMatchObject({ t: 'welcome', you: 's0' });
  });

  it('a solo table with bots plays to the end on timers alone', () => {
    const { host, hello, inbox, runTimers } = setup();
    hello('alice');
    host.handle('s0', { t: 'addBot', level: 'hard' });
    host.handle('s0', { t: 'addBot', level: 'easy' });
    // A turn timer, so the table moves on whoever has to play first.
    host.handle('s0', { t: 'config', config: { turnSeconds: 20 } });
    host.handle('s0', { t: 'start' });
    // The human never acts: after each timeout the host plays for them.
    host.handle('s0', { t: 'leave' });
    // Nobody connected → paused.
    expect(host.nextWakeAt()).toBeNull();
    hello('alice');
    expect(host.nextWakeAt()).not.toBeNull();
    host.disconnected('s0');
    runTimers(24 * 3600_000);
    expect(host.status).toBe('playing'); // paused again: no human connected
    hello('alice');
    for (let k = 0; k < 100 && host.status === 'playing'; k++) runTimers(DISCONNECT_GRACE_MS * 50);
    expect(inbox.s0.some((m) => m.t === 'steps')).toBe(true);
    expect(host.status).toBe('finished');
  });

  it('plays a full game when the human is replaced by a bot after leaving', () => {
    const { host, hello, runTimers } = setup();
    hello('alice');
    hello('bob');
    host.handle('s0', { t: 'addBot' });
    host.handle('s0', { t: 'start' });
    host.handle('s1', { t: 'leave' }); // bob leaves: a bot plays his seat
    expect(host.meta().seats[1]).toMatchObject({ left: true, connected: false });
    host.handle('s0', { t: 'config', config: { turnSeconds: 20 } }); // refused: not in lobby
    // alice sets nothing: give her a turn timer by restarting with one.
    let guard = 0;
    while (host.status === 'playing' && guard++ < 2000) {
      const before = host.snapshot().seq;
      runTimers();
      if (host.snapshot().seq === before) {
        // Waiting on alice: let her play like a bot would.
        const g = host.snapshot().game as never;
        const awaiting = game.awaiting(g);
        if (!awaiting.includes('s0')) break;
        host.handle('s0', { t: 'act', seq: host.snapshot().seq, action: game.bot(g, 's0', 'normal', Math.random) });
      }
    }
    expect(host.status).toBe('finished');
    host.handle('s0', { t: 'rematch' });
    // bob left for good: rematch goes on with alice and the bot.
    expect(host.meta().seats.map((s) => s.id)).toEqual(['s0', 's2']);
    expect(host.status).toBe('playing');
  });

  it('rejects stale and invalid actions', () => {
    const { host, hello, last } = setup();
    hello('alice');
    hello('bob');
    host.handle('s0', { t: 'start' });
    const g = host.snapshot().game as never;
    const seat = game.awaiting(g)[0];
    const other = seat === 's0' ? 's1' : 's0';
    host.handle(other, { t: 'act', seq: host.snapshot().seq, action: { type: 'hit' } });
    expect(last(other, 'error')).toMatchObject({ code: 'invalid_action' });
    // A double tap: the second "stay" was sent for the same state as the first.
    const seq = host.snapshot().seq;
    host.handle(seat, { t: 'act', seq, action: { type: 'stay' } });
    host.handle(seat, { t: 'act', seq, action: { type: 'stay' } });
    expect(last(seat, 'error')).toMatchObject({ code: 'stale' });
    expect(host.snapshot().seq).toBe(seq + 1);
  });

  it('several players can say "ready" for the same state', () => {
    const { host, hello, inbox } = setup();
    hello('alice');
    hello('bob');
    host.handle('s0', { t: 'start' });
    for (let guard = 0; guard < 50; guard++) {
      const g = host.snapshot().game as { phase: string };
      if (g.phase === 'roundEnd') break;
      const seat = game.awaiting(g)[0];
      host.handle(seat, { t: 'act', seq: host.snapshot().seq, action: { type: 'stay' } });
    }
    const seq = host.snapshot().seq;
    const errorsBefore = [...inbox.s0, ...inbox.s1].filter((m) => m.t === 'error').length;
    host.handle('s0', { t: 'act', seq, action: { type: 'next' } });
    host.handle('s1', { t: 'act', seq, action: { type: 'next' } });
    expect([...inbox.s0, ...inbox.s1].filter((m) => m.t === 'error').length).toBe(errorsBefore);
    expect((host.snapshot().game as { round: number }).round).toBe(2);
  });

  it('turn timers are announced and auto-play when they run out', () => {
    const { host, hello, last, runTimers } = setup();
    hello('alice');
    hello('bob');
    host.handle('s0', { t: 'config', config: { turnSeconds: 20 } });
    host.handle('s0', { t: 'start' });
    const steps = last('s0', 'steps');
    expect(steps && steps.t === 'steps' && steps.timers[0]?.total).toBe(20_000);
    const seq = host.snapshot().seq;
    runTimers(25_000);
    expect(host.snapshot().seq).toBeGreaterThan(seq);
  });

  it('survives a snapshot round trip', () => {
    const { host, hello } = setup();
    hello('alice');
    host.handle('s0', { t: 'addBot' });
    host.handle('s0', { t: 'start' });
    const copy = JSON.parse(JSON.stringify(host.snapshot()));
    const restored = RoomHost.restore(game, copy, { now: () => 0, random: Math.random, send: () => {} });
    expect(restored.meta()).toEqual(host.meta());
    expect(restored.nextWakeAt()).toEqual(host.nextWakeAt());
  });

  it('emotes are relayed and rate-limited', () => {
    const { host, hello, inbox, advance } = setup();
    hello('alice');
    hello('bob');
    host.handle('s0', { t: 'emote', emoji: '🔥' });
    host.handle('s0', { t: 'emote', emoji: '🔥' });
    advance(1000);
    host.handle('s0', { t: 'emote', emoji: '🎉' });
    expect(inbox.s1.filter((m) => m.t === 'emote').map((m) => (m as { emoji: string }).emoji)).toEqual(['🔥', '🎉']);
  });
});

describe('public tables', () => {
  const metaOf = (last: ReturnType<typeof setup>['last'], seat: string) => {
    const m = last(seat, 'meta') ?? last(seat, 'welcome');
    return m && 'meta' in m ? m.meta : null;
  };

  it('the host opens the room and picks its size; names are hidden from then on', () => {
    const { host, hello, last } = setup();
    hello('alice', 'Alice');
    hello('bob', 'Bob', { emoji: '🐼', color: 2 });
    expect(metaOf(last, 's1')!.seats.map((x) => x.name)).toEqual(['Alice', 'Bob']);
    host.handle('s0', { t: 'config', config: { public: true, size: 3 } });
    const meta = metaOf(last, 's1')!;
    expect(meta.config).toMatchObject({ public: true, size: 3 });
    expect(meta.aliases).toBe(true);
    expect(meta.seats.map((x) => x.name)).toEqual(['', '']);
    expect(meta.fillInMs).toBe(PUBLIC_FILL_MS);
    // Going private again keeps names hidden: strangers may still be seated.
    host.handle('s0', { t: 'config', config: { public: false } });
    expect(metaOf(last, 's1')!.seats.map((x) => x.name)).toEqual(['', '']);
    expect(metaOf(last, 's1')!.fillInMs).toBeNull();
    // Only the host decides.
    host.handle('s1', { t: 'config', config: { public: true } });
    expect(last('s1', 'error')).toMatchObject({ code: 'not_host' });
  });

  it('size stays within the game limits and never below the people seated', () => {
    const { host, hello, last } = setup();
    hello('alice');
    hello('bob');
    hello('cleo');
    host.handle('s0', { t: 'config', config: { size: 1 } });
    expect(metaOf(last, 's0')!.config.size).toBe(3);
    host.handle('s0', { t: 'config', config: { size: 99 } });
    expect(metaOf(last, 's0')!.config.size).toBe(game.maxPlayers);
  });

  it('after 30 s without anyone new, bots fill the table and the game starts by itself', () => {
    const { host, hello, last, advance } = setup();
    hello('alice');
    host.handle('s0', { t: 'config', config: { public: true, size: 4 } });
    advance(20_000);
    hello('bob');
    // Someone new: another 30 s.
    expect(metaOf(last, 's0')!.fillInMs).toBe(PUBLIC_FILL_MS);
    advance(29_000);
    host.tick();
    expect(host.status).toBe('lobby');
    advance(1_000);
    host.tick();
    const filled = metaOf(last, 's0')!;
    expect(filled.seats.filter((x) => x.bot)).toHaveLength(2);
    expect(filled.status).toBe('lobby');
    // A short pause so everyone sees the bots sit down, then the game starts.
    advance(2_000);
    host.tick();
    expect(host.status).toBe('playing');
    expect(metaOf(last, 's1')!.status).toBe('playing');
  });

  it('a public table that fills up with people starts by itself and refuses anyone else', () => {
    const { host, hello, advance } = setup();
    hello('alice');
    host.handle('s0', { t: 'config', config: { public: true, size: 2 } });
    expect(hello('bob')).toEqual({ ok: true, seat: 's1' });
    expect(hello('cleo')).toEqual({ ok: false, code: 'room_full' });
    advance(2_000);
    host.tick();
    expect(host.status).toBe('playing');
  });

  it('does not fill or start a table nobody is connected to', () => {
    const { host, hello, advance } = setup();
    hello('alice');
    host.handle('s0', { t: 'config', config: { public: true } });
    host.disconnected('s0');
    advance(PUBLIC_FILL_MS + 5_000);
    host.tick();
    expect(host.status).toBe('lobby');
    expect(host.meta().seats).toHaveLength(1);
    // Back: the countdown starts over.
    hello('alice');
    expect(host.meta().fillInMs).toBe(PUBLIC_FILL_MS);
    advance(PUBLIC_FILL_MS);
    host.tick();
    expect(host.meta().seats).toHaveLength(4);
  });

  it('lists itself for quick match only while public, in the lobby and with a free seat', () => {
    const { host, hello, advance } = setup();
    expect(host.listing()).toBeNull();
    host.openPublic();
    // Just opened by quick match, its creator still on the way: listed.
    expect(host.listing()).toMatchObject({ gameId: game.id, seats: 0, size: 4 });
    advance(20_000);
    expect(host.listing()).toBeNull();
    hello('alice');
    expect(host.listing()).toMatchObject({ seats: 1, size: 4 });
    host.handle('s0', { t: 'config', config: { size: 2 } });
    hello('bob');
    expect(host.listing()).toBeNull();
  });

  it('names a human after their avatar, numbered when two look alike', () => {
    const fox = { emoji: '🦊', color: 3 };
    const seats = [
      { id: 's0', avatar: fox, bot: false },
      { id: 's1', avatar: { emoji: '🐼', color: 0 }, bot: false },
      { id: 's2', avatar: fox, bot: false },
    ];
    expect(aliasOf(seats[0], seats)).toEqual({ animal: 0, color: 3, n: 0 });
    expect(aliasOf(seats[1], seats)).toEqual({ animal: 1, color: 0, n: 0 });
    expect(aliasOf(seats[2], seats)).toEqual({ animal: 0, color: 3, n: 2 });
  });

  it('survives a snapshot saved before public tables existed', () => {
    const { host } = setup();
    const old = JSON.parse(JSON.stringify(host.snapshot()));
    delete old.config.public;
    delete old.config.size;
    const back = RoomHost.restore(game, old, { now: () => 0, random: seededRandom(1), send: () => {} });
    expect(back.meta().config).toMatchObject({ public: false, size: 4 });
  });
});

describe('quick match registry', () => {
  const open = (seats: number, openedAt: number, gameId = game.id) => ({ gameId, seats, size: 4, openedAt });

  it('sends players to the table of their game that has waited longest, holding their seat', () => {
    const r = new MatchRegistry();
    r.update('NEWR', open(1, 2_000), 0);
    r.update('OLDR', open(3, 1_000), 0);
    r.update('OTHR', open(1, 500, 'escalier'), 0);
    expect(r.claim(game.id, 10)).toBe('OLDR');
    // OLDR had one free seat, now held: the next player goes to NEWR.
    expect(r.claim(game.id, 10)).toBe('NEWR');
    expect(r.claim('derniere-carte', 10)).toBeNull();
  });

  it('a quick game takes the table that has waited longest, whatever its game', () => {
    const r = new MatchRegistry();
    r.update('NEWR', open(1, 2_000), 0);
    r.update('OTHR', open(3, 500, 'escalier'), 0);
    expect(r.claim(null, 10)).toBe('OTHR');
    // OTHR's last seat is held: the next one goes to the other game's table.
    expect(r.claim(null, 10)).toBe('NEWR');
    r.update('NEWR', open(4, 2_000), 20);
    expect(r.claim(null, 20)).toBeNull();
  });

  it('forgets tables that closed or went quiet', () => {
    const r = new MatchRegistry();
    r.update('ROOM', open(1, 0), 0);
    r.update('ROOM', null, 5);
    expect(r.claim(game.id, 10)).toBeNull();
    r.update('ROOM', open(1, 0), 0);
    expect(r.claim(game.id, LISTING_TTL_MS + 1)).toBeNull();
    expect(r.size).toBe(0);
  });

  it('a fresh report from the room replaces the held seats', () => {
    const r = new MatchRegistry();
    r.update('ROOM', open(3, 0), 0);
    expect(r.claim(game.id, 1)).toBe('ROOM');
    expect(r.claim(game.id, 1)).toBeNull();
    // The player sat down: 4/4, closed. Then someone left: 3/4, open again.
    r.update('ROOM', open(3, 0), 2);
    expect(r.claim(game.id, 3)).toBe('ROOM');
    expect(new MatchRegistry(JSON.parse(JSON.stringify(r.toJSON()))).claim(game.id, 4)).toBeNull();
  });
});

describe('timeoutAction', () => {
  /** A tiny game: each turn the player says "a" or "b"; the bot always says "a", a timed-out human "b". */
  const tiny: import('./game').GameDefinition<{ said: string[]; turn: number }, string> = {
    id: 'tiny',
    minPlayers: 2,
    maxPlayers: 2,
    defaultConfig: {},
    sanitizeConfig: () => ({}),
    setup: () => ({ said: [], turn: 0 }),
    start: () => {},
    awaiting: (s) => (s.said.length < 2 ? [`s${s.turn}`] : []),
    validate: (_s, _seat, a) => (a === 'a' || a === 'b' ? null : 'bad'),
    apply: (s, _seat, a) => {
      s.said.push(a);
      s.turn = 1 - s.turn;
    },
    view: (s) => s,
    bot: () => 'a',
    timeLimit: () => 3000,
    timeoutAction: () => 'b',
    isOver: (s) => s.said.length >= 2,
    standings: () => [],
  };

  it('a human who times out gets the game’s timeout action; a bot plays as a bot; offline waits no longer than the game’s limit', () => {
    let now = 0;
    const host = RoomHost.create(tiny, 'BCDF', { now: () => now, random: seededRandom(1), send: () => {} });
    host.hello({ t: 'hello', proto: PROTOCOL_VERSION, token: 'alice'.padEnd(16, '-'), name: 'Ana', avatar: { emoji: '🦊', color: 1 } });
    host.handle('s0', { t: 'addBot' });
    host.handle('s0', { t: 'start' });
    // The human's own 3 s limit applies, not the 10 s offline grace.
    host.disconnected('s0');
    host.hello({ t: 'hello', proto: PROTOCOL_VERSION, token: 'alice'.padEnd(16, '-'), name: 'Ana', avatar: { emoji: '🦊', color: 1 } });
    expect(host.nextWakeAt()! - now).toBeLessThanOrEqual(3000 + 1000);
    while (host.nextWakeAt() !== null) {
      now = host.nextWakeAt()!;
      host.tick();
    }
    expect((host.snapshot().game as { said: string[] }).said).toEqual(['b', 'a']);
  });
});
