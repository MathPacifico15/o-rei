import { competitions } from './catalog';
import { competitionRuleFor, SUPER_MUNDIAL_CONTINENTAL_SOURCES } from './competition-rules';
import type { CareerState } from './types';

export const sportingRankingVersion = 2;

export function legacyHonours(career: CareerState) {
  const records = career.history.flatMap((season) => {
    const cups = season.trophies
      ? season.trophies.map((trophy) => ({ ...trophy, season: season.season }))
      : [
        ...[...new Set(season.titles ?? (season.title ? [season.title] : []))].map((name) => ({
          id: `historical:${season.season}:${name}`, name, scope: 'club' as const, season: season.season,
        })),
        ...(season.nationalTeamTitle ? [{ id: `historical-national:${season.season}`,
          name: season.nationalTeamTitle, scope: 'national' as const, season: season.season }] : []),
      ];
    return [...cups, ...(season.award ? [{ id: season.awardId ?? `award:${season.season}`,
      name: season.award, scope: 'award' as const, season: season.season }] : [])];
  });
  return [...new Map(records.map((item) => [item.id, item])).values()];
}

export function bestClubIdolatry(career: CareerState) {
  return Math.max(0, ...Object.values(career.player.clubIdolatry), ...Object.values(career.clubMilestones ?? {}));
}

export function sportingRankingScore(career: CareerState) {
  const trophies = legacyHonours(career).reduce((sum, item) => {
    if (item.scope === 'award') return sum + 80;
    if (item.scope === 'youth') return sum;
    const competition = competitions.find((entry) => 'competitionId' in item
      ? entry.id === item.competitionId : entry.name === item.name);
    if (!competition) return sum;
    if (item.scope === 'national') return sum + (competition.id === 'wc' ? 800 : 0);
    const rules = competitionRuleFor(competition.country);
    if (rules?.topLeague === competition.id) return sum + 200;
    if (rules?.primaryCup === competition.id) return sum + 150;
    return sum + (SUPER_MUNDIAL_CONTINENTAL_SOURCES.some((id) => id === competition.id) ? 500 : 0);
  }, 0);
  return Math.round(career.player.goals * 10 + career.player.assists * 7 + trophies
    + 100 * career.history.filter((row) => row.access === 'promoted').length + 5 * bestClubIdolatry(career));
}
