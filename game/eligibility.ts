import { injuryMultiplier } from './shop-rules';
import { debutMomentDate } from './onboarding';
import type { CareerState } from './types';
import { domainSeed } from './vnext';

export type IneligibilityReason = 'injury' | 'suspension' | 'bench';
export const ineligibilityLabel: Record<IneligibilityReason, string> = {
  injury: 'Em recuperação de lesão',
  suspension: 'Suspenso nesta competição',
  bench: 'Ficou no banco por decisão técnica',
};
type InjurySeverity = 'mild' | 'medium' | 'severe' | 'legacy' | 'event';
export interface DatedInjury {
  id: string;
  severity: InjurySeverity;
  injuredOn: string;
  availableOn: string;
  recoveryAppliedOn?: string;
}

interface Suspension {
  yellowCards: number;
  remainingMatches: number;
}

export interface CareerEligibility {
  injuries: DatedInjury[];
  discipline: Record<string, Suspension>;
  servedSuspensions: Record<string, string>;
  processedPlayedFixtures: string[];
}

export interface FixtureEligibilityInput {
  fixtureId: string;
  date: string;
  competitionId: string;
  seasonId: string;
}

const duration = { mild: 14, medium: 45, severe: 180 } satisfies Record<'mild' | 'medium' | 'severe', number>;
const day = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * day).toISOString().slice(0, 10);
const daysBetween = (first: string, second: string) => (Date.parse(second) - Date.parse(first)) / day;
const dateValid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date;
const rules = { yellowThreshold: 3, straightRedBan: 2, straightRedChance: .005, yellowChance: .08 };
const emptyEligibility = (): CareerEligibility => ({ injuries: [], discipline: {}, servedSuspensions: {}, processedPlayedFixtures: [] });
function draw(state: CareerState, input: FixtureEligibilityInput, domain: string) {
  const seed = domainSeed(state.seed, input.seasonId, domain, `${input.fixtureId}:${state.player.id}`, 0);
  const mixed = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
  const final = Math.imul(mixed ^ (mixed >>> 15), 0x735a2d97);
  return ((final ^ (final >>> 15)) >>> 0) / 0x1_0000_0000;
}

export function fixtureInjuryRisk(state: CareerState, date: string): number {
  const { velocidade, fisico } = state.player.attributes;
  const fatigue = state.player.fatigue ?? 0;
  const risk = .003 + Math.max(0, velocidade - 70) * .00015 - Math.max(0, fisico - 50) * .00008 + fatigue * .00005;
  return Math.min(.025, Math.max(.001, risk)) * injuryMultiplier(state, date);
}

export function injurySeverity(severityDraw: number): Exclude<InjurySeverity, 'legacy' | 'event'> {
  return severityDraw < .70 ? 'mild' : severityDraw < .95 ? 'medium' : 'severe';
}

export function injuryUnavailableUntil(state: CareerState, date: string): string | undefined {
  if (!state.eligibility && state.player.injuries > 0) {
    const recordedOn = state.datedSeason?.calendar.currentDate ?? state.lastCalendarDate ?? date;
    const availableOn = addDays(recordedOn, Math.ceil(state.player.injuries * 7));
    return date >= recordedOn && date < availableOn ? availableOn : undefined;
  }
  return state.eligibility?.injuries.reduce<string | undefined>((latest, injury) =>
    date >= injury.injuredOn && date < injury.availableOn && (!latest || injury.availableOn > latest) ? injury.availableOn : latest, undefined);
}

/** Keeps the old weeks field as a display projection while the dates are authoritative. */
export function advanceEligibility(state: CareerState, date: string): CareerState {
  let eligibility = state.eligibility;
  if (!eligibility && state.player.injuries > 0) {
    const start = state.datedSeason?.calendar.currentDate ?? state.lastCalendarDate ?? date;
    eligibility = { ...emptyEligibility(), injuries: [{
      id: `legacy-injury:${start}`, severity: 'legacy', injuredOn: start, availableOn: addDays(start, Math.ceil(state.player.injuries * 7)),
    }] };
  }
  if (!eligibility) return state;

  let attributes = state.player.attributes;
  const injuries = eligibility.injuries.map((injury) => {
    if (injury.severity !== 'severe' || injury.availableOn > date || injury.recoveryAppliedOn) return injury;
    attributes = { ...attributes, velocidade: Math.max(0, attributes.velocidade - 1), forca: Math.max(0, attributes.forca - 1) };
    return { ...injury, recoveryAppliedOn: date };
  });
  const availability = injuryUnavailableUntil({ ...state, eligibility }, date);
  const weeks = availability ? Math.ceil(daysBetween(date, availability) / 7) : 0;
  if (state.eligibility === eligibility && attributes === state.player.attributes && weeks === state.player.injuries) return state;
  return { ...state, player: { ...state.player, injuries: weeks, attributes }, eligibility: { ...eligibility, injuries } };
}

export function registerEventInjury(state: CareerState, id: string, date: string, weeks: number): CareerState {
  if (!Number.isFinite(weeks) || weeks < 0) throw Error('Afastamento inválido.');
  if (weeks === 0) return state;
  const injuryId = `injury-event:${id}`;
  if (state.eligibility?.injuries.some((injury) => injury.id === injuryId)) return state;
  const current = advanceEligibility(state, date);
  const eligibility = current.eligibility ?? emptyEligibility();
  const existing = injuryUnavailableUntil(current, date);
  const injury: DatedInjury = { id: injuryId, severity: 'event', injuredOn: date,
    availableOn: addDays(existing ?? date, Math.ceil(weeks * 7)) };
  return advanceEligibility({ ...current, eligibility: { ...eligibility, injuries: [...eligibility.injuries, injury] } }, date);
}

export function completeInjuredDebut(state: CareerState): CareerState {
  if (state.onboarding?.stage !== 'debut') return state;
  const date = debutMomentDate(state.season);
  const current = advanceEligibility(state, date);
  const availableOn = injuryUnavailableUntil(current, date);
  if (!availableOn) return state;
  return { ...current, onboarding: { ...state.onboarding, stage: 'complete',
    debutMissedForInjury: { date, availableOn }, sportsMomentsUsed: 0 } };
}

/** The ban is served by a fixture of that competition even when the athlete is injured. */
export function evaluateFixtureEligibility(state: CareerState, input: FixtureEligibilityInput & { selected: boolean }):
  { state: CareerState; reason?: IneligibilityReason } {
  if (state.eligibility?.processedPlayedFixtures.includes(input.fixtureId)) return { state };
  let current = advanceEligibility(state, input.date);
  const eligibility = current.eligibility;
  const discipline = eligibility?.discipline[input.competitionId];
  const alreadyServed = eligibility?.servedSuspensions[input.fixtureId] === input.competitionId;
  const suspended = alreadyServed || (discipline?.remainingMatches ?? 0) > 0;
  if (eligibility && discipline && suspended && !alreadyServed) {
    current = { ...current, eligibility: { ...eligibility,
      discipline: { ...eligibility.discipline, [input.competitionId]: { ...discipline, remainingMatches: discipline.remainingMatches - 1 } },
      servedSuspensions: { ...eligibility.servedSuspensions, [input.fixtureId]: input.competitionId } } };
  }
  const injured = Boolean(injuryUnavailableUntil(current, input.date));
  return { state: current, reason: suspended ? 'suspension' : injured ? 'injury' : input.selected ? undefined : 'bench' };
}

export type MatchCard = 'yellow' | 'red';

/** Records fixture events once; a known card may be supplied by a match outcome. */
export function recordPlayedFixtureHealth(state: CareerState, input: FixtureEligibilityInput, knownCard?: MatchCard): CareerState {
  if (state.eligibility?.processedPlayedFixtures.includes(input.fixtureId)) return state;
  const current = advanceEligibility(state, input.date);
  const eligibility = current.eligibility ?? emptyEligibility();
  const previous = eligibility.discipline[input.competitionId] ?? { yellowCards: 0, remainingMatches: 0 };
  const cardRoll = draw(current, input, 'fixture-discipline');
  const card = knownCard ?? (cardRoll < rules.straightRedChance ? 'red' : cardRoll < rules.straightRedChance + rules.yellowChance ? 'yellow' : undefined);
  const cautions = previous.yellowCards + (card === 'yellow' ? 1 : 0);
  const yellowBan = cautions === rules.yellowThreshold;
  const discipline = !card ? eligibility.discipline : {
    ...eligibility.discipline,
    [input.competitionId]: {
      yellowCards: yellowBan ? 0 : cautions,
      remainingMatches: previous.remainingMatches + (card === 'red' ? rules.straightRedBan : Number(yellowBan)),
    },
  };
  const sufferedInjury = draw(current, input, 'fixture-injury') < fixtureInjuryRisk(current, input.date);
  const severity = injurySeverity(draw(current, input, 'fixture-injury-severity'));
  const injury: DatedInjury = { id: `injury-fixture:${input.fixtureId}`, severity,
    injuredOn: input.date, availableOn: addDays(input.date, duration[severity]) };
  return advanceEligibility({ ...current, eligibility: {
    ...eligibility, discipline,
    injuries: sufferedInjury ? [...eligibility.injuries, injury] : eligibility.injuries,
    processedPlayedFixtures: [...eligibility.processedPlayedFixtures, input.fixtureId],
  } }, input.date);
}

export function validateEligibility(state: CareerState): void {
  const saved = state.eligibility;
  const missed = state.onboarding?.debutMissedForInjury;
  if (!saved && !missed) return;
  const unique = (ids: string[]) => ids.every(Boolean) && new Set(ids).size === ids.length;
  const integer = (number: number) => Number.isSafeInteger(number) && number >= 0;
  if (!saved || !Array.isArray(saved.injuries) || !Array.isArray(saved.processedPlayedFixtures) || !saved.discipline || !saved.servedSuspensions
    || !unique(saved.injuries.map((injury) => injury.id)) || !unique(saved.processedPlayedFixtures)
    || saved.injuries.some((injury) => !dateValid(injury.injuredOn) || !dateValid(injury.availableOn) || injury.injuredOn >= injury.availableOn
      || !['mild', 'medium', 'severe', 'legacy', 'event'].includes(injury.severity)
      || (injury.severity in duration && daysBetween(injury.injuredOn, injury.availableOn) !== duration[injury.severity as keyof typeof duration])
      || (injury.recoveryAppliedOn !== undefined && (injury.severity !== 'severe' || !dateValid(injury.recoveryAppliedOn) || injury.recoveryAppliedOn < injury.availableOn)))
    || Object.values(saved.discipline).some((ban) => !integer(ban.yellowCards) || !integer(ban.remainingMatches) || ban.yellowCards >= rules.yellowThreshold)
    || Object.entries(saved.servedSuspensions).some(([fixture, competition]) => !fixture || !competition || !Object.hasOwn(saved.discipline, competition)))
    throw Error('Histórico médico ou disciplinar inválido. O save original foi preservado.');
  if (missed && !saved.injuries.some((injury) => injury.injuredOn <= missed.date && injury.availableOn === missed.availableOn))
    throw Error('O desfalque da estreia não corresponde ao histórico médico.');
}
