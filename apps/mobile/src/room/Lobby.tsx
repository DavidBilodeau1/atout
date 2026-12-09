import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BotLevel, SeatMeta } from '@atout/engine';
import { TURN_SECONDS_OPTIONS } from '@atout/engine';
import { getGame } from '@atout/games';
import { Avatar } from '@/components/ui/Avatar';
import { Button, IconButton } from '@/components/ui/Button';
import { Panel, Segmented } from '@/components/ui/Controls';
import { Icon } from '@/components/ui/Icon';
import { Txt } from '@/components/ui/Txt';
import { haptic } from '@/feedback';
import { gameUI } from '@/games/registry';
import { useT, type T } from '@/i18n';
import { usePalette } from '@/theme/surface';
import { font, radius, space } from '@/theme/tokens';
import type { RoomState, RoomStore } from './store';

export function Lobby({ store, state, onLeave }: { store: RoomStore; state: RoomState; onLeave: () => void }) {
  const t = useT();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const meta = state.meta!;
  const ui = gameUI(meta.gameId);
  const def = getGame(meta.gameId);
  const isHost = meta.host === state.you;
  const [botLevel, setBotLevel] = useState<BotLevel>('normal');
  const max = def?.maxPlayers ?? 8;
  const min = def?.minPlayers ?? 2;
  const open = !store.local && meta.config.public;
  // A public table has the size its host chose; otherwise the game's limit.
  const seatsMax = open ? meta.config.size : max;
  const full = meta.seats.length >= seatsMax;
  const hostName = meta.seats.find((s) => s.id === meta.host)?.name ?? '…';
  const sizes = Array.from({ length: max - min + 1 }, (_, k) => min + k);

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={styles.header}>
        <IconButton icon="back" label={t('lobby.leave')} onPress={onLeave} />
        <Txt variant="heading" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
          {ui ? t(ui.name) : meta.gameId}
        </Txt>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: space.xxxl * 2 + insets.bottom }]}>
        {store.local ? (
          <View style={{ gap: space.xs }}>
            <Txt variant="title">{t('lobby.soloTitle')}</Txt>
            <Txt tone="dim">{t('lobby.soloHint')}</Txt>
          </View>
        ) : (
          <CodeCard code={meta.code} gameName={ui ? t(ui.name) : ''} t={t} />
        )}

        <Panel>
          <View style={styles.sectionHead}>
            <Txt variant="label" tone="dim">
              {t('lobby.players')}
            </Txt>
            <Txt variant="caption" tone="faint">
              {meta.seats.length} / {seatsMax}
            </Txt>
          </View>
          {open && state.fillEndsAt !== null && <FillCountdown key={state.fillEndsAt} endsAt={state.fillEndsAt} t={t} />}
          {open && state.fillEndsAt === null && full && (
            <Animated.View entering={FadeIn} style={[styles.notice, { backgroundColor: p.fills.mint.tint }]}>
              <Icon name="play" size={16} color={p.fills.mint.ink} />
              <Txt variant="caption" style={{ color: p.fills.mint.ink, flex: 1 }}>
                {t('lobby.starting')}
              </Txt>
            </Animated.View>
          )}
          <View style={{ gap: space.sm }}>
            {meta.seats.map((seat) => (
              <SeatRow
                key={seat.id}
                seat={seat}
                you={seat.id === state.you}
                host={seat.id === meta.host}
                canKick={isHost && seat.id !== state.you}
                onKick={() => store.kick(seat.id)}
                t={t}
              />
            ))}
          </View>
          {isHost && !full && (
            <Animated.View layout={LinearTransition} style={[styles.addBot, { borderTopColor: p.rule }]}>
              <View style={{ flex: 1 }}>
                <Segmented<BotLevel>
                  options={(['easy', 'normal', 'hard'] as const).map((l) => ({ value: l, label: t(`bot.${l}`) }))}
                  value={botLevel}
                  onChange={setBotLevel}
                />
              </View>
              <Button label={t('lobby.addBot')} icon="bot" size="sm" variant="secondary" onPress={() => store.addBot(botLevel)} />
            </Animated.View>
          )}
        </Panel>

        {(ui?.Options || !store.local) && (
          <Panel style={{ gap: space.lg }}>
            <Txt variant="label" tone="dim">
              {t('lobby.options')}
            </Txt>
            {!store.local && (
              <View style={{ gap: space.sm }}>
                <Txt variant="label" tone="dim">
                  {t('lobby.access')}
                </Txt>
                <Segmented<'private' | 'public'>
                  options={[
                    { value: 'private', label: t('lobby.private') },
                    { value: 'public', label: t('lobby.public') },
                  ]}
                  value={meta.config.public ? 'public' : 'private'}
                  disabled={!isHost}
                  onChange={(v) => store.configure({ public: v === 'public' })}
                />
                <Txt variant="caption" tone="faint">
                  {t(meta.config.public ? 'lobby.publicHint' : 'lobby.privateHint')}
                </Txt>
              </View>
            )}
            {open && (
              <View style={{ gap: space.sm }}>
                <Txt variant="label" tone="dim">
                  {t('lobby.size')}
                </Txt>
                <Segmented<number>
                  options={sizes.map((n) => ({ value: n, label: String(n) }))}
                  value={meta.config.size}
                  disabled={!isHost}
                  onChange={(size) => store.configure({ size })}
                />
              </View>
            )}
            {ui?.Options && (
              <ui.Options
                config={meta.config.game}
                players={open ? meta.config.size : meta.seats.length}
                editable={isHost}
                onChange={(game) => store.configure({ game })}
              />
            )}
            {!store.local && (
              <View style={{ gap: space.sm }}>
                <Txt variant="label" tone="dim">
                  {t('lobby.timer')}
                </Txt>
                <Segmented<number | null>
                  options={TURN_SECONDS_OPTIONS.map((s) => ({ value: s, label: s === null ? t('lobby.noTimer') : t('lobby.seconds', { n: s }) }))}
                  value={meta.config.turnSeconds}
                  disabled={!isHost}
                  onChange={(turnSeconds) => store.configure({ turnSeconds })}
                />
              </View>
            )}
          </Panel>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg, backgroundColor: p.bg, borderTopColor: p.rule }]}>
        {isHost ? (
          <Button
            label={meta.seats.length < min ? t('lobby.needPlayers', { n: min }) : t('lobby.start')}
            icon="play"
            // Solo keeps the colour of "Play solo", an online table the colour of "Create a game".
            variant={store.local ? 'mint' : 'primary'}
            disabled={meta.seats.length < min}
            onPress={() => {
              haptic.medium();
              store.startGame();
            }}
          />
        ) : (
          <View style={styles.waiting}>
            <Icon name="hourglass" size={18} color={p.textDim} />
            <Txt tone="dim">{open ? t('lobby.autoStart') : t('lobby.waitingHost', { name: hostName })}</Txt>
          </View>
        )}
      </View>
    </View>
  );
}

function CodeCard({ code, gameName, t }: { code: string; gameName: string; t: T }) {
  const p = usePalette();
  const [copied, setCopied] = useState(false);
  const link = Linking.createURL(`/room/${code}`);
  return (
    <View style={{ gap: space.lg }}>
      <Txt variant="heading" size={19}>
        {t('lobby.code')}
      </Txt>
      <View style={styles.tiles} accessibilityLabel={code.split('').join(' ')}>
        {code.split('').map((ch, k) => (
          <Animated.View
            key={k}
            entering={ZoomIn.delay(k * 90)
              .springify()
              .damping(14)}
            style={[
              styles.tile,
              { backgroundColor: p.raised, borderColor: p.rule, shadowColor: p.lip, transform: [{ rotate: `${[-4, 2, -2, 4][k % 4]}deg` }] },
            ]}
          >
            <Txt style={[styles.tileText, { color: p.text }]} allowFontScaling={false}>
              {ch}
            </Txt>
          </Animated.View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Button
          label={t('lobby.share')}
          icon="share"
          size="md"
          onPress={() => Share.share({ message: t('lobby.shareMessage', { game: gameName, code, link }) }).catch(() => {})}
        />
        <Button
          label={copied ? t('lobby.copied') : t('lobby.copy')}
          icon={copied ? 'check' : 'copy'}
          size="md"
          variant="secondary"
          onPress={async () => {
            await Clipboard.setStringAsync(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }}
        />
      </View>
    </View>
  );
}

/** Public table: seconds until bots take the empty seats. */
function FillCountdown({ endsAt, t }: { endsAt: number; t: T }) {
  const p = usePalette();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const secs = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return (
    <Animated.View entering={FadeIn} style={[styles.notice, { backgroundColor: p.fills.sky.tint }]}>
      <Icon name="hourglass" size={16} color={p.fills.sky.ink} />
      <Txt variant="caption" style={{ color: p.fills.sky.ink, flex: 1 }}>
        {t('lobby.fillIn', { n: secs })}
      </Txt>
    </Animated.View>
  );
}

function SeatRow({ seat, you, host, canKick, onKick, t }: { seat: SeatMeta; you: boolean; host: boolean; canKick: boolean; onKick: () => void; t: T }) {
  const p = usePalette();
  return (
    <Animated.View entering={FadeInDown.duration(280)} exiting={FadeOut.duration(180)} layout={LinearTransition} style={styles.seat}>
      <Avatar avatar={seat.avatar} size={40} bot={seat.bot} offline={!seat.bot && !seat.connected} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {seat.name}
          {you ? <Txt tone="faint"> · {t('lobby.you')}</Txt> : null}
        </Txt>
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          {host && <Tag icon="crown" text={t('lobby.host')} tone={p.fills.gold.ink} />}
          {seat.bot && seat.botLevel && <Tag icon="bot" text={t(`bot.${seat.botLevel}`)} tone={p.textDim} />}
          {!seat.bot && !seat.connected && <Tag icon="wifiOff" text={t('room.away')} tone={p.fills.coral.ink} />}
        </View>
      </View>
      {canKick && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${seat.name} ×`}
          hitSlop={10}
          onPress={onKick}
          style={[styles.kick, { backgroundColor: p.well }]}
        >
          <Icon name="close" size={16} color={p.textDim} />
        </Pressable>
      )}
    </Animated.View>
  );
}

function Tag({ icon, text, tone }: { icon: 'crown' | 'bot' | 'wifiOff'; text: string; tone: string }) {
  return (
    <Animated.View entering={FadeIn} style={[styles.tag, { borderColor: tone }]}>
      <Icon name={icon} size={11} color={tone} strokeWidth={2.4} />
      <Txt variant="caption" size={11} style={{ color: tone }}>
        {text}
      </Txt>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    marginBottom: space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.xl,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  tiles: {
    flexDirection: 'row',
    gap: space.md,
  },
  tile: {
    width: 58,
    height: 78,
    borderRadius: 9,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  tileText: {
    fontFamily: font.displayBold,
    fontSize: 40,
    lineHeight: 46,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: space.md,
  },
  seat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  kick: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBot: {
    marginTop: space.lg,
    paddingTop: space.lg,
    borderTopWidth: 1.5,
    gap: space.md,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: 1.5,
  },
  waiting: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
});
