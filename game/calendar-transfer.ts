import { clubs, competitions, clubDivisionFor } from './catalog';
import { advanceCalendarToDate, createClubStint } from './calendar-fixtures';
import type { DatedSeasonState } from './calendar-career';
import { applyClubMove, changeSalarySegments, contractDay, datedContract, inSeasonTransferDate } from './contracts';
import type { CareerState, ContractOffer } from './types';

/** A signed transfer applies between the final day at the old club and the first day at the new club. */
export function activateDatedTransfer(state: CareerState, offer: ContractOffer,
  buildDestination: (career: CareerState) => DatedSeasonState,
  strengths: (career: CareerState) => Record<string, number>): CareerState {
  const dated = state.datedSeason;
  if (!dated) throw Error('Temporada datada não iniciada.');
  if (dated.pendingFixtureId || dated.pendingEventId) throw Error('Resolva a decisão antes da transferência.');
  if (offer.clubId === state.player.clubId) return state;
  const target = clubs.find((club) => club.id === offer.clubId);
  const league = target && competitions.find((competition) => competition.id === clubDivisionFor(target, state.leagueAssignments));
  if (!target || !league) throw Error('Clube ou liga fora do catálogo.');
  const effective = inSeasonTransferDate(state, offer.clubId, offer.startsAt);
  if (!effective || effective !== contractDay(dated.calendar.currentDate, 1)) throw Error('A troca de clube ainda não está em vigor.');

  const before = datedContract(state, dated.clubStints.find((stint) => !stint.end)?.start ?? dated.calendar.season.startDate);
  const moved = applyClubMove(before, offer, effective);
  if (moved === before) return state;
  const newStint = createClubStint(`stint:${dated.calendar.season.id}:${target.id}:${effective}`, target.id,
    moved.contract.id!, effective);
  const clubStints = dated.clubStints.map((stint) => !stint.end ? { ...stint, end: effective } : stint).concat(newStint);
  const dateState = moved.datedSeason!;
  const next = { ...moved, clubStints, currentCompetition: league.name };
  const destination = buildDestination({ ...next, datedSeason: undefined });
  const neutralStrengths = strengths(moved);
  const caughtUp = advanceCalendarToDate(destination.calendar, dated.calendar.currentDate, neutralStrengths);
  const known = new Set(dated.calendar.editions.map((edition) => edition.id));
  const editions = [...dated.calendar.editions, ...caughtUp.calendar.editions.filter((edition) => !known.has(edition.id))];
  return { ...next, datedSeason: { ...dateState, calendar: { ...dated.calendar, editions }, clubStints,
    monthly: { ...dateState.monthly, monthlySalary: moved.contract.monthlySalary,
      salarySegments: changeSalarySegments(before, moved.contract, effective) } } };
}

export function pendingInSeasonTransfer(state: CareerState) {
  const transfer = state.pendingTransfer;
  return transfer?.startsAt && inSeasonTransferDate(state, transfer.clubId, transfer.startsAt) ? transfer : undefined;
}
