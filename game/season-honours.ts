import { competitions } from './catalog';
import type { CareerState, ClubSeasonPerformance } from './types';

export type SeasonClubTrophy = {
  id: string;
  clubId: string;
  competitionId: string;
  name: string;
  date: string;
  prize: number;
  league: boolean;
};

export function datedLeagueTrophies(dated: NonNullable<CareerState['datedSeason']>): SeasonClubTrophy[] {
  return dated.calendar.editions.flatMap((edition) => {
    const clubId = edition.winnerId;
    if (edition.format !== 'league' || !clubId || edition.status !== 'complete') return [];
    const competition = competitions.find((entry) => entry.id === edition.competitionId);
    if (!competition) return [];
    const date = edition.fixtures.reduce((last, fixture) => fixture.date > last ? fixture.date : last, edition.start);
    if (!dated.clubStints.some((stint) => stint.clubId === clubId && stint.start <= date && (!stint.end || date < stint.end))) return [];
    return [{ id: `trophy:${edition.id}:${clubId}`, clubId, competitionId: competition.id,
      name: competition.name, date, prize: competition.prestige * 50_000, league: true }];
  });
}

export function applySeasonClubHonours(state: CareerState, existing: CareerState['clubHistory'],
  performance: Record<string, ClubSeasonPerformance>, trophies: SeasonClubTrophy[]) {
  const clubHistory = existing.map((entry) => ({ ...entry, titles: [...entry.titles] }));
  const idolatry = { ...state.player.clubIdolatry };
  const milestones = { ...state.clubMilestones };
  const clubHonors = { ...state.clubHonors };
  const seen = new Set<string>();
  const clubPerformance = { ...performance };

  for (const trophy of trophies) {
    if (seen.has(trophy.id)) continue;
    seen.add(trophy.id);
    const { clubId, name } = trophy;
    const record = clubHistory.find((entry) => entry.clubId === clubId);
    if (record) record.titles.push(name);
    else clubHistory.push({ clubId, titles: [name] });
    clubHonors[clubId] = [...(clubHonors[clubId] ?? []), name];
    const previous = clubPerformance[clubId] ?? { games: 0, goals: 0, assists: 0, cleanSheets: 0 };
    clubPerformance[clubId] = { ...previous, titles: [...(previous.titles ?? []), name] };
  }
  for (const [clubId, stats] of Object.entries(clubPerformance)) {
    const league = trophies.some((trophy) => trophy.clubId === clubId && trophy.league);
    const neighbourhood = clubId === state.player.clubId && state.shop.ownedPermanent.includes('bairro');
    idolatry[clubId] = Math.min(100, (idolatry[clubId] ?? 25) + stats.games / 12 + (league ? 9 : 0)
      + stats.goals / 9 + (neighbourhood ? 1 : 0));
    milestones[clubId] = Math.max(milestones[clubId] ?? 0, state.player.clubIdolatry[clubId] ?? 0, idolatry[clubId]);
  }
  return { idolatry, milestones, clubHonors, clubHistory, clubPerformance };
}
