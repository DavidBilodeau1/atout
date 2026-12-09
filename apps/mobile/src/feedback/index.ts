import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Sounds and haptics, gated by the user's settings. Call `configureFeedback`
 * whenever the settings change; everything else is fire-and-forget.
 */
const SOURCES = {
  flip: require('../../assets/sounds/flip.wav'),
  deal: require('../../assets/sounds/deal.wav'),
  turn: require('../../assets/sounds/turn.wav'),
  stay: require('../../assets/sounds/stay.wav'),
  bust: require('../../assets/sounds/bust.wav'),
  saved: require('../../assets/sounds/saved.wav'),
  freeze: require('../../assets/sounds/freeze.wav'),
  flip3: require('../../assets/sounds/flip3.wav'),
  seven: require('../../assets/sounds/seven.wav'),
  win: require('../../assets/sounds/win.wav'),
  pop: require('../../assets/sounds/pop.wav'),
  round: require('../../assets/sounds/round.wav'),
} as const;

export type SoundName = keyof typeof SOURCES;

/** Sounds that can fire in quick succession get several players. */
const POOL_SIZE: Partial<Record<SoundName, number>> = { flip: 3, deal: 3, pop: 2 };

let soundOn = true;
let hapticsOn = true;
let ready = false;
const pools = new Map<SoundName, { players: AudioPlayer[]; next: number }>();

function init() {
  if (ready) return;
  ready = true;
  // Respect the silent switch and never interrupt the user's music.
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
  for (const name of Object.keys(SOURCES) as SoundName[]) {
    const players = Array.from({ length: POOL_SIZE[name] ?? 1 }, () => {
      const p = createAudioPlayer(SOURCES[name]);
      p.volume = 0.7;
      return p;
    });
    pools.set(name, { players, next: 0 });
  }
}

export function configureFeedback(opts: { sound: boolean; haptics: boolean }) {
  soundOn = opts.sound;
  hapticsOn = opts.haptics;
  if (soundOn) init();
}

export function play(name: SoundName) {
  if (!soundOn) return;
  init();
  const pool = pools.get(name);
  if (!pool) return;
  const player = pool.players[pool.next];
  pool.next = (pool.next + 1) % pool.players.length;
  try {
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {
    // A missing audio route must never break the game.
  }
}

const canBuzz = () => hapticsOn && Platform.OS !== 'web';

export const haptic = {
  tap() {
    if (canBuzz()) Haptics.selectionAsync().catch(() => {});
  },
  light() {
    if (canBuzz()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  medium() {
    if (canBuzz()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  heavy() {
    if (canBuzz()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  },
  success() {
    if (canBuzz()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  error() {
    if (canBuzz()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  },
  warning() {
    if (canBuzz()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  },
};
