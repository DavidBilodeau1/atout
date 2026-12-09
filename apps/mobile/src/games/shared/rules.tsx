import { StyleSheet, View } from 'react-native';
import type { Card, Rank, Suit } from '@atout/engine';
import { PlayingCard, type Emblem, type Tone } from '@/components/cards/PlayingCard';
import { Txt } from '@/components/ui/Txt';
import { useT, type T, type TKey } from '@/i18n';
import { usePalette } from '@/theme/surface';
import { space } from '@/theme/tokens';

/** A card for the rules pages. */
export const rc = (rank: Rank, suit: Suit, copy = 0): Card => ({ id: `${rank}${suit}${copy}`, kind: 'standard', rank, suit });
export const rjoker = (k = 0): Card => ({ id: `JK${k}`, kind: 'joker', color: k % 2 ? 'black' : 'red' });

export interface RuleSection {
  title: TKey;
  body: TKey;
  cards: Card[];
  /** Index of a card to ring (e.g. the duplicate). */
  glow?: { index: number; tone: Tone };
}

/** A game's rules: sections separated by rules, each with the cards it talks about. */
export function RulesList({ sections, emblem }: { sections: RuleSection[]; emblem?: (card: Card, t: T) => Emblem | null }) {
  const t = useT();
  const p = usePalette();
  return (
    <View>
      {sections.map((s, i) => (
        <View key={s.title} style={[styles.section, i > 0 && { borderTopWidth: 1.5, borderTopColor: p.rule }]}>
          {s.cards.length > 0 && (
            <View style={styles.cards}>
              {s.cards.map((card, k) => (
                <PlayingCard
                  key={k}
                  card={card}
                  width={s.cards.length > 3 ? 36 : 52}
                  emblem={emblem?.(card, t)}
                  glow={s.glow?.index === k ? s.glow.tone : null}
                  style={{ marginLeft: k && s.cards.length > 3 ? -6 : k ? space.xs : 0 }}
                />
              ))}
            </View>
          )}
          <Txt variant="heading" size={20}>
            {t(s.title)}
          </Txt>
          <Txt tone="dim">{t(s.body)}</Txt>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: space.sm,
    paddingVertical: space.lg,
  },
  cards: {
    flexDirection: 'row',
    marginBottom: space.xs,
  },
});
