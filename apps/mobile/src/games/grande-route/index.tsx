import { View } from 'react-native';
import { gr } from '@atout/games';
import { Segmented } from '@/components/ui/Controls';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import type { GameUI, OptionsProps } from '@/games/types';
import { space } from '@/theme/tokens';
import { rb, GrRules } from './Rules';
import { routeCardStyle } from './RouteFace';
import { GrTable } from './Table';

function GrOptions({ config, players, editable, onChange }: OptionsProps) {
  const t = useT();
  const target = (gr.TARGET_OPTIONS as readonly unknown[]).includes(config.target) ? (config.target as gr.TargetChoice) : gr.DEFAULT_TARGET;
  const teams = config.teams === true;
  const teamsPossible = (gr.TEAM_SIZES as readonly number[]).includes(players);
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="dim">
          {t('gr.opt.target')}
        </Txt>
        <Segmented<gr.TargetChoice>
          options={gr.TARGET_OPTIONS.map((v) => ({ value: v, label: v === 0 ? t('gr.opt.oneHand') : String(v) }))}
          value={target}
          disabled={!editable}
          onChange={(v) => onChange({ target: v })}
        />
        <Txt variant="caption" tone="faint">
          {t(target === 0 ? 'gr.opt.oneHandHint' : 'gr.opt.targetHint')}
        </Txt>
      </View>
      <View style={{ gap: space.sm }}>
        <Txt variant="label" tone="dim">
          {t('gr.opt.teams')}
        </Txt>
        <Segmented<'off' | 'on'>
          options={[
            { value: 'off', label: t('gr.opt.teamsOff') },
            { value: 'on', label: t('gr.opt.teamsOn') },
          ]}
          value={teams ? 'on' : 'off'}
          disabled={!editable}
          onChange={(v) => onChange({ teams: v === 'on' })}
        />
        <Txt variant="caption" tone="faint">
          {teams && !teamsPossible ? t('gr.opt.teamsNeed', { n: players }) : t('gr.opt.teamsHint')}
        </Txt>
      </View>
    </View>
  );
}

export const grandeRouteUI: GameUI = {
  id: gr.GAME_ID,
  name: 'gr.name',
  tagline: 'gr.tagline',
  showcase: [rb('d100'), rb('priority'), rb('stop')],
  tokens: [
    { icon: 'car', accent: 'sky' },
    { icon: 'hazard', accent: 'coral' },
    { icon: 'wrench', accent: 'mint' },
    { icon: 'shield', accent: 'gold' },
  ],
  cardStyle: routeCardStyle,
  Table: GrTable,
  Rules: GrRules,
  Options: GrOptions,
};
