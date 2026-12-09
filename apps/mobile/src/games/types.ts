import type { ComponentType } from 'react';
import type { Card } from '@atout/engine';
import type { CardStyle } from '@/components/cards/cardStyle';
import type { Emblem } from '@/components/cards/PlayingCard';
import type { IconName } from '@/components/ui/Icon';
import type { Accent } from '@/theme/surface';
import type { T, TKey } from '@/i18n';
import type { RoomState, RoomStore } from '@/room/store';

export interface TableProps {
  store: RoomStore;
  state: RoomState;
  /** Leave the room and go home. */
  onLeave: () => void;
}

export interface OptionsProps {
  config: Record<string, unknown>;
  /** Players seated in the lobby so far (bots included). */
  players: number;
  editable: boolean;
  onChange: (patch: Record<string, unknown>) => void;
}

/**
 * The app-side half of a game (the rules live in @atout/games). Register it in
 * src/games/registry.ts so the home screen, lobby and room can show it.
 */
export interface GameUI {
  id: string;
  name: TKey;
  tagline: TKey;
  /** A few cards to show on the home screen when the game is picked. */
  showcase: Card[];
  /** The game's special cards, as small coloured tokens on its home-screen card. */
  tokens?: { icon?: IconName; text?: string; accent: Accent; quad?: readonly string[] }[];
  /** How the game's cards are drawn (four colours, numbers only…). */
  cardStyle?: CardStyle;
  emblem?: (card: Card, t: T) => Emblem | null;
  Table: ComponentType<TableProps>;
  Rules: ComponentType;
  /** The game's settings in the lobby, if it has any. */
  Options?: ComponentType<OptionsProps>;
}
