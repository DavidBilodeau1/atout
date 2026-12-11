import type { Card } from '@atout/engine';
import type { gr } from '@atout/games';
import { RulesList, type RuleSection } from '@/games/shared/rules';

/** A La Grande Route card for the rules page. */
export const rb = (key: gr.RouteKey, copy = 0): Card => ({ id: `B:${key}.${copy}`, kind: 'bonus', bonus: key });

const SECTIONS: RuleSection[] = [
  { title: 'gr.rules.goal', body: 'gr.rules.goalText', cards: [rb('go'), rb('d100'), rb('d200')] },
  { title: 'gr.rules.turn', body: 'gr.rules.turnText', cards: [] },
  { title: 'gr.rules.go', body: 'gr.rules.goText', cards: [rb('go')] },
  { title: 'gr.rules.distance', body: 'gr.rules.distanceText', cards: [rb('d25'), rb('d50'), rb('d75'), rb('d100'), rb('d200')] },
  { title: 'gr.rules.trip', body: 'gr.rules.tripText', cards: [] },
  { title: 'gr.rules.hazards', body: 'gr.rules.hazardsText', cards: [rb('accident'), rb('empty'), rb('flat'), rb('stop'), rb('limit')] },
  { title: 'gr.rules.remedies', body: 'gr.rules.remediesText', cards: [rb('repair'), rb('fuel'), rb('spare'), rb('go'), rb('unlimited')] },
  { title: 'gr.rules.safeties', body: 'gr.rules.safetiesText', cards: [rb('ace'), rb('tanker'), rb('proof'), rb('priority')] },
  { title: 'gr.rules.coup', body: 'gr.rules.coupText', cards: [rb('flat'), rb('proof')], glow: { index: 1, tone: 'gold' } },
  { title: 'gr.rules.extension', body: 'gr.rules.extensionText', cards: [rb('d100'), rb('d200')] },
  { title: 'gr.rules.end', body: 'gr.rules.endText', cards: [] },
  { title: 'gr.rules.teams', body: 'gr.rules.teamsText', cards: [] },
  { title: 'gr.rules.score', body: 'gr.rules.scoreText', cards: [] },
];

export function GrRules() {
  return <RulesList sections={SECTIONS} />;
}
