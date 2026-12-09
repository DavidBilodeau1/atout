import { RulesList, rc, rjoker, type RuleSection } from '@/games/shared/rules';
import { emblemFor } from './model';

const SECTIONS: RuleSection[] = [
  { title: 'qod.rules.goal', body: 'qod.rules.goalText', cards: [] },
  { title: 'qod.rules.values', body: 'qod.rules.valuesText', cards: [rc('A', 'spades'), rc('5', 'hearts'), rc('10', 'clubs')] },
  { title: 'qod.rules.bust', body: 'qod.rules.bustText', cards: [rc('7', 'diamonds'), rc('7', 'spades')], glow: { index: 1, tone: 'coral' } },
  {
    title: 'qod.rules.seven',
    body: 'qod.rules.sevenText',
    cards: [rc('A', 'hearts'), rc('2', 'clubs'), rc('4', 'spades'), rc('6', 'diamonds'), rc('8', 'hearts'), rc('9', 'clubs'), rc('10', 'spades')],
  },
  { title: 'qod.rules.jack', body: 'qod.rules.jackText', cards: [rc('J', 'hearts')] },
  { title: 'qod.rules.queen', body: 'qod.rules.queenText', cards: [rc('Q', 'spades')] },
  { title: 'qod.rules.king', body: 'qod.rules.kingText', cards: [rc('K', 'diamonds')] },
  { title: 'qod.rules.joker', body: 'qod.rules.jokerText', cards: [rjoker()] },
  { title: 'qod.rules.flow', body: 'qod.rules.flowText', cards: [] },
];

export function QodRules() {
  return <RulesList sections={SECTIONS} emblem={emblemFor} />;
}
