import { Pressable, View } from 'react-native';
import type { Card } from '@atout/engine';
import { CardBack } from '@/components/cards/CardBack';
import { FlipCard } from '@/components/cards/FlipCard';
import { CARD_RATIO, type Emblem, type Tone } from '@/components/cards/PlayingCard';
import { haptic } from '@/feedback';
import { Arrive, FLIP_DELAY, usePlace } from './fly';
import type { Point } from './positions';

/** How far a playable card rises, and a picked one. */
const LIFT = 7;
const PICKED = 16;

/**
 * Your hand: one row, overlapping when it gets long. New cards fly in from the
 * deck and turn over; played cards fly to `exitTo`. Cards you can play rise a
 * little; the others dim. Tapping calls `onPress`.
 */
export function Hand<C extends Card>({
  cards,
  width,
  maxWidth,
  previous,
  playable,
  lift,
  picked,
  emblem,
  glow,
  exitTo,
  source,
  onPress,
}: {
  cards: C[];
  width: number;
  maxWidth: number;
  /** Ids in the hand at the previous step; null = no animation (first paint). */
  previous: Set<string> | null;
  /** When given, cards it rejects are dimmed and can't be tapped. */
  playable?: (card: C) => boolean;
  /** Cards to raise a little without dimming the others (every card stays tappable). */
  lift?: (card: C) => boolean;
  /** The card picked (raised high), or several of them. */
  picked?: string | null | ReadonlySet<string>;
  emblem?: (card: C) => Emblem | null;
  glow?: (card: C) => Tone | null;
  /** Where a card flies when it leaves the hand: one place, or one per card. */
  exitTo?: Point | null | ((card: C) => Point | null);
  /** Where new cards come from, when not the deck (a card taken from the discard pile). */
  source?: Point | null;
  onPress?: (card: C) => void;
}) {
  const place = usePlace();
  const deck = source ?? place('deck');
  const n = cards.length;
  const h = width * CARD_RATIO;
  const step = n > 1 ? Math.min(width * 1.08, (maxWidth - width) / (n - 1)) : 0;
  return (
    <View style={{ flexDirection: 'row', height: h + PICKED, alignItems: 'flex-end', justifyContent: 'center', width: maxWidth }}>
      {cards.map((card, i) => {
        const fresh = previous !== null && !previous.has(card.id);
        const can = playable ? playable(card) : true;
        const isPicked = typeof picked === 'string' ? picked === card.id : !!picked?.has(card.id);
        const up = isPicked ? PICKED : (playable && can) || lift?.(card) ? LIFT : 0;
        const exit = typeof exitTo === 'function' ? exitTo(card) : exitTo;
        return (
          <Arrive
            key={card.id}
            from={fresh ? deck : null}
            exitTo={exit}
            leaving={{ card, width, emblem: emblem?.(card) }}
            style={{ marginLeft: i ? step - width : 0, zIndex: i }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label(card)}
              accessibilityState={{ disabled: !onPress || !can, selected: isPicked }}
              disabled={!onPress || !can}
              onPress={() => {
                haptic.tap();
                onPress?.(card);
              }}
              style={{ transform: [{ translateY: -up }], opacity: playable && !can ? 0.55 : 1 }}
            >
              <FlipCard card={card} width={width} emblem={emblem?.(card)} glow={glow?.(card) ?? null} reveal={fresh} delay={FLIP_DELAY} />
            </Pressable>
          </Arrive>
        );
      })}
    </View>
  );
}

function label(card: Card) {
  if (card.kind === 'standard') return `${card.rank} ${card.suit}`;
  return card.kind === 'joker' ? 'joker' : card.bonus;
}

/**
 * Someone else's hidden hand: a little fan of backs. New backs fly in from the
 * deck; the last ones leave when cards are played.
 */
export function BackFan({ count, width, maxWidth, animate }: { count: number; width: number; maxWidth: number; animate: boolean }) {
  const place = usePlace();
  const deck = place('deck');
  const shown = Math.min(count, 12);
  const step = shown > 1 ? Math.min(width * 0.55, (maxWidth - width) / (shown - 1)) : 0;
  return (
    <View style={{ flexDirection: 'row', height: width * CARD_RATIO }}>
      {Array.from({ length: shown }, (_, i) => (
        <Arrive key={i} from={animate ? deck : null} style={{ marginLeft: i ? step - width : 0, zIndex: i }}>
          <CardBack width={width} />
        </Arrive>
      ))}
    </View>
  );
}
