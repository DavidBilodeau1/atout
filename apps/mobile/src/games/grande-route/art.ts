/**
 * The illustrations of La Grande Route, as plain data: shapes on a 100 × 100
 * canvas (the picture window of a card). `RouteArt` draws them with
 * react-native-svg; scripts/route-art-preview.ts writes them as SVG files, so
 * they can be checked as images without running the app.
 *
 * Style: flat, light from the top left, a darker shade for volume, a few
 * highlights, no outlines. Each card type has its colour (design.md):
 * distances blue sky, hazards coral, remedies green, safeties gold.
 */

export type Attrs = Record<string, string | number>;
export interface Shape {
  el: 'path' | 'circle' | 'ellipse' | 'rect' | 'polygon' | 'line' | 'polyline' | 'g' | 'text';
  a: Attrs;
  kids?: Shape[];
  text?: string;
}
export interface Gradient {
  id: string;
  /** Vertical by default. */
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  stops: [number, string, number?][];
  radial?: boolean;
}
export interface Art {
  defs: Gradient[];
  shapes: Shape[];
}

// ───────────────────────────── helpers ─────────────────────────────

const rect = (x: number, y: number, w: number, h: number, fill: string, more: Attrs = {}): Shape => ({
  el: 'rect',
  a: { x, y, width: w, height: h, fill, ...more },
});
const circle = (cx: number, cy: number, r: number, fill: string, more: Attrs = {}): Shape => ({ el: 'circle', a: { cx, cy, r, fill, ...more } });
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, more: Attrs = {}): Shape => ({
  el: 'ellipse',
  a: { cx, cy, rx, ry, fill, ...more },
});
const path = (d: string, fill: string, more: Attrs = {}): Shape => ({ el: 'path', a: { d, fill, ...more } });
const poly = (points: string, fill: string, more: Attrs = {}): Shape => ({ el: 'polygon', a: { points, fill, ...more } });
const stroke = (d: string, color: string, width: number, more: Attrs = {}): Shape => ({
  el: 'path',
  a: { d, fill: 'none', stroke: color, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round', ...more },
});
const g = (transform: string, kids: Shape[], more: Attrs = {}): Shape => ({ el: 'g', a: { transform, ...more }, kids });
const text = (x: number, y: number, s: string, size: number, fill: string, more: Attrs = {}): Shape => ({
  el: 'text',
  a: { x, y, fontSize: size, fill, textAnchor: 'middle', fontWeight: '900', fontFamily: 'Fraunces_900Black', ...more },
  text: s,
});
const v = (id: string, stops: [number, string, number?][]): Gradient => ({ id, stops });

/** A soft shadow on the ground. */
const shadow = (cx: number, cy: number, rx: number, ry = 2.6) => ellipse(cx, cy, rx, ry, '#000', { opacity: 0.16 });
/** Little sparkle, four points. */
const sparkle = (x: number, y: number, s: number, fill = '#FFFFFF') =>
  path(
    `M${x} ${y - s}Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y}Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s}Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y}Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s}Z`,
    fill,
  );
/** Speed lines trailing to the left. */
const speedLines = (x: number, y: number, n: number, len: number, color = '#FFFFFF', op = 0.85) =>
  Array.from({ length: n }, (_, k) => stroke(`M${x - len + k * 3} ${y + k * 6}H${x - k * 2}`, color, 2.2, { opacity: op - k * 0.12 }));
/** A cloud of three puffs. */
const cloud = (x: number, y: number, s: number, fill = '#FFFFFF', op = 0.95) =>
  g(`translate(${x} ${y}) scale(${s})`, [circle(0, 0, 6, fill), circle(7, -3, 7.5, fill), circle(14, 0, 5.5, fill), rect(-1, 0, 16, 5.5, fill, { rx: 2.7 })], {
    opacity: op,
  });

// Backgrounds
const SKY = v('sky', [
  [0, '#9FD8F2'],
  [1, '#E4F5FC'],
]);
const SKY_WARM = v('skyWarm', [
  [0, '#FFD9B0'],
  [1, '#FFF4E4'],
]);
const SKY_DUSK = v('skyDusk', [
  [0, '#C9B8F0'],
  [1, '#F6E8F4'],
]);
const SKY_DEEP = v('skyDeep', [
  [0, '#5FB3E8'],
  [1, '#CFEBFA'],
]);
const CORAL_BG = v('coralBg', [
  [0, '#FFD3C6'],
  [1, '#FFF1EB'],
]);
const MINT_BG = v('mintBg', [
  [0, '#BDEBD3'],
  [1, '#EEFAF3'],
]);
const GOLD_BG: Gradient = {
  id: 'goldBg',
  radial: true,
  stops: [
    [0, '#FFF6D6'],
    [0.6, '#FFE08A'],
    [1, '#F7C64A'],
  ],
};
const STEEL = v('steel', [
  [0, '#F2F5F7'],
  [0.5, '#BFC9D1'],
  [1, '#8E9AA5'],
]);

const bg = (id: string) => rect(-2, -2, 104, 104, `url(#${id})`);

/** Rays from a point, for the safeties' glory. */
const rays = (cx: number, cy: number, n: number, fill: string, op: number) =>
  Array.from({ length: n }, (_, k) => {
    const a0 = (k / n) * Math.PI * 2;
    const a1 = a0 + Math.PI / n;
    const r = 90;
    const p = (a: number) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
    return path(`M${cx} ${cy}L${p(a0)}L${p(a1)}Z`, fill, { opacity: op });
  });

/** Grass hills along the bottom. */
const hills = (back: string, front: string, y = 74) => [
  path(`M-2 ${y}Q20 ${y - 10} 44 ${y - 2}T102 ${y - 6}V102H-2Z`, back),
  path(`M-2 ${y + 8}Q30 ${y} 60 ${y + 6}T102 ${y + 4}V102H-2Z`, front),
];

/** A road seen from the side, along the bottom. */
const road = (y = 82) => [
  rect(-2, y, 104, 20, '#5B6770'),
  rect(-2, y, 104, 2.2, '#7D8A93'),
  ...[6, 34, 62, 90].map((x) => rect(x, y + 8, 14, 2.4, '#F3E7C9', { rx: 1.2 })),
];

/** A wheel: tyre, rim, hub. */
const wheel = (cx: number, cy: number, r: number) => [
  circle(cx, cy, r, '#262B30'),
  circle(cx, cy, r * 0.58, '#C9D2D8'),
  circle(cx, cy, r * 0.25, '#7D8A93'),
  circle(cx - r * 0.18, cy - r * 0.2, r * 0.12, '#FFFFFF', { opacity: 0.8 }),
];

/** A traffic light with one lamp lit. */
const trafficLight = (lit: 'red' | 'green') => {
  const on = lit === 'red' ? '#FF4A36' : '#2EDB7F';
  const glow = lit === 'red' ? '#FF7A5C' : '#7CF0B0';
  const lamp = (y: number, color: string, isOn: boolean) =>
    isOn
      ? [circle(50, y, 13, glow, { opacity: 0.35 }), circle(50, y, 9.5, on), circle(46.8, y - 3.4, 3, '#FFFFFF', { opacity: 0.75 })]
      : [circle(50, y, 9.5, color), circle(47, y - 3.2, 2.2, '#FFFFFF', { opacity: 0.18 })];
  return [
    rect(47, 70, 6, 34, '#3A4249'),
    ...(lit === 'red' ? rays(50, 26, 14, '#FF7A5C', 0.12) : rays(50, 66, 14, '#43D98A', 0.12)),
    rect(32, 8, 36, 72, '#2B3237', { rx: 9 }),
    rect(32, 8, 36, 72, '#000', { rx: 9, opacity: 0, stroke: '#4A545C', strokeWidth: 1.4 }),
    path('M28 14h4v14h-4l-4-7z', '#232A2F'),
    path('M72 14h-4v14h4l4-7z', '#232A2F'),
    path('M28 36h4v14h-4l-4-7z', '#232A2F'),
    path('M72 36h-4v14h4l4-7z', '#232A2F'),
    ...lamp(23, '#5A2A26', lit === 'red'),
    ...lamp(44, '#5A4A22', false),
    ...lamp(65, '#1F4A35', lit === 'green'),
  ];
};

/** A round road sign on a post. */
const signPost = (kids: Shape[]) => [rect(48, 60, 4.5, 44, '#8E9AA5'), rect(48, 60, 1.6, 44, '#C9D2D8'), ...kids];

// ───────────────────────────── distances ─────────────────────────────

const turtle: Art = {
  defs: [SKY],
  shapes: [
    bg('sky'),
    cloud(12, 18, 1),
    cloud(66, 12, 0.8),
    ...hills('#A6DE9A', '#7CC77A', 70),
    shadow(52, 82, 30),
    // tail and legs
    path('M23 72l-7 2 7 3z', '#86C46A'),
    rect(28, 70, 10, 12, '#86C46A', { rx: 4 }),
    rect(60, 70, 10, 12, '#86C46A', { rx: 4 }),
    rect(28, 79, 10, 3, '#6EAD55', { rx: 1.5 }),
    rect(60, 79, 10, 3, '#6EAD55', { rx: 1.5 }),
    // neck and head
    path('M70 66Q78 56 84 58L86 66Q80 70 72 72z', '#86C46A'),
    circle(84, 58, 8.5, '#94D076'),
    circle(87, 56, 2.3, '#1F2A2E'),
    circle(87.8, 55.2, 0.8, '#FFFFFF'),
    stroke('M86 62.5q2.4 1.6 4.8 0', '#3C6B2C', 1.2),
    circle(80, 61, 1.8, '#FF9AA0', { opacity: 0.6 }),
    // shell
    path('M22 72C22 50 36 38 50 38C64 38 78 50 78 72Z', '#3E9B5A'),
    path('M22 72C22 50 36 38 50 38C40 42 30 54 30 72Z', '#4FB06A'),
    poly('50,44 59,49 59,59 50,64 41,59 41,49', '#5DBB72'),
    poly('34,56 40,60 40,68 33,71 28,67 29,60', '#5DBB72'),
    poly('66,56 71,60 72,67 67,71 60,68 60,60', '#5DBB72'),
    poly('50,66 57,69 56,72 44,72 43,69', '#5DBB72'),
    path('M24 70h52a3 3 0 0 1 0 6H24a3 3 0 0 1 0-6z', '#2E7D46'),
    path('M36 46q8-6 18-5', 'none', { stroke: '#FFFFFF', strokeWidth: 2.4, strokeLinecap: 'round', opacity: 0.45 }),
  ],
};

const hen: Art = {
  defs: [SKY_WARM],
  shapes: [
    bg('skyWarm'),
    circle(16, 16, 9, '#FFE7A0'),
    circle(16, 16, 6.5, '#FFF3C8'),
    ...hills('#F3D08C', '#E6B866', 74),
    // fence
    ...[6, 18, 30].map((x) => rect(x, 56, 4, 22, '#C98F4E', { rx: 1 })),
    rect(2, 61, 34, 3.4, '#C98F4E', { rx: 1.2 }),
    rect(2, 69, 34, 3.4, '#C98F4E', { rx: 1.2 }),
    ...speedLines(30, 46, 3, 16, '#FFFFFF', 0.9),
    shadow(56, 86, 20),
    // legs, running
    stroke('M52 70l-6 9 4 5', '#F09A24', 3),
    stroke('M60 70l8 7-2 7', '#F09A24', 3),
    // tail
    path('M34 52Q28 36 36 30Q40 42 44 48z', '#E9D6B4'),
    path('M38 54Q30 40 42 34Q44 46 48 50z', '#F7EBD3'),
    // body
    path('M36 56Q36 40 52 40Q66 40 72 48Q76 60 66 70Q54 76 44 70Q36 64 36 56z', '#FFF8EA'),
    path('M40 64Q50 72 66 68Q58 76 46 72z', '#EBDCC0'),
    // wing
    path('M44 54Q52 46 62 52Q60 62 50 64Q44 62 44 54z', '#F1E2C6'),
    stroke('M48 58q5 2 10-1', '#D9C6A3', 1.4),
    // head and neck
    path('M62 46Q62 30 72 28Q80 28 80 38Q78 46 70 52z', '#FFF8EA'),
    path('M70 22q2-6 6-2q3-5 6 0q4-2 3 4q-2 4-6 3h-7z', '#E64534'),
    path('M80 34l8 3-8 3z', '#F5A623'),
    path('M77 41q4 1 3 6q-4 0-4-4z', '#E64534'),
    circle(75, 33, 2.1, '#1F2A2E'),
    circle(75.7, 32.3, 0.7, '#FFFFFF'),
  ],
};

const cat: Art = {
  defs: [SKY_DUSK],
  shapes: [
    bg('skyDusk'),
    circle(50, 16, 8, '#FFF6DA'),
    circle(53, 14, 7, '#E3D6F3'),
    sparkle(30, 14, 2.4),
    sparkle(88, 12, 2),
    ...hills('#BFA9DE', '#A58FCB', 76),
    ...speedLines(26, 40, 3, 18, '#FFFFFF', 0.9),
    shadow(54, 88, 26),
    // tail
    stroke('M32 50Q16 52 14 40Q13 30 22 28', '#E8812F', 5.5),
    stroke('M15 35Q15 29.5 22 28', '#C8641C', 5.5),
    // back legs stretched
    path('M34 56L20 66l3 4 16-8z', '#E8812F'),
    path('M40 60L30 74l4 3 12-12z', '#D86F22'),
    // body
    path('M30 52Q34 40 52 42Q68 44 74 50Q72 62 56 64Q38 66 30 52z', '#F28C38'),
    path('M34 58Q48 66 70 56Q64 64 52 65Q40 66 34 58z', '#FCD9B4'),
    stroke('M44 44q-2 6 0 10', '#D9691F', 2.4),
    stroke('M52 43q-2 6 0 10', '#D9691F', 2.4),
    stroke('M60 44q-1 5 1 9', '#D9691F', 2.4),
    // front legs reaching
    path('M68 54l16 6-2 4-16-4z', '#F28C38'),
    path('M64 58l12 12-3 3-12-10z', '#E8812F'),
    // head
    circle(76, 44, 11, '#F28C38'),
    poly('68,38 69,26 76,34', '#F28C38'),
    poly('80,34 86,25 86,38', '#F28C38'),
    poly('70,36 70.5,30 74,34', '#FFB6A8'),
    poly('82,34 85,29 85,36', '#FFB6A8'),
    ellipse(80, 48, 5.5, 4.2, '#FCD9B4'),
    ellipse(73.5, 42.5, 2.2, 2.8, '#2E9E5B'),
    ellipse(81.5, 42.5, 2.2, 2.8, '#2E9E5B'),
    ellipse(73.8, 42.8, 0.9, 2, '#14271B'),
    ellipse(81.8, 42.8, 0.9, 2, '#14271B'),
    path('M79.5 46.5h3l-1.5 1.8z', '#E66A7A'),
    stroke('M84 48l8-1M84 50l8 1', '#FFFFFF', 0.9, { opacity: 0.9 }),
  ],
};

const deer: Art = {
  defs: [SKY],
  shapes: [
    bg('sky'),
    cloud(60, 14, 0.9),
    // forest
    ...[
      [8, 66, 14],
      [20, 60, 18],
      [86, 62, 16],
      [96, 68, 12],
    ].map(([x, y, s]) => poly(`${x},${y - s * 1.6} ${x + s * 0.7},${y} ${x - s * 0.7},${y}`, '#3F8F5A')),
    ...hills('#8ED08A', '#6DBE73', 72),
    ...speedLines(24, 44, 3, 16, '#FFFFFF', 0.9),
    shadow(56, 88, 26),
    // legs: leaping, front tucked, back stretched
    stroke('M38 60L26 70l-6 1', '#9C6131', 3.2),
    stroke('M42 62L34 76l-4 3', '#8A5428', 3.2),
    stroke('M66 58l8 8-4 6', '#9C6131', 3.2),
    stroke('M62 60l4 10-6 4', '#8A5428', 3.2),
    // body
    path('M34 54Q36 42 54 42Q68 42 72 48Q72 60 58 62Q42 64 34 54z', '#B9773E'),
    path('M38 58Q50 64 66 58Q60 63 52 63Q42 64 38 58z', '#EAC9A1'),
    // white tail flash
    path('M34 50Q28 46 30 42Q36 44 37 50z', '#FFFFFF'),
    ...[44, 50, 56].map((x) => circle(x, 48, 1.4, '#F2DDBF', { opacity: 0.9 })),
    // neck and head
    path('M64 48Q68 36 72 30L80 32Q78 42 72 50z', '#B9773E'),
    path('M72 28Q76 22 84 26L90 34Q88 38 82 36Q76 36 72 32z', '#C4834A'),
    circle(89, 34, 1.6, '#2B1C12'),
    circle(80.5, 29.5, 1.8, '#2B1C12'),
    circle(81, 29, 0.6, '#FFFFFF'),
    path('M74 26Q70 18 74 16Q76 22 77 26z', '#A86A35'),
    path('M74.6 24Q72 19 74 18', 'none', { stroke: '#F6C9A6', strokeWidth: 1.2 }),
    // small antlers
    stroke('M78 24l2-9M80 18l4-3M79 20l-3-3', '#7A4E26', 1.8),
  ],
};

const falcon: Art = {
  defs: [SKY_DEEP],
  shapes: [
    bg('skyDeep'),
    cloud(4, 80, 1.1),
    cloud(68, 12, 0.8, '#FFFFFF', 0.85),
    cloud(80, 58, 0.6, '#FFFFFF', 0.7),
    // speed streaks along the dive
    ...[0, 1, 2, 3].map((k) => stroke(`M${2 + k * 7} ${14 + k * 8}L${24 + k * 7} ${32 + k * 8}`, '#FFFFFF', 2.2, { opacity: 0.8 - k * 0.14 })),
    g('translate(-8 0) rotate(38 56 50) scale(1.08)', [
      // tail
      path('M34 46L14 41L14 53L34 52z', '#4A5866'),
      // far wing, tucked
      path('M44 44Q30 32 16 34Q30 40 40 50z', '#3A4652'),
      // body
      path('M30 49Q34 40 52 40Q70 40 78 46Q78 56 62 58Q42 60 30 49z', '#5D6B7A'),
      path('M46 52Q60 58 74 52Q68 58 58 58.5Q50 58 46 52z', '#F4EBDD'),
      ...[52, 58, 64, 70].map((x) => stroke(`M${x} 54.5l1.5 1.6`, '#6E5B4A', 1.2)),
      // near wing, swept back along the body
      path('M64 44Q44 38 22 46Q40 46 50 52Q60 52 66 48z', '#3E4A57'),
      path('M60 45Q46 42 30 46Q44 46 52 50z', '#6C7B8A'),
      ...[30, 37, 44].map((x) => stroke(`M${x} ${46.5 + (x - 30) * 0.05}l5 2.6`, '#8C9BA9', 1.1)),
      // talons tucked
      path('M62 57l4 4 3-1', 'none', { stroke: '#F2C230', strokeWidth: 1.8, strokeLinecap: 'round' }),
      // head in profile
      circle(80, 46, 8.5, '#4E5C6B'),
      path('M73 47Q76 54 84 53Q86 50 85 47Q80 49 73 47z', '#F4EBDD'),
      path('M78 46q-1 5 1 9q2-4 1-9z', '#2E3842'),
      circle(82, 44, 2.7, '#F2C230'),
      circle(82.3, 44, 1.6, '#1B1F24'),
      circle(82.8, 43.4, 0.55, '#FFFFFF'),
      path('M87 43.5Q92 44 92.5 47.5Q92 50.5 89 51Q90 48.5 87 48z', '#F2C230'),
      path('M89.8 49.4Q92 49.6 92.4 47.8Q92.2 50.6 89.2 51.2z', '#2B2F33'),
    ]),
  ],
};

// ───────────────────────────── hazards ─────────────────────────────

const accident: Art = {
  defs: [CORAL_BG],
  shapes: [
    bg('coralBg'),
    ...road(80),
    // crash burst
    poly('70,30 76,40 88,36 82,47 94,52 81,56 86,68 74,62 70,74 65,62 54,66 59,55 48,50 60,46 55,35 66,40', '#FFB43C'),
    poly('70,40 73,46 80,44 77,50 84,53 76,55 79,62 72,58 70,64 67,58 61,60 64,54 58,51 65,48 62,43 68,46', '#FFE36A'),
    // smoke
    circle(30, 30, 7, '#B8B2AE', { opacity: 0.8 }),
    circle(38, 24, 8.5, '#CFC9C4', { opacity: 0.8 }),
    circle(46, 30, 6, '#B8B2AE', { opacity: 0.7 }),
    shadow(42, 82, 30),
    // car, nose crumpled into the burst
    g('rotate(-8 42 66)', [
      path('M14 70V60Q16 54 24 53L32 44Q36 40 44 40H54Q60 40 63 46L66 52L70 50L66 57L71 59L66 63V70z', '#2F8FB5'),
      path('M34 46Q37 43 43 43H48V53H28z', '#BFE6F5'),
      path('M51 43H54Q58 43 60 47L62 53H51z', '#BFE6F5'),
      path('M14 64H66V70H14z', '#24708F'),
      rect(16, 58, 6, 3, '#FFE08A', { rx: 1.2 }),
      ...wheel(26, 70, 8),
      ...wheel(57, 70, 8),
    ]),
    ...[
      [18, 40],
      [84, 26],
    ].map(([x, y]) => sparkle(x, y, 4, '#FF7A4D')),
  ],
};

const empty: Art = {
  defs: [CORAL_BG],
  shapes: [
    bg('coralBg'),
    // dial
    circle(50, 58, 38, '#2B3237'),
    circle(50, 58, 33, '#FFF7EC'),
    path('M20.6 63A30 30 0 0 1 26 41L32 45A23 23 0 0 0 27.6 62z', '#F15B3F'),
    ...Array.from({ length: 9 }, (_, k) => {
      const a = Math.PI + (k / 8) * Math.PI;
      const r1 = 30;
      const r2 = k % 2 ? 26 : 23;
      return stroke(`M${50 + Math.cos(a) * r1} ${58 + Math.sin(a) * r1}L${50 + Math.cos(a) * r2} ${58 + Math.sin(a) * r2}`, '#2B3237', k % 2 ? 1.6 : 2.6);
    }),
    text(30, 76, 'E', 12, '#D2381F', { fontFamily: 'Geist_600SemiBold', fontWeight: '700' }),
    text(70, 76, 'F', 12, '#2B3237', { fontFamily: 'Geist_600SemiBold', fontWeight: '700' }),
    // needle at E
    path('M50 55L21 60L50 61z', '#D2381F'),
    circle(50, 58, 5, '#2B3237'),
    circle(48.6, 56.6, 1.5, '#FFFFFF', { opacity: 0.6 }),
    // pump warning lamp
    g('translate(42 30)', [
      rect(0, 0, 11, 14, '#F5A623', { rx: 1.8 }),
      rect(2, 2, 7, 4.5, '#FFF3D6', { rx: 0.8 }),
      path('M11 3h2.5l1.5 2v7a1.5 1.5 0 0 1-3 0V8h-1', 'none', { stroke: '#F5A623', strokeWidth: 1.6, strokeLinecap: 'round' }),
    ]),
    // drip
    path('M84 14Q88 20 88 23A4 4 0 0 1 80 23Q80 20 84 14z', '#F5A623', { opacity: 0.85 }),
  ],
};

const flat: Art = {
  defs: [CORAL_BG],
  shapes: [
    bg('coralBg'),
    ...road(84),
    shadow(50, 86, 34, 3),
    // flattened tyre
    path('M14 56A36 34 0 0 1 86 56Q86 74 76 84H24Q14 74 14 56z', '#262B30'),
    path('M24 56A26 25 0 0 1 76 56Q76 70 68 78H32Q24 70 24 56z', '#3A4249'),
    ...Array.from({ length: 10 }, (_, k) => {
      const a = Math.PI * 1.05 + (k / 9) * Math.PI * 0.9;
      return stroke(`M${50 + Math.cos(a) * 31} ${56 + Math.sin(a) * 29}L${50 + Math.cos(a) * 35} ${56 + Math.sin(a) * 33}`, '#4A545C', 2.2);
    }),
    circle(50, 58, 15, '#C9D2D8'),
    circle(50, 58, 6, '#8E9AA5'),
    ...[0, 1, 2, 3, 4].map((k) => {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      return circle(50 + Math.cos(a) * 10.5, 58 + Math.sin(a) * 10.5, 1.6, '#7D8A93');
    }),
    // nail
    g('rotate(-28 80 40)', [rect(78, 22, 3.4, 18, '#9AA5AD', { rx: 1 }), rect(74, 20, 11, 3.6, '#7D8A93', { rx: 1.4 })]),
    // escaping air
    stroke('M86 30q6-4 10 0', '#FFFFFF', 2.4),
    stroke('M88 22q5-5 10-2', '#FFFFFF', 2.2, { opacity: 0.8 }),
    stroke('M84 14q4-4 8-3', '#FFFFFF', 2, { opacity: 0.6 }),
  ],
};

const limit: Art = {
  defs: [CORAL_BG],
  shapes: [
    bg('coralBg'),
    ...hills('#F7B9A6', '#F2A18A', 80),
    ...signPost([
      circle(50, 40, 32, '#FFFFFF'),
      circle(50, 40, 30, '#D7321F'),
      circle(50, 40, 22, '#FFFFFF'),
      text(50, 50.5, '50', 27, '#1C2126'),
      path('M30 22A28 28 0 0 1 58 13', 'none', { stroke: '#FFFFFF', strokeWidth: 2, opacity: 0.35, strokeLinecap: 'round' }),
    ]),
  ],
};

const stop: Art = {
  defs: [CORAL_BG],
  shapes: [bg('coralBg'), ...trafficLight('red')],
};

// ───────────────────────────── remedies ─────────────────────────────

const gear = (cx: number, cy: number, r: number, fill: string) => {
  const teeth = Array.from({ length: 8 }, (_, k) =>
    g(`rotate(${k * 45} ${cx} ${cy})`, [rect(cx - r * 0.18, cy - r * 1.18, r * 0.36, r * 0.4, fill, { rx: r * 0.06 })]),
  );
  return [...teeth, circle(cx, cy, r, fill), circle(cx, cy, r * 0.42, '#EEFAF3')];
};

const repair: Art = {
  defs: [MINT_BG, STEEL],
  shapes: [
    bg('mintBg'),
    ...gear(50, 50, 26, '#BFE5CF'),
    // wrench
    g('rotate(-45 50 50)', [
      rect(45.5, 26, 9, 52, 'url(#steel)', { rx: 4 }),
      path('M38 22a12 12 0 1 0 24 0a12 12 0 1 0-24 0zM45.5 8h9v13h-9z', '#AEB9C2', { fillRule: 'evenodd' }),
      path('M40 82a10 10 0 1 0 20 0a10 10 0 1 0-20 0zm6 0a4 4 0 1 1 8 0a4 4 0 1 1-8 0z', '#AEB9C2', { fillRule: 'evenodd' }),
      rect(47, 30, 2.2, 44, '#FFFFFF', { opacity: 0.55, rx: 1 }),
    ]),
    // screwdriver
    g('rotate(45 50 50)', [
      rect(48, 14, 4, 40, 'url(#steel)', { rx: 1.5 }),
      path('M48 14h4l-0.6 -6h-2.8z', '#8E9AA5'),
      rect(43, 52, 14, 32, '#F2B33D', { rx: 6 }),
      rect(46, 56, 3, 24, '#FFD27A', { rx: 1.5 }),
      rect(43, 60, 14, 2.4, '#D9952A'),
      rect(43, 68, 14, 2.4, '#D9952A'),
    ]),
    sparkle(80, 22, 4.5),
    sparkle(20, 80, 3.5),
  ],
};

const fuel: Art = {
  defs: [MINT_BG],
  shapes: [
    bg('mintBg'),
    rect(-2, 88, 104, 14, '#9FD9BA'),
    shadow(44, 89, 26, 3),
    // pump
    rect(22, 18, 40, 70, '#2FA36B', { rx: 7 }),
    rect(22, 18, 12, 70, '#3BBC7C', { rx: 7 }),
    rect(28, 26, 28, 18, '#E9FFF4', { rx: 3 }),
    rect(31, 30, 14, 4, '#2FA36B', { rx: 1 }),
    rect(31, 37, 20, 3, '#9ADDBB', { rx: 1 }),
    rect(18, 82, 48, 8, '#23845A', { rx: 3 }),
    path('M28 52h28v8H28z', '#23845A', { opacity: 0.5 }),
    // hose and nozzle
    path('M62 34h8q8 0 8 8v30q0 6 6 6', 'none', { stroke: '#22303A', strokeWidth: 4, strokeLinecap: 'round' }),
    path('M80 74l8-6 6 4-4 10-8 2z', '#3A4249'),
    rect(62, 30, 6, 10, '#22303A', { rx: 2 }),
    // drop
    path('M44 56Q50 64 50 68A6 6 0 0 1 38 68Q38 64 44 56z', '#FFC93C'),
    path('M41 66a3 3 0 0 0 2 3', 'none', { stroke: '#FFFFFF', strokeWidth: 1.4, opacity: 0.7, strokeLinecap: 'round' }),
    sparkle(80, 22, 4.5),
  ],
};

const spare: Art = {
  defs: [MINT_BG],
  shapes: [
    bg('mintBg'),
    rect(-2, 84, 104, 18, '#9FD9BA'),
    shadow(50, 86, 30, 3),
    circle(50, 52, 34, '#262B30'),
    ...Array.from({ length: 16 }, (_, k) => {
      const a = (k / 16) * Math.PI * 2;
      return stroke(`M${50 + Math.cos(a) * 29} ${52 + Math.sin(a) * 29}L${50 + Math.cos(a) * 34} ${52 + Math.sin(a) * 34}`, '#40494F', 2.6);
    }),
    circle(50, 52, 23, '#3A4249'),
    circle(50, 52, 17, '#E3E9ED'),
    circle(50, 52, 17, '#000', { opacity: 0, stroke: '#AEB9C2', strokeWidth: 2 }),
    circle(50, 52, 6, '#8E9AA5'),
    ...[0, 1, 2, 3, 4].map((k) => {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      return circle(50 + Math.cos(a) * 11.5, 52 + Math.sin(a) * 11.5, 1.8, '#8E9AA5');
    }),
    path('M28 34A30 30 0 0 1 46 22', 'none', { stroke: '#FFFFFF', strokeWidth: 3, opacity: 0.35, strokeLinecap: 'round' }),
    sparkle(84, 20, 6),
    sparkle(18, 22, 4),
    sparkle(86, 70, 3.5),
  ],
};

const unlimited: Art = {
  defs: [MINT_BG],
  shapes: [
    bg('mintBg'),
    ...hills('#A9E2C4', '#8FD6B0', 80),
    ...signPost([
      circle(50, 40, 32, '#2B3237'),
      circle(50, 40, 30, '#FFFFFF'),
      text(50, 50.5, '50', 27, '#B9C2C8'),
      g('rotate(-45 50 40)', [
        rect(21, 37.6, 58, 1.6, '#2B3237'),
        rect(21, 34, 58, 1.6, '#2B3237'),
        rect(21, 41.2, 58, 1.6, '#2B3237'),
        rect(21, 44.8, 58, 1.6, '#2B3237'),
      ]),
    ]),
    sparkle(84, 18, 5),
  ],
};

const go: Art = {
  defs: [MINT_BG],
  shapes: [bg('mintBg'), ...trafficLight('green')],
};

// ───────────────────────────── safeties ─────────────────────────────

/** One side of a laurel wreath, curving up on the left of (0, 0). */
function laurelBranch(): Shape[] {
  // Quadratic curve P0 → P2 through control P1.
  const P = [
    [-22, 26],
    [-38, 4],
    [-22, -18],
  ];
  const at = (t: number) => [0, 1].map((i) => (1 - t) ** 2 * P[0][i] + 2 * (1 - t) * t * P[1][i] + t * t * P[2][i]);
  const tangent = (t: number) => [0, 1].map((i) => 2 * (1 - t) * (P[1][i] - P[0][i]) + 2 * t * (P[2][i] - P[1][i]));
  const leaves: Shape[] = [];
  for (let k = 0; k < 7; k++) {
    const t = 0.08 + k * 0.13;
    const [x, y] = at(t);
    const [dx, dy] = tangent(t);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    for (const side of [-1, 1]) {
      const a = angle + side * 38;
      const r = (a * Math.PI) / 180;
      leaves.push(
        ellipse(x + Math.cos(r) * 4, y + Math.sin(r) * 4, 4.6, 2.1, side < 0 ? '#5A9E42' : '#6DB352', {
          transform: `rotate(${a.toFixed(1)} ${(x + Math.cos(r) * 4).toFixed(1)} ${(y + Math.sin(r) * 4).toFixed(1)})`,
        }),
      );
    }
  }
  const [tx, ty] = at(1);
  leaves.push(ellipse(tx, ty - 3, 2.1, 4.4, '#6DB352'));
  return [stroke(`M${P[0][0]} ${P[0][1]}Q${P[1][0]} ${P[1][1]} ${P[2][0]} ${P[2][1]}`, '#4F8F3A', 2), ...leaves];
}

const ace: Art = {
  defs: [GOLD_BG],
  shapes: [
    bg('goldBg'),
    ...rays(50, 46, 16, '#FFFFFF', 0.28),
    // chequered flag
    g('rotate(-12 70 30)', [
      rect(70, 10, 2.4, 50, '#5A4A2A'),
      ...Array.from({ length: 12 }, (_, k) => rect(72.4 + (k % 4) * 6, 10 + Math.floor(k / 4) * 6, 6, 6, (k + Math.floor(k / 4)) % 2 ? '#FFFFFF' : '#1C2126')),
    ]),
    // laurel
    ...[-1, 1].map((side) => g(`translate(50 50) scale(${side} 1)`, laurelBranch())),
    shadow(50, 80, 20, 2.6),
    // helmet
    path('M28 58Q28 30 52 30Q74 30 74 56V66Q74 72 66 72H40Q28 72 28 58z', '#E53B2E'),
    path('M30 56Q30 34 50 32Q38 40 38 60z', '#F26A57'),
    path('M46 30Q52 30 56 31V72H46z', '#FFFFFF'),
    path('M50 30.4h2V72h-2z', '#E53B2E', { opacity: 0.35 }),
    // visor
    path('M52 44H72Q76 44 76 50V56Q76 60 72 60H54Q50 60 50 56V48Q50 44 52 44z', '#22303A'),
    path('M55 47H66', 'none', { stroke: '#7FD0F5', strokeWidth: 2.4, strokeLinecap: 'round', opacity: 0.85 }),
    rect(38, 66, 30, 6, '#B52C22', { rx: 3 }),
    sparkle(24, 24, 5),
  ],
};

const tanker: Art = {
  defs: [GOLD_BG, STEEL],
  shapes: [
    bg('goldBg'),
    ...rays(50, 40, 16, '#FFFFFF', 0.25),
    ...road(76),
    shadow(50, 78, 44, 2.8),
    // tank on its trailer
    rect(4, 62, 66, 5, '#3A4249', { rx: 1.5 }),
    rect(6, 34, 64, 30, 'url(#steel)', { rx: 15 }),
    rect(6, 46, 64, 6, '#F28C28'),
    rect(14, 30, 10, 5, '#AEB9C2', { rx: 1.5 }),
    rect(46, 30, 10, 5, '#AEB9C2', { rx: 1.5 }),
    path('M12 40Q20 37 40 37', 'none', { stroke: '#FFFFFF', strokeWidth: 2.4, opacity: 0.8, strokeLinecap: 'round' }),
    // drop on the tank
    path('M38 48Q41.5 52 41.5 54.5A3.5 3.5 0 0 1 34.5 54.5Q34.5 52 38 48z', '#FFFFFF'),
    // cab
    path('M70 66V44Q70 38 76 38H86Q90 38 92 42L98 54V66z', '#D9412E'),
    path('M78 42H86Q88 42 89.5 45L93 52H78z', '#BFE6F5'),
    path('M70 60H98V66H70z', '#B23324'),
    rect(94, 56, 4, 3, '#FFE08A', { rx: 1 }),
    rect(72, 46, 3, 10, '#B23324', { rx: 1 }),
    ...wheel(18, 68, 7),
    ...wheel(34, 68, 7),
    ...wheel(84, 68, 7),
  ],
};

const proof: Art = {
  defs: [GOLD_BG],
  shapes: [
    bg('goldBg'),
    ...rays(50, 50, 16, '#FFFFFF', 0.28),
    shadow(42, 86, 28, 3),
    // tyre, three quarters
    circle(40, 54, 32, '#262B30'),
    ...Array.from({ length: 16 }, (_, k) => {
      const a = (k / 16) * Math.PI * 2;
      return stroke(`M${40 + Math.cos(a) * 27} ${54 + Math.sin(a) * 27}L${40 + Math.cos(a) * 32} ${54 + Math.sin(a) * 32}`, '#40494F', 2.6);
    }),
    circle(40, 54, 21, '#3A4249'),
    circle(40, 54, 15, '#E3E9ED'),
    circle(40, 54, 5.5, '#8E9AA5'),
    path('M20 36A28 28 0 0 1 36 24', 'none', { stroke: '#FFFFFF', strokeWidth: 3, opacity: 0.35, strokeLinecap: 'round' }),
    // shield
    path('M70 40l18 6v12q0 14-18 22q-18-8-18-22V46z', '#2E9E5B'),
    path('M70 44l14 4.6V58q0 11-14 17.6Q56 69 56 58V48.6z', '#3CC273'),
    stroke('M63 59l5 5 9-11', '#FFFFFF', 3.4),
    sparkle(86, 26, 5),
    sparkle(18, 84, 3.5),
  ],
};

const priority: Art = {
  defs: [GOLD_BG],
  shapes: [
    bg('goldBg'),
    // beacon beams
    path('M67 31L16 0L2 20z', '#8FCBFF', { opacity: 0.75 }),
    path('M67 31L16 0L9 10z', '#D6ECFF', { opacity: 0.6 }),
    path('M73 31L104 0L104 24z', '#FF4A36', { opacity: 0.38 }),
    ...road(78),
    shadow(52, 80, 46, 2.8),
    // body
    path('M4 70V44Q4 40 8 40H58V70z', '#E0392B'),
    path('M58 70V42Q58 36 64 36H80Q86 36 88 42L96 56V70z', '#E0392B'),
    path('M66 40H80Q83 40 84.5 43L89 52H66z', '#BFE6F5'),
    rect(4, 62, 92, 8, '#B42C20'),
    rect(4, 52, 54, 3, '#FFFFFF', { opacity: 0.9 }),
    ...[8, 22, 36].map((x) => rect(x, 44, 10, 6, '#C2301F', { rx: 1.5 })),
    // ladder
    rect(6, 32, 50, 3, '#D9DEE2'),
    rect(6, 38, 50, 3, '#D9DEE2'),
    ...[10, 18, 26, 34, 42, 50].map((x) => rect(x, 32, 2.2, 9, '#D9DEE2')),
    // beacon
    rect(63, 28, 7, 8, '#3D8BFF', { rx: 2.5 }),
    rect(70, 28, 7, 8, '#FF4A36', { rx: 2.5 }),
    rect(64.5, 29.5, 2.6, 3, '#CFE4FF', { rx: 1 }),
    rect(71.5, 29.5, 2.6, 3, '#FFD0C8', { rx: 1 }),
    rect(92, 58, 4, 3.4, '#FFE08A', { rx: 1 }),
    ...wheel(20, 70, 8),
    ...wheel(44, 70, 8),
    ...wheel(80, 70, 8),
    sparkle(90, 16, 4),
  ],
};

export const ROUTE_ART = {
  d25: turtle,
  d50: hen,
  d75: cat,
  d100: deer,
  d200: falcon,
  accident,
  empty,
  flat,
  limit,
  stop,
  repair,
  fuel,
  spare,
  unlimited,
  go,
  ace,
  tanker,
  proof,
  priority,
} as const satisfies Record<string, Art>;

export type ArtKey = keyof typeof ROUTE_ART;

// ───────────────────────────── as SVG text ─────────────────────────────

const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function shapeToSvg(s: Shape): string {
  const attrs = Object.entries(s.a)
    .map(([k, val]) => `${kebab(k)}="${val}"`)
    .join(' ');
  if (s.kids) return `<g ${attrs}>${s.kids.map(shapeToSvg).join('')}</g>`;
  if (s.text !== undefined) return `<text ${attrs}>${s.text}</text>`;
  return `<${s.el} ${attrs}/>`;
}

/** An illustration as an SVG document (for previews and tests). */
export function artToSvg(art: Art, size = 200): string {
  const defs = art.defs
    .map((d) => {
      const stops = d.stops.map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}"${op !== undefined ? ` stop-opacity="${op}"` : ''}/>`).join('');
      return d.radial
        ? `<radialGradient id="${d.id}" cx="0.5" cy="0.45" r="0.7">${stops}</radialGradient>`
        : `<linearGradient id="${d.id}" x1="${d.x1 ?? 0}" y1="${d.y1 ?? 0}" x2="${d.x2 ?? 0}" y2="${d.y2 ?? 1}">${stops}</linearGradient>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><defs>${defs}</defs>${art.shapes.map(shapeToSvg).join('')}</svg>`;
}
