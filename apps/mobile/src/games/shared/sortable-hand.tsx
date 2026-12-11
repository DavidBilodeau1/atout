import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Card } from '@atout/engine';
import { FlipCard } from '@/components/cards/FlipCard';
import { CARD_RATIO, type Emblem, type Tone } from '@/components/cards/PlayingCard';
import { haptic } from '@/feedback';
import { FLIP_DELAY, FlyIn, useLeave, usePlace } from './fly';
import type { Point } from './positions';

/** How far a picked card rises, and a card being dragged. */
const PICKED = 16;
const DRAGGED = 12;
const SPRING = { damping: 20, stiffness: 220 };

/** `cards` with the one at `from` moved to `to`. */
function move<C>(cards: C[], from: number, to: number): C[] {
  if (from < 0 || from === to) return cards;
  const out = [...cards];
  const [c] = out.splice(from, 1);
  out.splice(to, 0, c);
  return out;
}

/**
 * Your hand, in the order you like: tap a card as usual, or drag it sideways
 * to another place (the others make room). Dropping it calls `onReorder` with
 * every id in the new order. New cards fly in from the deck and turn over;
 * cards that leave fly to `exitTo`.
 */
export function SortableHand<C extends Card>({
  cards,
  width,
  maxWidth,
  previous,
  picked,
  emblem,
  glow,
  exitTo,
  source,
  onPress,
  onReorder,
  labelOf,
}: {
  cards: C[];
  width: number;
  maxWidth: number;
  /** Ids in the hand at the previous step; null = no animation (first paint). */
  previous: Set<string> | null;
  picked?: ReadonlySet<string> | null;
  emblem?: (card: C) => Emblem | null;
  glow?: (card: C) => Tone | null;
  exitTo?: (card: C) => Point | null;
  /** Where new cards come from, when not the deck (a card taken from the discard pile). */
  source?: Point | null;
  /** Tapping a card; undefined = cards can't be tapped now (they can still be moved). */
  onPress?: (card: C) => void;
  onReorder: (ids: string[]) => void;
  labelOf: (card: C) => string;
}) {
  const place = usePlace();
  const deck = source ?? place('deck');
  const [dragState, setDrag] = useState<{ id: string; to: number } | null>(null);
  const n = cards.length;
  const h = width * CARD_RATIO;
  const step = n > 1 ? Math.min(width * 1.08, (maxWidth - width) / (n - 1)) : 0;
  const offset = (maxWidth - (width + (n - 1) * step)) / 2;
  // A card that left the hand mid-drag (a timer played it) drags nothing any more.
  const from = dragState ? cards.findIndex((c) => c.id === dragState.id) : -1;
  const drag = from < 0 ? null : dragState;
  // While a card is dragged, the others make room where it would land.
  const shown = drag ? move(cards, from, drag.to) : cards;

  const slotOf = useMemo(() => new Map(shown.map((c, i) => [c.id, i])), [shown]);
  return (
    <View style={{ width: maxWidth, height: h + PICKED }}>
      {cards.map((card) => {
        const i = slotOf.get(card.id) ?? 0;
        const fresh = previous !== null && !previous.has(card.id);
        return (
          <SortCard
            key={card.id}
            card={card}
            x={offset + i * step}
            z={i}
            width={width}
            height={h}
            min={offset}
            step={step}
            count={n}
            picked={!!picked?.has(card.id)}
            from={fresh ? deck : null}
            exitTo={exitTo?.(card) ?? null}
            emblem={emblem?.(card) ?? null}
            glow={glow?.(card) ?? null}
            label={labelOf(card)}
            onTap={
              onPress
                ? () => {
                    haptic.tap();
                    onPress(card);
                  }
                : undefined
            }
            onDragStart={() => {
              haptic.light();
              setDrag({ id: card.id, to: cards.indexOf(card) });
            }}
            onDragMove={(to) => setDrag((d) => (d && d.id === card.id && d.to !== to ? { id: card.id, to } : d))}
            onDrop={(to) => {
              const start = cards.findIndex((c) => c.id === card.id);
              setDrag(null);
              if (start < 0) return;
              const next = move(cards, start, to);
              if (to !== start) haptic.tap();
              onReorder(next.map((c) => c.id));
            }}
          />
        );
      })}
    </View>
  );
}

function SortCard({
  card,
  x,
  z,
  width,
  height,
  min,
  step,
  count,
  picked,
  from,
  exitTo,
  emblem,
  glow,
  label,
  onTap,
  onDragStart,
  onDragMove,
  onDrop,
}: {
  card: Card;
  /** Left edge of its place in the row. */
  x: number;
  z: number;
  width: number;
  height: number;
  /** Left edge of the first place, and the distance between two places. */
  min: number;
  step: number;
  count: number;
  picked: boolean;
  from: Point | null;
  exitTo: Point | null;
  emblem: Emblem | null;
  glow: Tone | null;
  label: string;
  onTap?: () => void;
  onDragStart: () => void;
  onDragMove: (to: number) => void;
  onDrop: (to: number) => void;
}) {
  const left = useSharedValue(x);
  const lift = useSharedValue(picked ? PICKED : 0);
  const dragging = useSharedValue(false);
  const start = useSharedValue(0);
  const slot = useSharedValue(0);

  // Slide to its place when the row changes (not while the finger holds it).
  useEffect(() => {
    if (!dragging.get()) left.set(withSpring(x, SPRING));
  }, [x, left, dragging]);
  useEffect(() => {
    if (!dragging.get()) lift.set(withTiming(picked ? PICKED : 0, { duration: 160 }));
  }, [picked, lift, dragging]);

  const last = Math.max(0, count - 1);
  const pan = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .onStart(() => {
      'worklet';
      dragging.set(true);
      start.set(left.get());
      slot.set(step > 0 ? Math.round((left.get() - min) / step) : 0);
      lift.set(withTiming(DRAGGED, { duration: 120 }));
      scheduleOnRN(onDragStart);
    })
    .onUpdate((e) => {
      'worklet';
      const lo = min - step * 0.5;
      const hi = min + step * last + step * 0.5;
      left.set(Math.min(hi, Math.max(lo, start.get() + e.translationX)));
      const to = step > 0 ? Math.min(last, Math.max(0, Math.round((left.get() - min) / step))) : 0;
      if (to !== slot.get()) {
        slot.set(to);
        scheduleOnRN(onDragMove, to);
      }
    })
    .onFinalize(() => {
      'worklet';
      if (!dragging.get()) return;
      dragging.set(false);
      const to = slot.get();
      left.set(withSpring(min + to * step, SPRING));
      lift.set(withTiming(picked ? PICKED : 0, { duration: 160 }));
      scheduleOnRN(onDrop, to);
    });
  const tap = Gesture.Tap()
    .enabled(!!onTap)
    .onEnd((_e, success) => {
      'worklet';
      if (success && onTap) scheduleOnRN(onTap);
    });
  const gesture = Gesture.Exclusive(pan, tap);

  const place = useAnimatedStyle(() => ({
    left: left.get(),
    zIndex: dragging.get() ? 100 : z,
  }));
  const raise = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.get() }] }));

  const { ref: leaveRef, onLayout: leaveLayout } = useLeave({ card, width, emblem, to: exitTo });

  return (
    <Animated.View exiting={exitTo ? undefined : FadeOut.duration(160)} style={[{ position: 'absolute', top: PICKED, width, height }, place]}>
      <View ref={leaveRef} onLayout={leaveLayout}>
        <FlyIn from={from}>
          <GestureDetector gesture={gesture}>
            <Animated.View
              accessible
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ disabled: !onTap, selected: picked }}
              onAccessibilityTap={onTap}
              style={raise}
            >
              <FlipCard card={card} width={width} emblem={emblem} glow={glow} reveal={!!from} delay={FLIP_DELAY} />
            </Animated.View>
          </GestureDetector>
        </FlyIn>
      </View>
    </Animated.View>
  );
}
