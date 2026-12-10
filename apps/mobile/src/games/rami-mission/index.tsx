import { View } from 'react-native';
import { rm } from '@atout/games';
import { Segmented } from '@/components/ui/Controls';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import type { GameUI, OptionsProps } from '@/games/types';
import { space } from '@/theme/tokens';
import { rmEmblem } from './emblems';
import { RmRules } from './Rules';
import { RmTable } from './Table';

type MissionChoice = (typeof rm.MISSION_OPTIONS)[number];

function RmOptions({ config, editable, onChange }: OptionsProps) {
  const t = useT();
  const missions = (rm.MISSION_OPTIONS as readonly unknown[]).includes(config.missions) ? (config.missions as MissionChoice) : rm.DEFAULT_MISSIONS;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="label" tone="dim">
        {t('rm.opt.missions')}
      </Txt>
      <Segmented<MissionChoice>
        options={rm.MISSION_OPTIONS.map((v) => ({ value: v, label: String(v) }))}
        value={missions}
        disabled={!editable}
        onChange={(v) => onChange({ missions: v })}
      />
      <Txt variant="caption" tone="faint">
        {t('rm.opt.missionsHint')}
      </Txt>
    </View>
  );
}

export const ramiMissionUI: GameUI = {
  id: rm.GAME_ID,
  name: 'rm.name',
  tagline: 'rm.tagline',
  showcase: [
    { id: 'show-8h', kind: 'standard', rank: '8', suit: 'hearts' },
    { id: 'show-jk', kind: 'joker', color: 'red' },
    { id: 'show-10h', kind: 'standard', rank: '10', suit: 'hearts' },
  ],
  tokens: [
    { icon: 'target', accent: 'gold' },
    { icon: 'layers', accent: 'sky' },
    { icon: 'wild', accent: 'mint' },
  ],
  emblem: rmEmblem,
  Table: RmTable,
  Rules: RmRules,
  Options: RmOptions,
};
