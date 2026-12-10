import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false } });
try {
  const { clubs } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, prepareMarketWindow, searchMarketOffers, mulberry32 } = await vite.ssrLoadModule('/game/engine.ts');
  const { acceptRenewal, careerStints, negotiateOffer, offerNegotiated } = await vite.ssrLoadModule('/game/career-history.ts');
  const {
    activateContract, assuredClubAppearance, contractEnd, contractSalarySegment, datedContract,
    resumeLoanParent, scheduleDatedTransfer, validateCareerContracts, currentMarketOffer, contractOfferDates,
  } = await vite.ssrLoadModule('/game/contracts.ts');
  const { advanceCareerCalendar, calendarPlayerPerformance, enterDatedSeason, transferWithinCalendar } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { proratedMonthlySalary } = await vite.ssrLoadModule('/game/calendar-budget.ts');
  const { applySeasonClubHonours, datedLeagueTrophies } = await vite.ssrLoadModule('/game/season-honours.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const reload = (state) => decodeSave(JSON.stringify({ version: 8, career: state })).career;

  const player = { id: 'contract-athlete', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: 'flamengo', attributes: baseAttributes(),
    salary: 30_000, marketValue: 800_000, form: 80, fame: 0, games: 0, goals: 0, assists: 0,
    cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { flamengo: 95 } };
  const initial = { seed: 42, season: 2026, saveVersion: 8, player, history: [],
    clubHistory: [{ clubId: 'flamengo', titles: [] }], currentCompetition: 'Brasileirão', mode: 'normal', balance: 400_000,
    contract: { clubId: 'flamengo', monthlySalary: 30_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 75 },
    leagueAssignments: Object.fromEntries(clubs.map((club) => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, originCountry: 'Brasil', highestOvr: 65,
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] } };
  const stored = { ...initial, marketWindow: prepareMarketWindow(initial) };
  const market = searchMarketOffers(stored, 'Grécia');
  assert.ok(market.offers.length <= 6);
  assert.equal(market.seed, stored.marketWindow.seed);
  assert.deepEqual(searchMarketOffers(reload(stored), 'Grécia'), market);
  assert.equal(searchMarketOffers({ ...stored, marketWindow: market }, 'Brasil'), market, 'a generated window cannot be rerolled');
  for (const offer of market.offers) {
    assert.ok(offer.monthlySalary > 0);
    assert.equal(offer.endsAt, contractEnd(offer.startsAt, offer.seasons));
    assert.ok(offer.monthlySalary * 12 + offer.signingBonus <= offer.monthlyBudget * 12);
    assert.ok(offer.promisedMinutes > 0);
  }
  const offer = market.offers[0];
  const unnegotiated = reload({ ...stored, marketWindow: market });
  const negotiation = negotiateOffer(unnegotiated, offer.clubId, mulberry32(1), 'minutes').state;
  assert.deepEqual(negotiation, negotiateOffer(unnegotiated, offer.clubId, mulberry32(999), 'minutes').state);
  assert.ok(offerNegotiated(negotiation, offer));
  assert.equal(negotiateOffer(reload(negotiation), offer.clubId, mulberry32(9), 'role').state.negotiatedOffers.length, 1);

  const noCandidates = { ...initial, player: { ...player, clubId: 'barcelona' },
    contract: { ...initial.contract, clubId: 'barcelona', seasonsRemaining: 0 },
    leagueAssignments: Object.fromEntries(clubs.map((club) => [club.id, club.id === 'barcelona' ? club.leagueId : 'eng-l2'])) };
  const empty = searchMarketOffers({ ...noCandidates, marketWindow: prepareMarketWindow(noCandidates) }, 'Brasil');
  assert.deepEqual(empty.offers, []);
  const renewed = acceptRenewal({ ...noCandidates, marketWindow: empty }, empty.renewal);
  assert.equal(renewed.contract.clubId, 'barcelona');
  assert.ok(renewed.contract.monthlySalary > 0 && renewed.contract.seasonsRemaining > 0);
  assert.equal(acceptRenewal(renewed, empty.renewal), renewed);

  const dated = enterDatedSeason(initial);
  const at = (state, date) => ({ ...state, datedSeason: { ...state.datedSeason,
    calendar: { ...state.datedSeason.calendar, currentDate: date } } });
  const proposal = { clubId: clubs.find((club) => club.name === 'Fluminense').id, monthlySalary: 60_000, signingBonus: 5000, seasons: 2,
    role: 'titular', expectedMinutes: 75, promisedMinutes: 80, idolatryChange: -18, kind: 'transfer', offerId: 'junior-window' };
  const expiring = { ...proposal, startsAt: '2026-06-15', expiresAt: '2026-06-10' };
  const openWindow = { ...market, offers: [expiring] };
  const lastDay = reload({ ...at(dated, '2026-06-10'), marketWindow: openWindow });
  const confirmedOffer = currentMarketOffer(lastDay, expiring);
  assert.deepEqual(confirmedOffer, expiring, 'deadline is inclusive and persists after reload');
  assert.deepEqual(contractOfferDates(lastDay, confirmedOffer), { startsAt: '2026-06-15', endsAt: '2028-06-15' });
  const expired = at(lastDay, '2026-06-11');
  assert.throws(() => currentMarketOffer(expired, expiring), /expirou/);
  assert.throws(() => scheduleDatedTransfer(expired, expiring), /expirou/);
  assert.equal(negotiateOffer(expired, expiring.clubId, mulberry32(1), 'minutes').state, expired);
  assert.throws(() => currentMarketOffer({ ...lastDay, marketWindow: { ...openWindow, season: 2025 } }, expiring), /janela.*expirou/i);
  assert.throws(() => reload({ ...lastDay, marketWindow: { ...openWindow, offers: [{ ...expiring, expiresAt: '2026-02-30' }] } }));

  const signed = scheduleDatedTransfer(at(dated, '2026-06-10'), proposal, '2026-06-15');
  assert.equal(signed.player.clubId, 'flamengo');
  assert.equal(signed.pendingTransfer.startsAt, '2026-06-15');
  assert.equal(signed.balance, initial.balance);
  const dayBefore = at(reload(signed), '2026-06-14');
  const moved = transferWithinCalendar(dayBefore, signed.pendingTransfer);
  assert.equal(moved.player.clubId, proposal.clubId);
  assert.equal(moved.player.clubIdolatry.flamengo, 77);
  assert.equal(moved.clubMilestones.flamengo, 95);
  assert.ok(moved.player.judasAt.includes('flamengo'));
  assert.deepEqual(moved.datedSeason.attention, dated.datedSeason.attention);
  assert.equal(moved.datedSeason.clubStints.at(-2).end, moved.datedSeason.clubStints.at(-1).start);
  assert.equal(moved.datedSeason.clubStints.at(-1).contractId, moved.contract.id);
  assert.equal(proratedMonthlySalary('2026-06', moved.datedSeason.monthly.salarySegments), 46_000);
  assert.equal(moved.balance, initial.balance + 5000);
  assert.equal(reload(moved).walletEntries.filter((entry) => entry.kind === 'signing-bonus').length, 1);
  const minimal = (state) => ({ ...state, datedSeason: { ...state.datedSeason, eventPlan: [],
    calendar: { ...state.datedSeason.calendar, editions: [] } } });
  const beforeSwitch = advanceCareerCalendar(minimal(reload(signed)), 'before-switch').state;
  assert.equal(beforeSwitch.datedSeason.calendar.currentDate, '2026-06-14');
  assert.equal(beforeSwitch.player.clubId, 'flamengo');
  const afterSwitch = advanceCareerCalendar(reload(beforeSwitch), 'at-switch').state;
  assert.equal(afterSwitch.player.clubId, proposal.clubId);
  assert.equal(afterSwitch.datedSeason.calendar.season.id, beforeSwitch.datedSeason.calendar.season.id);
  assert.equal(afterSwitch.datedSeason.clubStints.at(-1).start, '2026-06-15');
  assert.equal(afterSwitch.walletEntries.filter((entry) => entry.kind === 'signing-bonus').length, 1);
  const titleEdition = { id: 'edition:fixture-test', competitionId: 'bra-a', format: 'league',
    status: 'complete', winnerId: 'flamengo', start: '2026-01-01', fixtures: [{ date: '2026-06-14' }] };
  const trophies = datedLeagueTrophies({ ...moved.datedSeason,
    calendar: { ...moved.datedSeason.calendar, editions: [titleEdition] } });
  assert.deepEqual(trophies.map((trophy) => trophy.clubId), ['flamengo']);
  const performance = {
    flamengo: { games: 12, goals: 9, assists: 0, cleanSheets: 0 },
    [proposal.clubId]: { games: 6, goals: 0, assists: 0, cleanSheets: 0 },
  };
  const honours = applySeasonClubHonours(moved, moved.clubHistory, performance, trophies);
  assert.deepEqual(applySeasonClubHonours(moved, moved.clubHistory, performance, [...trophies, ...trophies]), honours);
  assert.equal(honours.idolatry.flamengo, 88);
  assert.equal(honours.milestones.flamengo, 95);
  assert.equal(honours.clubHonors[proposal.clubId], undefined);
  assert.equal(moved.player.clubIdolatry.flamengo, 77);
  assert.equal(activateContract(moved, proposal, '2026-06-15'), moved);
  assert.equal(assuredClubAppearance(moved.contract, 4, 3), true);
  assert.equal(assuredClubAppearance(moved.contract, 4, 4), false);
  assert.equal(datedContract(initial, '2026-01-01').contract.promisedMinutes, undefined);
  assert.equal(proratedMonthlySalary('2026-06', [contractSalarySegment({
    ...moved.contract, endsAt: '2026-06-20',
  }, '2026-06-15')]), 10_000, 'contract end stops salary on the exclusive date');
  validateCareerContracts(moved);

  const loan = transferWithinCalendar(at(dated, '2026-06-14'), {
    ...proposal, offerId: 'loan-window', kind: 'loan', seasons: 1, signingBonus: 0, idolatryChange: 0,
  });
  assert.ok(!loan.player.judasAt.includes('flamengo'));
  const returned = resumeLoanParent({ ...loan, season: 2027, datedSeason: undefined }, '2027-01-01');
  assert.equal(returned.player.clubId, 'flamengo');
  assert.equal(returned.contract.monthlySalary, initial.contract.monthlySalary);
  assert.equal(returned.loan, undefined);

  const split = careerStints([{ season: 2026, clubId: 'fluminense', nationalTeamTitle: 'Copa do Mundo',
    clubPerformance: {
      flamengo: { games: 14, goals: 7, assists: 3, cleanSheets: 0, titles: ['Estadual'] },
      fluminense: { games: 12, goals: 8, assists: 2, cleanSheets: 0, titles: [] },
    } }]);
  assert.deepEqual(split.map((stint) => [stint.clubId, stint.games, stint.goals, stint.titles]),
    [['flamengo', 14, 7, ['Estadual']], ['fluminense', 12, 8, []]]);
  const movedCalendar = moved.datedSeason;
  const [oldClub, newClub] = movedCalendar.clubStints.slice(-2);
  const stints = [oldClub, { ...newClub, end: '2026-09-01' },
    { ...oldClub, id: 'return-stint', start: '2026-09-01', end: undefined }];
  const fixtures = stints.map((stint, index) => ({
    id: `return-test:${index}`, date: stint.start, homeId: stint.clubId, awayId: 'palmeiras',
    status: 'complete', score: { home: 2, away: 0 },
  }));
  const returnPerformance = calendarPlayerPerformance({ ...movedCalendar, clubStints: stints, momentResults: [],
    calendar: { ...movedCalendar.calendar, editions: [{ ...movedCalendar.calendar.editions[0], fixtures }] },
    fixtureAppearances: Object.fromEntries(fixtures.map((fixture) => [fixture.id, { played: true }])) }, moved);
  assert.deepEqual(returnPerformance.stintPerformance.map((stint) => [stint.clubId, stint.games]),
    [[oldClub.clubId, 1], [newClub.clubId, 1], [oldClub.clubId, 1]]);
  assert.equal(returnPerformance.clubPerformance[oldClub.clubId].games, 2);
  console.log('Market: fixed offers, renewal fallback, assurance, June transfer salary, signing bonus, loan return and club history passed.');
} finally {
  await vite.close();
}
