import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { clubs, competitions } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr, simulateSeason } = await vite.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason, advanceCareerCalendar, careerMoment, resolveCalendarCareerEvent, resolveCareerCalendarFinal, resolveCareerCalendarSpecialFinal, calendarLeagueTables, calendarCampaigns, calendarPlayerPerformance, transferWithinCalendar } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const { ensureSocialLife } = await vite.ssrLoadModule('/game/social-life.ts');
  const answerFor = (state, eventId) => {
    const plan = state.datedSeason.eventPlan.find((item) => item.id === eventId);
    return plan?.kind === 'social' ? ensureSocialLife(state.socialLife, state.seed, state.datedSeason.calendar.season.id, plan.date).people[0].preference : undefined;
  };
  const resolvePlayable = (state, fixture, won) => {
    const moment = state.datedSeason?.pendingMoment;
    if (moment?.mode !== 'special3d') return resolveCareerCalendarFinal(state, fixture.id, won);
    const outcome = won ? state.player.position === 'GOL' ? 'keeperCatch' : 'goal'
      : state.player.position === 'GOL' ? 'keeperMiss' : 'wide';
    const result = { version: 1, momentId: moment.id, fixtureId: fixture.id, attemptsUsed: 1,
      actionResults: [outcome], scoreDelta: { home: outcome === 'goal' ? 1 : 0, away: 0 }, outcome,
      completedAt: `${fixture.date}T23:59:00.000Z`, ...(outcome === 'goal' ? { scorerId: state.player.id } : {}) };
    assert.throws(() => resolveCareerCalendarFinal(state, fixture.id, won), /cena 3D/);
    assert.throws(() => resolveCareerCalendarSpecialFinal(state, { ...result, attemptsUsed: 3 }), /inválido/);
    return resolveCareerCalendarSpecialFinal(state, result);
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
  {
    const initial = enterDatedSeason(makeState(clubs[0].id, 711));
    const ids = Array.from({ length: 128 }, (_, index) => `previous:${index}`);
    const longSeason = { ...initial, datedSeason: { ...initial.datedSeason, processedCommandIds: ids } };
    const advanced = advanceCareerCalendar(longSeason, 'advance:129');
    assert.equal(advanced.state.datedSeason.processedCommandIds.length, 129, 'processed command history is never silently truncated');
    assert.equal(advanced.state.datedSeason.processedCommandIds[0], ids[0]);
    assert.strictEqual(advanceCareerCalendar(advanced.state, 'advance:129').state, advanced.state, 'replayed command remains idempotent');
    assert.equal(decodeSave(JSON.stringify({ version: 8, career: advanced.state })).career.datedSeason.processedCommandIds.length, 129);
  }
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
        state = resolvePlayable(state, next.pendingFixture, winFinal);
        const result = state.datedSeason.momentResults.at(-1);
        const playedFixture = state.datedSeason.calendar.editions.flatMap((edition) => edition.fixtures)
          .find((fixture) => fixture.id === next.pendingFixture.id);
        assert.equal(result.finalScore.home, playedFixture.score.home);
        assert.equal(result.finalScore.away, playedFixture.score.away);
        assert.equal(result.playerStats.goals <= result.scoreDelta.home + result.scoreDelta.away, true);
        assert.equal(decodeSave(JSON.stringify({ version: 8, career: state })).career.datedSeason.momentResults.at(-1).momentId, result.momentId);
        if (result.gameId === 'normal-minigame') {
          assert.strictEqual(resolveCareerCalendarFinal(state, next.pendingFixture.id, winFinal), state, 'identical completion is idempotent');
          assert.throws(() => resolveCareerCalendarFinal(state, next.pendingFixture.id, !winFinal), /outro resultado/, 'conflicting completion is rejected');
          const restored = decodeSave(JSON.stringify({ version: 8, career: state })).career;
          assert.strictEqual(resolveCareerCalendarFinal(restored, next.pendingFixture.id, winFinal), restored, 'normal completion remains idempotent after reload');
        } else assert.throws(() => resolveCareerCalendarFinal(state, next.pendingFixture.id, winFinal), /outro resultado/, '3D outcome cannot be replaced by a normal minigame');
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
  const prepareJuneTransfer = (seed) => {
    let state = enterDatedSeason(makeState('flamengo', seed));
    let steps = 0;
    while (!state.datedSeason.monthly.processedMonths.includes('2026-06') && steps++ < 20) {
      const step = advanceCareerCalendar(state, `before-transfer:${steps}`);
      state = step.state;
      if (step.pendingFixture) state = resolvePlayable(state, step.pendingFixture, true);
      if (step.pendingEvent) state = resolveCalendarCareerEvent(state, step.pendingEvent.id, 0, answerFor(state, step.pendingEvent.id));
    }
    assert.ok(state.datedSeason.monthly.processedMonths.includes('2026-06'), 'June finished before transfer');
    const titles = calendarCampaigns(state.datedSeason, 'flamengo').filter((campaign) => campaign.status === 'champion');
    return { state, steps, titles };
  };
  // An annual champion can win in December. This scenario needs a title by June.
  let transferScenario = prepareJuneTransfer(championSeed);
  for (let seed = 1; seed <= 20 && !transferScenario.titles.length; seed++) {
    if (seed !== championSeed) transferScenario = prepareJuneTransfer(seed);
  }
  let { state: moved, steps: transferSteps } = transferScenario;
  const titlesBeforeTransfer = transferScenario.titles;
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
    if (step.pendingFixture) moved = resolvePlayable(moved, step.pendingFixture, false);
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
    if (step.pendingFixture) brazilToEuro = resolvePlayable(brazilToEuro, step.pendingFixture, false);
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
  const { planChild, arriveChild } = await vite.ssrLoadModule('/game/family-life.ts');
  const { emptyFamilyLife } = await vite.ssrLoadModule('/game/family-life.ts');
  const familyPlan = planChild(emptyFamilyLife(), { actionId: 'family:scheduled', careerSeed: 104,
    seasonId: 'season:2025', date: '2025-04-15', kind: 'gestation', playerId: 'calendar-player:104',
    playerAge: 23, partnerId: 'npc:104:friend', partnerAge: 24 });
  let familyCareer = enterDatedSeason({ ...makeState(clubs.find((club) => club.name === 'Chapecoense').id, 104),
    socialLife: { version: 1, people: [], resolvedEventIds: [], family: familyPlan } });
  let familyArrival;
  for (let index = 0; index < 12; index++) {
    const step = advanceCareerCalendar(familyCareer, `family:advance:${index}`);
    familyCareer = step.state;
    if (step.pendingFixture) familyCareer = resolvePlayable(familyCareer, step.pendingFixture, false);
    if (step.pendingFamilyPlanId) { familyArrival = step.pendingFamilyPlanId; break; }
  }
  assert.equal(familyArrival, familyPlan.plans[0].id, 'arrival pauses the calendar');
  assert.equal(familyCareer.datedSeason.calendar.currentDate, '2026-01-15', 'arrival happens on its civil date');
  assert.equal(familyCareer.datedSeason.monthly.processedMonths.includes('2026-01'), false,
    'birth precedes the monthly close');
  const arrivedFamily = arriveChild(familyCareer.socialLife.family, { actionId: 'arrival:scheduled',
    planId: familyArrival, date: '2026-01-15', name: 'Lia' });
  familyCareer = { ...familyCareer, socialLife: { ...familyCareer.socialLife, family: arrivedFamily } };
  assert.equal(decodeSave(JSON.stringify({ version: 8, career: familyCareer })).career.socialLife.family.children.length, 1);
  const { createCompetitionEdition } = await vite.ssrLoadModule('/game/calendar-fixtures.ts');
  const { createMatchMoment } = await vite.ssrLoadModule('/game/match-moments.ts');
  const flamengo = clubs.find((club) => club.name === 'Flamengo');
  const river = clubs.find((club) => club.name === 'River Plate');
  assert.ok(flamengo && river);
  for (const position of ['ATA', 'GOL']) {
    const seed = position === 'ATA' ? 411 : 412;
    let special = enterDatedSeason({ ...makeState(flamengo.id, seed),
      player: { ...makeState(flamengo.id, seed).player, position } });
    const editionBase = createCompetitionEdition({ id: `edition:lib:special:${position}`,
      competitionId: 'lib', seasonId: special.datedSeason.calendar.season.id,
      start: '2026-05-20', end: '2026-05-24', participants: [flamengo.id, river.id],
      format: 'knockout', seed, tiePolicy: 'extraTimeAndPenalties',
      qualification: { status: 'confirmed', source: 'final elegível' } });
    const awayFixture = { ...editionBase.fixtures[0], homeId: river.id, awayId: flamengo.id };
    const edition = { ...editionBase, fixtures: [awayFixture] };
    if (position === 'GOL') {
      const extraFixture = { ...awayFixture, status: 'complete', score: { home: 0, away: 0, extraTime: { home: 1, away: 0 } } };
      const extraEdition = { ...edition, fixtures: [extraFixture], status: 'complete', winnerId: river.id,
        eliminated: { [flamengo.id]: { fixtureId: extraFixture.id, date: extraFixture.date } } };
      const extraDated = { ...special.datedSeason, calendar: { ...special.datedSeason.calendar, editions: [extraEdition] },
        fixtureAppearances: { [extraFixture.id]: { clubId: flamengo.id, played: true, role: 'titular', expectedMinutes: 72, injured: false } } };
      assert.equal(calendarPlayerPerformance(extraDated, special).playerCleanSheets, 0, 'goal conceded in extra time prevents a clean sheet');
      const extraMatch = calendarCampaigns(extraDated, flamengo.id)[0].matches[0];
      assert.equal(extraMatch.playerGoals, 0); assert.equal(extraMatch.opponentGoals, 1);
      assert.equal(extraMatch.result, 'lost', 'campaign result and final match score agree');
      const shootout = { ...extraFixture, score: { home: 0, away: 0, extraTime: { home: 0, away: 0 }, penalties: { home: 5, away: 4 } } };
      const penaltyDated = { ...extraDated, calendar: { ...extraDated.calendar, editions: [{ ...extraEdition, fixtures: [shootout] }] } };
      assert.equal(calendarPlayerPerformance(penaltyDated, special).playerCleanSheets, 1, 'shootout kicks do not count as goals conceded');
    }
    const careerScenes = new Set();
    for (const competitionId of ['copa-br', 'lib', 'ucl', 'wc', 'cwc']) for (const phase of ['semifinal', 'final']) for (const role of ['ATA', 'MEI', 'GOL']) {
      const clubSide = competitionId === 'wc' ? 'national-BR' : flamengo.id;
      const testFixture = { ...awayFixture, id: `test:${competitionId}:${phase}:${role}`, phase, homeId: river.id, awayId: clubSide };
      const testEdition = { ...edition, competitionId, format: ['wc', 'cwc'].includes(competitionId) ? 'external' : 'knockout', fixtures: [testFixture] };
      const testCareer = { ...special, player: { ...special.player, position: role } };
      const selection = careerMoment(testFixture, testEdition, testCareer, { [clubSide]: 78, [river.id]: 76 });
      if (role !== 'GOL') careerScenes.add(selection.sceneTemplateId);
      assert.equal(careerMoment(testFixture, testEdition, testCareer, { [clubSide]: 78, [river.id]: 76 }).sceneTemplateId, selection.sceneTemplateId, 'scene choice is stable after reload');
      assert.equal(selection.mode, 'special3d', `${competitionId} ${phase} ${role} uses 3D when eligible`);
      assert.ok(role === 'GOL' ? selection.objective === 'protectLead' : ['score', 'scoreToWin', 'scoreToEqualize'].includes(selection.objective));
    }
    assert.deepEqual(careerScenes, new Set(['special3d:pass-shot', 'special3d:triangulation', 'special3d:shot-block', 'special3d:cross-header']));
    const leagueFixture = { ...awayFixture, phase: 'final' };
    assert.equal(careerMoment(leagueFixture, { ...edition, format: 'league' }, special, {}).mode, 'normal', 'league never becomes a knockout final');
    const moment = createMatchMoment({ fixture: awayFixture, edition, careerSeed: seed,
      playerId: special.player.id, playerClubId: flamengo.id, position,
      effectiveAttributesSnapshot: { ...special.player.attributes }, strengths: { [flamengo.id]: 78, [river.id]: 76 },
      minute: 90, score: { home: 0, away: 0 }, objective: position === 'GOL' ? 'protectLead' : 'scoreToWin',
      mode: 'special3d' });
    special = { ...special, datedSeason: { ...special.datedSeason,
      calendar: { ...special.datedSeason.calendar, currentDate: awayFixture.date,
        editions: [...special.datedSeason.calendar.editions, edition] },
      pendingFixtureId: awayFixture.id, pendingMoment: moment,
      fixtureAppearances: { [awayFixture.id]: { clubId: flamengo.id, played: true, role: 'titular',
        expectedMinutes: 72, injured: false } } } };
    const reloadedPending = decodeSave(JSON.stringify({ version: 8, career: special })).career;
    const outcome = position === 'GOL' ? 'keeperCatch' : 'goal';
    const sceneResult = { version: 1, momentId: moment.id, fixtureId: awayFixture.id, attemptsUsed: 1,
      actionResults: [outcome], outcome, scoreDelta: { home: position === 'ATA' ? 1 : 0, away: 0 },
      ...(position === 'ATA' ? { scorerId: special.player.id } : {}),
      completedAt: `${awayFixture.date}T23:59:00.000Z` };
    assert.throws(() => resolveCareerCalendarSpecialFinal(reloadedPending,
      { ...sceneResult, scoreDelta: { home: 2, away: 0 } }), /inválido/);
    const settled = resolveCareerCalendarSpecialFinal(reloadedPending, sceneResult);
    const result = settled.datedSeason.momentResults.at(-1);
    const fixture = settled.datedSeason.calendar.editions.find((item) => item.id === edition.id).fixtures[0];
    assert.equal(result.scoreDelta.home, 0, `${position}: player away cannot score for host`);
    assert.equal(result.scoreDelta.away, position === 'ATA' ? 1 : 0);
    assert.equal(result.playerStats.goals, position === 'ATA' ? 1 : 0);
    assert.equal(result.playerStats.saves, position === 'GOL' ? 1 : 0);
    assert.equal(fixture.score.home, result.finalScore.home);
    assert.equal(fixture.score.away, result.finalScore.away);
    assert.strictEqual(resolveCareerCalendarSpecialFinal(settled, sceneResult), settled, 'replaying the identical physical result does not award again');
    assert.throws(() => resolveCareerCalendarSpecialFinal(settled, { ...sceneResult, attemptsUsed: 2 }), /outro resultado/, 'different physical input is rejected');
    assert.throws(() => resolveCareerCalendarSpecialFinal(settled, { ...sceneResult, actionResults: ['received', outcome] }), /outro resultado/, 'different physical action history is rejected');
    const reloadedSettled = decodeSave(JSON.stringify({ version: 8, career: settled })).career;
    assert.equal(reloadedSettled.datedSeason.momentResults.filter((item) => item.fixtureId === awayFixture.id).length, 1);
    assert.strictEqual(resolveCareerCalendarSpecialFinal(reloadedSettled, sceneResult), reloadedSettled, 'same physical result remains idempotent after reload');
    const legacyResult = { ...result }; delete legacyResult.physicalResult;
    const legacySettled = { ...settled, datedSeason: { ...settled.datedSeason, momentResults: [legacyResult] } };
    assert.equal(decodeSave(JSON.stringify({ version: 8, career: legacySettled })).career.datedSeason.momentResults[0].physicalResult, undefined, 'historical results remain readable');
    assert.throws(() => resolveCareerCalendarSpecialFinal(legacySettled, sceneResult), /sem prova original/, 'old results are not replayed without their physical input');
  }
  console.log('Calendar career integration passed:', { first, second, european, championSeed, transfer: 'Flamengo → Boca in July' });
} finally { await vite.close(); }
