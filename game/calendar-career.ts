import { clubDivisionFor, clubIsRegistered, clubs, competitions } from './catalog';
import { countries } from './countries';
import { competitionRuleFor, qualifiesForWorldCup, worldCupEligibilityFor, worldCupParticipants } from './competition-rules';
import { campaignEntries, computeOvr, cupEligible, superMundialEligibleClubs } from './engine';
import {
  advanceCalendarToDate, createCalendar, createClubStint, createCompetitionEdition,
  createSeason, effectiveMatchStrength, leagueTableFromEdition, participationForRole, resolveCalendarFixture, scheduleWorldGroupStage, totalMatchGoals,
  type CalendarState, type ClubStint, type CompetitionEdition, type Fixture,
} from './calendar-fixtures';
import {
  attentionLimit, calendarSeed, closeCalendarMonth, consumeAttention, createAttentionBudget, scheduleUrgentContinuation, setWorldCupCall, type AttentionBudget,
  type MonthlyAction, type MonthlyState,
} from './calendar-budget';
import type { CareerState, CampaignResult, CareerEvent, ContractRole, LeagueTable } from './types';
import { domainSeed } from './vnext';
import { createMatchMoment, resolveMatchMoment, type MatchMoment, type MatchMomentResult } from './match-moments';
import { CAREER_SCENE_TEMPLATES, type MatchMomentResult as Special3DResult } from './special3d';
import { ensureSocialLife, resolveSocialScene, type SocialPerson } from './social-life';
import { everydayEvents } from './career-events';
import { ageOnDate, applySocialRelationshipAction, createRelationshipState, recordSocialExchange, resolveScheduledDiscovery, type RelationshipAction } from './relationships';
import { dueFamilyPlans, emptyFamilyLife, familyRecurringCosts, planChild, type FamilyPlan } from './family-life';
import { advanceCareerMedia, openCareerMentalMonth, recordCareerMentalEvent, recordMentalCalendarChanges, recordMentalCareerChoice, recordMentalSocialChanges,
  technicalMomentAttributes } from './career-mental';

export interface DatedCareerEvent { id: string; date: string; kind: 'social'|'dilemma'; event: CareerEvent; shown: boolean }

const pressEvents: Record<NonNullable<CareerEvent['mentalTemplate']>, Omit<CareerEvent, 'id' | 'context' | 'mentalTemplate'>> = {
  'press-rumor': { title: 'Um rumor circula', copy: 'Um perfil ficcional publicou uma alegação sem prova sobre sua presença em um treino.',
    choices: [{ label: 'Preparar um esclarecimento' }, { label: 'Aguardar uma apuração' }] },
  'press-publication': { title: 'Vídeo da zona mista', copy: 'Um vídeo integral confirma que seu atleta interrompeu bruscamente uma coletiva ficcional.',
    choices: [{ label: 'Preparar uma resposta pública' }, { label: 'Reservar tempo para ler a publicação' }] },
  'press-contract': { title: 'Compromisso de mídia', copy: 'Uma marca ficcional oferece uma participação em outubro. Falta sem reagendamento tem custo máximo de US$ 1.500.',
    choices: [{ label: 'Aceitar a obrigação e o teto de US$ 1.500' }, { label: 'Recusar a proposta' }] },
  'press-obligation': { title: 'Dia da campanha', copy: 'A participação em uma campanha ficcional está marcada hoje. Se faltar sem reagendar, o descumprimento pode custar até US$ 1.500.',
    choices: [{ label: 'Comparecer conforme o combinado' }, { label: 'Faltar sem reagendar · até US$ 1.500' }] },
};

/** Une descoberta efetiva à próxima decisão, sem inventar incidentes ou rerrolar datas. */
function queueRelationshipContinuations(dated: DatedSeasonState, state: CareerState, date: string): DatedSeasonState {
  let plan = dated.eventPlan;
  const relationships = state.socialLife?.relationships?.items ?? [];
  for (const relationship of relationships) for (const incident of relationship.incidents) {
    if (!incident.discovered || !incident.discoveryDate) continue;
    const id = `urgent:relationship:${incident.id}`;
    if (relationship.history.some((entry) => entry.id === `resolved:${id}`) || plan.some((entry) => entry.id === id)) continue;
    const plannedDate = dated.monthly.processedMonths.includes(date.slice(0, 7)) ? nextDay(monthEnd(date)) : date;
    if (plannedDate > dated.calendar.season.endDate) continue;
    const person = state.socialLife?.people.find((item) => item.id === relationship.npcId);
    const urgent: DatedCareerEvent = { id, date: plannedDate, kind: 'dilemma', shown: false,
      event: { id, context: 'vida social', title: 'Uma conversa necessária',
        copy: `${person?.givenName ?? 'Uma pessoa próxima'} tomou conhecimento de uma quebra do acordo. Escolha como lidar com a situação.`,
        choices: [{ label: 'Conversar com sinceridade', form: 0 }, { label: 'Respeitar o espaço da outra pessoa', form: 0 }] } };
    const entries = plan.map((item) => ({ id: item.id, date: item.date, kind: item.kind,
      shown: item.shown, urgent: item.id.startsWith('urgent:relationship:') }));
    try {
      const result = scheduleUrgentContinuation(dated.attention, entries, { id, date: plannedDate, kind: 'dilemma', urgent: true });
      if (result.displaced) plan = plan.filter((item) => item.id !== result.displaced!.id);
      plan = [...plan, urgent].sort((a,b) => a.date.localeCompare(b.date) || (a.id.startsWith('urgent:') ? -1 : 1));
    } catch {
      // Sem espaço nesta temporada: o incidente continua registrado e será
      // reapresentado quando houver orçamento numa temporada futura.
    }
  }
  return plan === dated.eventPlan ? dated : { ...dated, eventPlan: plan };
}

export interface DatedSeasonState {
  version: 1;
  calendar: CalendarState;
  attention: AttentionBudget;
  monthly: MonthlyState;
  clubStints: ClubStint[];
  startingAge: number;
  birthday: string;
  eventActions: MonthlyAction[];
  pendingFixtureId?: string;
  pendingMoment?: MatchMoment;
  momentResults?: MatchMomentResult[];
  fixtureAppearances?: Record<string, { clubId: string; played: boolean; role: ContractRole; expectedMinutes: number; injured: boolean }>;
  simulatedDecisions?: string[];
  pendingEventId?: string;
  eventPlan: DatedCareerEvent[];
  processedCommandIds: string[];
  lastMonthReport?: { month: string; matches: number; salary: number; delayMs: number };
}

function createEventPlan(seasonId: string, seed: number, startYear: number, european: boolean, worldCupPending: boolean): DatedCareerEvent[] {
  const year = startYear + (european ? 1 : 0);
  const dilemmaYear = startYear;
  const socialId = `social:${seasonId}`;
  const socialSources = everydayEvents.filter((item) => [
    'Recado de casa', 'Aniversário no elenco', 'A música do ônibus', 'Jantar de integração',
    'Pausa para respirar', 'Foto de infância', 'Manhã no bairro', 'Futebol de domingo',
    'Tempo com a família', 'Um dia sem redes',
  ].includes(item.title));
  const socialSource = socialSources[calendarSeed(seed, seasonId, 'social-template', socialId, 0) % socialSources.length];
  const social: DatedCareerEvent = { id: socialId, date: `${year}-04-30`, kind: 'social', shown: false,
    event: { id: socialId, context: 'vida social', title: socialSource.title,
      copy: `${socialSource.copy} Na folga, você pode conversar com alguém próximo ou preservar seu tempo sozinho.`,
      choices: [
        { label: 'Encontrar os amigos', form: 2, fame: 1 },
        { label: 'Conversar com a família', form: 3 },
        { label: 'Ficar em casa e descansar', form: 4 },
      ] } };
  const count = calendarSeed(seed, seasonId, 'dilemma-count', seasonId, 0) % (worldCupPending ? 2 : 3);
  const press = calendarSeed(seed, seasonId, 'media-template', seasonId, 0) % 4;
  const dilemmas: DatedCareerEvent[] = Array.from({ length: count }, (_, index) => {
    const id = `dilemma:${seasonId}:${index}`;
    const source = everydayEvents[calendarSeed(seed, seasonId, 'dilemma-template', id, 0) % everydayEvents.length];
    const mentalTemplate = press === 3 && count === 2 ? index === 0 ? 'press-contract' : 'press-obligation'
      : index === 0 ? [undefined, 'press-rumor', 'press-publication'][press] as CareerEvent['mentalTemplate'] : undefined;
    return { id, date: `${dilemmaYear}-${index ? '10' : '08'}-28`, kind: 'dilemma' as const, shown: false,
      event: mentalTemplate ? { ...pressEvents[mentalTemplate], id, context: 'imprensa', mentalTemplate } : { ...source, id } };
  });
  return [social, ...dilemmas].sort((a,b) => a.date.localeCompare(b.date));
}

/** Transferências já aceitas entram no primeiro dia da nova edição, sem reiniciar o orçamento. */
function bridgeBetweenSeasons(source: CareerState): CareerState {
  if (!source.lastCalendarDate) return source;
  const nextClubId = source.pendingTransfer?.clubId
    ?? (source.loan && source.season >= source.loan.returnSeason ? source.loan.parentClubId : source.player.clubId);
  const league = competitions.find((item) => item.id === leagueIdFor(source, nextClubId));
  if (!league) throw new Error('Liga de destino fora do catálogo');
  const nextSeason = createSeason(`season:${source.season}`, league.season,
    league.season === 'european' ? source.season - 1 : source.season);
  let date = nextDay(source.lastCalendarDate);
  if (date >= nextSeason.startDate) return source;
  if (!date.endsWith('-01')) throw new Error('Intervalo entre temporadas deve começar no primeiro dia do mês');
  const birthday = `${String((source.seed % 12) + 1).padStart(2, '0')}-${String((source.seed % 28) + 1).padStart(2, '0')}`;
  let state = source;
  let monthly: MonthlyState = { wallet: source.balance, happiness: source.player.happiness ?? 65,
    fatigue: source.player.fatigue ?? 0, fame: source.player.fame,
    followers: source.player.followers ?? 500,
    monthlySalary: source.contract.monthlySalary, recurringCosts: [], effects: [],
    processedMonths: [], processedActionIds: [], ledger: [] };
  let birthdays = 0;
  while (date < nextSeason.startDate) {
    const month = date.slice(0, 7);
    const birthDate = `${month.slice(0, 4)}-${birthday}`;
    const hasBirthday = birthDate >= date && birthDate <= monthEnd(date);
    const actions: MonthlyAction[] = hasBirthday
      ? [{ id: `bridge:birthday:${birthDate}`, date: birthDate, kind: 'birthday', happinessDelta: 1 }] : [];
    monthly = { ...monthly, recurringCosts: source.socialLife?.family
      ? familyRecurringCosts(source.socialLife.family, source.contract.monthlySalary, monthEnd(date)) : [] };
    state = openCareerMentalMonth(state, date);
    monthly = { ...monthly, happiness: state.player.happiness!, fame: state.player.fame, followers: state.player.followers! };
    const closed = closeCalendarMonth(monthly, month, actions, true, true);
    monthly = closed.state;
    if (hasBirthday) birthdays++;
    date = nextDay(monthEnd(date));
  }
  const known = new Set((source.monthlyLedger ?? []).map((entry) => entry.id));
  const lastBridgeDate = new Date(Date.parse(`${nextSeason.startDate}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return { ...state, balance: monthly.wallet, lastCalendarDate: lastBridgeDate,
    player: { ...source.player, age: source.player.age + birthdays, happiness: monthly.happiness,
      fatigue: monthly.fatigue, fame: monthly.fame, followers: monthly.followers },
    monthlyLedger: [...(source.monthlyLedger ?? []), ...monthly.ledger.filter((entry) => !known.has(entry.id))] };
}

export function enterDatedSeason(source: CareerState): CareerState {
  if (source.datedSeason) return source;
  let state = bridgeBetweenSeasons(source);
  if (state.loan && state.season >= state.loan.returnSeason) {
    const contract = state.loan.parentContract ?? state.contract;
    state = { ...state, player: { ...state.player, clubId: state.loan.parentClubId, salary: contract.monthlySalary },
      contract, loan: undefined };
  }
  if (state.pendingTransfer) {
    const offer = state.pendingTransfer;
    const previous = state.player.clubId;
    const loan = offer.kind === 'loan'
      ? { parentClubId: previous, returnSeason: state.season + offer.seasons,
          parentContract: { ...state.contract, seasonsRemaining: Math.max(0, state.contract.seasonsRemaining - offer.seasons) } }
      : state.loan;
    state = { ...state, player: { ...state.player, clubId: offer.clubId, salary: offer.monthlySalary,
      clubIdolatry: { ...state.player.clubIdolatry, [previous]: Math.max(0, (state.player.clubIdolatry[previous] ?? 0) + offer.idolatryChange),
        [offer.clubId]: state.player.clubIdolatry[offer.clubId] ?? Math.max(3, 8 + offer.idolatryChange) } },
      contract: { clubId: offer.clubId, monthlySalary: offer.monthlySalary, seasonsRemaining: offer.seasons,
        role: offer.role, expectedMinutes: offer.expectedMinutes },
      loan, pendingTransfer: undefined };
  }
  let dated = startCareerCalendar(state);
  const joinDate = state.lastCalendarDate && state.lastCalendarDate >= dated.calendar.season.startDate
    ? nextDay(state.lastCalendarDate) : dated.calendar.season.startDate;
  if (joinDate > dated.calendar.season.endDate) throw new Error('Calendário de destino terminou antes da chegada do atleta');
  if (joinDate > dated.calendar.season.startDate) {
    const past = advanceCalendarToDate(dated.calendar, state.lastCalendarDate!, strengthMap(state));
    dated = { ...dated,
      calendar: { ...past.calendar, currentDate: joinDate },
      clubStints: dated.clubStints.map((stint) => ({ ...stint, start: joinDate })),
      eventPlan: dated.eventPlan.filter((event) => event.date >= joinDate),
    };
  }
  const previousStints = state.clubStints ?? [];
  const last = previousStints.at(-1);
  const clubStints = last?.clubId === state.player.clubId && !last.end
    ? previousStints
    : [...previousStints.map((stint, index) => index === previousStints.length - 1 && !stint.end
      ? { ...stint, end: joinDate } : stint), ...dated.clubStints];
  return { ...state, datedSeason: { ...dated, clubStints }, clubStints };
}

/** A June/July move between matching season calendars retains the same dates and annual budget. */
export function transferWithinCalendar(state: CareerState, offer: NonNullable<CareerState['marketWindow']>['offers'][number]): CareerState {
  const dated = state.datedSeason;
  if (!dated) throw new Error('Temporada datada não iniciada');
  if (dated.pendingFixtureId || dated.pendingEventId) throw new Error('Resolva a decisão antes da transferência');
  if (dated.calendar.currentDate.slice(5, 7) !== '06' && dated.calendar.currentDate.slice(5, 7) !== '07')
    throw new Error('A janela imediata abre em junho ou julho');
  if (offer.clubId === state.player.clubId) return state;
  const targetClub = clubs.find((club) => club.id === offer.clubId);
  const sourceClub = clubs.find((club) => club.id === state.player.clubId);
  const targetLeague = targetClub && competitions.find((competition) => competition.id === leagueIdFor(state, targetClub.id));
  if (!targetClub || !sourceClub || !targetLeague) throw new Error('Clube ou liga fora do catálogo');
  if (targetLeague.season !== dated.calendar.season.competitionSeason)
    throw new Error('A mudança entre calendários diferentes começa na próxima temporada');
  const transferDate = nextDay(dated.calendar.currentDate);
  if (transferDate > dated.calendar.season.endDate) throw new Error('Temporada encerrada');
  const previousStints = dated.clubStints.map((stint, index) => index === dated.clubStints.length - 1 && !stint.end
    ? { ...stint, end: transferDate } : stint);
  const newStint = createClubStint(`stint:${dated.calendar.season.id}:${targetClub.id}:${transferDate}`,
    targetClub.id, `contract:${dated.calendar.season.id}:${targetClub.id}:${transferDate}`, transferDate);
  const clubStints = [...previousStints, newStint];
  const previousSalarySegments = dated.monthly.salarySegments ?? [{
    id: `salary:${dated.calendar.season.id}:${sourceClub.id}`,
    startsAt: dated.calendar.season.startDate, monthlySalary: state.contract.monthlySalary,
  }];
  const salarySegments = [...previousSalarySegments.map((segment, index) => index === previousSalarySegments.length - 1 && !segment.endsAt
    ? { ...segment, endsAt: dated.calendar.currentDate } : segment),
    { id: `salary:${dated.calendar.season.id}:${targetClub.id}:${transferDate}`,
      startsAt: transferDate, monthlySalary: offer.monthlySalary }];
  const newPlayer = { ...state.player, clubId: targetClub.id, salary: offer.monthlySalary,
    clubIdolatry: { ...state.player.clubIdolatry,
      [sourceClub.id]: Math.max(0, (state.player.clubIdolatry[sourceClub.id] ?? 0) + offer.idolatryChange),
      [targetClub.id]: state.player.clubIdolatry[targetClub.id] ?? Math.max(3, 8 + offer.idolatryChange) },
    judasAt: sourceClub.rivals.includes(targetClub.id) && !state.player.judasAt.includes(sourceClub.id)
      ? [...state.player.judasAt, sourceClub.id] : [...state.player.judasAt] };
  const nextState: CareerState = { ...state, player: newPlayer,
    contract: { clubId: targetClub.id, monthlySalary: offer.monthlySalary, seasonsRemaining: offer.seasons,
      role: offer.role, expectedMinutes: offer.expectedMinutes },
    loan: offer.kind === 'loan' ? { parentClubId: sourceClub.id, returnSeason: state.season + offer.seasons,
      parentContract: { ...state.contract, seasonsRemaining: Math.max(0, state.contract.seasonsRemaining - offer.seasons) } } : state.loan,
    clubStints, currentCompetition: targetLeague.name,
    clubHistory: state.clubHistory.some((entry) => entry.clubId === targetClub.id) ? state.clubHistory
      : [...state.clubHistory, { clubId: targetClub.id, titles: [] }],
    marketWindow: undefined, marketAfterLoan: undefined, pendingTransfer: undefined };
  const targetCalendar = startCareerCalendar({ ...nextState, datedSeason: undefined });
  const caughtUp = advanceCalendarToDate(targetCalendar.calendar, dated.calendar.currentDate, strengthMap(nextState));
  const known = new Set(dated.calendar.editions.map((edition) => edition.id));
  const editions = [...dated.calendar.editions, ...caughtUp.calendar.editions.filter((edition) => !known.has(edition.id))];
  return { ...nextState, datedSeason: { ...dated, calendar: { ...dated.calendar, editions },
    clubStints, monthly: { ...dated.monthly, monthlySalary: offer.monthlySalary, salarySegments } } };
}

const monthEnd = (date: string) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).toISOString().slice(0, 10);
const nextDay = (date: string) => new Date(Date.parse(date + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);
const plusDays = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
const editionWindow = (calendar: CalendarState, competitionId: string) => {
  const competition = competitions.find((item) => item.id === competitionId);
  const startOffset = competition?.kind === 'state' ? 10 : competitionId.includes('super') ? 12 : 32;
  const endOffset = competition?.kind === 'state' ? 95 : competitionId.includes('super') ? 12 : 12;
  const start = plusDays(calendar.season.startDate, startOffset);
  return { start, end: competition?.kind === 'state' ? plusDays(calendar.season.startDate, endOffset) : plusDays(calendar.season.endDate, -endOffset) };
};
const leagueIdFor = (state: CareerState, clubId: string) => {
  const club = clubs.find((item) => item.id === clubId);
  return club && clubDivisionFor(club, state.leagueAssignments);
};
const isTopDivision = (state: CareerState, clubId: string) => {
  const club = clubs.find((item) => item.id === clubId);
  return !!club && leagueIdFor(state, clubId) === competitionRuleFor(club.country)?.topLeague;
};
const strengthMap = (state: CareerState) => Object.fromEntries(clubs.map((club) => {
  const base = Math.max(1, Math.min(100, (state.clubDynamics?.[club.id]?.strength ?? club.strength)
    + (state.clubStrengthAdjustments?.[club.id] ?? 0)));
  return [club.id, club.id === state.player.clubId
    ? effectiveMatchStrength(base, computeOvr(state.player), club.strength) : base];
}).concat(countries.map((country) => {
  const tier = worldCupEligibilityFor(country.name);
  const base = { group1: 84, group2: 69, group3: 55, group4: 42 }[tier];
  const nationalId = `national-${country.code}`;
  return [nationalId, country.name === state.player.nationality
    ? effectiveMatchStrength(base, computeOvr(state.player), base) : base];
}))) as Record<string, number>;

const playerNationalId = (state: CareerState) => `national-${countries.find((country) => country.name === state.player.nationality)?.code ?? 'PLAYER'}`;

export function careerMoment(fixture: Fixture, edition: CompetitionEdition, state: CareerState, strengths: Record<string, number>): MatchMoment {
  const moment = createMatchMoment({ fixture, edition, careerSeed: state.seed,
    playerId: state.player.id, playerClubId: edition.competitionId === 'wc' ? playerNationalId(state) : state.player.clubId,
    position: state.player.position, effectiveAttributesSnapshot: technicalMomentAttributes(state, fixture.date), strengths });
  const knockoutDecider = (edition.format === 'knockout' || edition.format === 'external')
    && (fixture.phase === 'semifinal' || fixture.phase === 'final');
  if (!knockoutDecider) return moment;
  if (state.player.position === 'GOL') return { ...moment, mode: 'special3d' };
  // The current 3D scene is a shot by the player, so create a scoring
  // opportunity rather than mislabeling a goal as an assist.
  const own = fixture.homeId === moment.playerClubId ? moment.score.home : moment.score.away;
  const opponent = fixture.homeId === moment.playerClubId ? moment.score.away : moment.score.home;
  const objective = own === opponent ? 'scoreToWin' : own + 1 === opponent ? 'scoreToEqualize' : 'score';
  const templateSeed = domainSeed(state.seed, moment.seasonId, 'special3d-template', fixture.id, 0);
  const template = CAREER_SCENE_TEMPLATES[templateSeed % CAREER_SCENE_TEMPLATES.length];
  return { ...moment, mode: 'special3d', objective, sceneTemplateId: `special3d:${template}` };
}

function competitionParticipants(state: CareerState, competitionId: string): string[] {
  const competition = competitions.find((item) => item.id === competitionId);
  if (!competition) return [];
  if (competitionId === 'cwc') return superMundialEligibleClubs(state).map((club) => club.id);
  const rule = competitionRuleFor(competition.country);
  const supercup = competitionId.includes('super') || competitionId === 'recopa-sudamericana'
    || competitionId === 'uefa-super' || competitionId.endsWith('-cs') || competitionId.endsWith('-tc')
    || !!rule?.supercups?.includes(competitionId);
  if (supercup) {
    const sourceIds = competitionId === 'recopa-sudamericana' ? ['lib', 'sula']
      : competitionId === 'uefa-super' ? ['ucl', 'uel']
        : [rule?.topLeague, rule?.primaryCup].filter((id): id is string => !!id);
    const formerWinners = sourceIds.flatMap((id) => state.competitionWinners?.[id] ?? [])
      .filter((winner) => winner.season === state.season - 1 && winner.clubId !== state.player.clubId)
      .map((winner) => winner.clubId);
    const alternative = clubs.filter((club) => club.id !== state.player.clubId && club.country === competition.country
      && isTopDivision(state, club.id)).sort((a, b) => b.strength - a.strength)[0]?.id;
    return [state.player.clubId, formerWinners[0] ?? alternative].filter((id): id is string => !!id);
  }
  if (competition.kind === 'state' || competition.kind === 'cup' || competition.kind === 'continental') {
    return clubs.filter((club) => cupEligible(club, competitionId, state)
      && (competition.kind !== 'cup' || competitionId === 'copa-verde' || isTopDivision(state, club.id)))
      .map((club) => club.id);
  }
  const winnerIds = Object.values(state.competitionWinners ?? {}).flatMap((entries) =>
    entries.filter((entry) => entry.season === state.season - 1).map((entry) => entry.clubId));
  return [state.player.clubId, ...winnerIds.filter((id) => id !== state.player.clubId)].slice(0, 2);
}

/** A season opens with known entrants only. Future knockout opponents are scheduled after each round. */
export function startCareerCalendar(state: CareerState): DatedSeasonState {
  if (state.datedSeason && state.datedSeason.calendar.season.id === `season:${state.season}`) return state.datedSeason;
  const playerClub = clubs.find((club) => club.id === state.player.clubId);
  if (!playerClub) throw new Error('Clube do atleta fora do catálogo');
  const league = competitions.find((item) => item.id === leagueIdFor(state, playerClub.id));
  if (!league) throw new Error('Liga do atleta fora do catálogo');
  const season = createSeason(`season:${state.season}`, league.season, league.season === 'european' ? state.season - 1 : state.season);
  let calendar = createCalendar(season);
  const divisions = competitionRuleFor(playerClub.country)?.divisions ?? [league.id];
  for (const divisionId of divisions) {
    const participants = clubs.filter((club) => club.country === playerClub.country && clubIsRegistered(club, state.leagueAssignments)
      && clubDivisionFor(club, state.leagueAssignments) === divisionId).map((club) => club.id);
    if (participants.length < 2) continue;
    calendar = { ...calendar, editions: [...calendar.editions, createCompetitionEdition({
      id: `edition:${divisionId}:${season.startDate}`, competitionId: divisionId, seasonId: season.id,
      start: plusDays(season.startDate, 18), end: plusDays(season.endDate, -10),
      participants, format: 'league', seed: state.seed,
      qualification: { status: 'confirmed', source: 'divisão atual no início da edição' },
    })] };
  }
  for (const entry of campaignEntries(state, playerClub)) {
    if (entry.competitionId === 'cwc') continue;
    const participants = competitionParticipants(state, entry.competitionId);
    if (participants.length < 2 || !participants.includes(playerClub.id)) continue;
    const { start, end } = editionWindow(calendar, entry.competitionId);
    calendar = { ...calendar, editions: [...calendar.editions, createCompetitionEdition({
      id: `edition:${entry.competitionId}:${season.startDate}`, competitionId: entry.competitionId,
      seasonId: season.id, start, end, participants, format: 'knockout',
      seed: state.seed, tiePolicy: 'extraTimeAndPenalties',
      qualification: { status: 'confirmed', source: entry.qualification.source },
    })] };
  }
  const worldCupPending = (state.season - 2026) % 4 === 0 && computeOvr(state.player) >= 82
    && qualifiesForWorldCup(state.player.nationality, state.season);
  const tournamentYear = Number(season.endDate.slice(0, 4));
  const tournamentStart = `${tournamentYear}-05-18`;
  const tournamentEnd = `${tournamentYear}-06-24`;
  if (tournamentStart >= season.startDate && tournamentEnd <= season.endDate) {
    const cwcField = (tournamentYear - 2025) % 4 === 0
      ? superMundialEligibleClubs(state).sort((a, b) => b.strength + b.reputation - a.strength - a.reputation || a.id.localeCompare(b.id)) : [];
    if (cwcField.length === 32 && cwcField.some((club) => club.id === playerClub.id)) {
      calendar = { ...calendar, editions: [...calendar.editions, scheduleWorldGroupStage(createCompetitionEdition({
        id: `edition:cwc:${tournamentYear}`, competitionId: 'cwc', seasonId: season.id,
        start: tournamentStart, end: tournamentEnd, participants: cwcField.map((club) => club.id),
        format: 'external', seed: state.seed, tiePolicy: 'extraTimeAndPenalties',
        qualification: { status: 'confirmed', source: 'campeões do ciclo e ranking continental' },
      }))] };
    }
    if (worldCupPending) {
      const field = worldCupParticipants(state.season).sort((a, b) => {
        const rank = { group1: 0, group2: 1, group3: 2, group4: 3 };
        return rank[worldCupEligibilityFor(a.name)] - rank[worldCupEligibilityFor(b.name)] || a.code.localeCompare(b.code);
      });
      calendar = { ...calendar, editions: [...calendar.editions, scheduleWorldGroupStage(createCompetitionEdition({
        id: `edition:wc:${tournamentYear}`, competitionId: 'wc', seasonId: season.id,
        start: tournamentStart, end: tournamentEnd, participants: field.map((country) => `national-${country.code}`),
        format: 'external', seed: state.seed, tiePolicy: 'extraTimeAndPenalties',
        qualification: { status: 'confirmed', source: 'seleções classificadas e convocação do atleta' },
      }))] };
    }
  }
  let attention = createAttentionBudget(season.id, {
    worldCupPending,
    debutId: state.onboarding?.stage === 'complete' && state.history.length === 0 ? state.onboarding.debutMomentId : undefined,
  });
  if (state.cardEvolution?.season === state.season) attention = consumeAttention(attention, 'card', `card:${state.season}`);
  const monthly: MonthlyState = {
    wallet: state.balance, happiness: state.player.happiness ?? 65, fatigue: state.player.fatigue ?? 0, fame: state.player.fame,
    followers: state.player.followers ?? 500,
    monthlySalary: state.contract.monthlySalary, recurringCosts: [], effects: [], processedMonths: [], processedActionIds: [], ledger: [],
  };
  return {
    version: 1, calendar, attention, monthly, startingAge: state.player.age,
    birthday: `${String((state.seed % 12) + 1).padStart(2, '0')}-${String((state.seed % 28) + 1).padStart(2, '0')}`,
    eventActions: [], processedCommandIds: [],
    eventPlan: createEventPlan(season.id, state.seed, Number(season.startDate.slice(0, 4)), season.competitionSeason === 'european', worldCupPending),
    clubStints: [createClubStint(`stint:${season.id}:${playerClub.id}`, playerClub.id,
      `contract:${season.id}:${playerClub.id}`, season.startDate)],
  };
}

export function nextCalendarDate(dated: DatedSeasonState): string {
  const current = dated.calendar.currentDate;
  const month = current === monthEnd(current) && dated.monthly.processedMonths.includes(current.slice(0, 7)) ? nextDay(current) : current;
  const target = monthEnd(month);
  return target > dated.calendar.season.endDate ? dated.calendar.season.endDate : target;
}

/** COP-01: no more than seven national-team moments in this edition. */
export function worldCupMomentAvailable(dated: DatedSeasonState, edition: CompetitionEdition, phase: string): boolean {
  if (edition.competitionId !== 'wc') return true;
  const fixtureIds = new Set(edition.fixtures.map((fixture) => fixture.id));
  const used = new Set((dated.momentResults ?? []).filter((result) => fixtureIds.has(result.fixtureId)).map((result) => result.fixtureId)).size;
  // In the 48-team format a finalist can play eight matches. Keep one of
  // the seven slots for the final without predetermining qualification.
  return used < (phase === 'final' ? 7 : 6);
}

export function advanceCareerCalendar(state: CareerState, commandId: string): { state: CareerState; pendingFixture?: Fixture; pendingEvent?: CareerEvent; pendingFamilyPlanId?: string; finished: boolean; delayMs: number } {
  let dated = state.datedSeason ?? startCareerCalendar(state);
  if (dated.processedCommandIds.includes(commandId)) return { state, finished: false, delayMs: 0 };
  if (dated.pendingFixtureId) {
    const edition = dated.calendar.editions.find((item) => item.fixtures.some((fixture) => fixture.id === dated.pendingFixtureId));
    const fixture = edition?.fixtures.find((item) => item.id === dated.pendingFixtureId);
    if (!edition || !fixture) throw new Error('Partida pendente ausente');
    if (!dated.pendingMoment) {
      state = openCareerMentalMonth({ ...state, datedSeason: dated }, fixture.date);
      dated = state.datedSeason!;
    }
    const pendingMoment = dated.pendingMoment ?? careerMoment(fixture, edition, state, strengthMap(state));
    const fixtureAppearances = { ...dated.fixtureAppearances,
      [fixture.id]: dated.fixtureAppearances?.[fixture.id] ?? { clubId: edition.competitionId === 'wc' ? playerNationalId(state) : state.player.clubId, played: true,
        role: state.contract.role, expectedMinutes: state.contract.expectedMinutes, injured: false } };
    return { state: { ...state, datedSeason: { ...dated, pendingMoment, fixtureAppearances } }, pendingFixture: fixture, finished: false, delayMs: 0 };
  }
  if (dated.pendingEventId) return { state: { ...state, datedSeason: dated }, pendingEvent: dated.eventPlan.find((item) => item.id === dated.pendingEventId)?.event, finished: false, delayMs: 0 };
  const family = state.socialLife?.family;
  const dueNow = family && dueFamilyPlans(family, dated.calendar.currentDate)[0];
  if (dueNow) return { state: { ...state, datedSeason: dated }, pendingFamilyPlanId: dueNow.id, finished: false, delayMs: 0 };
  if (state.socialLife?.relationships) {
    const relationships = resolveScheduledDiscovery(state.socialLife.relationships, dated.calendar.currentDate);
    state = recordMentalSocialChanges(state, { ...state, datedSeason: dated, socialLife: { ...state.socialLife, relationships } });
    dated = state.datedSeason!;
    dated = queueRelationshipContinuations(dated, state, dated.calendar.currentDate);
  }
  const urgentNow = dated.eventPlan.find((item) => !item.shown && item.id.startsWith('urgent:relationship:') && item.date <= dated.calendar.currentDate);
  if (urgentNow) return { state: { ...state, datedSeason: { ...dated, pendingEventId: urgentNow.id } }, pendingEvent: urgentNow.event, finished: false, delayMs: 0 };
  if (dated.monthly.processedMonths.includes(dated.calendar.season.endDate.slice(0, 7))) return { state: { ...state, datedSeason: dated }, finished: true, delayMs: 0 };
  const monthTarget = nextCalendarDate(dated);
  const nextArrival = family?.plans.filter((plan) => plan.status === 'pending' && plan.dueAt > dated.calendar.currentDate && plan.dueAt <= monthTarget)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
  const nextDiscovery = state.socialLife?.relationships?.items.flatMap((item) => item.incidents)
    .filter((incident) => !incident.discovered && incident.discoveryDate && incident.discoveryDate > dated.calendar.currentDate && incident.discoveryDate <= monthTarget)
    .map((incident) => incident.discoveryDate!).sort()[0];
  const target = [monthTarget, ...(nextArrival ? [nextArrival.dueAt] : []), ...(nextDiscovery ? [nextDiscovery] : [])].sort()[0];
  const simulatedDecisions: string[] = [];
  const fixtureAppearances = { ...(dated.fixtureAppearances ?? {}) };
  const playable = (fixture: Fixture, edition: CompetitionEdition) => {
    const playerSide = edition.competitionId === 'wc' ? playerNationalId(state) : state.player.clubId;
    if (fixture.homeId !== playerSide && fixture.awayId !== playerSide) return false;
    const played = state.player.injuries <= 0 && participationForRole(state.contract.role, state.contract.expectedMinutes,
      state.seed, dated.calendar.season.id, fixture.id, state.player.id);
    fixtureAppearances[fixture.id] = { clubId: playerSide, played, role: state.contract.role,
      expectedMinutes: state.contract.expectedMinutes, injured: state.player.injuries > 0 };
    if (!played) return false;
    if (edition.competitionId === 'wc') {
      const available = worldCupMomentAvailable(dated, edition, fixture.phase);
      if (!available && fixture.phase === 'final') simulatedDecisions.push(fixture.id);
      return available;
    }
    if (edition.competitionId === 'cwc') return true;
    const isFinal = fixture.phase === 'final';
    const competition = competitions.find((item) => item.id === edition.competitionId);
    const opponentId = fixture.homeId === state.player.clubId ? fixture.awayId : fixture.homeId;
    const club = clubs.find((item) => item.id === state.player.clubId);
    const priority = isFinal ? competition?.kind === 'continental' ? 100 : 85
      : fixture.phase === 'semifinal' ? 75 : fixture.phase.includes('round-of-8') ? 65
        : edition.format === 'league' && fixture.date >= plusDays(edition.end, -60) ? 80
          : club?.rivals.includes(opponentId) ? 55 : 0;
    if (priority < 55) return false;
    const used = dated.attention.used.sport.length;
    const limit = attentionLimit(dated.attention, 'sport');
    if (used >= (isFinal ? limit : Math.max(0, limit - 1))) {
      if (isFinal) simulatedDecisions.push(fixture.id);
      return false;
    }
    return true;
  };
  const before = dated.calendar.editions.flatMap((edition) => edition.fixtures).filter((fixture) => fixture.status === 'complete').length;
  const stepped = advanceCalendarToDate(dated.calendar, target, strengthMap(state), playable);
  let nextDated: DatedSeasonState = { ...dated, calendar: stepped.calendar, fixtureAppearances,
    simulatedDecisions: [...new Set([...(dated.simulatedDecisions ?? []), ...simulatedDecisions])],
    processedCommandIds: [...dated.processedCommandIds, commandId] };
  state = recordMentalCalendarChanges({ ...state, datedSeason: nextDated }, dated.calendar, stepped.calendar);
  state = advanceCareerMedia(state, stepped.calendar.currentDate);
  nextDated = state.datedSeason!;
  if (stepped.pendingFixture) {
    const month = stepped.pendingFixture.date.slice(0, 7);
    const eventPlan = nextDated.eventPlan.map((item) => item.date.slice(0, 7) === month && !item.shown
      ? { ...item, date: nextDay(monthEnd(item.date)) <= dated.calendar.season.endDate
        ? nextDay(monthEnd(item.date)) : item.date } : item);
    const edition = nextDated.calendar.editions.find((item) => item.id === stepped.pendingFixture!.editionId)!;
    const moment = careerMoment(stepped.pendingFixture, edition, state, strengthMap(state));
    nextDated = { ...nextDated, pendingFixtureId: stepped.pendingFixture.id, pendingMoment: moment,
      eventPlan, attention: ['wc', 'cwc'].includes(edition.competitionId) ? nextDated.attention
        : consumeAttention(nextDated.attention, 'sport', stepped.pendingFixture.id) };
    return { state: { ...state, datedSeason: nextDated }, pendingFixture: stepped.pendingFixture, finished: false, delayMs: 0 };
  }
  const month = target.slice(0, 7);
  if (nextArrival?.dueAt === target) {
    return { state: { ...state, datedSeason: nextDated }, pendingFamilyPlanId: nextArrival.id, finished: false, delayMs: 0 };
  }
  if (nextDiscovery === target && state.socialLife?.relationships) {
    const relationships = resolveScheduledDiscovery(state.socialLife.relationships, target);
    state = recordMentalSocialChanges(state, { ...state, socialLife: { ...state.socialLife, relationships } });
    nextDated = state.datedSeason!;
    nextDated = queueRelationshipContinuations(nextDated, state, target);
    const urgent = nextDated.eventPlan.find((item) => !item.shown && item.id.startsWith('urgent:relationship:') && item.date <= target);
    if (urgent) return { state: { ...state, datedSeason: { ...nextDated, pendingEventId: urgent.id } }, pendingEvent: urgent.event, finished: false, delayMs: 0 };
    // Sem slot disponível, preserve o incidente e continue sem fechar o mês antes da hora.
    return { state: { ...state, datedSeason: nextDated }, finished: false, delayMs: 0 };
  }
  const event = nextDated.eventPlan.find((item) => !item.shown && item.date.slice(0, 7) === month && item.date <= target);
  if (event) {
    const scheduled = event.event.mentalTemplate === 'press-obligation'
      && !state.mentalPublic?.obligations.some((item) => item.id === `press-obligation:${state.season}`)
      ? { ...everydayEvents[calendarSeed(state.seed, dated.calendar.season.id, 'dilemma-template', event.id, 0) % everydayEvents.length], id: event.id }
      : event.event;
    nextDated = { ...nextDated, pendingEventId: event.id,
      eventPlan: scheduled === event.event ? nextDated.eventPlan : nextDated.eventPlan.map((item) => item.id === event.id ? { ...item, event: scheduled } : item) };
    return { state: { ...state, datedSeason: nextDated }, pendingEvent: scheduled, finished: false, delayMs: 0 };
  }
  const playerFixtures = stepped.calendar.editions.flatMap((edition) => edition.fixtures)
    .filter((fixture) => fixture.status === 'complete' && fixture.score && fixture.date.slice(0, 7) === month
      && (fixture.homeId === state.player.clubId || fixture.awayId === state.player.clubId));
  const matchActions: MonthlyAction[] = playerFixtures.map((fixture) => {
    const homePlayer = fixture.homeId === state.player.clubId;
    const goals = totalMatchGoals(fixture.score!);
    const scored = homePlayer ? goals.home : goals.away;
    const conceded = homePlayer ? goals.away : goals.home;
    return { id: `match:${fixture.id}`, date: fixture.date, kind: 'fixture' as const, fatigueDelta: 3,
      happinessDelta: scored > conceded ? 1 : scored < conceded ? -1 : 0 };
  });
  const birthYear = Number(month.slice(0, 4));
  const birthday = month.slice(5) === nextDated.birthday.slice(0, 2)
    ? [{ id: `birthday:${dated.calendar.season.id}`, date: `${birthYear}-${nextDated.birthday}`,
        kind: 'birthday' as const, happinessDelta: 1 }] : [];
  const actions = [...matchActions, ...nextDated.eventActions.filter((action) => action.date.slice(0, 7) === month), ...birthday];
  for (const action of actions) {
    if (action.happinessDelta && action.kind === 'event' && !nextDated.monthly.processedActionIds.includes(action.id)) {
      state = recordCareerMentalEvent(state, { id: `legacy-calendar:${action.id}`, date: action.date, cause: 'Evento do calendário anterior',
        happinessDelta: action.happinessDelta });
    }
  }
  nextDated = state.datedSeason!;
  const recurringCosts = [...nextDated.monthly.recurringCosts.filter((cost) => !cost.id.startsWith('family:child:')),
    ...(state.socialLife?.family ? familyRecurringCosts(state.socialLife.family, state.contract.monthlySalary, monthEnd(target)) : [])];
  const closed = closeCalendarMonth({ ...nextDated.monthly, recurringCosts }, month, actions, false, true);
  const after = stepped.calendar.editions.flatMap((edition) => edition.fixtures).filter((fixture) => fixture.status === 'complete').length;
  const attention = nextDated.attention.worldCupPending && month.endsWith('-06')
    ? setWorldCupCall(nextDated.attention, true) : nextDated.attention;
  nextDated = { ...nextDated, attention, monthly: closed.state, lastMonthReport: { month, matches: after - before, salary: state.contract.monthlySalary, delayMs: closed.suggestedDelayMs } };
  const finished = target === dated.calendar.season.endDate;
  const aged = birthday.length && closed.appliedActionIds.includes(birthday[0].id);
  const player = { ...state.player, age: state.player.age + (aged ? 1 : 0),
    injuries: Math.max(0, state.player.injuries - 4),
    happiness: closed.state.happiness, fatigue: closed.state.fatigue, fame: closed.state.fame, followers: closed.state.followers };
  const socialLife = state.socialLife?.relationships ? { ...state.socialLife,
    relationships: resolveScheduledDiscovery(state.socialLife.relationships, monthEnd(target)) } : state.socialLife;
  const settled = recordMentalSocialChanges(state, { ...state, player, socialLife, balance: closed.state.wallet, datedSeason: nextDated });
  return { state: settled, finished, delayMs: closed.suggestedDelayMs };
}

export function resolveCalendarCareerEvent(state: CareerState, eventId: string, choiceIndex: number,
  socialAnswer?: SocialPerson['preference'] | 'solo', relationshipAction?: RelationshipAction,
  familyKind?: FamilyPlan['kind'], personId?: string): CareerState {
  const dated = state.datedSeason;
  if (!dated || dated.pendingEventId !== eventId) throw new Error('Evento não está pendente');
  const planned = dated.eventPlan.find((item) => item.id === eventId);
  const choice = planned?.event.choices[choiceIndex];
  if (!planned || !choice) throw new Error('Escolha inválida');
  const life = planned.kind === 'social' ? ensureSocialLife(state.socialLife, state.seed, dated.calendar.season.id, planned.date) : state.socialLife;
  if (planned.kind === 'social' && !socialAnswer) throw new Error('Conclua a interação social antes de escolher');
  if (socialAnswer === 'solo' && (relationshipAction || familyKind)) throw new Error('Vida reservada não registra encontro');
  const socialResult = planned.kind === 'social' ? resolveSocialScene(life!, eventId, planned.date, choice.label, socialAnswer!, personId) : undefined;
  let socialLife = socialResult?.life ?? life;
  if (eventId.startsWith('urgent:relationship:') && socialLife?.relationships) {
    const incidentId = eventId.slice('urgent:relationship:'.length);
    socialLife = { ...socialLife, relationships: { ...socialLife.relationships,
      items: socialLife.relationships.items.map((item) => {
        if (!item.incidents.some((incident) => incident.id === incidentId && incident.discovered)) return item;
        const historyId = `resolved:${eventId}`;
        if (item.history.some((entry) => entry.id === historyId)) return item;
        const repair = choiceIndex === 0 && item.stage !== 'ex';
        return { ...item, trust: Math.min(100, item.trust + (repair ? 3 : 0)),
          history: [...item.history, { id: historyId, date: planned.date, action: 'descoberta' as const,
            note: repair ? 'Conversa sincera após a descoberta' : 'Espaço respeitado após a descoberta' }] };
      }) } };
  }
  const people = socialLife?.people ?? [];
  const selectedPerson = socialAnswer !== 'solo' ? people.find((person) => person.id === (personId ?? people[0]?.id)) : undefined;
  if (socialResult && socialAnswer !== 'solo' && !selectedPerson) throw new Error('Pessoa da cena social não encontrada');
  let ceremonyCost = 0;
  if (socialResult && socialAnswer !== 'solo' && socialLife?.relationships) {
    socialLife = { ...socialLife, relationships: recordSocialExchange(socialLife.relationships, selectedPerson!.id, socialResult.success) };
  }
  if (socialResult && relationshipAction) {
    const person = selectedPerson!;
    if (state.player.age < 18 && !['encontro','pausar','retomar','terminar'].includes(relationshipAction))
      throw new Error('Romance disponível apenas para adultos');
    const relationships = applySocialRelationshipAction(socialLife!.relationships ?? createRelationshipState(), relationshipAction, {
      date: planned.date, playerBorn: `${Number(planned.date.slice(0,4))-state.player.age}-01-01`,
      person, actionId: `relationship:${eventId}`, wallet: state.balance, ceremonyCost: 5_000, seed: state.seed, seasonId: dated.calendar.season.id });
    ceremonyCost = relationships.cost;
    socialLife = { ...socialLife!, relationships: relationships.state };
  }
  if (socialResult && familyKind) {
    const person = selectedPerson!;
    if (familyKind === 'gestation' && !socialLife!.relationships?.items.some((item) => item.npcId === person.id
      && ['namoro','noivado','casamento'].includes(item.stage))) throw new Error('Planejamento em casal requer vínculo ativo');
    const family = planChild(socialLife!.family ?? emptyFamilyLife(), { actionId: `family:${eventId}`,
      careerSeed: state.seed, seasonId: dated.calendar.season.id, date: planned.date,
      kind: familyKind, playerId: state.player.id, playerAge: state.player.age,
      partnerId: familyKind === 'gestation' ? person.id : undefined,
      partnerAge: familyKind === 'gestation' ? ageOnDate(person.born, planned.date) : undefined });
    socialLife = { ...socialLife!, family };
  }
  const budget = consumeAttention(dated.attention, planned.kind, eventId);
  const mental = recordMentalCareerChoice(state, planned.event, choiceIndex, planned.date, `choice:${eventId}`);
  const player = { ...mental.player, form: Math.max(0, Math.min(100, state.player.form + (choice.form ?? 0))),
    injuries: state.player.injuries + (choice.injuryWeeks ?? 0),
    clubIdolatry: { ...state.player.clubIdolatry,
      [state.player.clubId]: Math.max(0, Math.min(100, (state.player.clubIdolatry[state.player.clubId] ?? 0) + (choice.idolatry ?? 0))) } };
  const monthly = mental.datedSeason!.monthly;
  const next = { ...mental, player, socialLife, balance: state.balance - ceremonyCost, datedSeason: { ...dated, attention: budget, pendingEventId: undefined,
    monthly: { ...monthly, wallet: monthly.wallet - ceremonyCost,
      ledger: ceremonyCost ? [...dated.monthly.ledger, { id: `ceremony:${eventId}`, monthId: planned.date.slice(0,7),
        kind: 'ceremony', amount: -ceremonyCost, balanceAfter: monthly.wallet - ceremonyCost }] : monthly.ledger },
    eventActions: [...dated.eventActions, { id: `event:${eventId}`, date: planned.date, kind: 'event' as const }],
    eventPlan: dated.eventPlan.map((item) => item.id === eventId ? { ...item, shown: true } : item) } };
  const social = recordMentalSocialChanges(state, next);
  return socialResult?.success && choiceIndex === 1 && !relationshipAction
    ? recordCareerMentalEvent(social, { id: `family-day:${eventId}`, date: planned.date, kind: 'good_encounter', cause: 'Dia com a família' })
    : social;
}

/** A playable final is the only way to resolve a marked requiresPlayable fixture. */
export function resolveCareerCalendarFinal(state: CareerState, fixtureId: string, won: boolean, gameId = 'normal-minigame'): CareerState {
  const dated = state.datedSeason;
  if (!dated || dated.pendingFixtureId !== fixtureId) {
    const previous = dated?.momentResults?.find((item) => item.fixtureId === fixtureId);
    if (previous && previous.won === won && previous.gameId === gameId) return state;
    if (previous) throw new Error('Partida já concluída com outro resultado');
    throw new Error('Final jogável não está pendente');
  }
  const edition = dated.calendar.editions.find((item) => item.fixtures.some((fixture) => fixture.id === fixtureId));
  const fixture = edition?.fixtures.find((item) => item.id === fixtureId);
  if (!edition || !fixture) throw new Error('Final inexistente');
  if (!dated.pendingMoment || dated.pendingMoment.fixtureId !== fixtureId) throw new Error('Momento jogável ausente');
  if (dated.pendingMoment.mode === 'special3d') throw new Error('A decisão exige a cena 3D');
  const resolved = resolveMatchMoment(dated.pendingMoment, { won, gameId },
    { fixture, edition, strengths: strengthMap(state) });
  const calendar = resolveCalendarFixture(dated.calendar, edition.id, fixtureId, resolved.fixtureScore, fixture.date);
  return recordMentalCalendarChanges({ ...state, datedSeason: { ...dated, calendar, pendingFixtureId: undefined,
    pendingMoment: undefined, momentResults: [...(dated.momentResults ?? []), resolved.result] } }, dated.calendar, calendar);
}

/** The scene's physical outcome is validated before the fixture records its score and trophy. */
export function resolveCareerCalendarSpecialFinal(state: CareerState, result: Special3DResult): CareerState {
  const dated = state.datedSeason;
  const moment = dated?.pendingMoment;
  if (dated && (!moment || dated.pendingFixtureId !== result.fixtureId)) {
    const previous = dated.momentResults?.find((item) => item.fixtureId === result.fixtureId);
    const original = previous?.physicalResult;
    const same = original && result && original.version === result.version && original.momentId === result.momentId
      && original.fixtureId === result.fixtureId && original.attemptsUsed === result.attemptsUsed
      && original.outcome === result.outcome && original.completedAt === result.completedAt
      && original.scorerId === result.scorerId && original.assisterId === result.assisterId
      && original.scoreDelta?.home === result.scoreDelta?.home && original.scoreDelta?.away === result.scoreDelta?.away
      && Array.isArray(result.actionResults) && original.actionResults.length === result.actionResults.length
      && original.actionResults.every((action, index) => action === result.actionResults[index]);
    if (same) return state;
    if (previous) throw new Error('Partida já concluída com outro resultado ou sem prova original');
  }
  if (!dated || !moment || moment.mode !== 'special3d' || dated.pendingFixtureId !== result.fixtureId
    || moment.id !== result.momentId) throw new Error('Cena 3D não corresponde à partida pendente');
  const edition = dated.calendar.editions.find((item) => item.id === moment.editionId);
  const fixture = edition?.fixtures.find((item) => item.id === result.fixtureId);
  if (!edition || !fixture || fixture.status !== 'scheduled') throw new Error('Partida 3D já encerrada');
  const keeper = state.player.position === 'GOL';
  const won = keeper ? result.outcome === 'keeperCatch' : result.outcome === 'goal';
  const validOutcome = keeper ? ['keeperCatch', 'keeperMiss', 'intercepted', 'short']
    : ['goal', 'saved', 'blocked', 'post', 'wide', 'intercepted', 'short'];
  if (result.version !== 1 || !validOutcome.includes(result.outcome) || !Number.isInteger(result.attemptsUsed)
    || result.attemptsUsed < 1 || result.attemptsUsed > 2 || !Array.isArray(result.actionResults) || result.actionResults.length < 1 || result.actionResults.length > 6
    || result.actionResults.some((action) => !['received', 'returned', 'intercepted', 'goal', 'saved', 'blocked', 'post', 'wide', 'short', 'keeperCatch', 'keeperMiss'].includes(action))
    || result.actionResults.at(-1) !== result.outcome || result.completedAt !== `${fixture.date}T23:59:00.000Z`
    || result.scoreDelta?.home !== (won && !keeper ? 1 : 0) || result.scoreDelta?.away !== 0
    || (result.scorerId !== undefined && (keeper || !won || result.scorerId !== state.player.id))
    || result.assisterId !== undefined) throw new Error('Resultado físico 3D inválido');
  const resolved = resolveMatchMoment(moment, { won, gameId: `special3d:${result.outcome}`, attemptsUsed: result.attemptsUsed },
    { fixture, edition, strengths: strengthMap(state) });
  const calendar = resolveCalendarFixture(dated.calendar, edition.id, fixture.id, resolved.fixtureScore, fixture.date);
  return recordMentalCalendarChanges({ ...state, datedSeason: { ...dated, calendar, pendingFixtureId: undefined, pendingMoment: undefined,
    momentResults: [...(dated.momentResults ?? []), { ...resolved.result, physicalResult: structuredClone(result) }] } }, dated.calendar, calendar);
}

export function calendarLeagueTables(dated: DatedSeasonState): Record<string, LeagueTable> {
  return Object.fromEntries(dated.calendar.editions.filter((edition) => edition.format === 'league' && edition.status === 'complete')
    .map((edition) => [edition.competitionId, leagueTableFromEdition(edition)]));
}

/** Stats come from games the club actually played, never from an unrelated annual draw. */
export function calendarPlayerPerformance(dated: DatedSeasonState, state: CareerState) {
  const seasonId = dated.calendar.season.id;
  const fixtures = dated.calendar.editions.flatMap((edition) => edition.fixtures)
    .filter((fixture) => fixture.status === 'complete' && fixture.score)
    .filter((fixture) => dated.clubStints.some((stint) => fixture.date >= stint.start && (!stint.end || fixture.date < stint.end)
      && (fixture.homeId === stint.clubId || fixture.awayId === stint.clubId)));
  let playerGames = 0, playerGoals = 0, playerAssists = 0, playerCleanSheets = 0, playerSaves = 0, benchAppearances = 0;
  for (const fixture of fixtures) {
    const stint = dated.clubStints.find((item) => fixture.date >= item.start && (!item.end || fixture.date < item.end)
      && (fixture.homeId === item.clubId || fixture.awayId === item.clubId));
    if (!stint) continue;
    const moment = dated.momentResults?.find((item) => item.fixtureId === fixture.id);
    const played = (!!moment || dated.fixtureAppearances?.[fixture.id]?.played)
      ?? (state.player.injuries <= 0 && participationForRole(state.contract.role,
        state.contract.expectedMinutes, state.seed, seasonId, fixture.id, state.player.id));
    if (!played) {
      if (domainSeed(state.seed, seasonId, 'player-bench', fixture.id, 0) % 4 !== 0) benchAppearances++;
      continue;
    }
    playerGames++;
    const goals = totalMatchGoals(fixture.score!);
    const ownGoals = fixture.homeId === stint.clubId ? goals.home : goals.away;
    const conceded = fixture.homeId === stint.clubId ? goals.away : goals.home;
    if (state.player.position === 'GOL') {
      if (conceded === 0) playerCleanSheets++;
      playerSaves += 1 + domainSeed(state.seed, seasonId, 'player-saves', fixture.id, 0) % 6;
      playerSaves += moment?.playerStats.saves ?? 0;
      continue;
    }
    const scoringChance = state.player.position === 'ATA' ? 0.43 : 0.22;
    const assistingChance = state.player.position === 'MEI' ? 0.40 : 0.25;
    const goalRoll = domainSeed(state.seed, seasonId, 'player-goal', fixture.id, 0) / 0x1_0000_0000;
    const assistRoll = domainSeed(state.seed, seasonId, 'player-assist', fixture.id, 0) / 0x1_0000_0000;
    const remainingGoals = Math.max(0, ownGoals - (moment?.scoreDelta.home ?? 0) - (moment?.scoreDelta.away ?? 0));
    const scored = remainingGoals > 0 && goalRoll < scoringChance ? Math.min(remainingGoals, goalRoll < 0.08 ? 2 : 1) : 0;
    playerGoals += scored + (moment?.playerStats.goals ?? 0);
    playerAssists += (remainingGoals > scored && assistRoll < assistingChance ? 1 : 0) + (moment?.playerStats.assists ?? 0);
  }
  return { playerGames, playerGoals, playerAssists, playerCleanSheets, playerSaves, benchAppearances };
}

export function calendarCampaigns(dated: DatedSeasonState, clubId: string): CampaignResult[] {
  const stints: Array<Pick<ClubStint, 'clubId' | 'start' | 'end'>> = dated.clubStints.length
    ? dated.clubStints : [{ clubId, start: dated.calendar.season.startDate }];
  const normal = dated.calendar.editions.filter((edition) => edition.format === 'knockout').flatMap((edition) => stints.filter((stint) =>
    edition.participants.includes(stint.clubId) && edition.fixtures.some((fixture) => fixture.status === 'complete'
      && fixture.date >= stint.start && (!stint.end || fixture.date < stint.end)
      && (fixture.homeId === stint.clubId || fixture.awayId === stint.clubId))).map((stint) => {
    const competition = competitions.find((item) => item.id === edition.competitionId)!;
    const matches = edition.fixtures.filter((fixture) => fixture.date >= stint.start && (!stint.end || fixture.date < stint.end)
      && (fixture.homeId === stint.clubId || fixture.awayId === stint.clubId))
      .map((fixture) => {
        const opponentId = fixture.homeId === stint.clubId ? fixture.awayId : fixture.homeId;
        const goals = fixture.score && totalMatchGoals(fixture.score);
        const own = fixture.homeId === stint.clubId ? goals?.home : goals?.away;
        const opposing = fixture.homeId === stint.clubId ? goals?.away : goals?.home;
        const advanced = fixture.status === 'complete' && edition.eliminated[stint.clubId]?.fixtureId !== fixture.id;
        return { id: fixture.id, phase: fixture.phase, opponentId, opponentName: clubs.find((club) => club.id === opponentId)?.name ?? opponentId,
          result: fixture.status === 'scheduled' ? 'pending' as const : advanced ? 'won' as const : 'lost' as const,
          playerGoals: own, opponentGoals: opposing, playable: fixture.phase === 'final',
          ...(fixture.score?.penalties ? { penaltyShootout: advanced ? 'won' as const : 'lost' as const } : {}) };
      });
    const titleFixture = edition.fixtures.find((fixture) => fixture.phase === 'final' && fixture.status === 'complete');
    const titleDuringStint = edition.winnerId === stint.clubId && titleFixture
      && titleFixture.date >= stint.start && (!stint.end || titleFixture.date < stint.end);
    return {
      id: `${edition.id}:${stint.clubId}`, clubId: stint.clubId, competitionId: edition.competitionId, competitionName: competition.name,
      category: competition.kind === 'state' ? 'state' as const : competition.kind === 'continental' ? 'continental' as const : 'cup' as const,
      qualification: { competitionId: edition.competitionId, source: 'participante confirmado' },
      status: titleDuringStint ? 'champion' as const : edition.eliminated[stint.clubId] ? 'eliminated' as const : 'active' as const,
      phase: matches.at(-1)?.phase ?? 'Inscrito', matches,
      prize: competition.prestige * 50_000,
    };
  }));
  const clubWorld = dated.calendar.editions.filter((edition) => edition.competitionId === 'cwc')
    .flatMap((edition) => stints.filter((stint) => edition.participants.includes(stint.clubId)
      && edition.fixtures.some((fixture) => fixture.status === 'complete'
        && (fixture.homeId === stint.clubId || fixture.awayId === stint.clubId)
        && fixture.date >= stint.start && (!stint.end || fixture.date < stint.end)))
      .map((stint) => worldCampaignFromEdition(edition, stint.clubId, stint.start, stint.end)));
  return [...normal, ...clubWorld];
}

function worldCampaignFromEdition(edition: CompetitionEdition, teamId: string, joinedAt = edition.start, leftAt?: string): CampaignResult {
  const competition = competitions.find((item) => item.id === edition.competitionId)!;
  const matches = edition.fixtures.filter((fixture) => (fixture.homeId === teamId || fixture.awayId === teamId)
    && fixture.date >= joinedAt && (!leftAt || fixture.date < leftAt))
    .map((fixture) => {
      const opponentId = fixture.homeId === teamId ? fixture.awayId : fixture.homeId;
      const opponentName = clubs.find((club) => club.id === opponentId)?.name
        ?? countries.find((country) => `national-${country.code}` === opponentId)?.name ?? opponentId;
      const goals = fixture.score && totalMatchGoals(fixture.score);
      const own = fixture.homeId === teamId ? goals?.home : goals?.away;
      const opposing = fixture.homeId === teamId ? goals?.away : goals?.home;
      const knockout = fixture.decisive;
      const result = fixture.status === 'scheduled' ? 'pending' as const
        : knockout ? edition.eliminated[teamId]?.fixtureId === fixture.id ? 'lost' as const : 'won' as const
          : own! > opposing! ? 'won' as const : own! < opposing! ? 'lost' as const : 'drawn' as const;
      return { id: fixture.id, phase: fixture.phase, opponentId, opponentName, playerGoals: own,
        opponentGoals: opposing, result, playable: true,
        ...(fixture.score?.penalties ? { penaltyShootout: result === 'won' ? 'won' as const : 'lost' as const } : {}) };
    });
  const titleFixture = edition.fixtures.find((fixture) => fixture.phase === 'final' && fixture.status === 'complete');
  const champion = edition.winnerId === teamId && !!titleFixture
    && titleFixture.date >= joinedAt && (!leftAt || titleFixture.date < leftAt);
  return { id: `${edition.id}:${teamId}`, clubId: edition.competitionId === 'cwc' ? teamId : undefined,
    competitionId: edition.competitionId, competitionName: competition.name,
    category: edition.competitionId === 'wc' ? 'national' : 'world',
    qualification: { competitionId: edition.competitionId, source: 'participante confirmado' },
    status: champion ? 'champion' : edition.eliminated[teamId] ? 'eliminated' : 'active',
    phase: champion ? 'Campeão' : matches.at(-1)?.phase ?? 'Fase de grupos',
    matches, prize: competition.prestige * (edition.competitionId === 'wc' ? 180_000 : 150_000),
    ...(champion ? { title: competition.name } : {}),
    format: edition.competitionId === 'wc' ? 'world-48' : 'club-world-32',
  };
}

export function calendarNationalCampaign(dated: DatedSeasonState, state: CareerState): CampaignResult | undefined {
  const nationalId = playerNationalId(state);
  const edition = dated.calendar.editions.find((item) => item.competitionId === 'wc' && item.participants.includes(nationalId));
  return edition ? worldCampaignFromEdition(edition, nationalId) : undefined;
}

export function calendarNationalPerformance(dated: DatedSeasonState, state: CareerState) {
  const nationalId = playerNationalId(state);
  const edition = dated.calendar.editions.find((item) => item.competitionId === 'wc' && item.participants.includes(nationalId));
  if (!edition) return undefined;
  const fixtures = edition.fixtures.filter((fixture) => fixture.status === 'complete'
    && (fixture.homeId === nationalId || fixture.awayId === nationalId));
  const played = fixtures.filter((fixture) => dated.fixtureAppearances?.[fixture.id]?.played).length;
  const moments = dated.momentResults?.filter((result) => fixtures.some((fixture) => fixture.id === result.fixtureId)) ?? [];
  return { competitionId: 'wc', competition: competitions.find((item) => item.id === 'wc')!.name,
    category: 'senior' as const, phase: edition.winnerId === nationalId ? 'Campeão'
      : edition.eliminated[nationalId] ? 'Eliminado' : 'Fase de grupos',
    games: played, goals: moments.reduce((sum, result) => sum + result.playerStats.goals, 0),
    assists: moments.reduce((sum, result) => sum + result.playerStats.assists, 0),
    qualified: true, reachedFinal: edition.winnerId === nationalId || edition.fixtures.some((fixture) => fixture.phase === 'final'
      && (fixture.homeId === nationalId || fixture.awayId === nationalId)),
    ...(edition.winnerId === nationalId ? { title: competitions.find((item) => item.id === 'wc')!.name } : {}),
  };
}
