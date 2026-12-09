import { RulesList, rc, type RuleSection } from '@/games/shared/rules';

const SECTIONS: RuleSection[] = [
  { title: 'pv.rules.goal', body: 'pv.rules.goalText', cards: [] },
  { title: 'pv.rules.deal', body: 'pv.rules.dealText', cards: [rc('4', 'hearts'), rc('J', 'clubs'), rc('9', 'spades'), rc('2', 'diamonds')] },
  { title: 'pv.rules.turn', body: 'pv.rules.turnText', cards: [rc('9', 'hearts'), rc('9', 'spades')], glow: { index: 0, tone: 'mint' } },
  { title: 'pv.rules.steal', body: 'pv.rules.stealText', cards: [rc('Q', 'diamonds'), rc('Q', 'clubs')], glow: { index: 0, tone: 'coral' } },
  { title: 'pv.rules.choice', body: 'pv.rules.choiceText', cards: [] },
  { title: 'pv.rules.end', body: 'pv.rules.endText', cards: [] },
];

export function PvRules() {
  return <RulesList sections={SECTIONS} />;
}
