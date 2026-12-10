import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { getGame } from '@atout/games';
import { Background } from '@/components/ui/Background';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { CardStyleProvider } from '@/components/cards/cardStyle';
import { gameUI } from '@/games/registry';
import { useHardwareBack } from '@/hooks/useHardwareBack';
import { useT, type TKey } from '@/i18n';
import type { Connection } from '@/net/connection';
import { quickMatch } from '@/net/server';
import { usePrefs } from '@/state/prefs';
import { Surface, usePalette } from '@/theme/surface';
import { space } from '@/theme/tokens';
import { aliasName } from './aliases';
import { Lobby } from './Lobby';
import { RoomStore, useRoom } from './store';

const FATAL_TEXT: Record<string, TKey> = {
  not_found: 'room.notFound',
  in_progress: 'room.inProgress',
  room_full: 'room.full',
  version: 'room.version',
  kicked: 'room.kicked',
};

function goHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function openProfile() {
  router.push({ pathname: '/profile', params: { welcome: '1' } });
}

/**
 * A room, online or solo: connecting → lobby → game. It draws its own background
 * because it may be opened from an invite link on top of anything. The game
 * itself takes the table theme chosen in the settings.
 */
export function RoomScreen({ connect, quick }: { connect: () => Connection; quick?: Quick }) {
  const { profile } = usePrefs();
  return (
    <View style={{ flex: 1 }}>
      <Background />
      {profile.name ? <ConnectedRoom connect={connect} quick={quick} /> : <NeedsProfile />}
    </View>
  );
}

/** Sent here by quick match, for this game (null: any game); `tries` counts the tables that filled up before we sat down. */
export interface Quick {
  gameId: string | null;
  tries: number;
}

/** How quick match travels in the room's address: the game id, or "any". */
export const quickParam = (gameId: string | null) => gameId ?? 'any';
export const quickFromParam = (param: string): string | null => (param === 'any' ? null : param);

/** Quick match gives up after this many tables that filled up under our feet. */
const QUICK_TRIES = 3;

/** Opened from an invite before ever setting a name: pick one first, then sit down. */
function NeedsProfile() {
  const t = useT();
  const p = usePalette();
  useEffect(() => {
    const id = setTimeout(openProfile, 400);
    return () => clearTimeout(id);
  }, []);
  return (
    <Centered>
      <Icon name="user" size={40} color={p.fills.gold.ink} />
      <Txt variant="heading" align="center">
        {t('room.needsProfile')}
      </Txt>
      <Button label={t('room.pickName')} icon="user" onPress={openProfile} style={{ alignSelf: 'stretch' }} />
      <Button label={t('room.backHome')} variant="ghost" onPress={goHome} />
    </Centered>
  );
}

function ConnectedRoom({ connect, quick }: { connect: () => Connection; quick?: Quick }) {
  const t = useT();
  const [store, setStore] = useState<RoomStore | null>(null);
  useEffect(() => {
    const s = new RoomStore(connect(), getGame, (seat, seats) => aliasName(seat, seats, t));
    s.connect();
    // The store is the external system here: it lives exactly as long as this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStore(s);
    return () => s.dispose();
    // A room screen talks to one room for its whole life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!store) return null;
  return <Room store={store} quick={quick} />;
}

function Room({ store, quick }: { store: RoomStore; quick?: Quick }) {
  const t = useT();
  const p = usePalette();
  const { settings } = usePrefs();
  const state = useRoom(store);
  const leave = () => {
    store.leave();
    goHome();
  };

  // Quick match: the table filled up (or started) before we sat down. Find another one.
  const isQuick = !!quick;
  const quickGame = quick?.gameId ?? null;
  const tries = quick?.tries ?? 0;
  const [retryFailed, setRetryFailed] = useState(false);
  const retry =
    isQuick && !retryFailed && tries < QUICK_TRIES && (state.fatal === 'room_full' || state.fatal === 'in_progress' || state.fatal === 'not_found');
  useEffect(() => {
    if (!retry) return;
    let live = true;
    quickMatch(quickGame)
      .then((code) => {
        if (live) router.replace({ pathname: '/room/[code]', params: { code, quick: quickParam(quickGame), tries: String(tries + 1) } });
      })
      .catch(() => {
        if (live) setRetryFailed(true);
      });
    return () => {
      live = false;
    };
  }, [retry, quickGame, tries]);

  const inLobby = state.meta?.status === 'lobby';
  // In the lobby (or while connecting), "back" leaves; at the table the game asks first.
  useHardwareBack(leave, inLobby || !state.meta);

  if (state.fatal && !retry) {
    return (
      <Centered>
        <Icon name={state.fatal === 'kicked' ? 'leave' : 'wifiOff'} size={40} color={p.fills.coral.ink} />
        <Txt variant="heading" align="center">
          {t(FATAL_TEXT[state.fatal] ?? 'room.unreachable')}
        </Txt>
        <Button label={t('room.backHome')} variant="secondary" icon="back" onPress={goHome} style={{ alignSelf: 'stretch' }} />
      </Centered>
    );
  }

  if (!state.meta || !state.you || retry) {
    return (
      <Centered>
        <ActivityIndicator color={p.text} size="large" />
        <Txt tone="dim">{state.conn === 'reconnecting' ? t('room.reconnecting') : t('room.connecting')}</Txt>
        <Button label={t('room.backHome')} variant="ghost" onPress={leave} />
      </Centered>
    );
  }

  if (state.meta.status === 'lobby') return <Lobby store={store} state={state} onLeave={leave} />;

  const ui = gameUI(state.meta.gameId);
  if (!ui) return null;
  return (
    <Surface mode={settings.tableTheme}>
      <View style={StyleSheet.absoluteFill}>
        <Background />
        <CardStyleProvider value={ui.cardStyle}>
          <ui.Table store={store} state={state} onLeave={leave} />
        </CardStyleProvider>
      </View>
    </Surface>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <Animated.View entering={FadeIn.duration(300)} style={styles.centered}>
      <View style={{ alignItems: 'center', gap: space.lg, width: '100%', maxWidth: 360 }}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: space.xl,
  },
});
