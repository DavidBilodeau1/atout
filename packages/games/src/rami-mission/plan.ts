import type { Card, StandardCard } from '@atout/engine';
import { SUITS, rankValue } from '@atout/engine';
import { ACE_HIGH, isNatural, isWild } from './rules';
import type { Mission } from './types';

/**
 * How to lay a mission from a hand: which cards make each group, with as few
 * wilds as possible, or how many cards are still missing.
 *
 * Each group is laid with exactly the cards its requirement asks for (a set
 * of `size`, a run of `length`): more cards never save a wild. Runs are tried
 * window by window (a suit and a first place), the most constrained first
 * (imposed runs, then runs in a given suit, in one suit, then mixed runs).
 * Sets come last: they only need to know how many naturals of each rank are
 * left. Branch and bound (each requirement's best alone is a lower bound)
 * keeps it to a few hundred windows even for three runs.
 *
 * A slot without a natural must be filled by a wild, or by a card still to
 * draw. A group without any natural needs at least one card drawn (wilds
 * alone aren't a group). So missing = max(groups without a natural, slots - wilds).
 */

/** Natural cards indexed for the search. Values: 1 = Ace … 13 = King (an Ace also stands at 14). */
interface Pool {
  naturals: StandardCard[];
  wilds: Card[];
  /** Natural indices by suit and value: suit * 15 + value. */
  bySuit: number[][];
  /** Natural indices by value, any suit. */
  byValue: number[][];
  used: Uint8Array;
}

interface RunReq {
  /** Index of the requirement in the mission. */
  at: number;
  length: number;
  /** Suit indices to try; -1 = any suit. */
  suits: number[];
  starts: number[];
}

interface SetReq {
  at: number;
  size: number;
  /** Imposed value, or null for any rank. */
  value: number | null;
}

interface Compiled {
  runs: RunReq[];
  sets: SetReq[];
}

/** A set's natural taken back from a run (the run gets a wild instead), so the set has one. */
interface Borrow {
  set: number;
  from: number;
  natural: number;
}

interface Best {
  missing: number;
  /** Slots without a natural (wilds used, when nothing is missing). */
  slots: number;
  /** Natural indices of each run, by requirement index. */
  runs: number[][];
  /** Value chosen for each set (in `sets` order), 0 for none. */
  values: number[];
  borrows: Borrow[];
}

export interface MissionPlan {
  /** Fewest cards still to draw to lay the mission (0: it can be laid now). */
  missing: number;
  /** Wilds the plan uses (with `missing` = 0: the fewest possible). */
  wilds: number;
  /** Card ids per requirement, in the mission's order. Complete only when `missing` is 0. */
  groups: string[][];
}

function makePool(hand: Card[]): Pool {
  const naturals: StandardCard[] = [];
  const wilds: Card[] = [];
  for (const c of hand) {
    if (isNatural(c)) naturals.push(c);
    else if (isWild(c)) wilds.push(c);
  }
  // 2s before jokers: either works, this only keeps the choice stable.
  wilds.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'joker' ? 1 : -1));
  const bySuit = Array.from({ length: SUITS.length * 15 }, () => [] as number[]);
  const byValue = Array.from({ length: 15 }, () => [] as number[]);
  naturals.forEach((c, k) => {
    const v = rankValue(c.rank);
    bySuit[SUITS.indexOf(c.suit) * 15 + v].push(k);
    byValue[v].push(k);
  });
  return { naturals, wilds, bySuit, byValue, used: new Uint8Array(naturals.length) };
}

const compiledCache = new WeakMap<Mission, Compiled>();

/** Run order: imposed runs, runs in a given suit, in one suit, then mixed runs. */
function runRank(r: Extract<Mission['reqs'][number], { kind: 'run' }>): number {
  if (r.from !== undefined) return 0;
  return r.suit === 'any' ? 3 : r.suit === 'same' ? 2 : 1;
}

function compile(mission: Mission): Compiled {
  const cached = compiledCache.get(mission);
  if (cached) return cached;
  const runs: (RunReq & { rank: number })[] = [];
  const sets: SetReq[] = [];
  mission.reqs.forEach((r, at) => {
    if (r.kind === 'set') {
      sets.push({ at, size: r.size, value: r.rank ? rankValue(r.rank) : null });
      return;
    }
    const suits = r.suit === 'any' ? [-1] : r.suit === 'same' ? SUITS.map((_, k) => k) : [SUITS.indexOf(r.suit)];
    const starts: number[] = [];
    if (r.from !== undefined) starts.push(rankValue(r.from));
    else for (let st = 1; st + r.length - 1 <= ACE_HIGH; st++) starts.push(st);
    runs.push({ at, length: r.length, suits, starts, rank: runRank(r) });
  });
  runs.sort((a, b) => a.rank - b.rank || a.at - b.at);
  const result = { runs, sets };
  compiledCache.set(mission, result);
  return result;
}

/** Takes one unused natural for each place of the window (a 2's place always needs a wild); marks them used. */
function take(pool: Pool, suit: number, start: number, length: number, out: number[]) {
  for (let p = start; p < start + length; p++) {
    if (p === 2) continue;
    const v = p === ACE_HIGH ? 1 : p;
    const list = suit < 0 ? pool.byValue[v] : pool.bySuit[suit * 15 + v];
    for (const k of list) {
      if (!pool.used[k]) {
        pool.used[k] = 1;
        out.push(k);
        break;
      }
    }
  }
}

function release(pool: Pool, picked: number[]) {
  for (const k of picked) pool.used[k] = 0;
}

/** Most naturals one window of this run can hold from the whole hand. */
function bestWindow(pool: Pool, r: RunReq): number {
  let most = 0;
  const tmp: number[] = [];
  for (const suit of r.suits) {
    for (const start of r.starts) {
      tmp.length = 0;
      take(pool, suit, start, r.length, tmp);
      release(pool, tmp);
      most = Math.max(most, tmp.length);
    }
  }
  return most;
}

/** Unused naturals of each value (index 1–13). */
function counts(pool: Pool): number[] {
  const c = new Array(14).fill(0);
  for (let v = 1; v <= 13; v++) for (const k of pool.byValue[v]) if (!pool.used[k]) c[v]++;
  return c;
}

/**
 * The best way to lay `mission` from `hand`. With `exact`, among the plans
 * missing the fewest cards, the one using the fewest wilds; otherwise any plan
 * missing the fewest cards (faster).
 */
function search(hand: Card[], mission: Mission, exact: boolean): { pool: Pool; best: Best; compiled: Compiled } {
  const pool = makePool(hand);
  const compiled = compile(mission);
  const { runs, sets } = compiled;
  const W = pool.wilds.length;

  // Lower bounds: what each requirement needs at best on its own.
  const floorFrom = new Array(runs.length + 1).fill(0);
  let setFloor = 0;
  if (sets.length) {
    const c = counts(pool);
    const most = Math.max(0, ...c);
    for (const q of sets) setFloor += q.size - Math.min(q.size, q.value === null ? most : c[q.value]);
  }
  floorFrom[runs.length] = setFloor;
  for (let d = runs.length - 1; d >= 0; d--) floorFrom[d] = floorFrom[d + 1] + runs[d].length - bestWindow(pool, runs[d]);
  const floor = floorFrom[0];
  const floorMissing = Math.max(0, floor - W);

  const groups: number[][] = mission.reqs.map(() => []);
  let best: Best = { missing: Infinity, slots: Infinity, runs: [], values: [], borrows: [] };
  let done = false;
  const better = (missing: number, slots: number) => missing < best.missing || (exact && missing === best.missing && slots < best.slots);

  function record(slots: number, empty: number, values: number[], borrows: Borrow[]) {
    const missing = Math.max(empty, slots - W);
    if (!better(missing, slots)) return;
    best = { missing, slots, runs: groups.map((g) => g.slice()), values: values.slice(), borrows: borrows.slice() };
    if (missing === floorMissing && (!exact || slots === floor)) done = true;
  }

  /** Sets: each picks a rank (only the most held ranks can be best) or none; ranks may be shared. */
  function setStep(slots: number, empty: number) {
    if (sets.length === 0) return record(slots, empty, [], []);
    const c = counts(pool);
    const ranked: number[] = [];
    for (let v = 1; v <= 13; v++) if (c[v] > 0) ranked.push(v);
    ranked.sort((a, b) => c[b] - c[a] || a - b);
    const options = [...new Set([...ranked.slice(0, sets.length), ...sets.flatMap((q) => (q.value === null ? [] : [q.value]))]), 0];
    const values = new Array(sets.length).fill(0);

    const evaluate = () => {
      let n = 0;
      const bare: number[] = [];
      const seen = new Set<number>();
      for (let j = 0; j < sets.length; j++) {
        const v = values[j];
        if (v === 0) {
          n += sets[j].size;
          bare.push(j);
          continue;
        }
        if (seen.has(v)) continue;
        seen.add(v);
        // Every set of this rank: the first ones get a natural each, while they last.
        let total = 0;
        let members = 0;
        for (let m = j; m < sets.length; m++) {
          if (values[m] !== v) continue;
          total += sets[m].size;
          if (members++ >= c[v]) bare.push(m);
        }
        n += total - Math.min(c[v], total);
      }
      const borrows: Borrow[] = [];
      if (bare.length) borrowNaturals(bare, borrows);
      record(slots + n, empty + bare.length - borrows.length, values, borrows);
    };

    /** A set without a natural takes one from a run that keeps another (the run gets a wild instead: same slots). */
    const borrowNaturals = (bare: number[], borrows: Borrow[]) => {
      for (const j of bare) {
        const want = values[j];
        find: for (const r of runs) {
          const g = groups[r.at];
          if (g.length - borrows.filter((b) => b.from === r.at).length < 2) continue;
          for (const k of g) {
            if (borrows.some((b) => b.natural === k)) continue;
            if (want === 0 || rankValue(pool.naturals[k].rank) === want) {
              borrows.push({ set: j, from: r.at, natural: k });
              break find;
            }
          }
        }
      }
    };

    const enumerate = (j: number) => {
      if (done) return;
      if (j === sets.length) return evaluate();
      const fixed = sets[j].value;
      for (const v of fixed === null ? options : [fixed]) {
        values[j] = v;
        enumerate(j + 1);
      }
    };
    enumerate(0);
  }

  function runStep(d: number, slots: number, empty: number) {
    if (done) return;
    if (d === runs.length) return setStep(slots, empty);
    const r = runs[d];
    const windows: { suit: number; start: number; n: number }[] = [];
    const tmp: number[] = [];
    let sawEmpty = false;
    for (const suit of r.suits) {
      for (const start of r.starts) {
        tmp.length = 0;
        take(pool, suit, start, r.length, tmp);
        release(pool, tmp);
        // Windows without a natural are all alike: one is enough.
        if (tmp.length === 0) {
          if (sawEmpty) continue;
          sawEmpty = true;
        }
        windows.push({ suit, start, n: tmp.length });
      }
    }
    windows.sort((a, b) => b.n - a.n);
    for (const w of windows) {
      const s2 = slots + r.length - w.n;
      const e2 = empty + (w.n === 0 ? 1 : 0);
      const lower = s2 + floorFrom[d + 1];
      // Windows are sorted: every later one is at least as bad.
      if (!better(Math.max(e2, lower - W), lower)) break;
      const picked: number[] = [];
      take(pool, w.suit, w.start, r.length, picked);
      groups[r.at] = picked;
      runStep(d + 1, s2, e2);
      release(pool, picked);
      groups[r.at] = [];
      if (done) return;
    }
  }

  runStep(0, 0, 0);
  return { pool, best, compiled };
}

/** Turns the search result into card ids per requirement (wilds handed out in order while they last). */
function materialize(pool: Pool, best: Best, { runs, sets }: Compiled, mission: Mission): string[][] {
  const naturals: number[][] = mission.reqs.map(() => []);
  const used = new Set<number>();
  for (const r of runs) {
    naturals[r.at] = (best.runs[r.at] ?? []).slice();
    for (const k of naturals[r.at]) used.add(k);
  }
  for (const b of best.borrows) {
    naturals[b.from] = naturals[b.from].filter((k) => k !== b.natural);
    naturals[sets[b.set].at] = [b.natural];
  }
  // Sets of one rank: one natural each first, then filled up to their size.
  const byValue = new Map<number, number[]>();
  sets.forEach((q, j) => {
    const v = best.values[j];
    if (v) byValue.set(v, [...(byValue.get(v) ?? []), j]);
  });
  for (const [v, members] of byValue) {
    const free = pool.byValue[v].filter((k) => !used.has(k));
    const open = members.filter((j) => naturals[sets[j].at].length === 0);
    for (const j of open) if (free.length) naturals[sets[j].at].push(free.shift()!);
    for (const j of open) while (free.length && naturals[sets[j].at].length < sets[j].size) naturals[sets[j].at].push(free.shift()!);
  }
  let w = 0;
  return mission.reqs.map((req, at) => {
    const ids = naturals[at].map((k) => pool.naturals[k].id);
    const need = (req.kind === 'set' ? req.size : req.length) - ids.length;
    for (let j = 0; j < need && w < pool.wilds.length; j++) ids.push(pool.wilds[w++].id);
    return ids;
  });
}

/** The best plan for `mission` with `hand`: fewest missing cards, then fewest wilds. */
export function planMission(hand: Card[], mission: Mission, exact = true): MissionPlan {
  if (mission.reqs.length === 0) return { missing: 0, wilds: 0, groups: [] };
  const { pool, best, compiled } = search(hand, mission, exact);
  return { missing: best.missing, wilds: Math.min(best.slots, pool.wilds.length), groups: materialize(pool, best, compiled, mission) };
}

/**
 * A way to lay the whole mission now: one group of card ids per requirement,
 * in order, with as few wilds as possible and no extra card. Null if the hand
 * can't make it.
 */
export function findMission(hand: Card[], mission: Mission): string[][] | null {
  const plan = planMission(hand, mission, true);
  return plan.missing === 0 ? plan.groups : null;
}

/** Fewest cards still missing to lay the mission (0 = it can be laid now). */
export function missingFor(hand: Card[], mission: Mission): number {
  if (mission.reqs.length === 0) return 0;
  return search(hand, mission, false).best.missing;
}
