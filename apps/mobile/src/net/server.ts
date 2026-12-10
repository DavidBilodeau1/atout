import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the game server lives. Production builds set EXPO_PUBLIC_SERVER_URL
 * (e.g. https://atout-server.<you>.workers.dev). In development the app talks
 * to `wrangler dev` on the machine that serves the bundle.
 */
export function serverUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_SERVER_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:8787`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://localhost:8787';
}

export function socketUrl(code: string): string {
  return `${serverUrl().replace(/^http/, 'ws')}/rooms/${code}/ws`;
}

export class ServerUnreachable extends Error {}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(`${serverUrl()}${path}`, { ...init, signal: controller.signal });
  } catch {
    throw new ServerUnreachable();
  } finally {
    clearTimeout(timeout);
  }
}

export async function createRoom(gameId: string): Promise<string> {
  const res = await request('/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameId }),
  });
  if (!res.ok) throw new ServerUnreachable();
  const body = (await res.json()) as { code: string };
  return body.code;
}

/**
 * Quick match: a public table with a seat held for us, of this game or of any
 * game when `gameId` is null (a new table if none was open: of a random game
 * for any game).
 */
export async function quickMatch(gameId: string | null): Promise<string> {
  const res = await request('/match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(gameId === null ? { any: true } : { gameId }),
  });
  if (!res.ok) throw new ServerUnreachable();
  const body = (await res.json()) as { code: string };
  return body.code;
}

export interface RoomInfo {
  code: string;
  gameId: string;
  status: 'lobby' | 'playing' | 'finished';
  players: number;
  maxPlayers: number;
}

/** Null when no room has this code. */
export async function roomInfo(code: string): Promise<RoomInfo | null> {
  const res = await request(`/rooms/${code}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new ServerUnreachable();
  return (await res.json()) as RoomInfo;
}
