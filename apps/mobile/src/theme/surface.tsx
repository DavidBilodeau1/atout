import { createContext, useContext, type ReactNode } from 'react';
import { color, day } from './tokens';

/**
 * Which room a screen is in: "day" for the menus and, by default, the table;
 * "night" for the table when the player picks the dark theme (see design.md). Components read the palette instead of hard-coding colours,
 * so the same Button or Txt fits both rooms.
 */
export type Mode = 'day' | 'night';

/** A role colour: its fill, the hard lip under it, its text on the background, and the text on the fill. */
export interface Fill {
  fill: string;
  lip: string;
  ink: string;
  on: string;
  /** A pale wash of the colour, for a state on a surface. */
  tint: string;
}

export type Accent = 'gold' | 'sky' | 'mint' | 'coral';

export interface Palette {
  mode: Mode;
  /** Solid screen background. */
  bg: string;
  text: string;
  textDim: string;
  textFaint: string;
  /** Surfaces lying on the background: secondary buttons, panels. */
  raised: string;
  rule: string;
  /** Hard shadow under raised surfaces. */
  lip: string;
  /** Insets: inputs, segmented tracks, switches that are off. */
  well: string;
  /** A chosen option (segmented control, avatar). */
  select: string;
  onSelect: string;
  /** Bottom sheets and the dimming behind them. */
  sheet: string;
  scrim: string;
  /** A screen-covering overlay (game over). */
  overlay: string;
  /** Empty part of progress bars and meters. */
  track: string;
  /** Behind stamped words ("Bust!"). */
  stamp: string;
  /** Rows inside sheets and lists. */
  panel: string;
  hairline: string;
  fills: Record<Accent, Fill>;
  table: TablePalette;
}

/** The card table, which each room dresses its own way. */
export interface TablePalette {
  /** Baize colours from the centre out; a single colour is a flat cloth. */
  felt: string[];
  feltBorder: string;
  /** Width of the felt's bottom edge: a hard lip by day. */
  feltLip: number;
  feltLine: string;
  /** Soft drop shadow under the felt (night only). */
  feltShadow: boolean;
  seat: string;
  seatBorder: string;
  /** Hard lip under each seat, or none. */
  seatLip: string | null;
  seatActive: string;
  seatActiveBorder: string;
  /** Soft gold glow around the seat whose turn it is (night only). */
  seatGlow: boolean;
  frozen: string;
  frozenBorder: string;
  /** Your own area at the bottom. */
  mine: string;
  mineBorder: string;
  /** Small labels lying on the felt (deck count). */
  chip: string;
  chipBorder: string;
  emptyPile: string;
  /** Wash over a busted player's cards. */
  muted: string;
}

const palettes: Record<Mode, Palette> = {
  day: {
    mode: 'day',
    bg: day.paper,
    text: day.ink,
    textDim: day.ink2,
    textFaint: day.ink3,
    raised: day.raised,
    rule: day.rule,
    lip: day.lip,
    well: day.well,
    select: day.ink,
    onSelect: day.raised,
    sheet: day.raised,
    scrim: 'rgba(12, 37, 46, 0.38)',
    overlay: 'rgba(250, 243, 227, 0.97)',
    track: day.well,
    stamp: 'rgba(254, 251, 244, 0.94)',
    panel: day.paper,
    hairline: day.rule,
    fills: {
      gold: { fill: day.gold, lip: day.goldLip, ink: day.goldInk, on: day.ink, tint: day.goldTint },
      sky: { fill: day.sky, lip: day.skyLip, ink: day.skyInk, on: day.ink, tint: day.skyTint },
      mint: { fill: day.mint, lip: day.mintLip, ink: day.mintInk, on: day.ink, tint: day.mintTint },
      coral: { fill: day.coral, lip: day.coralLip, ink: day.coralInk, on: day.ink, tint: day.coralTint },
    },
    table: {
      felt: [day.felt],
      feltBorder: day.feltLip,
      feltLip: 5,
      feltLine: 'rgba(254, 251, 244, 0.42)',
      feltShadow: false,
      seat: day.raised,
      seatBorder: day.rule,
      seatLip: day.lip,
      seatActive: day.goldTint,
      seatActiveBorder: day.goldLip,
      seatGlow: false,
      frozen: day.skyTint,
      frozenBorder: day.skyLip,
      mine: day.raised,
      mineBorder: day.rule,
      chip: day.raised,
      chipBorder: day.rule,
      emptyPile: 'rgba(254, 251, 244, 0.7)',
      muted: 'rgba(250, 243, 227, 0.6)',
    },
  },
  night: {
    mode: 'night',
    bg: color.night,
    text: color.text,
    textDim: color.textDim,
    textFaint: color.textFaint,
    raised: '#16303A',
    rule: 'rgba(236, 226, 205, 0.14)',
    lip: '#050E13',
    well: 'rgba(0, 0, 0, 0.22)',
    select: color.gold,
    onSelect: color.onGold,
    sheet: '#0D2129',
    scrim: color.scrim,
    overlay: 'rgba(6, 16, 22, 0.97)',
    track: 'rgba(241, 232, 216, 0.1)',
    stamp: 'rgba(8, 21, 29, 0.82)',
    panel: color.panel,
    hairline: color.hairline,
    fills: {
      gold: { fill: color.gold, lip: color.goldDeep, ink: color.gold, on: color.onGold, tint: 'rgba(227, 181, 98, 0.14)' },
      sky: { fill: color.frost, lip: '#4F95B2', ink: color.frost, on: '#0B2430', tint: 'rgba(169, 221, 242, 0.09)' },
      mint: { fill: color.mint, lip: '#4C9775', ink: color.mint, on: '#0B2A1E', tint: 'rgba(134, 211, 172, 0.12)' },
      coral: { fill: color.coral, lip: color.coralDeep, ink: color.coral, on: '#2A0D07', tint: 'rgba(232, 104, 79, 0.12)' },
    },
    table: {
      felt: ['#17504F', '#103A3C', '#0B2B2F'],
      feltBorder: 'rgba(227, 181, 98, 0.34)',
      feltLip: 1.5,
      feltLine: 'rgba(227, 181, 98, 0.13)',
      feltShadow: true,
      seat: 'rgba(8, 21, 29, 0.9)',
      seatBorder: color.hairline,
      seatLip: null,
      seatActive: 'rgba(38, 34, 22, 0.94)',
      seatActiveBorder: 'rgba(227, 181, 98, 0.75)',
      seatGlow: true,
      frozen: 'rgba(169, 221, 242, 0.09)',
      frozenBorder: 'rgba(169, 221, 242, 0.35)',
      mine: 'rgba(15, 50, 54, 0.55)',
      mineBorder: 'rgba(227, 181, 98, 0.22)',
      chip: color.night,
      chipBorder: color.hairline,
      emptyPile: 'rgba(227, 181, 98, 0.25)',
      muted: 'rgba(8, 21, 29, 0.55)',
    },
  },
};

const SurfaceContext = createContext<Mode>('night');

export function Surface({ mode, children }: { mode: Mode; children: ReactNode }) {
  return <SurfaceContext.Provider value={mode}>{children}</SurfaceContext.Provider>;
}

export function useMode(): Mode {
  return useContext(SurfaceContext);
}

export function usePalette(): Palette {
  return palettes[useContext(SurfaceContext)];
}

export function paletteFor(mode: Mode): Palette {
  return palettes[mode];
}
