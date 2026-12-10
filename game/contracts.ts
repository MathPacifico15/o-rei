import { clubs, competitions, clubDivisionFor, clubIsRival } from './catalog';
import { postWallet } from './wallet';
import type { SalarySegment } from './calendar-budget';
import type { CareerContract, CareerState, ContractOffer, ContractRole } from './types';

const dayMs = 86_400_000;
export function contractDay(date: string, offset = 0) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + offset * dayMs).toISOString().slice(0, 10);
}

export function validContractDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && contractDay(date) === date;
}

/** Contract end dates are exclusive. A leap-day start is clamped when the term ends in a common year. */
export function contractEnd(start: string, term: number) {
  const year = Number(start.slice(0, 4)) + term;
  const month = Number(start.slice(5, 7));
  const day = Math.min(Number(start.slice(8, 10)), new Date(Date.UTC(year, month, 0)).getUTCDate());
  return `${year}-${start.slice(5, 7)}-${String(day).padStart(2, '0')}`;
}

export function contractSeasonStart(state: CareerState, clubId: string, year = state.season) {
  const club = clubs.find((entry) => entry.id === clubId);
  const league = club && competitions.find((item) => item.id === clubDivisionFor(club, state.leagueAssignments));
  return league?.season === 'european' ? `${year - 1}-07-01` : `${year}-01-01`;
}

export function nextContractStart(state: CareerState, clubId: string) {
  const closed = state.datedSeason?.calendar.season.endDate ?? state.lastCalendarDate;
  return [contractSeasonStart(state, clubId, state.season + Number(Boolean(state.datedSeason))),
    closed ? contractDay(closed, 1) : ''].sort().at(-1)!;
}

export const roleMinutes = (role: ContractRole) => ({ promessa: 28, rotacao: 48, titular: 72, estrela: 86 })[role];

/** Promise a minimum share of eligible club appearances, rounded down over fixtures elapsed. */
export function assuredClubAppearance(contract: CareerContract, eligiblePrior: number, playedPrior: number) {
  return playedPrior < Math.floor((eligiblePrior + 1) * (contract.promisedMinutes ?? 0) / 100);
}

export function signingBonusFor(monthlySalary: number, monthlyBudget: number) {
  return Math.max(0, Math.floor(Math.min(monthlySalary * .25, (monthlyBudget - monthlySalary) * 12)));
}

export function withOfferTerms(state: CareerState, offer: ContractOffer, seed: number, monthlyBudget: number, signing = true): ContractOffer {
  const date = state.datedSeason?.calendar.currentDate;
  const start = date && offer.clubId === state.player.clubId ? date
    : inSeasonTransferDate(state, offer.clubId) ?? nextContractStart(state, offer.clubId);
  return { ...offer, offerId: `offer:${state.season}:${seed}:${offer.clubId}`, startsAt: start,
    endsAt: contractEnd(start, offer.seasons), monthlyBudget, promisedMinutes: offer.expectedMinutes,
    signingBonus: signing ? signingBonusFor(offer.monthlySalary, monthlyBudget) : 0 };
}

export function inSeasonTransferDate(state: CareerState, clubId: string, requested?: string) {
  const dated = state.datedSeason;
  const target = clubs.find((entry) => entry.id === clubId);
  if (!dated || !target || state.player.clubId === clubId) return undefined;
  const league = competitions.find((entry) => entry.id === clubDivisionFor(target, state.leagueAssignments));
  if (league?.season !== dated.calendar.season.competitionSeason) return undefined;
  const current = dated.calendar.currentDate;
  const startsAt = requested ?? contractDay(current, 1);
  return validContractDate(startsAt) && startsAt > current && startsAt <= dated.calendar.season.endDate
    && ['06', '07'].includes(startsAt.slice(5, 7)) ? startsAt : undefined;
}

export function renewalEffectiveStart(state: CareerState) {
  const dated = state.datedSeason;
  const current = dated?.calendar.currentDate;
  return current && dated.monthly.processedMonths.includes(current.slice(0, 7))
    ? contractDay(current, 1) : current ?? nextContractStart(state, state.player.clubId);
}

export function contractOfferDates(state: CareerState, offer: ContractOffer) {
  const startsAt = offer.clubId === state.player.clubId ? renewalEffectiveStart(state)
    : inSeasonTransferDate(state, offer.clubId, offer.startsAt) ?? nextContractStart(state, offer.clubId);
  return { startsAt, endsAt: contractEnd(startsAt, offer.seasons) };
}

export function offerExpiryReason(state: CareerState, offer: ContractOffer) {
  const date = state.datedSeason?.calendar.currentDate ?? state.lastCalendarDate;
  return offer.expiresAt && date && date > offer.expiresAt ? 'Esta proposta expirou.' : undefined;
}

export function currentMarketOffer(state: CareerState, selected: ContractOffer) {
  const market = state.marketWindow;
  if (!market) throw Error('A janela de mercado está fechada.');
  if (market.season !== state.season) throw Error('A janela desta temporada expirou.');
  const candidates = selected.clubId === state.player.clubId ? [market.renewal] : market.offers;
  const offer = candidates.find(item => item.clubId === selected.clubId && item.offerId === selected.offerId);
  if (!offer) throw Error('Esta proposta não está mais disponível.');
  const expired = offerExpiryReason(state, offer);
  if (expired) throw Error(expired);
  return offer;
}

export function scheduleDatedTransfer(state: CareerState, offer: ContractOffer, requestedDate?: string): CareerState {
  if (state.pendingTransfer) {
    if (offer.offerId && state.pendingTransfer.offerId === offer.offerId) return state;
    throw Error('Já existe uma transferência assinada.');
  }
  if (offer.clubId === state.player.clubId || !clubs.some((club) => club.id === offer.clubId)) throw Error('Clube inválido.');
  if (state.datedSeason?.pendingFixtureId || state.datedSeason?.pendingEventId) throw Error('Conclua a decisão pendente antes de assinar.');
  const immediate = inSeasonTransferDate(state, offer.clubId, requestedDate ?? offer.startsAt);
  if (requestedDate && !immediate) throw Error('A data deve estar na janela de junho ou julho do calendário atual.');
  const expired = offerExpiryReason(state, offer);
  if (expired) throw Error(expired);
  const terms = requestedDate && immediate ? { startsAt: immediate, endsAt: contractEnd(immediate, offer.seasons) } : contractOfferDates(state, offer);
  return { ...state, pendingTransfer: { ...offer, ...terms },
    marketWindow: undefined, marketAfterLoan: undefined };
}

export function datedContract(state: CareerState, start: string): CareerState {
  if (state.contract.id && state.contract.startsAt && state.contract.endsAt) return state;
  const contract: CareerContract = { ...state.contract, id: state.contract.id ?? `contract:${state.contract.clubId}:${start}:legacy`,
    startsAt: start, endsAt: contractEnd(start, Math.max(0, state.contract.seasonsRemaining)),
    signingBonus: state.contract.signingBonus ?? 0 };
  return { ...state, contract, contractHistory: [...(state.contractHistory ?? []), contract] };
}

export function activateContract(state: CareerState, offer: ContractOffer, startsAt: string): CareerState {
  const id = offer.offerId ?? `contract:${offer.clubId}:${startsAt}:${state.contractHistory?.length ?? 0}`;
  if (state.contract.id === id || state.contractHistory?.some((item) => item.id === id)) return state;
  const contract: CareerContract = {
    id, clubId: offer.clubId, startsAt, endsAt: contractEnd(startsAt, offer.seasons),
    monthlySalary: offer.monthlySalary, signingBonus: offer.signingBonus ?? 0, seasonsRemaining: offer.seasons,
    role: offer.role, expectedMinutes: offer.expectedMinutes, promisedMinutes: offer.promisedMinutes ?? offer.expectedMinutes,
  };
  const archive = (state.contractHistory ?? []).map((item) => item.id === state.contract.id && item.endsAt
    && item.endsAt > startsAt && item.startsAt && item.startsAt <= startsAt ? { ...item, endsAt: startsAt } : item);
  const next = { ...state, contract, contractHistory: [...archive, contract],
    player: { ...state.player, salary: offer.monthlySalary } };
  return contract.signingBonus ? postWallet(next, { id: `signing:${id}`, date: startsAt,
    sourceId: id, kind: 'signing-bonus', amount: contract.signingBonus }) : next;
}

export function applyClubMove(state: CareerState, offer: ContractOffer, startsAt: string): CareerState {
  const previous = state.player.clubId;
  const from = clubs.find((club) => club.id === previous);
  const to = clubs.find((club) => club.id === offer.clubId);
  const rival = offer.kind !== 'loan' && from && to && clubIsRival(from, to);
  const milestones = { ...state.clubMilestones,
    [previous]: Math.max(state.clubMilestones?.[previous] ?? 0, state.player.clubIdolatry[previous] ?? 0) };
  const parentContract = { ...state.contract, seasonsRemaining: Math.max(0, state.contract.seasonsRemaining - offer.seasons) };
  const next = activateContract(state, offer, startsAt);
  if (next === state) return state;
  return { ...next, pendingTransfer: undefined, clubMilestones: milestones,
    loan: offer.kind === 'loan' ? { parentClubId: previous, returnSeason: state.season + offer.seasons, parentContract } : state.loan,
    player: { ...next.player, clubId: offer.clubId, clubIdolatry: { ...state.player.clubIdolatry,
      [previous]: Math.max(0, (state.player.clubIdolatry[previous] ?? 0) + offer.idolatryChange),
      [offer.clubId]: state.player.clubIdolatry[offer.clubId] ?? Math.max(3, 8 + offer.idolatryChange) },
      judasAt: rival && !state.player.judasAt.includes(previous) ? [...state.player.judasAt, previous] : state.player.judasAt },
    clubHistory: state.clubHistory.some((item) => item.clubId === offer.clubId)
      ? state.clubHistory : [...state.clubHistory, { clubId: offer.clubId, titles: [] }] };
}

export function resumeLoanParent(state: CareerState, startsAt: string): CareerState {
  const loan = state.loan;
  if (!loan || state.season < loan.returnSeason) return state;
  const parent = loan.parentContract ?? state.contract;
  const offer: ContractOffer = { clubId: loan.parentClubId, monthlySalary: parent.monthlySalary, seasons: parent.seasonsRemaining,
    role: parent.role, expectedMinutes: parent.expectedMinutes, promisedMinutes: parent.promisedMinutes, idolatryChange: 0,
    offerId: `return:${loan.parentClubId}:${startsAt}:${state.contract.id ?? state.season}` };
  const next = activateContract(state, offer, startsAt);
  const contract = parent.endsAt && parent.endsAt > startsAt ? { ...next.contract, endsAt: parent.endsAt } : next.contract;
  return { ...next, loan: undefined, contract,
    contractHistory: next.contractHistory?.map((item) => item.id === contract.id ? contract : item),
    player: { ...next.player, clubId: loan.parentClubId } };
}

export function changeSalarySegments(state: CareerState, next: CareerContract, effectiveDate: string): SalarySegment[] {
  const dated = state.datedSeason!;
  const openingDate = dated.clubStints.find((stint) => stint.start >= dated.calendar.season.startDate)?.start
    ?? dated.calendar.season.startDate;
  const previous = dated.monthly.salarySegments ?? [contractSalarySegment(state.contract, openingDate)];
  const through = contractDay(effectiveDate, -1);
  return [...previous.filter((segment) => segment.startsAt < effectiveDate)
    .map((segment) => !segment.endsAt || segment.endsAt > through ? { ...segment, endsAt: through } : segment),
    contractSalarySegment(next, effectiveDate)];
}

export function contractSalarySegment(contract: CareerContract, startsAt: string): SalarySegment {
  const hasDates = Boolean(contract.startsAt && contract.endsAt);
  return { id: contract.id ?? `salary:${contract.clubId}:${startsAt}`, startsAt,
    monthlySalary: hasDates || contract.seasonsRemaining > 0 ? contract.monthlySalary : 0,
    ...(hasDates && { contractEndsAt: contract.endsAt }) };
}

export function validateCareerContracts(state: CareerState) {
  const history = state.contractHistory ?? [];
  if (!Array.isArray(history)) throw Error('Histórico de contratos inválido.');
  const ids = new Set<string>();
  const roles = ['promessa', 'rotacao', 'titular', 'estrela'];
  const percentage = (value?: number) => value === undefined || (Number.isFinite(value) && value >= 0 && value <= 100);
  const money = (value?: number) => value === undefined || (Number.isFinite(value) && value >= 0);
  const validDates = (start?: string, end?: string) =>
    (!start || validContractDate(start)) && (!end || validContractDate(end)) && (!start || !end || end >= start);
  for (const contract of history) {
    if (!contract.id || ids.has(contract.id) || !contract.startsAt || !contract.endsAt || !contract.clubId
      || !validDates(contract.startsAt, contract.endsAt) || !roles.includes(contract.role)
      || !money(contract.monthlySalary) || !money(contract.signingBonus) || !percentage(contract.promisedMinutes)
      || !percentage(contract.expectedMinutes) || !Number.isInteger(contract.seasonsRemaining) || contract.seasonsRemaining < 0)
      throw Error('Histórico de contratos inválido.');
    ids.add(contract.id);
  }
  const active = state.contract;
  if (!validDates(active.startsAt, active.endsAt) || !money(active.signingBonus) || !percentage(active.promisedMinutes))
    throw Error('Contrato ativo inválido.');
  const offers = [state.pendingTransfer, state.marketWindow?.renewal, ...(state.marketWindow?.offers ?? []),
    state.marketAfterLoan?.renewal, ...(state.marketAfterLoan?.offers ?? [])];
  for (const offer of offers) {
    if (!offer) continue;
    if (!validDates(offer.startsAt, offer.endsAt) || !money(offer.signingBonus) || !money(offer.monthlyBudget) || !percentage(offer.promisedMinutes))
      throw Error('Proposta contratual inválida.');
  }
}
