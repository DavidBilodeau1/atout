import { useEffect, useEffectEvent } from 'react';
import { BackHandler, Platform } from 'react-native';

/**
 * Takes over Android's back button / back gesture while `enabled`.
 * (iOS has no such button; the room screens disable the swipe-back gesture instead.)
 */
export function useHardwareBack(onBack: () => void, enabled = true) {
  const handle = useEffectEvent(onBack);
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handle();
      return true;
    });
    return () => sub.remove();
  }, [enabled]);
}
