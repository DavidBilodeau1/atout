/** A source of uniform floats in [0, 1). Hosts inject it so games stay testable. */
export type Random = () => number;

/** Cryptographically strong random source when available (server, modern runtimes). */
export function secureRandom(): Random {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) {
    const buf = new Uint32Array(1);
    return () => {
      c.getRandomValues!(buf);
      return buf[0] / 4294967296;
    };
  }
  return Math.random;
}

/** Small deterministic PRNG (mulberry32) for tests and simulations. */
export function seededRandom(seed: number): Random {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomInt(random: Random, maxExclusive: number): number {
  return Math.floor(random() * maxExclusive);
}

/** In-place Fisher–Yates shuffle. Returns the same array. */
export function shuffle<T>(items: T[], random: Random): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(random, i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function pick<T>(items: readonly T[], random: Random): T {
  return items[randomInt(random, items.length)];
}
