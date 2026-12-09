import Constants from 'expo-constants';
import { StyleSheet, View } from 'react-native';
import { Panel, Row, Rule, Segmented, Toggle } from '@/components/ui/Controls';
import { Icon } from '@/components/ui/Icon';
import { ModalScreen } from '@/components/ui/ModalScreen';
import { Txt } from '@/components/ui/Txt';
import { useT, type LangSetting } from '@/i18n';
import { usePrefs } from '@/state/prefs';
import { usePalette, type Mode } from '@/theme/surface';
import { radius, space } from '@/theme/tokens';

export default function SettingsScreen() {
  const t = useT();
  const p = usePalette();
  const { settings, saveSettings } = usePrefs();
  return (
    <ModalScreen title={t('settings.title')}>
      <View style={styles.section}>
        <Txt variant="heading" size={19}>
          {t('settings.language')}
        </Txt>
        <Segmented<LangSetting>
          options={[
            { value: 'auto', label: t('settings.auto') },
            { value: 'fr', label: 'Français' },
            { value: 'en', label: 'English' },
          ]}
          value={settings.lang}
          onChange={(lang) => saveSettings({ lang })}
        />
      </View>

      <View style={styles.section}>
        <Txt variant="heading" size={19}>
          {t('settings.tableTheme')}
        </Txt>
        <Segmented<Mode>
          options={[
            { value: 'day', label: t('settings.light') },
            { value: 'night', label: t('settings.dark') },
          ]}
          value={settings.tableTheme}
          onChange={(tableTheme) => saveSettings({ tableTheme })}
        />
      </View>

      <Panel style={{ paddingVertical: space.xs }}>
        <Row title={t('settings.sound')} right={<Toggle label={t('settings.sound')} value={settings.sound} onChange={(sound) => saveSettings({ sound })} />} />
        <Rule />
        <Row
          title={t('settings.haptics')}
          right={<Toggle label={t('settings.haptics')} value={settings.haptics} onChange={(haptics) => saveSettings({ haptics })} />}
        />
        <Rule />
        <Row
          title={t('settings.hints')}
          subtitle={t('settings.hintsSub')}
          right={<Toggle label={t('settings.hints')} value={settings.hints} onChange={(hints) => saveSettings({ hints })} />}
        />
      </Panel>

      {/* The app's promise, so it gets the colour of "all good". */}
      <View style={{ paddingBottom: 4 }}>
        <View style={[styles.noteLip, { backgroundColor: p.fills.mint.lip }]} />
        <View style={[styles.note, { backgroundColor: p.fills.mint.fill }]}>
          <View style={styles.noteHead}>
            <Icon name="lock" size={18} color={p.fills.mint.on} strokeWidth={2.4} />
            <Txt variant="heading" size={19} style={{ color: p.fills.mint.on }}>
              {t('settings.privacyTitle')}
            </Txt>
          </View>
          <Txt style={{ color: p.fills.mint.on }}>{t('settings.privacy')}</Txt>
        </View>
      </View>

      <Txt variant="caption" tone="faint">
        {t('app.name')} · {t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}
      </Txt>
    </ModalScreen>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: space.md,
  },
  note: {
    borderRadius: radius.md + 2,
    padding: space.lg,
    gap: space.sm,
  },
  noteLip: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 4,
    bottom: 0,
    borderRadius: radius.md + 2,
  },
  noteHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
});
