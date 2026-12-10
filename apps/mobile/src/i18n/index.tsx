import { getLocales } from 'expo-localization';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { dcEn, dcFr, type DcKey } from '@/games/derniere-carte/strings';
import { escEn, escFr, type EscKey } from '@/games/escalier/strings';
import { grEn, grFr, type GrKey } from '@/games/grande-route/strings';
import { pvEn, pvFr, type PvKey } from '@/games/paquet-voleur/strings';
import { qodEn, qodFr, type QodKey } from '@/games/quitte-ou-double/strings';
import { rmEn, rmFr, type RmKey } from '@/games/rami-mission/strings';
import { en } from './en';
import { fr, type MessageKey } from './fr';

export type Lang = 'fr' | 'en';
export type LangSetting = Lang | 'auto';
export type TKey = MessageKey | QodKey | DcKey | EscKey | PvKey | GrKey | RmKey;
export type Params = Record<string, string | number>;
export type T = (key: TKey, params?: Params) => string;

const DICTS: Record<Lang, Record<TKey, string>> = {
  fr: { ...fr, ...qodFr, ...dcFr, ...escFr, ...pvFr, ...grFr, ...rmFr },
  en: { ...en, ...qodEn, ...dcEn, ...escEn, ...pvEn, ...grEn, ...rmEn },
};

export function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode ?? 'en';
  return code === 'fr' ? 'fr' : 'en';
}

export function resolveLang(setting: LangSetting): Lang {
  return setting === 'auto' ? deviceLang() : setting;
}

/** French puts a space before « ! ? : ; » and inside « » : make it non-breaking, so a lone "!" never starts a line. */
const FR_SPACES = / (?=[!?:;»])|« /g;
const NBSP = '\u00a0';

export function translate(lang: Lang, key: TKey, params?: Params): string {
  const raw = DICTS[lang][key] ?? DICTS.fr[key] ?? key;
  const text = params ? raw.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`)) : raw;
  return lang === 'fr' ? text.replace(FR_SPACES, (m) => (m === ' ' ? NBSP : `«${NBSP}`)) : text;
}

const I18nContext = createContext<{ lang: Lang; t: T }>({ lang: 'fr', t: (k, p) => translate('fr', k, p) });

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: ((k, p) => translate(lang, k, p)) as T }), [lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function useT(): T {
  return useContext(I18nContext).t;
}
