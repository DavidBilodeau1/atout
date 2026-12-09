import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Avatar } from '@atout/engine';
import { AVATAR_COLOR_COUNT, AVATAR_EMOJIS } from '@atout/engine';
import type { LangSetting } from '@/i18n';
import type { Mode } from '@/theme/surface';

/**
 * Everything the app remembers lives here, on the phone only: a nickname, an
 * avatar, a random token (to get your seat back after a network drop) and a
 * few settings. Nothing is ever sent anywhere except the name and avatar, to
 * the players of a game you join.
 */
export interface Profile {
  name: string;
  avatar: Avatar;
  token: string;
}

export interface Settings {
  lang: LangSetting;
  sound: boolean;
  haptics: boolean;
  hints: boolean;
  /** Light or dark table during a game; the menus are always light. */
  tableTheme: Mode;
}

const PROFILE_KEY = 'atout.profile.v1';
const SETTINGS_KEY = 'atout.settings.v1';

const DEFAULT_SETTINGS: Settings = { lang: 'auto', sound: true, haptics: true, hints: true, tableTheme: 'day' };

function newProfile(): Profile {
  return {
    name: '',
    avatar: {
      emoji: AVATAR_EMOJIS[Math.floor(Math.random() * AVATAR_EMOJIS.length)],
      color: Math.floor(Math.random() * AVATAR_COLOR_COUNT),
    },
    token: Crypto.randomUUID().replace(/-/g, '') + Crypto.randomUUID().replace(/-/g, '').slice(0, 16),
  };
}

interface PrefsValue {
  profile: Profile;
  settings: Settings;
  saveProfile(patch: Partial<Omit<Profile, 'token'>>): void;
  saveSettings(patch: Partial<Settings>): void;
}

const PrefsContext = createContext<PrefsValue | null>(null);

async function load<T>(key: string): Promise<Partial<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<T>) : null;
  } catch {
    return null;
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    (async () => {
      const [storedProfile, storedSettings] = await Promise.all([load<Profile>(PROFILE_KEY), load<Settings>(SETTINGS_KEY)]);
      const fresh = newProfile();
      const p: Profile = {
        name: storedProfile?.name ?? fresh.name,
        avatar: storedProfile?.avatar ?? fresh.avatar,
        token: storedProfile?.token && storedProfile.token.length >= 16 ? storedProfile.token : fresh.token,
      };
      if (!storedProfile?.token) AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(p)).catch(() => {});
      setProfile(p);
      setSettings({ ...DEFAULT_SETTINGS, ...storedSettings });
    })();
  }, []);

  const saveProfile = useCallback((patch: Partial<Omit<Profile, 'token'>>) => {
    setProfile((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const saveSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo(() => (profile ? { profile, settings, saveProfile, saveSettings } : null), [profile, settings, saveProfile, saveSettings]);

  if (!value) return null;
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): PrefsValue {
  const value = useContext(PrefsContext);
  if (!value) throw new Error('usePrefs outside PrefsProvider');
  return value;
}
