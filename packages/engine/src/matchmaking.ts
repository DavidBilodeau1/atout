import type { Listing } from './room-host';

/**
 * How long a listing lasts without news from its room. A public lobby reports
 * at every arrival and starts at most 30 s after the last one, so a live
 * listing is never this old.
 */
export const LISTING_TTL_MS = 45_000;

interface Entry extends Listing {
  code: string;
  updatedAt: number;
  /** Players quick match sent here who haven't sat down yet. */
  reserved: number;
}

/**
 * The open public tables, for quick match. It holds no player data at all:
 * room codes, game ids, seat counts and times.
 */
export class MatchRegistry {
  constructor(private entries: Record<string, Entry> = {}) {}

  /** A room reports its listing, or null once it is no longer open (started, full, private, gone). */
  update(code: string, listing: Listing | null, now: number): void {
    if (listing) this.entries[code] = { ...listing, code, updatedAt: now, reserved: 0 };
    else delete this.entries[code];
  }

  /**
   * The table that has waited longest with a free seat, of `gameId` or of any
   * game when it is null; that seat is then held for the caller. Null if none.
   */
  claim(gameId: string | null, now: number): string | null {
    this.prune(now);
    const best = Object.values(this.entries)
      .filter((e) => (gameId === null || e.gameId === gameId) && e.seats + e.reserved < e.size)
      .sort((a, b) => a.openedAt - b.openedAt || (a.code < b.code ? -1 : 1))[0];
    if (!best) return null;
    best.reserved++;
    return best.code;
  }

  prune(now: number): void {
    for (const [code, e] of Object.entries(this.entries)) if (now - e.updatedAt > LISTING_TTL_MS) delete this.entries[code];
  }

  get size(): number {
    return Object.keys(this.entries).length;
  }

  /** Plain data, to store and give back to the constructor. */
  toJSON(): Record<string, Entry> {
    return this.entries;
  }
}
