import { View } from 'react-native';
import { dc } from '@atout/games';
import { Segmented } from '@/components/ui/Controls';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import type { GameUI, OptionsProps } from '@/games/types';
import { space } from '@/theme/tokens';
import { DC_QUAD, dcCardStyle, dcEmblem } from './emblems';
import { DcRules } from './Rules';
import { DcTable } from './Table';

function DcOptions({ config, players, editable, onChange }: OptionsProps) {
  const t = useT();
  const target = (config.target as dc.TargetChoice | undefined) ?? dc.DEFAULT_TARGET;
  const stacking = config.stacking === true;
  // With one player seated, show what two would play to.
  const seated = Math.max(2, players);
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="dim">
          {t('lobby.target')}
        </Txt>
        <Segmented<dc.TargetChoice>
          options={dc.TARGET_OPTIONS.map((v) => ({ value: v, label: v === 'auto' ? t('dc.auto') : String(v) }))}
          value={target}
          disabled={!editable}
          onChange={(v) => onChange({ target: v })}
        />
        {target === 'auto' && (
          <Txt variant="caption" tone="faint">
            {t('dc.autoHint', { n: dc.autoTarget(seated), p: seated })}
          </Txt>
        )}
      </View>
      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="dim">
          {t('dc.stacking')}
        </Txt>
        <Segmented<'off' | 'on'>
          options={[
            { value: 'off', label: t('dc.stackingOff') },
            { value: 'on', label: t('dc.stackingOn') },
          ]}
          value={stacking ? 'on' : 'off'}
          disabled={!editable}
          onChange={(v) => onChange({ stacking: v === 'on' })}
        />
        <Txt variant="caption" tone="faint">
          {t('dc.stackingHint')}
        </Txt>
      </View>
    </View>
  );
}

export const derniereCarteUI: GameUI = {
  id: dc.GAME_ID,
  name: 'dc.name',
  tagline: 'dc.tagline',
  showcase: [
    { id: 'show-8h', kind: 'standard', rank: '8', suit: 'hearts' },
    { id: 'show-Kc', kind: 'standard', rank: 'K', suit: 'clubs' },
    { id: 'show-Ad', kind: 'standard', rank: 'A', suit: 'diamonds' },
  ],
  tokens: [
    { icon: 'skip', accent: 'sky' },
    { icon: 'reverse', accent: 'sky' },
    { text: '+2', accent: 'gold' },
    { accent: 'mint', quad: DC_QUAD },
    { text: '+4', accent: 'coral', quad: DC_QUAD },
  ],
  emblem: dcEmblem,
  cardStyle: dcCardStyle,
  Table: DcTable,
  Rules: DcRules,
  Options: DcOptions,
};
