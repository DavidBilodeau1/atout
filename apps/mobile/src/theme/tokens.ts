/**
 * Atout · design tokens — "Salon de nuit".
 * Deep ink-teal room, ivory cards, warm gold for what matters, deep coral for
 * red suits and busts, frost blue for Freeze. Every colour, font and duration
 * used by the app comes from here.
 */
import { Easing } from 'react-native-reanimated';

export const color = {
  // Room
  night: '#08151D',
  nightTop: '#0B1E29',
  nightBottom: '#0A2A2D',
  felt: '#0F3236',
  panel: 'rgba(236, 226, 205, 0.055)',
  panelStrong: 'rgba(236, 226, 205, 0.09)',
  hairline: 'rgba(236, 226, 205, 0.12)',
  scrim: 'rgba(4, 10, 14, 0.72)',

  // Text on the room
  text: '#F1E8D8',
  textDim: 'rgba(241, 232, 216, 0.66)',
  textFaint: 'rgba(241, 232, 216, 0.42)',

  // Gold: primary actions, current turn, Seven, victory
  gold: '#E3B562',
  goldBright: '#F4CD84',
  goldDeep: '#A87A2C',
  goldGlow: 'rgba(227, 181, 98, 0.28)',
  onGold: '#241706',

  // Coral: red suits on cards, busts, danger
  coral: '#E8684F',
  coralDeep: '#B5402C',
  coralGlow: 'rgba(232, 104, 79, 0.3)',

  // Frost: Freeze
  frost: '#A9DDF2',
  frostGlow: 'rgba(169, 221, 242, 0.3)',

  // Mint: ready / connected
  mint: '#86D3AC',

  // Cards
  ivory: '#F7F0E1',
  ivoryEdge: '#E4D8BF',
  ivoryShade: '#EDE3CF',
  ink: '#1C2126',
  inkSoft: '#5A5F63',
  suitRed: '#C23B26',
  // Four-colour deck (Dernière carte): clubs green, diamonds blue, spades yellow.
  suitGreen: '#17803F',
  suitBlue: '#1D62B4',
  // Yellow can't be both bright and readable on ivory: bright for dots, discs and
  // backgrounds; a deep gold ink (4.5:1 on ivory) for the numbers and symbols.
  suitYellow: '#F4BE00',
  suitYellowInk: '#8A6A00',
  suitYellowTint: '#FBE7A1',
  // Number cards (L'Escalier): a touch of colour per band of values.
  stepLow: '#1D6FA3',
  stepMid: '#1F8556',
  stepHigh: '#C2412D',
  // Number cards (Quitte ou Double): each value 1–10 its own colour, round the colour wheel,
  // so a duplicate shows at a glance.
  values: ['#6D4BB0', '#1D62B4', '#0F7F94', '#1F8556', '#5E7A12', '#9A6A00', '#B8561A', '#C2412D', '#B0305E', '#86307F'],
  backDeep: '#0E3B3F',
  backLine: 'rgba(227, 181, 98, 0.55)',
} as const;

/**
 * Day: the menus (see design.md at the project root). Cream paper, the table's
 * ink for text, and the game's four colours, each with a role: gold = the main
 * action, sky = joining, mint = solo / ready / on, coral = danger. Every colour
 * has a darker lip (its hard shadow) and an ink (its text on paper, ≥ 5:1).
 */
export const day = {
  paper: '#FAF3E3',
  well: '#EEE5D3',
  raised: '#FEFBF4',
  rule: '#D7CCBA',
  lip: '#C9BCA7',
  ink: '#0C252E',
  ink2: '#3D545D',
  ink3: '#5B7078',
  gold: '#FEBF32',
  goldLip: '#C97F14',
  goldInk: '#965800',
  sky: '#62CEF0',
  skyLip: '#0C8BBB',
  skyInk: '#006599',
  mint: '#77E4B2',
  mintLip: '#29A077',
  mintInk: '#006F53',
  coral: '#F96C4D',
  coralLip: '#B2392B',
  coralInk: '#B6341F',
  // Pale washes of the role colours, for states on a surface (active seat, frozen…).
  goldTint: '#FFF1CC',
  skyTint: '#DFF4FB',
  mintTint: '#DDF6E9',
  coralTint: '#FDE4DC',
  // The card table: a bright baize with a hard edge, like the buttons.
  felt: '#4FBF93',
  feltLip: '#2E9A73',
} as const;

/** Avatar backgrounds, indexed by Avatar.color (AVATAR_COLOR_COUNT = 10). */
export const avatarColors = ['#D9785F', '#E8B65E', '#7FB596', '#4F9D9A', '#6F8FC4', '#A68AD8', '#D97B9B', '#8FA36A', '#C9915C', '#5BA8C9'] as const;

export const font = {
  // Fraunces: the "printed on cards" voice — wordmark, card faces, scores, room codes.
  display: 'Fraunces_600SemiBold',
  displayBold: 'Fraunces_700Bold',
  displayBlack: 'Fraunces_900Black',
  // Bricolage Grotesque: titles.
  title: 'BricolageGrotesque_700Bold',
  titleHeavy: 'BricolageGrotesque_800ExtraBold',
  // Geist: everything else.
  body: 'Geist_400Regular',
  bodyMedium: 'Geist_500Medium',
  bodyBold: 'Geist_600SemiBold',
} as const;

/** Type scale (pt). */
export const text = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 19,
  xl: 24,
  xxl: 32,
  display: 44,
  hero: 64,
} as const;

/** 4-pt spacing scale. */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 22,
  pill: 999,
} as const;

export const duration = {
  instant: 90,
  fast: 160,
  base: 260,
  slow: 420,
  flip: 380,
} as const;

export const ease = {
  out: Easing.bezier(0.22, 1, 0.36, 1),
  in: Easing.bezier(0.55, 0, 1, 0.45),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
} as const;

export const spring = {
  /** UI feedback: settles fast, no visible overshoot. */
  snappy: { damping: 22, stiffness: 320, mass: 0.7 },
  /** Cards landing on the table: a touch of weight. */
  card: { damping: 18, stiffness: 190, mass: 0.9 },
  /** Cards travelling across the table: the same soft landing as the home fan, slower for the longer trips. */
  flight: { damping: 14, stiffness: 70, mass: 1 },
  /** Celebrations only. */
  bouncy: { damping: 10, stiffness: 180, mass: 0.8 },
} as const;
