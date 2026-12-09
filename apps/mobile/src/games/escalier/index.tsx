import { View } from 'react-native';
import { esc } from '@atout/games';
import { Segmented } from '@/components/ui/Controls';
import { Txt } from '@/components/ui/Txt';
import { useT } from '@/i18n';
import type { GameUI, OptionsProps } from '@/games/types';
import { space } from '@/theme/tokens';
import { escCardStyle, escEmblem } from './emblems';
import { EscRules } from './Rules';
import { EscTable } from './Table';

function EscOptions({ config, editable, onChange }: OptionsProps) {
  const t = useT();
  const stock = (config.stock as number) ?? esc.DEFAULT_STOCK;
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="label" tone="dim">
        {t('esc.stockSize')}
      </Txt>
      <Segmented<number>
        options={esc.STOCK_OPTIONS.map((v) => ({ value: v, label: String(v) }))}
        value={stock}
        disabled={!editable}
        onChange={(v) => onChange({ stock: v })}
      />
      {stock > esc.BIG_TABLE_MAX_STOCK && (
        <Txt variant="caption" tone="faint">
          {t('esc.stockCap', { n: esc.BIG_TABLE, max: esc.BIG_TABLE_MAX_STOCK })}
        </Txt>
      )}
    </View>
  );
}

export const escalierUI: GameUI = {
  id: esc.GAME_ID,
  name: 'esc.name',
  tagline: 'esc.tagline',
  showcase: [
    { id: 'show-3s', kind: 'standard', rank: '3', suit: 'spades' },
    { id: 'show-K', kind: 'standard', rank: 'K', suit: 'hearts' },
    { id: 'show-5d', kind: 'standard', rank: '5', suit: 'diamonds' },
  ],
  tokens: [{ icon: 'wild', accent: 'gold' }],
  emblem: escEmblem,
  cardStyle: escCardStyle,
  Table: EscTable,
  Rules: EscRules,
  Options: EscOptions,
};
