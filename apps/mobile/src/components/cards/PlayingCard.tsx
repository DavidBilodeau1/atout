import { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Card, Suit as SuitName } from '@atout/engine';
import { isRedSuit } from '@atout/engine';
import { Icon, type IconName } from '@/components/ui/Icon';
import { usePalette } from '@/theme/surface';
import { color, font } from '@/theme/tokens';
import { useCardStyle, type NumberFace } from './cardStyle';
import { QuadDisc } from './QuadDisc';
import { Suit } from './Suit';

export const CARD_RATIO = 1.4;

export type Tone = 'gold' | 'frost' | 'coral' | 'mint';
const TONES: Record<Tone, { fg: string; bg: string }> = {
  gold: { fg: '#9A6B1C', bg: 'rgba(227,181,98,0.2)' },
  frost: { fg: '#2F7FA3', bg: 'rgba(120,196,228,0.22)' },
  coral: { fg: color.coralDeep, bg: 'rgba(232,104,79,0.16)' },
  mint: { fg: '#2E8A5E', bg: 'rgba(134,211,172,0.22)' },
};

/** What a game wants to show on a card instead of its classic centre (e.g. "Freeze"). */
export interface Emblem {
  icon?: IconName;
  /** Big text instead of an icon, e.g. "×2". */
  text?: string;
  label?: string;
  tone: Tone;
  /** Ink instead of the tone's (e.g. the colour of the card's suit). */
  ink?: string;
  /** Disc behind an `ink` emblem, opaque; default: the ink, faint. */
  tint?: string;
  /** A disc in these four colours instead of a tinted one (a card that changes the suit). */
  quad?: readonly string[];
}

/** Text colour and disc tint of an emblem. */
function emblemColors(e: Emblem) {
  if (e.ink) return { fg: e.ink, bg: e.tint ?? `${e.ink}22` };
  if (e.quad) return { fg: color.ink, bg: 'transparent' };
  return TONES[e.tone];
}

export interface PlayingCardProps {
  card: Card;
  width: number;
  emblem?: Emblem | null;
  /** Glow around the card. */
  glow?: Tone | null;
  /** Greyed out (e.g. the cards of a player who busted). */
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
}

// Pip positions on a 0–1 grid; pips in the lower half are drawn upside down.
const PIPS: Record<string, [number, number][]> = {
  '2': [
    [0.5, 0],
    [0.5, 1],
  ],
  '3': [
    [0.5, 0],
    [0.5, 0.5],
    [0.5, 1],
  ],
  '4': [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  '5': [
    [0, 0],
    [1, 0],
    [0.5, 0.5],
    [0, 1],
    [1, 1],
  ],
  '6': [
    [0, 0],
    [1, 0],
    [0, 0.5],
    [1, 0.5],
    [0, 1],
    [1, 1],
  ],
  '7': [
    [0, 0],
    [1, 0],
    [0.5, 0.25],
    [0, 0.5],
    [1, 0.5],
    [0, 1],
    [1, 1],
  ],
  '8': [
    [0, 0],
    [1, 0],
    [0.5, 0.25],
    [0, 0.5],
    [1, 0.5],
    [0.5, 0.75],
    [0, 1],
    [1, 1],
  ],
  '9': [
    [0, 0],
    [1, 0],
    [0, 1 / 3],
    [1, 1 / 3],
    [0.5, 0.5],
    [0, 2 / 3],
    [1, 2 / 3],
    [0, 1],
    [1, 1],
  ],
  '10': [
    [0, 0],
    [1, 0],
    [0.5, 1 / 6],
    [0, 1 / 3],
    [1, 1 / 3],
    [0, 2 / 3],
    [1, 2 / 3],
    [0.5, 5 / 6],
    [0, 1],
    [1, 1],
  ],
};

function cardLabel(card: Card): string {
  if (card.kind === 'standard') return `${card.rank} ${card.suit}`;
  if (card.kind === 'joker') return 'joker';
  return card.bonus;
}

/** A classic playing card face, from tiny (opponents) to large (your hand). */
export const PlayingCard = memo(function PlayingCard({ card, width: w, emblem, glow, muted, style }: PlayingCardProps) {
  const h = w * CARD_RATIO;
  const tiny = w < 44;
  const cs = useCardStyle();
  const custom = cs.face?.(card, w) ?? null;
  const nf = cs.numberFace?.(card) ?? null;
  const ink = nf ? nf.color : card.kind === 'standard' ? (cs.suitInk?.[card.suit] ?? (isRedSuit(card.suit) ? color.suitRed : color.ink)) : color.ink;
  const glowColor = glow ? (glow === 'gold' ? color.gold : glow === 'frost' ? color.frost : glow === 'coral' ? color.coral : color.mint) : null;

  return (
    <View
      accessible
      accessibilityLabel={cardLabel(card)}
      style={[
        styles.card,
        { width: w, height: h, borderRadius: w * 0.11 },
        glowColor && { borderColor: glowColor, borderWidth: Math.max(1.5, w * 0.04), shadowColor: glowColor, shadowOpacity: 0.9, shadowRadius: w * 0.18 },
        style,
      ]}
    >
      <View style={[styles.face, { borderRadius: w * 0.1 }]}>
        {custom ??
          (tiny ? <TinyFace card={card} w={w} ink={ink} emblem={emblem} nf={nf} /> : <FullFace card={card} w={w} h={h} ink={ink} emblem={emblem} nf={nf} />)}
      </View>
      {muted && <MutedWash radius={w * 0.1} />}
    </View>
  );
});

function TinyFace({ card, w, ink, emblem, nf }: { card: Card; w: number; ink: string; emblem?: Emblem | null; nf: NumberFace | null }) {
  if (emblem?.quad) {
    const d = w * 0.7;
    return (
      <View style={styles.center}>
        <QuadDisc size={d} colors={emblem.quad} hole={emblem.text ? 0.62 : 0} />
        {emblem.text ? <Text style={[styles.rank, styles.overDisc, { fontSize: d * 0.3, color: color.ink }]}>{emblem.text}</Text> : null}
      </View>
    );
  }
  if (emblem) {
    const tone = emblemColors(emblem);
    return (
      <View style={styles.center}>
        {emblem.icon ? (
          <Icon name={emblem.icon} size={w * 0.62} color={tone.fg} strokeWidth={2.4} />
        ) : (
          <Text style={[styles.rank, { fontSize: w * 0.46, color: tone.fg }]}>{emblem.text}</Text>
        )}
      </View>
    );
  }
  if (nf) {
    return (
      <View style={styles.center}>
        <Text style={[styles.rank, { fontSize: w * (nf.label.length > 1 ? 0.5 : 0.62), color: nf.color, letterSpacing: -w * 0.02 }]}>{nf.label}</Text>
        <View style={{ width: w * 0.42, height: Math.max(2, w * 0.07), borderRadius: w, backgroundColor: nf.color, marginTop: w * 0.02 }} />
      </View>
    );
  }
  if (card.kind !== 'standard') return <Star size={w * 0.6} color={color.goldDeep} />;
  return (
    <View style={styles.center}>
      <Text style={[styles.rank, { fontSize: w * (card.rank === '10' ? 0.42 : 0.5), color: ink, marginBottom: -w * 0.04 }]}>{card.rank}</Text>
      <Suit suit={card.suit} size={w * 0.32} color={ink} />
    </View>
  );
}

function Corner({ card, w, ink, nf, flipped }: { card: Card; w: number; ink: string; nf: NumberFace | null; flipped?: boolean }) {
  const rank = nf ? nf.label : card.kind === 'standard' ? card.rank : card.kind === 'joker' ? 'J' : '★';
  return (
    <View
      style={[
        styles.corner,
        { width: w * 0.2 },
        // Explicit sides: an `undefined` later in a style array doesn't clear an earlier value.
        // Numbers stay upright, or a 6 would read as a 9.
        flipped ? { right: w * 0.045, bottom: w * 0.05, transform: nf ? undefined : [{ rotate: '180deg' }] } : { left: w * 0.045, top: w * 0.05 },
      ]}
    >
      <Text style={[styles.rank, { fontSize: w * (rank.length > 1 ? 0.18 : 0.21), color: ink, letterSpacing: rank.length > 1 ? -w * 0.015 : 0 }]}>
        {card.kind === 'joker' && !nf ? '★' : rank}
      </Text>
      {card.kind === 'standard' && !nf && <Suit suit={card.suit} size={w * 0.13} color={ink} />}
    </View>
  );
}

function FullFace({ card, w, h, ink, emblem, nf }: { card: Card; w: number; h: number; ink: string; emblem?: Emblem | null; nf: NumberFace | null }) {
  // A number-style deck with nothing to print in the corners: the emblem alone, bigger.
  const bare = !!nf && !nf.label && !!emblem;
  return (
    <>
      {!bare && <Corner card={card} w={w} ink={ink} nf={nf} />}
      {!bare && <Corner card={card} w={w} ink={ink} nf={nf} flipped />}
      {emblem ? (
        <EmblemArt emblem={emblem} w={w} h={h} bare={bare} />
      ) : nf ? (
        <NumberArt nf={nf} w={w} h={h} />
      ) : (
        <View style={[styles.center, { marginHorizontal: w * 0.2, marginVertical: h * 0.12 }]}>
          {card.kind === 'standard' ? <StandardArt card={card} w={w} h={h} ink={ink} /> : <Star size={w * 0.5} color={color.goldDeep} />}
        </View>
      )}
    </>
  );
}

/**
 * A game's emblem in place of the pips. The disc sits a little above centre and the
 * label in the band between the two corner indices, so neither ever touches them.
 */
function EmblemArt({ emblem, w, h, bare }: { emblem: Emblem; w: number; h: number; bare?: boolean }) {
  const tone = emblemColors(emblem);
  const d = w * (bare ? 0.64 : emblem.quad ? 0.5 : 0.46);
  const top = h * (bare ? 0.4 : 0.37) - d / 2;
  const label = emblem.label?.toUpperCase();
  // Fit the label in ~56% of the width (~80% without corners): long labels ("Retourne 3") get a smaller size.
  const size = label ? Math.min(w * 0.11, (w * (bare ? 0.8 : 0.56)) / (label.length * 0.7)) : 0;
  return (
    <>
      <View
        style={[styles.emblemDisc, { position: 'absolute', left: (w - d) / 2 - 1.5, top, width: d, height: d, borderRadius: d / 2, backgroundColor: tone.bg }]}
      >
        {emblem.quad && (
          <View style={StyleSheet.absoluteFill}>
            <QuadDisc size={d} colors={emblem.quad} hole={emblem.text || emblem.icon ? 0.6 : 0} />
          </View>
        )}
        {emblem.quad && !emblem.text && !emblem.icon ? null : emblem.icon ? (
          <Icon name={emblem.icon} size={d * 0.62} color={tone.fg} strokeWidth={2.2} />
        ) : (
          <Text style={[styles.rank, { fontSize: d * (emblem.quad ? 0.3 : 0.46), color: tone.fg }]}>{emblem.text}</Text>
        )}
      </View>
      {label && size >= 6.5 && (
        <Text
          numberOfLines={1}
          style={[
            styles.emblemLabel,
            {
              position: 'absolute',
              left: w * (bare ? 0.08 : 0.2),
              right: w * (bare ? 0.08 : 0.2),
              top: top + d + w * 0.05,
              fontSize: size,
              lineHeight: size * 1.2,
              letterSpacing: size * 0.06,
              color: tone.fg,
            },
          ]}
        >
          {label}
        </Text>
      )}
    </>
  );
}

/** A number card: the number big, on a soft band of its colour. */
function NumberArt({ nf, w, h }: { nf: NumberFace; w: number; h: number }) {
  const long = nf.label.length > 1;
  return (
    <View style={[styles.center, { marginHorizontal: w * 0.2, marginVertical: h * 0.14 }]}>
      <View
        style={[
          styles.numberBand,
          { width: w * 0.58, height: h * 0.52, borderRadius: w * 0.29, backgroundColor: nf.tint ?? `${nf.color}1C`, borderColor: `${nf.color}55` },
        ]}
      >
        <Text style={[styles.rank, { fontSize: w * (long ? 0.4 : 0.5), color: nf.color, letterSpacing: long ? -w * 0.025 : 0 }]}>{nf.label}</Text>
      </View>
    </View>
  );
}

function StandardArt({ card, w, h, ink }: { card: Extract<Card, { kind: 'standard' }>; w: number; h: number; ink: string }) {
  if (card.rank === 'A') return <Suit suit={card.suit} size={w * 0.46} color={ink} />;
  const pips = PIPS[card.rank];
  if (!pips) {
    // Court card without game art: a framed letter.
    return (
      <View style={[styles.court, { borderColor: ink, borderRadius: w * 0.05 }]}>
        <Text style={[styles.rank, { fontSize: w * 0.36, color: ink }]}>{card.rank}</Text>
        <Suit suit={card.suit} size={w * 0.18} color={ink} />
      </View>
    );
  }
  // Pip columns stay clear of the corner indices (which take the outer ~25% of the width).
  const boxW = w * 0.42;
  const boxH = h * 0.66;
  const pip = w * (pips.length > 6 ? 0.14 : 0.16);
  return (
    <View style={{ width: boxW, height: boxH }}>
      {pips.map(([x, y], k) => (
        <View
          key={k}
          style={{
            position: 'absolute',
            left: x * (boxW - pip),
            top: y * (boxH - pip),
            transform: y > 0.5 ? [{ rotate: '180deg' }] : undefined,
          }}
        >
          <Suit suit={card.suit as SuitName} size={pip} color={ink} />
        </View>
      ))}
    </View>
  );
}

function Star({ size, color: fill }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M50 4l12 32 34 2-27 21 10 33-29-19-29 19 10-33L4 38l34-2z" fill={fill} />
    </Svg>
  );
}

/** Greys out a busted player's cards: darker at night, paler by day. */
function MutedWash({ radius: r }: { radius: number }) {
  const tp = usePalette().table;
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: tp.muted, borderRadius: r }]} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.ivoryEdge,
    padding: 1.5,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  face: {
    flex: 1,
    backgroundColor: color.ivory,
    overflow: 'hidden',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  corner: {
    position: 'absolute',
    alignItems: 'center',
    zIndex: 1,
  },
  rank: {
    fontFamily: font.displayBold,
    includeFontPadding: false,
    textAlign: 'center',
  },
  emblemDisc: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  overDisc: {
    position: 'absolute',
  },
  numberBand: {
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emblemLabel: {
    fontFamily: font.bodyBold,
    textAlign: 'center',
  },
  court: {
    flex: 1,
    alignSelf: 'stretch',
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
