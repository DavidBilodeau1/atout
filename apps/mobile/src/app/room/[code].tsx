import { useLocalSearchParams } from 'expo-router';
import { normalizeRoomCode } from '@atout/engine';
import { OnlineConnection } from '@/net/connection';
import { RoomScreen, quickFromParam } from '@/room/RoomScreen';
import { usePrefs } from '@/state/prefs';

/** An online room, joined by its code (also reachable through atout://room/CODE). */
export default function OnlineRoom() {
  const { code, quick, tries } = useLocalSearchParams<{ code: string; quick?: string; tries?: string }>();
  const { profile } = usePrefs();
  return (
    <RoomScreen
      key={code}
      quick={quick ? { gameId: quickFromParam(quick), tries: Number(tries) || 0 } : undefined}
      connect={() => new OnlineConnection(normalizeRoomCode(code ?? ''), profile)}
    />
  );
}
