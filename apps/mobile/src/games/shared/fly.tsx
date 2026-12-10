import { useEffect, useRef, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeOut,
  LinearTransition,
  withDelay,
  withTiming,
  type EntryAnimationsValues,
  type ExitAnimationsValues,
} from 'react-native-reanimated';
import { measureCenter, usePositions, type Point, type ViewRef } from './positions';

/**
 * Cards that travel. Whatever shows a card (a hand, a pile, the middle) mounts
 * it with `Arrive`, giving the point it comes from: it flies from there to its
 * place. Places are named: "deck", "discard", a seat id or a spot a game
 * registered with `useSpot`.
 */

/** Card flies in from `origin` (window coordinates) to where it is laid out. */
export function flyIn(ox: number, oy: number, spin: number) {
  return (v: EntryAnimationsValues) => {
    'worklet';
    const dx = ox - (v.targetGlobalOriginX + v.targetWidth / 2);
    const dy = oy - (v.targetGlobalOriginY + v.targetHeight / 2);
    const cfg = { duration: 470, easing: Easing.bezier(0.22, 1, 0.36, 1) };
    return {
      initialValues: { transform: [{ translateX: dx }, { translateY: dy }, { rotate: `${spin}deg` }, { scale: 0.92 }] },
      animations: {
        transform: [{ translateX: withTiming(0, cfg) }, { translateY: withTiming(0, cfg) }, { rotate: withTiming('0deg', cfg) }, { scale: withTiming(1, cfg) }],
      },
    };
  };
}

/** Card slides to `target` and fades out. */
export function flyOut(tx: number, ty: number) {
  return (v: ExitAnimationsValues) => {
    'worklet';
    const dx = tx - (v.currentGlobalOriginX + v.currentWidth / 2);
    const dy = ty - (v.currentGlobalOriginY + v.currentHeight / 2);
    const cfg = { duration: 420, easing: Easing.bezier(0.55, 0, 0.45, 1) };
    return {
      initialValues: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      animations: {
        opacity: withDelay(260, withTiming(0, { duration: 160 })),
        transform: [{ translateX: withTiming(dx, cfg) }, { translateY: withTiming(dy, cfg) }, { scale: withTiming(0.8, cfg) }],
      },
    };
  };
}

/** A copy of a card leaves its place for `target` and fades there (a card someone takes from a pile). */
export function flyTo(tx: number, ty: number) {
  return (v: EntryAnimationsValues) => {
    'worklet';
    const dx = tx - (v.targetGlobalOriginX + v.targetWidth / 2);
    const dy = ty - (v.targetGlobalOriginY + v.targetHeight / 2);
    const cfg = { duration: 460, easing: Easing.bezier(0.55, 0, 0.45, 1) };
    return {
      initialValues: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      animations: {
        opacity: withDelay(300, withTiming(0, { duration: 160 })),
        transform: [{ translateX: withTiming(dx, cfg) }, { translateY: withTiming(dy, cfg) }, { scale: withTiming(0.8, cfg) }],
      },
    };
  };
}

/** Resolves a place name to its point on screen, if known. */
export function usePlace() {
  const pos = usePositions();
  return (place: string | null | undefined): Point | null => {
    if (!place) return null;
    const p = place === 'deck' ? pos.deck.get() : place === 'discard' ? pos.discard.get() : (pos.seats[place] ?? pos.spots[place]);
    return p && (p.x || p.y) ? p : null;
  };
}

/** Registers the centre of a view as a named spot cards can fly to and from. */
export function useSpot(name: string, deps: unknown[] = []) {
  const pos = usePositions();
  const ref = useRef<ViewRef>(null);
  const measure = () => measureCenter(ref.current, (p) => (pos.spots[name] = p));
  useEffect(() => {
    const id = setTimeout(measure, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { ref, onLayout: measure };
}

/**
 * Something that flies in from `from` when it first appears, and out to
 * `exitTo` (or fades) when it goes. Moves smoothly when its neighbours change.
 */
export function Arrive({
  from,
  exitTo,
  spin = -10,
  style,
  children,
}: {
  from: Point | null;
  exitTo?: Point | null;
  spin?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Animated.View
      entering={from ? flyIn(from.x, from.y, spin) : undefined}
      exiting={exitTo ? flyOut(exitTo.x, exitTo.y) : FadeOut.duration(160)}
      layout={LinearTransition.springify().damping(20).stiffness(220)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}
