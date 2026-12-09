import { RulesList, rc, rjoker, type RuleSection } from '@/games/shared/rules';
import { escEmblem } from './emblems';

const SECTIONS: RuleSection[] = [
  { title: 'esc.rules.goal', body: 'esc.rules.goalText', cards: [] },
  { title: 'esc.rules.values', body: 'esc.rules.valuesText', cards: [rc('A', 'spades'), rc('J', 'hearts'), rc('Q', 'clubs'), rc('K', 'diamonds')] },
  {
    title: 'esc.rules.build',
    body: 'esc.rules.buildText',
    cards: [rc('A', 'hearts'), rc('2', 'clubs'), rc('3', 'spades'), rjoker(), rc('5', 'diamonds'), rc('6', 'hearts')],
  },
  { title: 'esc.rules.turn', body: 'esc.rules.turnText', cards: [] },
  { title: 'esc.rules.discard', body: 'esc.rules.discardText', cards: [rc('9', 'clubs'), rc('8', 'hearts'), rc('7', 'spades')] },
  { title: 'esc.rules.wild', body: 'esc.rules.wildText', cards: [rc('K', 'spades'), rjoker(1)] },
  { title: 'esc.rules.stuck', body: 'esc.rules.stuckText', cards: [] },
];

export function EscRules() {
  return <RulesList sections={SECTIONS} emblem={escEmblem} />;
}
