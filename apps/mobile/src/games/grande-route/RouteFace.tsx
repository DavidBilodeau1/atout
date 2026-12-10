import { memo, useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Line, Path, Polygon, Polyline, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { Card } from '@atout/engine';
import { gr } from '@atout/games';
import type { CardStyle } from '@/components/cards/cardStyle';
import { useT, type TKey } from '@/i18n';
import { color, font } from '@/theme/tokens';
import { ROUTE_ART, type Art, type ArtKey, type Shape } from './art';

/** Ink and pale tint of each card type (design.md: blue road, coral hurts, mint saves, gold gives). */
export const TYPE_COLORS: Record<gr.CardType, { ink: string; tint: string; frame: string }> = {
  distance: { ink: '#1D62B4', tint: '#E3EEFB', frame: '#9CC1EA' },
  hazard: { ink: '#C2412D', tint: '#FDE4DC', frame: '#F0A796' },
  remedy: { ink: '#1F8556', tint: '#DDF6E9', frame: '#93D3B2' },
  safety: { ink: '#8A5E00', tint: '#FFF1CC', frame: '#F4BE00' },
};

export function keyOf(card: Card): gr.RouteKey | null {
  return card.kind === 'bonus' && card.bonus in ROUTE_ART ? (card.bonus as gr.RouteKey) : null;
}

export const cardName = (key: gr.RouteKey) => `gr.card.${key}` as TKey;

// ───────────────────────────── the illustration ─────────────────────────────

const ELEMENTS = { path: Path, circle: Circle, ellipse: Ellipse, rect: Rect, polygon: Polygon, line: Line, polyline: Polyline };

function renderShape(s: Shape, key: number, suffix: string): React.ReactNode {
  // Gradient ids are made unique per drawing (on the web they share one document).
  const a: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(s.a)) a[k] = typeof v === 'string' && v.startsWith('url(#') ? v.replace(/\)$/, `${suffix})`) : v;
  if (s.el === 'g')
    return (
      <G key={key} {...a}>
        {s.kids?.map((c, i) => renderShape(c, i, suffix))}
      </G>
    );
  if (s.el === 'text') {
    const { fontWeight: _w, ...rest } = a;
    return (
      <SvgText key={key} {...rest}>
        {s.text}
      </SvgText>
    );
  }
  const El = ELEMENTS[s.el] as unknown as React.ComponentType<Record<string, string | number>>;
  return <El key={key} {...a} />;
}

/** One of the game's illustrations, `size` points square. */
export const RouteArt = memo(function RouteArt({ art, size }: { art: Art; size: number }) {
  const suffix = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        {art.defs.map((d) => {
          const stops = d.stops.map(([o, c, op], k) => <Stop key={k} offset={o} stopColor={c} stopOpacity={op ?? 1} />);
          return d.radial ? (
            <RadialGradient key={d.id} id={d.id + suffix} cx="0.5" cy="0.45" r="0.7">
              {stops}
            </RadialGradient>
          ) : (
            <LinearGradient key={d.id} id={d.id + suffix} x1={d.x1 ?? 0} y1={d.y1 ?? 0} x2={d.x2 ?? 0} y2={d.y2 ?? 1}>
              {stops}
            </LinearGradient>
          );
        })}
      </Defs>
      {art.shapes.map((s, i) => renderShape(s, i, suffix))}
    </Svg>
  );
});

// ───────────────────────────── the card face ─────────────────────────────

/**
 * A card of La Grande Route: its picture in a window framed in the colour of
 * its type, and under it the distance or the card's name. Safeties get a gold
 * frame round the whole card. Small cards keep the picture and a band of colour.
 */
export const RouteFace = memo(function RouteFace({ card, w }: { card: Card; w: number }) {
  const t = useT();
  const key = keyOf(card);
  if (!key) return null;
  const type = gr.cardType(key);
  const c = TYPE_COLORS[type];
  const art = ROUTE_ART[key as ArtKey];
  const h = w * 1.4 - 3;
  const inner = w - 3;
  const km = type === 'distance' ? gr.KM[key as gr.DistanceKey] : null;

  if (w < 44) {
    const pic = inner - 4;
    return (
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', backgroundColor: c.tint }]}>
        <View style={{ marginTop: 2, width: pic, height: pic, borderRadius: pic * 0.14, overflow: 'hidden' }}>
          <RouteArt art={art} size={pic} />
        </View>
        <View style={[styles.tinyBand, { backgroundColor: c.ink }]}>
          {km !== null && <Text style={[styles.km, { fontSize: w * 0.3, color: '#FFFFFF' }]}>{km}</Text>}
        </View>
      </View>
    );
  }

  const pad = inner * 0.06;
  const pic = inner - pad * 2;
  const label = t(cardName(key));
  const labelTop = pad + pic;
  const room = h - labelTop - pad * 0.6;
  const nameSize = Math.min(w * 0.105, (inner * 0.92) / Math.max(6, label.length * 0.5));
  return (
    <View style={StyleSheet.absoluteFill}>
      {type === 'safety' && (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.safetyFrame,
            { borderColor: c.frame, borderRadius: w * 0.09, margin: w * 0.025, borderWidth: Math.max(1.5, w * 0.025) },
          ]}
        />
      )}
      <View
        style={{ position: 'absolute', left: pad, top: pad, width: pic, height: pic, borderRadius: pic * 0.1, overflow: 'hidden', backgroundColor: c.tint }}
      >
        <RouteArt art={art} size={pic} />
        <View style={[StyleSheet.absoluteFill, { borderRadius: pic * 0.1, borderWidth: Math.max(1, w * 0.018), borderColor: c.frame }]} />
      </View>
      <View style={[styles.label, { top: labelTop, height: room, paddingHorizontal: pad * 0.6 }]}>
        {km !== null ? (
          <View style={styles.kmRow}>
            <Text style={[styles.km, { fontSize: w * 0.26, color: c.ink }]}>{km}</Text>
            <Text style={[styles.kmUnit, { fontSize: w * 0.11, color: c.ink }]}>km</Text>
          </View>
        ) : (
          <Text
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={[styles.name, { fontSize: nameSize, lineHeight: nameSize * 1.12, color: c.ink, letterSpacing: nameSize * 0.04 }]}
          >
            {label.toUpperCase()}
          </Text>
        )}
      </View>
    </View>
  );
});

/** How La Grande Route's cards are drawn: entirely its own faces. */
export const routeCardStyle: CardStyle = {
  face: (card, w) => (keyOf(card) ? <RouteFace card={card} w={w} /> : null),
};

const styles = StyleSheet.create({
  tinyBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: '72%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  safetyFrame: {
    position: 'absolute',
  },
  label: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kmRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  km: {
    fontFamily: font.displayBlack,
    includeFontPadding: false,
    textAlign: 'center',
  },
  kmUnit: {
    fontFamily: font.bodyBold,
    includeFontPadding: false,
  },
  name: {
    fontFamily: font.bodyBold,
    textAlign: 'center',
    includeFontPadding: false,
    color: color.ink,
  },
});
