import { StyleSheet, View } from 'react-native';
import type { Card, Rank, Suit as SuitName } from '@atout/engine';
import { RANKS, isRedSuit } from '@atout/engine';
import type { rm } from '@atout/games';
import { PlayingCard } from '@/components/cards/PlayingCard';
import { Suit } from '@/components/cards/Suit';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import type { T, TKey } from '@/i18n';
import { usePalette } from '@/theme/surface';
import { color, radius, space } from '@/theme/tokens';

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
  ghost: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
