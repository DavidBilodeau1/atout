import { RulesList, rc, rjoker, type RuleSection } from '@/games/shared/rules';
import { rmEmblem } from './emblems';

const SECTIONS: RuleSection[] = [
  { title: 'rm.rules.goal', body: 'rm.rules.goalText', cards: [] },
  { title: 'rm.rules.deal', body: 'rm.rules.dealText', cards: [] },
  { title: 'rm.rules.turn', body: 'rm.rules.turnText', cards: [] },
  { title: 'rm.rules.sort', body: 'rm.rules.sortText', cards: [] },
  { title: 'rm.rules.wild', body: 'rm.rules.wildText', cards: [rc('2', 'clubs'), rjoker()] },
  {
    title: 'rm.rules.combos',
    body: 'rm.rules.combosText',
    cards: [rc('9', 'spades'), rc('9', 'hearts'), rc('9', 'diamonds'), rc('J', 'hearts', 1), rc('Q', 'hearts'), rc('K', 'hearts'), rc('A', 'hearts')],
  },
  {
    title: 'rm.rules.lay',
    body: 'rm.rules.layText',
    cards: [rc('5', 'clubs'), rc('6', 'clubs'), rc('2', 'diamonds'), rc('8', 'clubs')],
    glow: { index: 2, tone: 'gold' },
  },
  { title: 'rm.rules.end', body: 'rm.rules.endText', cards: [] },
  { title: 'rm.rules.prime', body: 'rm.rules.primeText', cards: [] },
  { title: 'rm.rules.win', body: 'rm.rules.winText', cards: [] },
];

export function RmRules() {
  return <RulesList sections={SECTIONS} emblem={rmEmblem} />;
}
