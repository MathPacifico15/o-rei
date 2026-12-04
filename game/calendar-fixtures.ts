import { competitions } from "./catalog";
import { competitionRuleFor, worldTournamentFormat } from "./competition-rules";
import { domainSeed } from "./vnext";
import type { ContractRole, LeagueTable, LeagueTableEntry } from "./types";

/** A pure, incremental calendar domain. An edition is created only after entrants are known. */
export type EditionFormat = "league" | "knockout" | "external";
export type TiePolicy = "extraTimeAndPenalties" | "penalties";
export type FixtureScore = { home: number; away: number; aggregate?: { home: number; away: number }; extraTime?: { home: number; away: number }; penalties?: { home: number; away: number } };
/** Match goals include extra time, but never shootout kicks or other legs. */
export function totalMatchGoals(score: FixtureScore): { home: number; away: number } {
  return { home: score.home + (score.extraTime?.home ?? 0), away: score.away + (score.extraTime?.away ?? 0) };
}
export interface Season { id: string; startDate: string; endDate: string; competitionSeason: "calendar" | "european" }
export interface ClubStint { id: string; clubId: string; contractId: string; start: string; end?: string }
export interface Fixture {
  id: string; date: string; homeId: string; awayId: string; editionId: string; phase: string;
  status: "scheduled" | "complete"; score?: FixtureScore; decisive: boolean;
}
export interface CompetitionEdition {
  id: string; competitionId: string; seasonId: string; start: string; end: string;
  participants: string[]; fixtures: Fixture[]; standings: LeagueTableEntry[];
  status: "scheduled" | "active" | "complete"; winnerId?: string;
  format: EditionFormat; seed: number; pointsForWin: number; tiePolicy?: TiePolicy;
  scoringModel?: "knockout-v2";
  eliminated: Record<string, { date: string; fixtureId: string }>;
  /** Only the current knockout round is scheduled; later entrants are never guessed. */
  currentRound: number; roundByes: string[];
}
export interface EditionInput {
  id: string; competitionId: string; seasonId: string; start: string; end: string;
  participants: string[]; format: EditionFormat; seed: number;
  qualification: { status: "confirmed"; source: string };
  tiePolicy?: TiePolicy;
}
export interface ExternalFixtureInput { id: string; date: string; homeId: string; awayId: string; phase: string; decisive?: boolean }
export interface CalendarState { season: Season; currentDate: string; editions: CompetitionEdition[] }

function assertDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error(`Data inválida: ${date}`);
}
function addDays(date: string, days: number) { return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10); }
function dayDistance(start: string, end: string) { return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000); }
function roundDate(edition: CompetitionEdition, index: number, total: number) {
  return addDays(edition.start, Math.round(dayDistance(edition.start, edition.end) * (total <= 1 ? 0 : index / (total - 1))));
}
function checkParticipants(participants: string[]) {
  if (participants.length < 2 || participants.some((id) => !id) || new Set(participants).size !== participants.length) throw new Error("Participantes inválidos ou repetidos");
}
function seededOrder(edition: CompetitionEdition, participants: string[]) {
  return [...participants].sort((a, b) => domainSeed(edition.seed, edition.seasonId, "fixture-seeding", `${edition.id}:${a}`, 0) - domainSeed(edition.seed, edition.seasonId, "fixture-seeding", `${edition.id}:${b}`, 0) || a.localeCompare(b));
}

export function createSeason(id: string, competitionSeason: Season["competitionSeason"], startYear: number): Season {
  if (!id || !Number.isInteger(startYear) || startYear < 1900 || startYear > 9998) throw new Error("Temporada inválida");
  return competitionSeason === "calendar"
    ? { id, competitionSeason, startDate: `${startYear}-01-01`, endDate: `${startYear}-12-31` }
    : { id, competitionSeason, startDate: `${startYear}-07-01`, endDate: `${startYear + 1}-06-30` };
}

export function createClubStint(id: string, clubId: string, contractId: string, start: string, end?: string): ClubStint {
  assertDate(start); if (end) { assertDate(end); if (end < start) throw new Error("Fim anterior ao início do vínculo"); }
  if (!id || !clubId || !contractId) throw new Error("Vínculo incompleto");
  return { id, clubId, contractId, start, ...(end ? { end } : {}) };
}

function leagueRounds(ids: string[]): Array<Array<[string, string]>> {
  const rotating: Array<string | null> = ids.length % 2 ? [...ids, null] : [...ids];
  const firstLeg: Array<Array<[string, string]>> = [];
  for (let round = 0; round < rotating.length - 1; round += 1) {
    const games: Array<[string, string]> = [];
    for (let index = 0; index < rotating.length / 2; index += 1) {
      const a = rotating[index], b = rotating[rotating.length - 1 - index];
      if (a && b) games.push((round + index) % 2 ? [b, a] : [a, b]);
    }
    firstLeg.push(games);
    rotating.splice(1, 0, rotating.pop()!);
  }
  return [...firstLeg, ...firstLeg.map((round) => round.map(([home, away]) => [away, home] as [string, string]))];
}

function scheduleRound(edition: CompetitionEdition, entrants: string[], roundIndex: number): CompetitionEdition {
  if (entrants.length === 1) return { ...edition, winnerId: entrants[0], status: "complete", roundByes: [], currentRound: roundIndex };
  const bracketSize = 2 ** Math.ceil(Math.log2(entrants.length));
  const byes = entrants.length === bracketSize ? [] : entrants.slice(0, bracketSize - entrants.length);
  const playing = entrants.slice(byes.length);
  const totalRounds = Math.ceil(Math.log2(edition.participants.length));
  const date = roundDate(edition, roundIndex, totalRounds);
  const phase = bracketSize === 2 ? "final" : bracketSize === 4 ? "semifinal" : `round-of-${bracketSize}`;
  const fixtures = Array.from({ length: playing.length / 2 }, (_, index): Fixture => ({
    id: `${edition.id}:round:${roundIndex}:match:${index}`, editionId: edition.id, date,
    homeId: playing[index * 2], awayId: playing[index * 2 + 1], phase, status: "scheduled", decisive: true,
  }));
  return { ...edition, fixtures: [...edition.fixtures, ...fixtures], currentRound: roundIndex, roundByes: byes, status: "active" };
}

export function createCompetitionEdition(input: EditionInput): CompetitionEdition {
  assertDate(input.start); assertDate(input.end);
  if (!input.id || !input.seasonId || input.end < input.start || !Number.isInteger(input.seed)) throw new Error("Edição inválida");
  checkParticipants(input.participants);
  const competition = competitions.find((item) => item.id === input.competitionId);
  if (!competition) throw new Error(`Competição desconhecida: ${input.competitionId}`);
  if (input.qualification?.status !== "confirmed" || !input.qualification.source) throw new Error("Classificação ainda não confirmada");
  if (competition.kind === "league" && input.format !== "league") throw new Error("Formato de liga incompatível");
  if (competition.kind !== "league" && input.format === "league") throw new Error("Formato de liga incompatível");
  if (input.format === "knockout" && !input.tiePolicy) throw new Error("Regulamento de empate ausente");
  const world = worldTournamentFormat(input.competitionId);
  if (world && input.participants.length !== world.teams) throw new Error("Número de participantes do Mundial inválido");
  if (world && input.format !== "external") throw new Error("Mundiais exigem agenda do regulamento existente");
  const editionYear = Number(input.start.slice(0, 4));
  if (input.competitionId === "wc" && editionYear % 4 !== 2) throw new Error("Copa do Mundo fora do ciclo de quatro anos");
  if (input.competitionId === "cwc" && (editionYear - 2025) % 4 !== 0) throw new Error("Super Mundial fora do ciclo de quatro anos");
  const edition: CompetitionEdition = {
    id: input.id, competitionId: input.competitionId, seasonId: input.seasonId, start: input.start, end: input.end,
    participants: [...input.participants], fixtures: [], standings: [], status: "scheduled", format: input.format,
    seed: input.seed, pointsForWin: competitionRuleFor(competition.country)?.pointsForWin ?? 3,
    tiePolicy: input.tiePolicy, eliminated: {}, currentRound: 0, roundByes: [],
    ...(input.format === "knockout" ? { scoringModel: "knockout-v2" } : {}),
  };
  if (input.format === "external") return edition;
  const ordered = seededOrder(edition, edition.participants);
  if (input.format === "knockout") return scheduleRound(edition, ordered, 0);
  const rounds = leagueRounds(ordered);
  const fixtures = rounds.flatMap((games, round) => games.map(([homeId, awayId], index): Fixture => ({
    id: `${edition.id}:round:${round + 1}:match:${index}`, editionId: edition.id,
    homeId, awayId, date: roundDate(edition, round, rounds.length), phase: `round-${round + 1}`,
    status: "scheduled", decisive: false,
  })));
  return { ...edition, fixtures, status: "active", standings: computeStandings({ ...edition, fixtures }) };
}

/** Import only known fixtures from the existing World Cup/cup director. No future champion is generated here. */
export function scheduleExternalFixtures(edition: CompetitionEdition, entries: ExternalFixtureInput[]): CompetitionEdition {
  if (edition.format !== "external" || edition.status === "complete") throw new Error("Agenda externa indisponível");
  const existing = new Set(edition.fixtures.map((fixture) => fixture.id));
  if (entries.some((entry) => existing.has(entry.id)) || new Set(entries.map((entry) => entry.id)).size !== entries.length) throw new Error("Partida duplicada");
  const entrants = new Set(edition.participants);
  const fixtures = entries.map((entry): Fixture => {
    assertDate(entry.date);
    if (!entry.id || !entry.phase || entry.date < edition.start || entry.date > edition.end || !entrants.has(entry.homeId) || !entrants.has(entry.awayId) || entry.homeId === entry.awayId) throw new Error("Partida externa inválida");
    if (entry.decisive && !edition.tiePolicy) throw new Error("Regulamento de empate ausente");
    return { ...entry, editionId: edition.id, status: "scheduled", decisive: !!entry.decisive };
  });
  return { ...edition, fixtures: [...edition.fixtures, ...fixtures], status: fixtures.length ? "active" : edition.status };
}

function worldGroups(edition: CompetitionEdition): string[][] {
  const count = worldTournamentFormat(edition.competitionId)?.groups ?? 0;
  return Array.from({ length: count }, (_, group) => Array.from({ length: 4 }, (_, pot) => edition.participants[group + pot * count]));
}

/** A full path is the edition's scheduled group matchdays and its configured knockout stages. */
export function worldFixtureOpportunityCount(edition: CompetitionEdition) {
  const format = worldTournamentFormat(edition.competitionId);
  const groupDays = new Set(edition.fixtures.filter((fixture) => !fixture.decisive).map((fixture) => fixture.date));
  return format && edition.format === 'external' ? groupDays.size + format.knockout.length : 0;
}

export function worldFixtureMatchIndex(fixture: Fixture, edition: CompetitionEdition) {
  const groupDays = [...new Set(edition.fixtures.filter((item) => !item.decisive).map((item) => item.date))].sort();
  if (!fixture.decisive) return Math.max(0, groupDays.indexOf(fixture.date));
  const knockout = worldTournamentFormat(edition.competitionId)?.knockout as readonly string[] | undefined;
  return groupDays.length + Math.max(0, knockout?.indexOf(fixture.phase) ?? 0);
}

/** The first three matchdays are known when the qualified field is frozen. Knockout entrants are not. */
export function scheduleWorldGroupStage(edition: CompetitionEdition): CompetitionEdition {
  if (edition.format !== 'external' || !['wc', 'cwc'].includes(edition.competitionId) || edition.fixtures.length)
    throw new Error('Edição mundial indisponível');
  const fixtures: ExternalFixtureInput[] = worldGroups(edition).flatMap((group, groupIndex) => [
    [[0, 3], [1, 2]], [[0, 2], [3, 1]], [[0, 1], [2, 3]],
  ].flatMap((pairings, round) => pairings.map(([home, away], index) => ({
    id: `${edition.id}:group:${groupIndex}:round:${round}:match:${index}`,
    date: addDays(edition.start, round * 4), homeId: group[home], awayId: group[away],
    phase: `Grupo ${String.fromCharCode(65 + groupIndex)} · jogo ${round + 1}`,
  }))));
  return scheduleExternalFixtures(edition, fixtures);
}

function worldGroupRanking(edition: CompetitionEdition, group: string[]) {
  const rows = group.map((id) => ({ id, points: 0, difference: 0, goals: 0, wins: 0,
    tie: domainSeed(edition.seed, edition.seasonId, 'world-group-tie', `${edition.id}:${id}`, 0) }));
  for (const fixture of edition.fixtures.filter((item) => item.id.includes(':group:') && group.includes(item.homeId))) {
    if (!fixture.score) continue;
    const home = rows.find((row) => row.id === fixture.homeId)!;
    const away = rows.find((row) => row.id === fixture.awayId)!;
    home.goals += fixture.score.home; away.goals += fixture.score.away;
    home.difference += fixture.score.home - fixture.score.away;
    away.difference += fixture.score.away - fixture.score.home;
    if (fixture.score.home === fixture.score.away) { home.points++; away.points++; }
    else if (fixture.score.home > fixture.score.away) { home.points += 3; home.wins++; }
    else { away.points += 3; away.wins++; }
  }
  return rows.sort((a, b) => b.points - a.points || b.difference - a.difference || b.goals - a.goals
    || b.wins - a.wins || b.tie - a.tie || a.id.localeCompare(b.id));
}

export function worldGroupStandings(edition: CompetitionEdition, teamId: string) {
  const groups = worldGroups(edition);
  const index = groups.findIndex((group) => group.includes(teamId));
  if (index < 0) return;
  return { groupName: `Grupo ${String.fromCharCode(65 + index)}`, ranking: worldGroupRanking(edition, groups[index]) };
}

function scheduleWorldRound(edition: CompetitionEdition, entrants: string[], round: number): CompetitionEdition {
  if (entrants.length === 1) return { ...edition, winnerId: entrants[0], status: 'complete', currentRound: round };
  if (entrants.length < 2 || entrants.length % 2) throw new Error('Chave mundial inválida');
  const date = addDays(edition.start, 12 + round * 4);
  if (date > edition.end) throw new Error('Final fora da edição mundial');
  const phase = worldTournamentFormat(edition.competitionId)?.knockout[round - 1];
  if (!phase) throw new Error('Fase fora do formato mundial');
  const fixtures: Fixture[] = Array.from({ length: entrants.length / 2 }, (_, index) => ({
    id: `${edition.id}:round:${round}:match:${index}`, editionId: edition.id, date,
    homeId: entrants[index], awayId: entrants[entrants.length - index - 1],
    phase, status: 'scheduled', decisive: true,
  }));
  return { ...edition, fixtures: [...edition.fixtures, ...fixtures], currentRound: round, status: 'active' };
}

function progressWorldEdition(edition: CompetitionEdition): CompetitionEdition {
  if (!['wc', 'cwc'].includes(edition.competitionId) || edition.format !== 'external') return edition;
  if (!edition.currentRound) {
    const groupFixtures = edition.fixtures.filter((fixture) => fixture.id.includes(':group:'));
    if (!groupFixtures.length || groupFixtures.some((fixture) => fixture.status !== 'complete')) return edition;
    const ranked = worldGroups(edition).map((group) => worldGroupRanking(edition, group));
    const qualified = ranked.flatMap((group) => group.slice(0, 2).map((row) => row.id));
    if (edition.competitionId === 'wc') {
      const thirds = ranked.map((group) => group[2]).sort((a, b) => b.points - a.points || b.difference - a.difference
        || b.goals - a.goals || b.wins - a.wins || b.tie - a.tie || a.id.localeCompare(b.id));
      qualified.push(...thirds.slice(0, 8).map((row) => row.id));
    }
    const eliminated = { ...edition.eliminated };
    for (const id of edition.participants.filter((item) => !qualified.includes(item))) {
      const lastMatch = groupFixtures.filter((fixture) => fixture.homeId === id || fixture.awayId === id).at(-1)!;
      eliminated[id] = { date: lastMatch.date, fixtureId: lastMatch.id };
    }
    return scheduleWorldRound({ ...edition, eliminated }, qualified, 1);
  }
  const roundFixtures = edition.fixtures.filter((fixture) => fixture.id.startsWith(`${edition.id}:round:${edition.currentRound}:`));
  if (roundFixtures.some((fixture) => fixture.status !== 'complete')) return edition;
  return scheduleWorldRound(edition, roundFixtures.map((fixture) => winningId(fixture, fixture.score!)!), edition.currentRound + 1);
}

function winningId(fixture: Fixture, score: FixtureScore): string | undefined {
  let home = score.aggregate?.home ?? score.home, away = score.aggregate?.away ?? score.away;
  if (home === away && score.extraTime) { home += score.extraTime.home; away += score.extraTime.away; }
  if (home === away && score.penalties) { home = score.penalties.home; away = score.penalties.away; }
  return home === away ? undefined : home > away ? fixture.homeId : fixture.awayId;
}
function validateScore(score: FixtureScore, decisive: boolean, fixture: Fixture) {
  for (const value of [score.home, score.away, score.aggregate?.home, score.aggregate?.away, score.extraTime?.home, score.extraTime?.away, score.penalties?.home, score.penalties?.away]) {
    if (value !== undefined && (!Number.isInteger(value) || value < 0)) throw new Error("Placar inválido");
  }
  const home = score.aggregate?.home ?? score.home, away = score.aggregate?.away ?? score.away;
  if (!decisive && (score.aggregate || score.extraTime || score.penalties)) throw new Error("Desempate fora do jogo decisivo");
  if (score.aggregate && (home < score.home || away < score.away)) throw new Error("Agregado inferior ao placar");
  if (score.penalties && score.penalties.home === score.penalties.away) throw new Error("Disputa de pênaltis sem vencedor");
  if (score.extraTime && home !== away) throw new Error("Prorrogação sem empate");
  if (score.penalties && (!score.extraTime ? home !== away : home + score.extraTime.home !== away + score.extraTime.away)) throw new Error("Pênaltis sem empate");
  if (decisive && !winningId(fixture, score)) throw new Error("Mata-mata precisa de vencedor");
}

/** Current O REI order: points, goal difference, goals, wins, persisted technical draw. */
export function computeStandings(edition: CompetitionEdition): LeagueTableEntry[] {
  if (edition.format !== "league") return [];
  const rows = new Map<string, LeagueTableEntry>(edition.participants.map((clubId) => [clubId, {
    clubId, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0,
    position: 0, tieBreaker: domainSeed(edition.seed, edition.seasonId, "league-tiebreak", `${edition.id}:${clubId}`, 0),
  }]));
  for (const fixture of edition.fixtures) {
    if (fixture.status !== "complete" || !fixture.score) continue;
    const home = rows.get(fixture.homeId)!, away = rows.get(fixture.awayId)!;
    home.played++; away.played++;
    home.goalsFor += fixture.score.home; home.goalsAgainst += fixture.score.away;
    away.goalsFor += fixture.score.away; away.goalsAgainst += fixture.score.home;
    if (fixture.score.home === fixture.score.away) { home.draws++; away.draws++; home.points++; away.points++; }
    else if (fixture.score.home > fixture.score.away) { home.wins++; away.losses++; home.points += edition.pointsForWin; }
    else { away.wins++; home.losses++; away.points += edition.pointsForWin; }
  }
  return [...rows.values()].sort((a, b) => b.points - a.points ||
    (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor ||
    b.wins - a.wins || (b.tieBreaker ?? 0) - (a.tieBreaker ?? 0) || a.clubId.localeCompare(b.clubId))
    .map((row, index) => ({ ...row, position: index + 1 }));
}

export function resolveFixture(edition: CompetitionEdition, fixtureId: string, score: FixtureScore, resolvedAt: string): CompetitionEdition {
  assertDate(resolvedAt);
  const fixture = edition.fixtures.find((item) => item.id === fixtureId);
  if (!fixture) throw new Error("Partida inexistente");
  if (fixture.status === "complete") {
    if (JSON.stringify(fixture.score) === JSON.stringify(score)) return edition;
    throw new Error("Partida já concluída com outro placar");
  }
  if (resolvedAt < fixture.date || resolvedAt > edition.end) throw new Error("Partida fora da data da edição");
  validateScore(score, fixture.decisive, fixture);
  if (fixture.decisive && edition.tiePolicy === "penalties" && score.extraTime) throw new Error("Prorrogação não permitida");
  if (fixture.decisive && edition.tiePolicy === "extraTimeAndPenalties"
    && (score.aggregate?.home ?? score.home) === (score.aggregate?.away ?? score.away) && !score.extraTime) throw new Error("Prorrogação obrigatória");
  const fixtures = edition.fixtures.map((item) => item.id === fixtureId ? { ...item, status: "complete" as const, score: structuredClone(score) } : item);
  let next: CompetitionEdition = { ...edition, fixtures };
  if (fixture.decisive) {
    const winner = winningId(fixture, score)!;
    const loser = winner === fixture.homeId ? fixture.awayId : fixture.homeId;
    next = { ...next, eliminated: { ...next.eliminated, [loser]: { date: resolvedAt, fixtureId } } };
  }
  if (edition.format === "league") {
    const standings = computeStandings(next);
    return { ...next, standings, status: fixtures.every((item) => item.status === "complete") ? "complete" : "active",
      ...(fixtures.every((item) => item.status === "complete") ? { winnerId: standings[0]?.clubId } : {}) };
  }
  if (edition.format === "external") return progressWorldEdition(next);
  const roundFixtures = fixtures.filter((item) => item.id.startsWith(`${edition.id}:round:${edition.currentRound}:`));
  if (roundFixtures.some((item) => item.status !== "complete")) return next;
  const winners = roundFixtures.map((item) => winningId(item, item.score!)!);
  return scheduleRound(next, [...edition.roundByes, ...winners], edition.currentRound + 1);
}

export function nextScheduledFixture(edition: CompetitionEdition, afterDate?: string): Fixture | undefined {
  return edition.fixtures.filter((fixture) => fixture.status === "scheduled" && (!afterDate || fixture.date >= afterDate))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
}

export function clubEditionStatus(edition: CompetitionEdition, clubId: string): "not-participant" | "active" | "eliminated" | "champion" | "complete" {
  if (!edition.participants.includes(clubId)) return "not-participant";
  if (edition.winnerId === clubId) return "champion";
  if (edition.eliminated[clubId]) return "eliminated";
  return edition.status === "complete" ? "complete" : "active";
}

export function leagueTableFromEdition(edition: CompetitionEdition): LeagueTable {
  if (edition.format !== "league") throw new Error("Edição não é liga");
  const competition = competitions.find((item) => item.id === edition.competitionId);
  if (!competition) throw new Error("Competição desconhecida");
  const rule = competitionRuleFor(competition.country);
  const divisionIndex = rule?.divisions.indexOf(edition.competitionId) ?? -1;
  return {
    competitionId: edition.competitionId, season: Number(edition.start.slice(0, 4)), entries: edition.standings,
    promotionPlaces: divisionIndex > 0 ? rule?.promotionPlaces?.[edition.competitionId] ?? 2 : 0,
    relegationPlaces: divisionIndex >= 0 && divisionIndex < (rule?.divisions.length ?? 0) - 1 ? rule?.relegationPlaces?.[edition.competitionId] ?? 2 : 0,
    ...(rule?.promotionPlayoffs?.[edition.competitionId] ? { promotionPlayoff: rule.promotionPlayoffs[edition.competitionId] } : {}),
  };
}

export function createCalendar(season: Season, currentDate = season.startDate, editions: CompetitionEdition[] = []): CalendarState {
  assertDate(currentDate);
  if (currentDate < season.startDate || currentDate > season.endDate) throw new Error("Data fora da temporada");
  if (new Set(editions.map((edition) => edition.id)).size !== editions.length) throw new Error("Edição duplicada");
  return { season, currentDate, editions: [...editions] };
}

export function addEditionToCalendar(calendar: CalendarState, edition: CompetitionEdition): CalendarState {
  if (calendar.editions.some((item) => item.id === edition.id)) throw new Error("Edição duplicada");
  return { ...calendar, editions: [...calendar.editions, edition] };
}

export function resolveCalendarFixture(calendar: CalendarState, editionId: string, fixtureId: string, score: FixtureScore, resolvedAt: string): CalendarState {
  const edition = calendar.editions.find((item) => item.id === editionId);
  if (!edition) throw new Error("Edição inexistente");
  const next = resolveFixture(edition, fixtureId, score, resolvedAt);
  if (next === edition) return calendar;
  return { ...calendar, currentDate: resolvedAt > calendar.currentDate ? resolvedAt : calendar.currentDate,
    editions: calendar.editions.map((item) => item.id === editionId ? next : item) };
}

/** Advances only due fixtures, in chronological order; playable fixtures stop before simulation. */
export function advanceCalendarToDate(calendar: CalendarState, targetDate: string, strengths: Record<string, number>,
  requiresPlayable: (fixture: Fixture, edition: CompetitionEdition) => boolean = () => false,
): { calendar: CalendarState; pendingFixture?: Fixture } {
  assertDate(targetDate);
  if (targetDate < calendar.currentDate || targetDate > calendar.season.endDate) throw new Error("Avanço fora da temporada");
  let next = calendar;
  while (true) {
    const due = next.editions.flatMap((edition) => edition.fixtures
      .filter((fixture) => fixture.status === "scheduled" && fixture.date <= targetDate)
      .map((fixture) => ({ edition, fixture })))
      .sort((a, b) => a.fixture.date.localeCompare(b.fixture.date) || a.fixture.id.localeCompare(b.fixture.id))[0];
    if (!due) break;
    if (requiresPlayable(due.fixture, due.edition)) {
      return { calendar: { ...next, currentDate: due.fixture.date > next.currentDate ? due.fixture.date : next.currentDate }, pendingFixture: due.fixture };
    }
    const score = simulateFixtureScore(due.edition, due.fixture.id, strengths);
    next = resolveCalendarFixture(next, due.edition.id, due.fixture.id, score, due.fixture.date > next.currentDate ? due.fixture.date : next.currentDate);
  }
  return { calendar: { ...next, currentDate: targetDate } };
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Club strength with a bounded positional contribution. The fixture simulator adds venue once. */
export function effectiveMatchStrength(clubStrength: number, playerOverall: number,
  positionSquadStrength: number, venue: "home" | "neutral" | "away" = "neutral"): number {
  if (![clubStrength, playerOverall, positionSquadStrength].every(Number.isFinite)) throw new Error("Força inválida");
  const contribution = clamp((playerOverall - positionSquadStrength) * .08, -3, 3);
  return clamp(clubStrength + contribution + (venue === "home" ? 3 : venue === "away" ? -3 : 0), 1, 100);
}

/** Minutes are selected before fixture simulation and depend only on this athlete and fixture. */
export function participationForRole(role: ContractRole, expectedMinutes: number, careerSeed: number,
  seasonId: string, fixtureId: string, playerId: string): boolean {
  const bands: Record<ContractRole, [number, number]> = {
    promessa: [.15, .35], rotacao: [.35, .60], titular: [.60, .85], estrela: [.75, .95],
  };
  const band = bands[role];
  if (!band || !Number.isFinite(expectedMinutes) || !Number.isInteger(careerSeed) || !seasonId || !fixtureId || !playerId)
    throw new Error("Elegibilidade de atleta inválida");
  const probability = band[0] + (band[1] - band[0]) * clamp(expectedMinutes / 100, 0, 1);
  const draw = domainSeed(careerSeed, seasonId, "fixture-participation", `${fixtureId}:${playerId}`, 0) / 0x1_0000_0000;
  return draw < probability;
}

export function sampleMatchGoals(lambda: number, draw: number): number {
  let probability = Math.exp(-lambda);
  let cumulative = probability;
  let goals = 0;
  while (draw >= cumulative && goals < 32) {
    goals++;
    probability *= lambda / goals;
    cumulative += probability;
  }
  return goals;
}

export function matchGoalRates(homeStrength: number, awayStrength: number, scoringModel?: CompetitionEdition["scoringModel"]) {
  if (![homeStrength, awayStrength].every(Number.isFinite)) throw new Error("Força de clube ausente");
  const difference = clamp(homeStrength + 3, 1, 100) - clamp(awayStrength - 3, 1, 100);
  const strengthWeight = scoringModel === "knockout-v2" ? .04 : .025;
  return { home: clamp(1.25 + difference * strengthWeight, .35, 3.20),
    away: clamp(1.25 - difference * strengthWeight, .35, 3.20) };
}

/** Isolated match randomness: other event/store domains cannot reshuffle a fixture. */
export function simulateFixtureScore(edition: CompetitionEdition, fixtureId: string, strengths: Record<string, number>): FixtureScore {
  const fixture = edition.fixtures.find((item) => item.id === fixtureId);
  if (!fixture) throw new Error("Partida inexistente");
  const rates = matchGoalRates(strengths[fixture.homeId], strengths[fixture.awayId], edition.scoringModel);
  const draw = (domain: string, clubId: string) => domainSeed(edition.seed, edition.seasonId, domain,
    `${fixture.id}:${clubId}`, 0) / 0x1_0000_0000;
  const home = sampleMatchGoals(rates.home, draw("fixture-goals", fixture.homeId));
  const away = sampleMatchGoals(rates.away, draw("fixture-goals", fixture.awayId));
  if (!fixture.decisive || home !== away) return { home, away };
  if (edition.tiePolicy === "extraTimeAndPenalties") {
    const extraTime = { home: sampleMatchGoals(rates.home / 3, draw("fixture-extra-time", fixture.homeId)),
      away: sampleMatchGoals(rates.away / 3, draw("fixture-extra-time", fixture.awayId)) };
    if (extraTime.home !== extraTime.away) return { home, away, extraTime };
    return { home, away, extraTime, penalties: draw("fixture-penalties", fixture.homeId) < .5 ? { home: 5, away: 4 } : { home: 4, away: 5 } };
  }
  if (edition.tiePolicy === "penalties") return { home, away, penalties: draw("fixture-penalties", fixture.homeId) < .5 ? { home: 5, away: 4 } : { home: 4, away: 5 } };
  throw new Error("Regulamento de empate ausente");
}
