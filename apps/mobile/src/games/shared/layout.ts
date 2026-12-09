import { CARD_RATIO } from '@/components/cards/PlayingCard';

/**
 * Seats around a square table, seen from your chair at the bottom. The other
 * players sit on the left side, the far side and the right side, in turn order:
 * clockwise from your left, like at a real table. Every game uses the same
 * table; it only says how many small cards a seat shows (`SeatSpec`).
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TableLayout {
  /** One box per opponent, in turn order starting with the player after you. */
  seats: Rect[];
  /** Width of the small cards in front of the opponents. */
  card: number;
  /** The felt, drawn under the seats so they sit on its rim. Its bottom tucks under your area. */
  felt: Rect;
  /** The free middle of the table: piles and what is happening. */
  middle: Rect;
}

/** What a game shows in an opponent's seat, under the avatar and name. */
export interface SeatSpec {
  /** Rows of small cards. */
  rows: number;
  /** Cards per row, which sets their width. */
  perRow: number;
  /** Largest small card, in points. */
  maxCard: number;
  /** Extra fixed height under the cards (a caption…). Default 0. */
  extra?: number;
  /** Narrowest the middle of the table may get. Default 116 (two piles side by side). */
  middleMin?: number;
}

/** How many opponents sit on the [left, far, right] side. */
const SIDES: Record<number, [number, number, number]> = {
  0: [0, 0, 0],
  1: [0, 1, 0],
  2: [1, 0, 1],
  3: [1, 1, 1],
  4: [1, 2, 1],
  5: [1, 3, 1],
  6: [2, 2, 2],
  7: [2, 3, 2],
  8: [2, 4, 2],
};

const MARGIN = 8;
const GAP = 8;
export const SEAT_PAD = 6;
export const SEAT_HEAD = 32;
export const SEAT_HEAD_GAP = 4;
export const CARD_GAP = 3;

export function seatHeight(spec: SeatSpec, card: number) {
  const cards = spec.rows ? spec.rows * card * CARD_RATIO + (spec.rows - 1) * CARD_GAP + SEAT_HEAD_GAP : 0;
  return SEAT_PAD * 2 + SEAT_HEAD + cards + (spec.extra ?? 0);
}

export function tableLayout(width: number, height: number, opponents: number, spec: SeatSpec): TableLayout {
  const [left, far, right] = SIDES[Math.min(Math.max(opponents, 0), 8)];
  const sides = left || right;
  const middleMin = spec.middleMin ?? 116;

  // Seat width: what fits on the busiest row.
  const farWidth = far ? (width - MARGIN * 2 - (far - 1) * GAP) / far : Infinity;
  const midWidth = sides ? (width - MARGIN * 2 - GAP * 2 - middleMin) / 2 : Infinity;
  const seatW = Math.min(farWidth, midWidth, opponents === 1 ? 220 : 150);

  // Card size: `perRow` to a row, shrunk if the screen is short.
  const fromWidth = (seatW - SEAT_PAD * 2 - (spec.perRow - 1) * CARD_GAP) / spec.perRow;
  const rows = (far ? 1 : 0) + Math.max(left, right);
  const fixed = seatHeight(spec, 0);
  // Every row keeps a gap below it, so the last seats never touch your area.
  const fromHeight = rows && spec.rows ? ((height - rows * GAP) / rows - fixed) / (spec.rows * CARD_RATIO) : Infinity;
  const card = Math.max(12, Math.min(fromWidth, fromHeight, spec.maxCard));
  const seatH = seatHeight(spec, card);

  const seats: Rect[] = [];
  const middleTop = far ? seatH + GAP : 0;

  // A side column, `count` seats spread over the height below the far row.
  const column = (x: number, count: number, bottomUp: boolean) => {
    const free = height - middleTop - count * seatH;
    const space = Math.max(2, free / (count + 1));
    const ys = Array.from({ length: count }, (_, i) => middleTop + space * (i + 1) + seatH * i);
    for (const y of bottomUp ? ys.reverse() : ys) seats.push({ x, y, w: seatW, h: seatH });
  };

  // Left side, from your end of the table to the far end.
  column(MARGIN, left, true);
  // Far side, left to right. Two seats spread out a little, like at a square table.
  if (far) {
    const spread = far === 2 ? Math.max(seatW + GAP, width * 0.4) : seatW + GAP;
    const first = width / 2 - (spread * (far - 1)) / 2 - seatW / 2;
    for (let i = 0; i < far; i++) seats.push({ x: first + spread * i, y: 0, w: seatW, h: seatH });
  }
  // Right side, from the far end back to you.
  column(width - MARGIN - seatW, right, false);

  const feltX = left ? MARGIN + seatW / 2 : MARGIN;
  const feltR = right ? width - MARGIN - seatW / 2 : width - MARGIN;
  const feltY = far ? seatH / 2 : 4;
  const felt = { x: feltX, y: feltY, w: feltR - feltX, h: height - feltY + 28 };

  const midX = left ? MARGIN + seatW + GAP : MARGIN;
  const midR = right ? width - MARGIN - seatW - GAP : width - MARGIN;
  const middle = { x: midX, y: middleTop, w: midR - midX, h: height - middleTop };

  return { seats, card, felt, middle };
}
