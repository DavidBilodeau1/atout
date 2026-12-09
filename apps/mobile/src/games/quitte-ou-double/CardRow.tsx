import { memo } from 'react';
import { View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import type { SeatId } from '@atout/engine';
import { FlipCard } from '@/components/cards/FlipCard';
import { CARD_RATIO, type Tone } from '@/components/cards/PlayingCard';
import { useT } from '@/i18n';
import { emblemFor, playerCards, type Player, type Slot } from './model';
import { flyIn, flyOut } from '@/games/shared/fly';
import { usePositions, type Point } from '@/games/shared/positions';

const GLOW: Partial<Record<Slot, Tone>> = { held: 'gold', duplicate: 'coral' };

/**
 * The cards in front of a player. Cards that just arrived fly in (from the
 * deck, face down then flipped, or from the player who passed them).
 * `previous` tells where each card was in the previous step; null = no animation.
 *
 * One centred row by default (overlapping when there are many). With `rows`,
 * a fixed grid filled from the top left, for the small seats around the table.
 */
export const CardRow = memo(function CardRow({
  player,
  previous,
  width,
  maxWidth,
  muted,
  rows = 1,
  gap: gridGap = 3,
}: {
  player: Player;
  previous: Map<string, SeatId> | null;
  width: number;
  maxWidth: number;
  muted?: boolean;
  rows?: number;
  gap?: number;
}) {
  const t = useT();
  const pos = usePositions();
  const cards = playerCards(player);
  const n = cards.length;
  const h = width * CARD_RATIO;
  const grid = rows > 1;
  const fit = Math.max(1, Math.floor((maxWidth + gridGap) / (width + gridGap)));
  const cols = grid ? Math.max(fit, Math.ceil(n / rows)) : n;
  const natural = grid ? gridGap : width * 0.1;
  const gap = cols > 1 ? Math.min(natural, (maxWidth - cols * width) / (cols - 1)) : 0;
  const discard = pos.discard.get();
  const place = (i: number) =>
    grid
      ? { position: 'absolute' as const, left: (i % cols) * (width + gap), top: Math.floor(i / cols) * (h + gridGap), zIndex: i }
      : { marginLeft: i ? gap : 0, zIndex: i };

  return (
    <View style={grid ? { width: maxWidth, height: rows * h + (rows - 1) * gridGap } : { flexDirection: 'row', height: h, alignItems: 'center' }}>
      {cards.map(({ card, slot }, i) => {
        const from = previous?.get(card.id);
        const fresh = previous !== null && from !== player.seat;
        let origin: Point | null = null;
        let fromDeck = false;
        if (fresh) {
          const seatPos = from ? pos.seats[from] : undefined;
          origin = seatPos ?? pos.deck.get();
          fromDeck = !seatPos;
        }
        const entering = origin && (origin.x || origin.y) ? flyIn(origin.x, origin.y, fromDeck ? -14 : 8) : undefined;
        const exiting = slot === 'held' || !(discard.x || discard.y) ? FadeOut.duration(160) : flyOut(discard.x, discard.y);
        return (
          <Animated.View key={card.id} entering={entering} exiting={exiting} layout={LinearTransition.springify().damping(20).stiffness(220)} style={place(i)}>
            <FlipCard
              card={card}
              width={width}
              emblem={emblemFor(card, t)}
              glow={GLOW[slot] ?? null}
              muted={muted && slot !== 'duplicate'}
              reveal={fresh && fromDeck}
              delay={150}
            />
          </Animated.View>
        );
      })}
    </View>
  );
});
