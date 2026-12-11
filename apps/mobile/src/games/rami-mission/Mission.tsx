import { StyleSheet, Text, View } from 'react-native';
import type { Card, Rank, Suit as SuitName } from '@atout/engine';
import { RANKS, isRedSuit } from '@atout/engine';
import type { rm } from '@atout/games';
import { CardBack } from '@/components/cards/CardBack';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { Suit } from '@/components/cards/Suit';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import type { T, TKey } from '@/i18n';
import { usePalette } from '@/theme/surface';
import { color, day, font, radius, space } from '@/theme/tokens';

/**
 * How a mission is written: short chips for the table ("3 pareilles",
 * "Suite de 5 ♦"), and a full card for the sheet, with the cards it asks for
 * drawn as outlines.
 */

const suitInk = (s: SuitName) => (isRedSuit(s) ? color.suitRed : color.ink);

/** The ranks of an imposed run: from `from`, `length` ranks up (an Ace after the King). */
export function fixedRanks(from: Rank, length: number): Rank[] {
  const start = RANKS.indexOf(from);
  return Array.from({ length }, (_, k) => (start + k === 13 ? 'A' : RANKS[start + k]));
}

/** A mission chip: what one part of the mission asks for, in a few words. */
export function ReqChip({ req, t, small }: { req: rm.Req; t: T; small?: boolean }) {
  const p = usePalette();
  const size = small ? 12 : 13;
  const glyph = (
    <View
      style={[
        styles.glyph,
        { backgroundColor: req.kind === 'set' ? p.fills.sky.tint : p.fills.mint.tint, borderColor: req.kind === 'set' ? p.fills.sky.lip : p.fills.mint.lip },
      ]}
    >
      <Icon name={req.kind === 'set' ? 'layers' : 'chevron'} size={11} color={req.kind === 'set' ? p.fills.sky.ink : p.fills.mint.ink} strokeWidth={2.6} />
    </View>
  );
  let body: React.ReactNode;
  if (req.kind === 'set') {
    body = (
      <Txt variant="label" size={size}>
        {req.rank ? t('rm.req.setRank', { n: req.size, r: req.rank }) : t('rm.req.set', { n: req.size })}
      </Txt>
    );
  } else if (req.from) {
    const ranks = fixedRanks(req.from, req.length);
    const s = req.suit as SuitName;
    body = (
      <View style={styles.inline}>
        <Txt variant="label" size={size} style={{ color: suitInk(s) }}>
          {ranks[0]}
        </Txt>
        <Suit suit={s} size={size - 1} color={suitInk(s)} />
        <Txt variant="caption" tone="faint" size={size - 1}>
          →
        </Txt>
        <Txt variant="label" size={size} style={{ color: suitInk(s) }}>
          {ranks[ranks.length - 1]}
        </Txt>
        <Suit suit={s} size={size - 1} color={suitInk(s)} />
      </View>
    );
  } else {
    body = (
      <View style={styles.inline}>
        <Txt variant="label" size={size}>
          {t('rm.req.run', { n: req.length })}
        </Txt>
        {req.suit === 'same' || req.suit === 'any' ? (
          <Txt variant="caption" tone="faint" size={size - 2}>
            {t(req.suit === 'same' ? 'rm.req.runSame' : 'rm.req.runAny')}
          </Txt>
        ) : (
          <Suit suit={req.suit} size={size} color={suitInk(req.suit)} />
        )}
      </View>
    );
  }
  return (
    <View style={[styles.chip, { backgroundColor: p.raised, borderColor: p.rule }]}>
      {glyph}
      {body}
    </View>
  );
}

/** A whole mission as a row of chips (a bonus mission says so). */
export function MissionChips({ mission, t, small }: { mission: rm.Mission; t: T; small?: boolean }) {
  const p = usePalette();
  if (mission.prime) {
    return (
      <View style={[styles.chip, { backgroundColor: p.fills.gold.tint, borderColor: p.fills.gold.lip }]}>
        <Icon name="wild" size={12} color={p.fills.gold.ink} />
        <Txt variant="label" size={small ? 12 : 13} tone="gold">
          {t('rm.req.prime')}
        </Txt>
      </View>
    );
  }
  return (
    <View style={styles.chips}>
      {mission.reqs.map((r, k) => (
        <ReqChip key={k} req={r} t={t} small={small} />
      ))}
    </View>
  );
}

/** The long description of one requirement. */
function reqText(req: rm.Req, t: T): string {
  if (req.kind === 'set') return req.rank ? t('rm.req.setRankLong', { n: req.size, r: req.rank }) : t('rm.req.setLong', { n: req.size });
  if (req.from) return t('rm.req.fixedLong');
  if (req.suit === 'same') return t('rm.req.runSameLong', { n: req.length });
  if (req.suit === 'any') return t('rm.req.runAnyLong', { n: req.length });
  return t('rm.req.runSuitLong', { n: req.length, s: t(`rm.suit.${req.suit}` as TKey) });
}

/** A card the mission asks for, drawn as an outline (or the exact card for an imposed run). */
function Ghost({ label, suit, w }: { label: string; suit?: SuitName | null; w: number }) {
  const p = usePalette();
  const ink = suit ? suitInk(suit) : p.textDim;
  return (
    <View style={[styles.ghost, { width: w, height: w * 1.4, borderColor: ink, borderRadius: w * 0.14 }]}>
      <Txt variant="label" size={w * 0.38} style={{ color: ink }}>
        {label}
      </Txt>
      {suit ? <Suit suit={suit} size={w * 0.3} color={ink} /> : null}
    </View>
  );
}

/** The mission card, big: each part with the cards it asks for. */
export function MissionCard({ mission, t, width }: { mission: rm.Mission; t: T; width: number }) {
  const p = usePalette();
  const ghost = Math.min(30, (width - space.lg * 2) / 11);
  if (mission.prime) {
    return (
      <View style={[styles.card, { backgroundColor: p.fills.gold.tint, borderColor: p.fills.gold.lip }]}>
        <Icon name="wild" size={34} color={p.fills.gold.ink} />
        <Txt variant="title" size={22}>
          {t('rm.req.prime')}
        </Txt>
        <Txt tone="dim">{t('rm.primeLong')}</Txt>
      </View>
    );
  }
  return (
    <View style={[styles.card, { backgroundColor: p.raised, borderColor: p.rule }]}>
      {mission.reqs.map((req, k) => {
        const n = req.kind === 'set' ? req.size : req.length;
        const suit = req.kind === 'run' && req.suit !== 'same' && req.suit !== 'any' ? req.suit : null;
        // A set: the same card over and over. A run: steps going up.
        const labels =
          req.kind === 'set' ? Array.from({ length: n }, () => req.rank ?? '=') : req.from ? fixedRanks(req.from, n) : Array.from({ length: n }, () => '');
        const stairs = req.kind === 'run' && !req.from;
        return (
          <View key={k} style={[styles.reqRow, k > 0 && { borderTopWidth: 1.5, borderTopColor: p.rule, paddingTop: space.md }]}>
            <View style={styles.ghosts}>
              {labels.map((l, i) => (
                <View key={i} style={stairs ? { transform: [{ translateY: -i * 2 }] } : undefined}>
                  <Ghost label={l} suit={suit} w={ghost} />
                </View>
              ))}
            </View>
            <Txt tone="dim" size={14}>
              {reqText(req, t)}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

/** One requirement, as short as it gets, for the mission card on the table. */
function TicketLine({ req, t, size }: { req: rm.Req; t: T; size: number }) {
  const set = req.kind === 'set';
  const sub = size * 0.82;
  let main: React.ReactNode;
  let second: React.ReactNode = null;
  if (set) {
    main = req.rank ? t('rm.req.setRank', { n: req.size, r: req.rank }) : t('rm.req.set', { n: req.size });
  } else if (req.from) {
    const ranks = fixedRanks(req.from, req.length);
    const s = req.suit as SuitName;
    main = (
      <Txt variant="label" size={size} style={{ color: suitInk(s) }}>
        {ranks[0]}
        <Txt variant="label" size={size} style={{ color: color.inkSoft }}>
          {' → '}
        </Txt>
        {ranks[ranks.length - 1]}
      </Txt>
    );
    second = <Suit suit={s} size={sub + 1} color={suitInk(s)} />;
  } else {
    main = t('rm.req.run', { n: req.length });
    second =
      req.suit === 'same' || req.suit === 'any' ? (
        <Txt variant="caption" size={sub} style={{ color: color.inkSoft }} numberOfLines={1}>
          {t(req.suit === 'same' ? 'rm.req.runSameShort' : 'rm.req.runAnyShort')}
        </Txt>
      ) : (
        <Suit suit={req.suit} size={sub + 1} color={suitInk(req.suit)} />
      );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: size * 0.3 }}>
      <View style={{ width: 2.5, borderRadius: 2, backgroundColor: set ? day.skyLip : day.mintLip }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        {typeof main === 'string' ? (
          <Txt variant="label" size={size} style={{ color: color.ink, lineHeight: size * 1.2 }} numberOfLines={2}>
            {main}
          </Txt>
        ) : (
          main
        )}
        {second}
      </View>
    </View>
  );
}

/**
 * The mission as a card on the table. Face down (`mission` null) until its
 * owner lays it; tiny cards only show the target. `help` adds a little "?"
 * (tap it to read the whole mission); `done` a check once it is laid.
 */
export function MissionTicket({ mission, width, t, help, done }: { mission: rm.Mission | null; width: number; t: T; help?: boolean; done?: boolean }) {
  const h = width * 1.4;
  const r = width * 0.11;
  const badge = Math.max(12, Math.min(18, width * 0.3));
  const corner = done ? (
    <View
      style={[
        styles.ticketBadge,
        { width: badge, height: badge, borderRadius: badge / 2, backgroundColor: day.mint, right: -badge * 0.3, bottom: -badge * 0.3 },
      ]}
    >
      <Icon name="check" size={badge * 0.62} color={day.mintInk} strokeWidth={3} />
    </View>
  ) : null;
  if (!mission) {
    const disc = width * 0.52;
    return (
      <View style={{ width, height: h }}>
        <CardBack width={width} />
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <View
            style={[
              styles.center,
              { width: disc, height: disc, borderRadius: disc / 2, backgroundColor: color.backDeep, borderWidth: 1, borderColor: color.gold },
            ]}
          >
            <Icon name="target" size={disc * 0.66} color={color.gold} strokeWidth={2.2} />
          </View>
        </View>
      </View>
    );
  }
  const prime = !!mission.prime;
  if (width < 44) {
    return (
      <View
        style={[
          styles.ticket,
          styles.center,
          { width, height: h, borderRadius: r, backgroundColor: prime ? day.goldTint : color.ivory, borderColor: day.goldLip },
        ]}
      >
        <Icon name={prime ? 'wild' : 'target'} size={width * 0.62} color={day.goldInk} strokeWidth={2.2} />
        {corner}
      </View>
    );
  }
  const size = Math.max(8.5, Math.min(12.5, width * 0.175));
  return (
    <View style={[styles.ticket, { width, height: h, borderRadius: r, backgroundColor: prime ? day.goldTint : color.ivory, borderColor: day.goldLip }]}>
      <View style={[styles.ticketBand, { backgroundColor: day.gold, borderTopLeftRadius: r - 1, borderTopRightRadius: r - 1, paddingVertical: width * 0.03 }]}>
        <Txt variant="label" size={size * 0.74} style={{ color: day.goldInk, letterSpacing: 0.6 }} numberOfLines={1}>
          {t('rm.ticket').toUpperCase()}
        </Txt>
      </View>
      {prime ? (
        <View style={[styles.center, { flex: 1, padding: width * 0.06 }]}>
          <Txt variant="label" size={size} align="center" style={{ color: day.goldInk }}>
            {t('rm.req.prime')}
          </Txt>
        </View>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', gap: width * 0.07, paddingHorizontal: width * 0.07, paddingVertical: width * 0.04 }}>
          {mission.reqs.map((req, k) => (
            <TicketLine key={k} req={req} t={t} size={size * (mission.reqs.length === 1 ? 1.15 : mission.reqs.length === 2 ? 0.95 : 0.85)} />
          ))}
        </View>
      )}
      {help && (
        <View
          style={[
            styles.ticketBadge,
            { width: badge, height: badge, borderRadius: badge / 2, backgroundColor: day.ink, right: -badge * 0.3, top: -badge * 0.3 },
          ]}
        >
          <Txt variant="label" size={badge * 0.66} style={{ color: day.paper, lineHeight: badge * 0.9 }}>
            ?
          </Txt>
        </View>
      )}
      {corner}
    </View>
  );
}

/**
 * A small card laid in a group: rank and suit big in the top-left corner, so
 * they still read when the next card covers the rest. A wild shows the rank
 * it stands for on a gold tag.
 */
export function MeldCard({ card, width: w, stands }: { card: Card; width: number; stands?: string | null }) {
  const ink = card.kind === 'standard' ? suitInk(card.suit) : color.goldDeep;
  const rank = card.kind === 'standard' ? card.rank : '★';
  const size = w * (rank === '10' ? 0.34 : 0.4);
  return (
    <View style={[styles.meldCard, { width: w, height: w * 1.4, borderRadius: w * 0.12, paddingLeft: w * 0.07, paddingTop: w * 0.05 }]}>
      <Text style={[styles.meldRank, { fontSize: size, lineHeight: size * 1.05, color: ink, letterSpacing: rank === '10' ? -w * 0.03 : 0 }]}>{rank}</Text>
      {card.kind === 'standard' && <Suit suit={card.suit} size={w * 0.3} color={ink} />}
      {stands ? (
        <View style={[styles.meldTag, { marginTop: w * 0.05, paddingHorizontal: w * 0.05, borderRadius: w * 0.1, minWidth: w * 0.36 }]}>
          <Text style={[styles.meldRank, { fontSize: w * 0.26, lineHeight: w * 0.32, color: day.goldInk }]}>{stands}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A real card of a mission's example, for the rules page. */
export function MissionExample({ cards }: { cards: Card[] }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {cards.map((c, i) => (
        <PlayingCard key={i} card={c} width={36} style={{ marginLeft: i ? -8 : 0 }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 3,
    paddingRight: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  glyph: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  card: {
    padding: space.lg,
    gap: space.md,
    borderRadius: radius.md + 2,
    borderWidth: 1.5,
    borderBottomWidth: 4,
  },
  reqRow: {
    gap: space.sm,
  },
  ghosts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: 4,
    paddingTop: 4,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  meldCard: {
    backgroundColor: color.ivory,
    borderWidth: 1,
    borderColor: color.ivoryEdge,
    alignItems: 'flex-start',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  meldRank: {
    fontFamily: font.displayBold,
    includeFontPadding: false,
  },
  meldTag: {
    backgroundColor: day.gold,
    alignItems: 'center',
  },
  ticket: {
    borderWidth: 1.5,
    overflow: 'visible',
  },
  ticketBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  ticketGlyph: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  ticketBadge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
