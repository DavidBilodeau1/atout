import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { spring } from '@/theme/tokens';
import type { Card } from '@atout/engine';
import { CardBack } from '@/components/cards/CardBack';
import { CARD_RATIO, PlayingCard, type Emblem } from '@/components/cards/PlayingCard';
import { measureCenter, usePositions, type Point, type ViewRef } from './positions';

/**
 * Cards that travel. A card arriving somewhere (a hand, a pile, a meld) mounts
 * inside `FlyIn` with the point it comes from: it flies from there to its
 * place. A card leaving your hand for the table goes through the flight layer
 * (`useLeave`), drawn above everything, so it stays in view all the way. Places
 * are named: "deck", "discard", a seat id or a spot a game registered with
 * `useSpot`. Everything uses plain animated styles, so it plays the same on
 * phones and on the web.
 */

/**
 * Cards travel on a spring, like the cards of the home screen: they leave
 * quickly, slow down softly and settle. With `spring.flight` a trip across
 * the table is all but over after about half a second.
 */
const FLIGHT = spring.flight;
/** When the copy of a card you played shows at its destination: as its flight lands. */
export const LAND_MS = 460;
/** How long a copy stays on the flight layer: it fades out once the card at its destination is showing. */
const FLIGHT_MS = LAND_MS + 260;
/** A drawn card turns over this long after it leaves the deck, so it shows its face on the way down. */
export const FLIP_DELAY = 160;

type Launch = (f: FlightSpec) => void;

/** A card crossing the table on the flight layer, from one point to another (window coordinates). */
export interface FlightSpec {
  /** The card, face up; null for a card back. */
  card: Card | null;
  width: number;
  from: Point;
  to: Point;
  emblem?: Emblem | null;
  /** Turns this much (degrees) on the way. */
  spin?: number;
}

const FlightsContext = createContext<Launch | null>(null);

/** Sends a card across the table on the flight layer. */
export function useLaunch(): Launch {
  return useContext(FlightsContext) ?? noop;
}
const noop: Launch = () => {};

/**
 * The flight layer: drawn over the table (and under the sheets), it shows the
 * cards on their way somewhere. Wrap the table in it.
 */
export function FlightLayer({ children }: { children: ReactNode }) {
  const [flights, setFlights] = useState<(FlightSpec & { id: number })[]>([]);
  const next = useRef(0);
  const ref = useRef<ViewRef>(null);
  const [origin, setOrigin] = useState<Point>({ x: 0, y: 0 });
  const launch = useCallback<Launch>((f) => {
    const id = ++next.current;
    setFlights((fs) => [...fs, { ...f, id }]);
    setTimeout(() => setFlights((fs) => fs.filter((x) => x.id !== id)), FLIGHT_MS + 60);
  }, []);
  const measure = () => ref.current?.measureInWindow((x: number, y: number) => setOrigin({ x, y }));
  return (
    <FlightsContext.Provider value={launch}>
      {children}
      <View ref={ref} onLayout={measure} pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 900, elevation: 40 }]}>
        {flights.map((f) => (
          <Flight key={f.id} flight={f} origin={origin} />
        ))}
      </View>
    </FlightsContext.Provider>
  );
}

function Flight({ flight: f, origin }: { flight: FlightSpec; origin: Point }) {
  const h = f.width * CARD_RATIO;
  const k = useSharedValue(0);
  const shown = useSharedValue(1);
  useEffect(() => {
    k.set(withSpring(1, FLIGHT));
    shown.set(withDelay(LAND_MS + 60, withTiming(0, { duration: 180 })));
  }, [k, shown]);
  const dx = f.to.x - f.from.x;
  const dy = f.to.y - f.from.y;
  const spin = f.spin ?? 8;
  const style = useAnimatedStyle(() => {
    const t = k.get();
    return {
      opacity: shown.get(),
      transform: [{ translateX: dx * t }, { translateY: dy * t }, { rotate: `${spin * t}deg` }, { scale: 1 - 0.1 * t }],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: f.from.x - origin.x - f.width / 2, top: f.from.y - origin.y - h / 2 }, style]}>
      {f.card ? <PlayingCard card={f.card} width={f.width} emblem={f.emblem} /> : <CardBack width={f.width} />}
    </Animated.View>
  );
}

/**
 * For a card that may leave its place for the table: keeps track of where it
 * is, and when it goes (unmounts) with a target, sends a copy there on the
 * flight layer. Attach `ref` and `onLayout` to the view around the card.
 */
export function useLeave(spec: { card: Card | null; width: number; emblem?: Emblem | null; to: Point | null | undefined }) {
  const launch = useLaunch();
  const ref = useRef<ViewRef>(null);
  const at = useRef<Point | null>(null);
  const last = useRef(spec);
  const born = useRef(0);
  const measure = () =>
    ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      if (w || h) at.current = { x: x + w / 2, y: y + h / 2 };
    });
  // Where it is and where it would go, after every render (a lifted card, a hand that shifted).
  useEffect(() => {
    last.current = spec;
    measure();
  });
  useEffect(() => {
    born.current = Date.now();
    return () => {
      const { card, width, emblem, to } = last.current;
      const from = at.current;
      // A card that never really showed (a remount in development) goes nowhere.
      if (!to || !from || Date.now() - born.current < 80) return;
      launch({ card, width, emblem, from, to });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { ref, onLayout: measure };
}

/** A card that flies to `to` on the flight layer when it goes (see `useLeave`). */
export function Leaves({
  card,
  width,
  emblem,
  to,
  children,
}: {
  card: Card | null;
  width: number;
  emblem?: Emblem | null;
  to: Point | null | undefined;
  children: ReactNode;
}) {
  const { ref, onLayout } = useLeave({ card, width, emblem, to });
  return (
    <View ref={ref} onLayout={onLayout}>
      {children}
    </View>
  );
}

/**
 * Resolves a place name to its point on screen, if known. Places are measured
 * after the first paint and change with the layout, so the lookup must run on
 * every render: kept out of the React Compiler, which would otherwise remember
 * the first answer (nothing yet) for good, and no card would ever fly.
 */
export function usePlace() {
  'use no memo';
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
 * Its content flies from `from` (window coordinates) to where it lies, once,
 * when it first appears: a card drawn from the deck lands in a hand. Plain
 * animated styles, measured on layout, so it plays on every platform (the web
 * doesn't run custom entering animations). Hidden until measured, so it never
 * flashes in place first.
 */
export function FlyIn({
  from,
  spin = -10,
  style,
  children,
}: {
  from: Point | null | undefined;
  spin?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const ref = useRef<ViewRef>(null);
  // Only where it came from when it first appeared counts.
  const [origin] = useState(() => (from && (from.x || from.y) ? from : null));
  const flown = useRef(false);
  // How far it still is from its place (the start of the trip), and how far along it is (0 to 1).
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const k = useSharedValue(origin ? 0 : 1);
  const measured = useSharedValue(!origin);
  const onLayout = () => {
    const o = origin;
    if (!o || flown.current) return;
    flown.current = true;
    const el = ref.current;
    if (!el) return measured.set(true);
    el.measureInWindow((x: number, y: number, w: number, h: number) => {
      if (w || h) {
        dx.set(o.x - (x + w / 2));
        dy.set(o.y - (y + h / 2));
        k.set(withSpring(1, FLIGHT));
      } else k.set(1);
      measured.set(true);
    });
  };
  const fly = useAnimatedStyle(() => {
    const t = k.get();
    const left = 1 - t;
    return {
      // As on the home screen: it shows quickly as it lifts off.
      opacity: measured.get() ? Math.min(1, 0.35 + t * 2.5) : 0,
      transform: [{ translateX: dx.get() * left }, { translateY: dy.get() * left }, { rotate: `${spin * left}deg` }, { scale: 1 - 0.08 * left }],
    };
  });
  return (
    <Animated.View style={[style, fly]}>
      <View ref={ref} onLayout={onLayout}>
        {children}
      </View>
    </Animated.View>
  );
}

/**
 * A card that flies in from `from` when it first appears and, given `leaving`,
 * flies to `exitTo` when it goes (on the flight layer); otherwise it fades.
 * Moves smoothly when its neighbours change.
 */
export function Arrive({
  from,
  exitTo,
  leaving,
  spin = -10,
  style,
  children,
}: {
  from: Point | null;
  exitTo?: Point | null;
  /** What to draw on the way out. */
  leaving?: { card: Card | null; width: number; emblem?: Emblem | null };
  spin?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const flies = !!leaving && !!exitTo;
  const { ref, onLayout } = useLeave({ card: leaving?.card ?? null, width: leaving?.width ?? 0, emblem: leaving?.emblem, to: flies ? exitTo : null });
  return (
    <Animated.View exiting={flies ? undefined : FadeOut.duration(160)} layout={LinearTransition.springify().damping(20).stiffness(220)} style={style}>
      <View ref={ref} onLayout={onLayout}>
        <FlyIn from={from} spin={spin}>
          {children}
        </FlyIn>
      </View>
    </Animated.View>
  );
}
