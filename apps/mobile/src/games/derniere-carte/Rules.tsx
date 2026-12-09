import { RulesList, rc, rjoker, type RuleSection } from '@/games/shared/rules';
import { dcEmblem } from './emblems';

const SECTIONS: RuleSection[] = [
  { title: 'dc.rules.goal', body: 'dc.rules.goalText', cards: [] },
  { title: 'dc.rules.play', body: 'dc.rules.playText', cards: [rc('7', 'hearts'), rc('3', 'hearts'), rc('3', 'clubs')] },
  { title: 'dc.rules.jack', body: 'dc.rules.jackText', cards: [rc('J', 'spades')] },
  { title: 'dc.rules.queen', body: 'dc.rules.queenText', cards: [rc('Q', 'hearts')] },
  { title: 'dc.rules.king', body: 'dc.rules.kingText', cards: [rc('K', 'clubs')] },
  { title: 'dc.rules.ace', body: 'dc.rules.aceText', cards: [rc('A', 'diamonds')] },
  { title: 'dc.rules.joker', body: 'dc.rules.jokerText', cards: [rjoker()] },
  { title: 'dc.rules.stack', body: 'dc.rules.stackText', cards: [rc('K', 'hearts'), rc('K', 'clubs'), rjoker(1)] },
  { title: 'dc.rules.last', body: 'dc.rules.lastText', cards: [rc('9', 'spades')] },
  { title: 'dc.rules.score', body: 'dc.rules.scoreText', cards: [rc('8', 'diamonds'), rc('Q', 'clubs'), rc('A', 'hearts')] },
];

export function DcRules() {
  return <RulesList sections={SECTIONS} emblem={dcEmblem} />;
}
