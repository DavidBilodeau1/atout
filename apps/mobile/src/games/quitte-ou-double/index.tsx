import { View } from 'react-native';
import { qod } from '@atout/games';
import { Segmented } from '@/components/ui/Controls';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import type { GameUI, OptionsProps } from '@/games/types';
import { space } from '@/theme/tokens';
import { emblemFor, qodCardStyle } from './model';
import { QodRules } from './Rules';
import { QodTable } from './Table';

function QodOptions({ config, editable, onChange }: OptionsProps) {
  const t = useT();
  const target = (config.target as number) ?? qod.DEFAULT_TARGET;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="label" tone="dim">
        {t('lobby.target')}
      </Txt>
      <Segmented<number>
        options={qod.TARGET_OPTIONS.map((v) => ({ value: v, label: String(v) }))}
        value={target}
        disabled={!editable}
        onChange={(v) => onChange({ target: v })}
      />
    </View>
  );
}

export const quitteOuDoubleUI: GameUI = {
  id: qod.GAME_ID,
  name: 'qod.name',
  tagline: 'qod.tagline',
  showcase: [
    { id: 'show-7', kind: 'standard', rank: '7', suit: 'hearts' },
    { id: 'show-Q', kind: 'standard', rank: 'Q', suit: 'spades' },
    { id: 'show-A', kind: 'standard', rank: 'A', suit: 'diamonds' },
  ],
  tokens: [
    { text: '×2', accent: 'gold' },
    { icon: 'bolt', accent: 'coral' },
    { icon: 'snowflake', accent: 'sky' },
    { icon: 'shield', accent: 'mint' },
  ],
  emblem: emblemFor,
  cardStyle: qodCardStyle,
  Table: QodTable,
  Rules: QodRules,
  Options: QodOptions,
};
