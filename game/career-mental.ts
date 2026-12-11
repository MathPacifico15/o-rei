import { clubs, competitions } from './catalog';
import { countries } from './countries';
import { totalMatchGoals, type CalendarState } from './calendar-fixtures';
import {
  advancePublicIncident, applyMentalPublicEvent, createMentalPublicState, mentalAttributeSnapshot, openMentalPublicMonth,
  openPublicIncident, registerPublicObligation, type PublicIncident, type MentalPublicState, type MentalPublicEvent,
} from './mental-public';
import type { CareerState, CareerEvent } from './types';
import { activeSubscription, bootBonus } from './shop-rules';
import { postWallet } from './wallet';

export function careerMentalDate(career: CareerState): string {
  return career.datedSeason?.calendar.currentDate ?? career.lastCalendarDate ?? `${career.season}-01-01`;
}

export function careerMentalState(career: CareerState): MentalPublicState {
  if (career.mentalPublic) {
    return career.mentalPublic.fame === career.player.fame ? career.mentalPublic
      : { ...career.mentalPublic, fame: Math.max(0, Math.min(100, career.player.fame)) };
  }
  const monthly = career.datedSeason?.monthly;
  return createMentalPublicState({
    happiness: monthly?.happiness ?? career.player.happiness, fame: career.player.fame,
    followers: monthly?.followers ?? career.player.followers,
  });
}

export function withCareerMental(career: CareerState, mentalPublic: MentalPublicState): CareerState {
  const { happiness, fame, followers } = mentalPublic;
  const metrics = { happiness, fame, followers };
  const dated = career.datedSeason;
  return { ...career, mentalPublic, player: { ...career.player, ...metrics },
    ...(dated && { datedSeason: { ...dated, monthly: { ...dated.monthly, ...metrics } } }) };
}

export function hasCareerPsychologist(career: CareerState, date = careerMentalDate(career)): boolean {
  return career.shop.ownedPermanent.includes('psicologo') || career.shop.activeSeasonal.includes('psicologo')
    || activeSubscription(career, 'psicologo', date);
}

export function openCareerMentalMonth(career: CareerState, date: string): CareerState {
  const current = careerMentalState(career);
  const month = date.slice(0, 7);
  const alreadyClosed = !career.mentalPublic && career.datedSeason?.monthly.processedMonths.includes(month);
  return withCareerMental(career, alreadyClosed ? { ...current,
    month: { id: month, openingFollowers: current.followers, professionalHappinessApplied: 0 } }
    : openMentalPublicMonth(current, month));
}

export function recordCareerMentalEvent(career: CareerState, event: MentalPublicEvent): CareerState {
  const month = careerMentalState(career).month;
  if (month && month.id > event.date.slice(0, 7)) return career;
  const open = openCareerMentalMonth(career, event.date);
  return withCareerMental(open, applyMentalPublicEvent(careerMentalState(open), event));
}

export function technicalMomentAttributes(career: CareerState, date: string) {
  const seasonal = career.shop.activeSeasonal;
  const bonus = seasonal.includes('suplementacao') || career.shop.ownedPermanent.includes('preparador') ? 2 : 0;
  const snapshot = mentalAttributeSnapshot(career.player.attributes, career.player.position, careerMentalState(career), date, {
    psychologist: hasCareerPsychologist(career, date),
    technicalItems: career.player.position === 'GOL' ? { reflexo: bonus }
      : career.player.position === 'MEI' ? { passe: bonus } : { finalizacao: bonus },
  });
  const boots = bootBonus(career, date);
  return boots ? { ...snapshot, finalizacao: Math.min(100, snapshot.finalizacao + boots) } : snapshot;
}

export function recordMentalCareerChoice(career: CareerState, event: CareerEvent, choiceIndex: number, date: string,
  actionId: string, fameDelta?: number): CareerState {
  const choice = event.choices[choiceIndex];
  if (!choice) return career;
  const personality = event.context === 'vida social'
    ? choiceIndex === 2 ? { bond: -4, discipline: 2 } : { bond: 4, communication: -2 }
    : event.context === 'imprensa' ? choiceIndex === 0 ? { exposure: 5, communication: -3 } : { exposure: -5 }
    : choiceIndex === 1 ? { discipline: 3, exposure: -2 } : { bond: 3 };
  const decided = recordCareerMentalEvent(career, { id: actionId, date, cause: event.title, personality,
    fameDelta: fameDelta ?? choice.fame,
    ...(event.context === 'imprensa' && !event.mentalTemplate && (fameDelta ?? choice.fame ?? 0) > 0
      ? { followerPercent: .02, publicTrustDelta: 2 } : {}),
    ...(choice.injuryWeeks ? { kind: 'injury' as const } : {}) });
  if (decided.mentalPublic === career.mentalPublic) return decided;
  const mental = careerMentalState(decided);
  const obligationId = `press-obligation:${career.season}`;
  if (event.mentalTemplate === 'press-contract' && choiceIndex === 0) {
    return withCareerMental(decided, registerPublicObligation(mental, {
      id: obligationId, establishedAt: date, maxCost: 1_500, cause: event.title,
    }));
  }
  if (event.mentalTemplate === 'press-rumor' || event.mentalTemplate === 'press-publication'
    || (event.mentalTemplate === 'press-obligation' && choiceIndex === 1)) {
    const rumor = event.mentalTemplate === 'press-rumor';
    return withCareerMental(decided, openPublicIncident(mental, {
      id: `media:${event.id}`, date, cause: event.copy, evidence: rumor ? 'unverified' : 'recorded',
      severity: rumor ? 1 : 2, reach: 'local', personIds: [`fictional:${career.player.id}`.replace(/[^\w:-]/gu, '-')],
      ...(!rumor ? { evidenceRef: actionId } : {}),
      ...(event.mentalTemplate === 'press-obligation' ? { obligationId } : {}),
    }));
  }
  return decided;
}

export function respondToCareerIncident(career: CareerState, incidentId: string, response: NonNullable<PublicIncident['response']>) {
  const date = careerMentalDate(career);
  const state = openCareerMentalMonth(career, date);
  return withCareerMental(state, advancePublicIncident(careerMentalState(state), incidentId, {
    id: `media-response:${incidentId}`, date, type: 'respond', response,
  }));
}

export function advanceCareerMedia(career: CareerState, date: string): CareerState {
  let state = career;
  for (const incident of careerMentalState(career).incidents) {
    if (incident.lastActionAt >= date) continue;
    const action = incident.phase === 'rumor' ? 'publish' : incident.phase === 'response' ? 'apply_consequence'
      : incident.phase === 'consequence' ? 'close' : null;
    if (!action) continue;
    const mental = careerMentalState(state);
    const obligation = mental.obligations.find((item) => item.id === incident.obligationId);
    const cost = action === 'apply_consequence' && incident.evidence === 'recorded' && obligation
      && state.balance >= obligation.maxCost ? obligation.maxCost : 0;
    const command = { id: `media:${action}:${incident.id}`, date };
    let result = advancePublicIncident(mental, incident.id, action === 'apply_consequence'
      ? { ...command, type: action, outcome: incident.evidence === 'recorded' ? 'confirmed' : 'contested', cost }
      : { ...command, type: action });
    if (action === 'apply_consequence' && result.publicTrust < mental.publicTrust && activeSubscription(state, 'publicista', date)) {
      const publicTrust = mental.publicTrust - (mental.publicTrust - result.publicTrust) * .8;
      const trend = result.metricChanges?.publicTrust;
      result = { ...result, publicTrust, ...(trend && {
        metricChanges: { ...result.metricChanges, publicTrust: { ...trend, to: publicTrust } },
      }) };
    }
    state = withCareerMental(state, result);
    if (!cost || result === mental) continue;
    state = postWallet(state, { id: `media-cost:${incident.id}`, date, kind: 'media', sourceId: incident.id, amount: -cost });
  }
  return state;
}

export function recordMentalSocialChanges(before: CareerState, after: CareerState): CareerState {
  const previous = before.socialLife;
  const next = after.socialLife;
  if (!next || next === previous) return after;
  const oldHistory = new Set(previous?.relationships?.items.flatMap((relation) => relation.history.map((entry) => entry.id)));
  const moments: MentalPublicEvent[] = [];
  for (const relation of next.relationships?.items ?? []) for (const entry of relation.history) {
    if (oldHistory.has(entry.id)) continue;
    const source = entry.action === 'casar' ? { kind: 'marriage', cause: 'Casamento' } as const
      : entry.action === 'encontro' ? { kind: 'good_encounter', cause: 'Encontro' } as const
      : entry.action === 'terminar' ? { kind: 'breakup', cause: 'Fim de um vínculo' } as const
      : entry.id.startsWith('discovery:') ? { kind: 'exposed_agreement', cause: 'Quebra de acordo descoberta' } as const : null;
    if (source) moments.push({ id: entry.id, date: entry.date, ...source });
  }
  for (const child of next.family?.children ?? []) {
    if (!previous?.family?.children.some((item) => item.id === child.id)) {
      moments.push({ id: `family-arrival:${child.id}`, date: child.born, kind: 'child_arrival', cause: 'Chegada de filho à família' });
    }
  }
  return moments.sort(byDate).reduce(recordCareerMentalEvent, after);
}

const byDate = (a: MentalPublicEvent, b: MentalPublicEvent) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

export function recordMentalCalendarChanges(career: CareerState, previous: CalendarState,
  next: CalendarState): CareerState {
  const moments: MentalPublicEvent[] = [];
  const nationalId = career.datedSeason?.worldCupSelection?.status === 'not-called' ? undefined
    : `national-${countries.find((country) => country.name === career.player.nationality)?.code ?? 'PLAYER'}`;
  const clubAt = (date: string) => career.datedSeason?.clubStints.find((stint) => date >= stint.start && (!stint.end || date < stint.end))?.clubId;
  for (const edition of next.editions) {
    if (edition.competitionId === 'wc' && career.datedSeason?.worldCupSelection?.status === 'not-called') continue;
    const old = previous.editions.find((item) => item.id === edition.id);
    if (!old || old === edition) continue;
    const done = new Set(old.fixtures.filter((fixture) => fixture.status === 'complete').map((fixture) => fixture.id));
    const competition = competitions.find((item) => item.id === edition.competitionId);
    const label = competition?.name ?? edition.competitionId;
    for (const fixture of edition.fixtures) {
      if (!fixture.score || done.has(fixture.id)) continue;
      if (career.datedSeason?.fixtureAppearances?.[fixture.id]?.played === false) continue;
      const team = edition.competitionId === 'wc' ? nationalId : clubAt(fixture.date);
      if (!team || ![fixture.homeId, fixture.awayId].includes(team)) continue;
      const lost = edition.eliminated[team]?.fixtureId === fixture.id;
      const goals = totalMatchGoals(fixture.score);
      const home = fixture.homeId === team;
      const rival = home ? fixture.awayId : fixture.homeId;
      const margin = home ? goals.home - goals.away : goals.away - goals.home;
      const decisiveWin = fixture.decisive ? !lost : margin > 0;
      const kind = lost && fixture.phase === 'final' ? 'final_loss'
        : lost && (fixture.phase === 'round-of-32' || fixture.phase === 'round-of-16' || fixture.phase === 'round-of-64' || !fixture.decisive) ? 'early_exit'
        : decisiveWin && ((fixture.phase === 'semifinal') || (fixture.phase === 'round-of-8')
          || clubs.find((club) => club.id === team)?.rivals.includes(rival)) ? 'big_win' : null;
      if (kind) {
        const cause = kind === 'final_loss' ? 'Derrota na final' : kind === 'early_exit' ? 'Eliminação precoce' : 'Vitória importante';
        moments.push({ id: `mental-match:${fixture.id}`, date: fixture.date, kind, cause: `${cause} · ${label}` });
      }
    }
    if (!old.winnerId && edition.winnerId) {
      const date = edition.fixtures.reduce((latest, fixture) => fixture.date > latest ? fixture.date : latest, edition.start);
      const team = edition.competitionId === 'wc' ? nationalId : clubAt(date);
      if (team !== edition.winnerId) continue;
      const kind = competition?.kind === 'league' ? 'league_title'
        : competition?.kind === 'continental' || ['wc', 'cwc'].includes(edition.competitionId) ? 'continental_title' : 'national_cup_title';
      const trophyId = `trophy:${edition.id}:${team}`;
      moments.push({ id: trophyId, trophyId, date, kind, cause: `Título · ${label}` });
    }
  }
  return openCareerMentalMonth(moments.sort(byDate).reduce(recordCareerMentalEvent, career), next.currentDate);
}
