import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { clubs, competitions } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr, simulateSeason } = await vite.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason, advanceCareerCalendar, resolveCalendarCareerEvent, resolveCareerCalendarFinal, calendarLeagueTables, calendarCampaigns, calendarPlayerPerformance, transferWithinCalendar } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const { ensureSocialLife } = await vite.ssrLoadModule('/game/social-life.ts');
  const answerFor = (state, eventId) => {
    const plan = state.datedSeason.eventPlan.find((item) => item.id === eventId);
    return plan?.kind === 'social' ? ensureSocialLife(state.socialLife, state.seed, state.datedSeason.calendar.season.id, plan.date).people[0].preference : undefined;
  };
  const makeState = (clubId, seed) => {
    const club = clubs.find((entry) => entry.id === clubId);
    assert.ok(club, clubId);
    const player = { id: `calendar-player:${seed}`, name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
      preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId, attributes: baseAttributes(),
      form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
      saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [clubId]: 18 } };
    return { seed, season: 2026, saveVersion: 8, player, history: [], clubHistory: [{ clubId, titles: [] }],
      currentCompetition: competitions.find((entry) => entry.id === club.leagueId)?.name ?? 'Liga', mode: 'normal',
      balance: 0, contract: { clubId, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
      leagueAssignments: Object.fromEntries(clubs.map((entry) => [entry.id, entry.leagueId])), leagueTables: {},
      shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
      nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country,
      highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
      competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  };
  const run = (clubId, seed, winFinal, verifySave = true) => {
    let state = enterDatedSeason(makeState(clubId, seed));
    assert.ok(state.datedSeason?.calendar.editions.length, 'editions initialized');
    let finished = false, steps = 0, playable = 0;
    while (!finished && steps++ < 35) {
      const commandId = `advance:${steps}`;
      const next = advanceCareerCalendar(state, commandId);
      state = next.state;
      if (verifySave) {
        const saved = decodeSave(JSON.stringify({ version: 8, career: state }));
        assert.equal(saved.career.datedSeason.calendar.currentDate, state.datedSeason.calendar.currentDate);
      }
      if (next.pendingFixture) {
        playable++;
        assert.equal(state.datedSeason.pendingMoment?.fixtureId, next.pendingFixture.id, 'moment saved before gesture');
        const again = advanceCareerCalendar(state, commandId);
        assert.equal(again.state.datedSeason.pendingFixtureId, next.pendingFixture.id, 'reload retains decision');
        state = resolveCareerCalendarFinal(state, next.pendingFixture.id, winFinal);
        const result = state.datedSeason.momentResults.at(-1);
        const playedFixture = state.datedSeason.calendar.editions.flatMap((edition) => edition.fixtures)
          .find((fixture) => fixture.id === next.pendingFixture.id);
        assert.equal(result.finalScore.home, playedFixture.score.home);
        assert.equal(result.finalScore.away, playedFixture.score.away);
        assert.equal(result.playerStats.goals <= result.scoreDelta.home + result.scoreDelta.away, true);
        assert.equal(decodeSave(JSON.stringify({ version: 8, career: state })).career.datedSeason.momentResults.at(-1).momentId, result.momentId);
        assert.throws(() => resolveCareerCalendarFinal(state, next.pendingFixture.id, winFinal), /pendente/,
          'double completion cannot award again');
      }
      if (next.pendingEvent) state = resolveCalendarCareerEvent(state, next.pendingEvent.id, 0, answerFor(state, next.pendingEvent.id));
      finished = next.finished;
    }
    assert.ok(finished, 'season closes by date');
    const dated = state.datedSeason;
    assert.equal(dated.monthly.processedMonths.length, 12, 'each month closes once');
    assert.equal(dated.monthly.ledger.filter((entry) => entry.kind === 'salary').length, 12, 'salary once monthly');
    assert.equal(state.player.age, 24, 'birthday exactly once');
    assert.equal(dated.attention.used.social.length, 1, 'one social scene');
    assert.equal(state.socialLife?.people[0].history.length, 1, 'same social scene records one encounter');
    assert.equal(decodeSave(JSON.stringify({ version: 8, career: state })).career.socialLife.people[0].id,
      state.socialLife.people[0].id, 'social identity survives save validation');
    assert.ok(dated.attention.used.dilemma.length <= 2, 'dilemma cap');
    assert.ok(dated.attention.used.sport.length <= 3, 'sports budget');
    const tables = calendarLeagueTables(dated);
    const campaigns = calendarCampaigns(dated, state.player.clubId);
    for (const campaign of campaigns) {
      if (campaign.status === 'eliminated') assert.equal(campaign.matches.at(-1)?.result, 'lost');
      if (campaign.status === 'champion') assert.equal(campaign.matches.at(-1)?.phase, 'final');
    }
    const snapshot = { tables, campaigns, balance: dated.monthly.wallet, ...calendarPlayerPerformance(dated, state),
      salaryPaid: dated.monthly.ledger.filter((entry) => entry.kind === 'salary').reduce((sum, entry) => sum + entry.amount, 0) };
    const outcome = simulateSeason(state, snapshot);
    assert.equal(outcome.state.history.length, 1);
    assert.equal(outcome.state.monthlyLedger.filter((entry) => entry.kind === 'salary').length, 12);
    assert.equal(new Set(outcome.state.monthlyLedger.map((entry) => entry.id)).size, outcome.state.monthlyLedger.length);
    assert.equal(outcome.state.balance >= snapshot.balance, true);
    assert.equal(outcome.result.leaguePoints, tables[outcome.result.leagueId]?.entries.find((entry) => entry.clubId === state.player.clubId)?.points);
    assert.equal(outcome.result.games, snapshot.playerGames, 'games derive from fixtures');
    assert.equal(outcome.result.goals, snapshot.playerGoals, 'goals derive from fixtures');
    assert.equal(outcome.state.datedSeason, undefined);
    return { steps, playable, campaigns: campaigns.length, eliminated: campaigns.filter((item) => item.status === 'eliminated').length, champions: campaigns.filter((item) => item.status === 'champion').length };
  };
  const first = run(clubs.find((club) => club.name === 'Chapecoense').id, 104, false);
  let championSeed;
  for (let seed = 1; seed <= 60 && !championSeed; seed++) {
    if (run('flamengo', seed, true, false).champions > 0) championSeed = seed;
  }
  assert.ok(championSeed, 'seeded champion scenario found');
  const second = run('flamengo', championSeed, true);
  const european = run('liverpool', 17, false);
  assert.ok(first.eliminated > 0, 'elimination path observed');
  assert.ok(second.champions > 0, 'champion path observed');
  let moved = enterDatedSeason(makeState('flamengo', championSeed));
  let transferSteps = 0;
  while (!moved.datedSeason.monthly.processedMonths.includes('2026-06') && transferSteps++ < 20) {
    const step = advanceCareerCalendar(moved, `before-transfer:${transferSteps}`);
    moved = step.state;
    if (step.pendingFixture) moved = resolveCareerCalendarFinal(moved, step.pendingFixture.id, true);
    if (step.pendingEvent) moved = resolveCalendarCareerEvent(moved, step.pendingEvent.id, 0, answerFor(moved, step.pendingEvent.id));
  }
  assert.ok(moved.datedSeason.monthly.processedMonths.includes('2026-06'), 'June finished before transfer');
  const titlesBeforeTransfer = calendarCampaigns(moved.datedSeason, 'flamengo')
    .filter((campaign) => campaign.status === 'champion');
  assert.ok(titlesBeforeTransfer.length > 0, 'player wins a title before leaving Flamengo');
  const oldBudget = structuredClone(moved.datedSeason.attention);
  const oldLedger = structuredClone(moved.datedSeason.monthly.ledger);
  moved = transferWithinCalendar(moved, { clubId: 'boca', monthlySalary: 80_000, seasons: 3,
    role: 'titular', expectedMinutes: 70, idolatryChange: 0, kind: 'transfer' });
  assert.equal(moved.player.clubId, 'boca');
  assert.equal(moved.datedSeason.clubStints.length, 2);
  assert.equal(moved.datedSeason.clubStints[0].end, '2026-07-01');
  assert.equal(moved.datedSeason.clubStints[1].start, '2026-07-01');
  assert.deepEqual(moved.datedSeason.attention, oldBudget, 'transfer preserves annual attention');
  assert.deepEqual(moved.datedSeason.monthly.ledger, oldLedger, 'transfer preserves past salary');
  assert.ok(moved.datedSeason.calendar.editions.some((edition) => edition.competitionId === 'arg-lp'), 'new league joins calendar');
  assert.equal(decodeSave(JSON.stringify({ version: 8, career: moved })).career.player.clubId, 'boca');
  let movedDone = false;
  while (!movedDone && transferSteps++ < 40) {
    const step = advanceCareerCalendar(moved, `after-transfer:${transferSteps}`);
    moved = step.state;
    if (step.pendingFixture) moved = resolveCareerCalendarFinal(moved, step.pendingFixture.id, false);
    if (step.pendingEvent) moved = resolveCalendarCareerEvent(moved, step.pendingEvent.id, 0, answerFor(moved, step.pendingEvent.id));
    movedDone = step.finished;
  }
  assert.ok(movedDone, 'transferred career finishes');
  const salaries = moved.datedSeason.monthly.ledger.filter((entry) => entry.kind === 'salary');
  assert.deepEqual(salaries.map((entry) => entry.amount), [
    ...Array(6).fill(40_000), ...Array(6).fill(80_000),
  ], 'salaries follow old and new contracts once per month');
  assert.equal(moved.datedSeason.attention.used.social.length, 1);
  assert.equal(decodeSave(JSON.stringify({ version: 8, career: moved })).career.datedSeason.clubStints.length, 2);
  const settledPerformance = calendarPlayerPerformance(moved.datedSeason, moved);
  const changedContract = { ...moved, contract: { ...moved.contract, role: 'promessa', expectedMinutes: 0 },
    player: { ...moved.player, injuries: 9 } };
  assert.deepEqual(calendarPlayerPerformance(moved.datedSeason, changedContract), settledPerformance,
    'past minutes and statistics cannot change after a later contract or injury');
  const transferCampaigns = calendarCampaigns(moved.datedSeason, moved.player.clubId);
  assert.ok(titlesBeforeTransfer.every((title) => transferCampaigns.some((campaign) =>
    campaign.competitionId === title.competitionId && campaign.clubId === 'flamengo' && campaign.status === 'champion')));
  const transferredSnapshot = { tables: calendarLeagueTables(moved.datedSeason), campaigns: transferCampaigns,
    balance: moved.datedSeason.monthly.wallet, ...calendarPlayerPerformance(moved.datedSeason, moved),
    salaryPaid: salaries.reduce((sum, entry) => sum + entry.amount, 0) };
  const transferredYear = simulateSeason(moved, transferredSnapshot);
  assert.ok(transferredYear.state.clubHistory.find((entry) => entry.clubId === 'flamengo').titles
    .includes(titlesBeforeTransfer[0].competitionName), 'pre-transfer trophy stays with original club');
  const corrupt = structuredClone(moved);
  corrupt.datedSeason.calendar.editions[0].fixtures[0].homeId = corrupt.datedSeason.calendar.editions[0].fixtures[0].awayId;
  assert.throws(() => decodeSave(JSON.stringify({ version: 8, career: corrupt })), /Save incompatível/,
    'corrupt fixture rejected at import');
  const duplicateSalary = structuredClone(moved);
  duplicateSalary.datedSeason.monthly.salarySegments[1].startsAt = '2026-06-30';
  assert.throws(() => decodeSave(JSON.stringify({ version: 8, career: duplicateSalary })), /Histórico salarial/,
    'overlapping transfer salaries rejected at import');
  const offerTo = (clubId) => ({ clubId, monthlySalary: 80_000, seasons: 3,
    role: 'titular', expectedMinutes: 70, idolatryChange: 0, kind: 'transfer' });
  const euroToBrazil = enterDatedSeason({ ...makeState('liverpool', 9), season: 2027, player: {
    ...makeState('liverpool', 9).player, age: 24 }, lastCalendarDate: '2026-06-30',
    pendingTransfer: offerTo('flamengo') });
  assert.equal(euroToBrazil.datedSeason.calendar.season.startDate, '2027-01-01');
  assert.equal(euroToBrazil.datedSeason.calendar.currentDate, '2027-01-01');
  assert.deepEqual(euroToBrazil.monthlyLedger.map((entry) => entry.monthId),
    ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.equal(euroToBrazil.balance, 240_000, 'six gap months paid by origin contract');
  assert.equal(euroToBrazil.player.clubId, 'flamengo');
  assert.equal(decodeSave(JSON.stringify({ version: 8, career: euroToBrazil })).career.balance, 240_000);
  let brazilToEuro = enterDatedSeason({ ...makeState('flamengo', 9), season: 2027,
    player: { ...makeState('flamengo', 9).player, age: 24 }, lastCalendarDate: '2026-12-31',
    pendingTransfer: offerTo('liverpool') });
  assert.equal(brazilToEuro.datedSeason.calendar.season.startDate, '2026-07-01');
  assert.equal(brazilToEuro.datedSeason.calendar.currentDate, '2027-01-01', 'no rewind to July');
  assert.equal(brazilToEuro.datedSeason.clubStints[0].start, '2027-01-01');
  assert.ok(brazilToEuro.datedSeason.calendar.editions.some((edition) =>
    edition.fixtures.some((fixture) => fixture.date < '2027-01-01' && fixture.status === 'complete')),
  'pre-arrival fixtures resolved without the player');
  assert.equal(decodeSave(JSON.stringify({ version: 8, career: brazilToEuro })).career.datedSeason.calendar.currentDate, '2027-01-01');
  let shortDone = false, shortSteps = 0;
  while (!shortDone && shortSteps++ < 15) {
    const step = advanceCareerCalendar(brazilToEuro, `short:${shortSteps}`);
    brazilToEuro = step.state;
    if (step.pendingFixture) brazilToEuro = resolveCareerCalendarFinal(brazilToEuro, step.pendingFixture.id, false);
    if (step.pendingEvent) brazilToEuro = resolveCalendarCareerEvent(brazilToEuro, step.pendingEvent.id, 0, answerFor(brazilToEuro, step.pendingEvent.id));
    shortDone = step.finished;
  }
  assert.ok(shortDone);
  assert.equal(brazilToEuro.datedSeason.monthly.processedMonths.length, 6);
  assert.equal(brazilToEuro.player.age, 24, 'no birthday in January–June');
  const shortSnapshot = { tables: calendarLeagueTables(brazilToEuro.datedSeason),
    campaigns: calendarCampaigns(brazilToEuro.datedSeason, brazilToEuro.player.clubId),
    balance: brazilToEuro.datedSeason.monthly.wallet,
    salaryPaid: brazilToEuro.datedSeason.monthly.ledger.filter((entry) => entry.kind === 'salary')
      .reduce((sum, entry) => sum + entry.amount, 0),
    ...calendarPlayerPerformance(brazilToEuro.datedSeason, brazilToEuro) };
  assert.equal(simulateSeason(brazilToEuro, shortSnapshot).state.player.age, 24,
    'partial European season does not add a fictional birthday');
  console.log('Calendar career integration passed:', { first, second, european, championSeed, transfer: 'Flamengo → Boca in July' });
} finally { await vite.close(); }
