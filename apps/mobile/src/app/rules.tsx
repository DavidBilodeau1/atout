import { useLocalSearchParams } from 'expo-router';
import { CardStyleProvider } from '@/components/cards/cardStyle';
import { ModalScreen } from '@/components/ui/ModalScreen';
import { GAME_UIS, gameUI } from '@/games/registry';
import { useT } from '@/i18n';

export default function RulesScreen() {
  const t = useT();
  const { game } = useLocalSearchParams<{ game?: string }>();
  const ui = gameUI(game ?? '') ?? GAME_UIS[0];
  return (
    <ModalScreen title={t(ui.name)}>
      <CardStyleProvider value={ui.cardStyle}>
        <ui.Rules />
      </CardStyleProvider>
    </ModalScreen>
  );
}
