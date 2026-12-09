import { useLocalSearchParams } from 'expo-router';
import { GAME_UIS } from '@/games/registry';
import { LocalConnection } from '@/net/connection';
import { RoomScreen } from '@/room/RoomScreen';
import { usePrefs } from '@/state/prefs';

/** Solo against bots: the room runs on the phone, no network needed. */
export default function Solo() {
  const { game } = useLocalSearchParams<{ game?: string }>();
  const { profile } = usePrefs();
  return <RoomScreen connect={() => new LocalConnection(game ?? GAME_UIS[0].id, profile, ['normal', 'normal'])} />;
}
