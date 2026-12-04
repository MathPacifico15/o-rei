import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { clubs, competitions } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr, simulateSeason } = await vite.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason, advanceCareerCalendar, worldCupMomentAvailable, worldCupSelectionAt, resolveCalendarCareerEvent, resolveCareerCalendarFinal, resolveCareerCalendarSpecialFinal,
    calendarCampaigns, calendarLeagueTables, calendarPlayerPerformance, calendarNationalCampaign,
    calendarNationalPerformance } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { ensureSocialLife } = await vite.ssrLoadModule('/game/social-life.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const { resolveFixture, worldFixtureOpportunityCount, worldFixtureMatchIndex } = await vite.ssrLoadModule('/game/calendar-fixtures.ts');
  const { resolveWorldMatch } = await vite.ssrLoadModule('/game/world-tournaments.ts');
  const { attentionLimit } = await vite.ssrLoadModule('/game/calendar-budget.ts');

  const flamengo = clubs.find((club) => club.name === 'Flamengo');
  assert.ok(flamengo);
  function career(year, seed) {
    const attributes = Object.fromEntries(Object.entries(baseAttributes()).map(([key]) => [key, 90]));
    const player = { id: `world-player:${year}`, name: 'Atleta Mundial', nationality: 'Brasil',
      position: 'ATA', preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 26,
      clubId: flamengo.id, attributes, form: 85, fame: 70, salary: 120_000,
      marketValue: 3_000_000, games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0,
      injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [flamengo.id]: 50 } };
    return { seed, season: year, saveVersion: 8, player, history: [], clubHistory: [{ clubId: flamengo.id, titles: [] }],
      currentCompetition: competitions.find((entry) => entry.id === flamengo.leagueId).name,
      mode: 'normal', balance: 0, contract: { clubId: flamengo.id, monthlySalary: 120_000,
        seasonsRemaining: 3, role: 'estrela', expectedMinutes: 95 },
      leagueAssignments: Object.fromEntries(clubs.map((entry) => [entry.id, entry.leagueId])), leagueTables: {},
      shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
      nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: 'Brasil',
      highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
      competitionWinners: year === 2029 ? { lib: [{ clubId: flamengo.id, season: 2027 }] } : {},
      campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  }

  function completeWorldEdition(open, lossPhase) {
    const team = 'national-BR';
    let edition = structuredClone(open);
    while (edition.status !== 'complete') {
      const fixture = edition.fixtures.find((item) => item.status === 'scheduled');
      assert.ok(fixture);
      const hasPlayer = [fixture.homeId, fixture.awayId].includes(team);
      const loss = hasPlayer && (fixture.phase === lossPhase || (lossPhase === 'groups' && !fixture.decisive));
      const playerHome = fixture.homeId === team;
      const homeWins = !hasPlayer || (playerHome === !loss);
      const score = lossPhase === 'title' && hasPlayer && fixture.phase === 'final'
        ? { home: 1, away: 1, extraTime: { home: 0, away: 0 }, penalties: playerHome ? { home: 5, away: 4 } : { home: 4, away: 5 } }
        : { home: homeWins ? 3 : 0, away: homeWins ? 0 : 3 };
      edition = resolveFixture(edition, fixture.id, score, fixture.date);
      assert.equal(resolveFixture(edition, fixture.id, score, fixture.date), edition, 'replaying a frozen score is idempotent');
    }
    return edition;
  }

  const legacyCampaign = { id: 'legacy-wc', competitionId: 'wc', competitionName: 'Copa do Mundo', status: 'active', phase: 'Final',
    matches: Array.from({ length: 8 }, (_, index) => ({ phase: index === 7 ? 'Final' : 'Jogo', opponentName: 'Rival', result: 'pending' })) };
  const regulation = { campaignId: legacyCampaign.id, campaignMatchIndex: 7, rescueAvailable: true };
  const rescued = resolveWorldMatch(legacyCampaign, regulation, false);
  assert.equal(rescued.outcome, 'penalties');
  assert.deepEqual(resolveWorldMatch(rescued.campaign, regulation, false), rescued);
  const penalties = { ...regulation, attempt: 'penalties', rescueAvailable: false };
  const won = resolveWorldMatch(rescued.campaign, penalties, true);
  assert.ok(won.champion);
  assert.deepEqual(resolveWorldMatch(won.campaign, penalties, true), won);
  assert.throws(() => resolveWorldMatch(won.campaign, penalties, false), /já concluída/);

  for (const [year, competitionId, participants] of [[2026, 'wc', 48], [2029, 'cwc', 32]]) {
    let state = enterDatedSeason(career(year, 402));
    const initial = state.datedSeason.calendar.editions.find((edition) => edition.competitionId === competitionId);
    assert.ok(initial, `${competitionId}: eligible athlete gets a dated edition`);
    assert.equal(initial.participants.length, participants);
    assert.equal(initial.fixtures.some((fixture) => fixture.phase === 'final'), false,
      `${competitionId}: future finalist is not determined at season start`);
    assert.equal(initial.winnerId, undefined);
    assert.equal(worldFixtureOpportunityCount(initial), competitionId === 'wc' ? 8 : 7);
    if (competitionId === 'wc') {
      const sampleResults = initial.fixtures.slice(0, 8).map((fixture) => ({ fixtureId: fixture.id }));
      const withUsed = (count) => ({ ...state.datedSeason, momentResults: sampleResults.slice(0, count) });
      assert.equal(worldCupMomentAvailable(withUsed(5), initial, 'semifinal'), true, 'sixth opportunity can be played before the final');
      assert.equal(worldCupMomentAvailable(withUsed(6), initial, 'semifinal'), true, 'the semifinal can use the seventh slot');
      assert.equal(worldCupMomentAvailable(withUsed(7), initial, 'final'), true, 'the final can use the eighth slot');
      assert.equal(worldCupMomentAvailable(withUsed(8), initial, 'final'), false, 'the edition ceiling cannot be exceeded');
      assert.equal(worldCupMomentAvailable({ ...withUsed(6), momentResults: [...sampleResults.slice(0, 6), sampleResults[0], { fixtureId: 'another-edition' }] }, initial, 'final'), true, 'duplicates and another edition cannot consume a slot');
      assert.equal(worldCupMomentAvailable(withUsed(7), { ...initial, competitionId: 'cwc' }, 'semifinal'), true, 'existing Super Mundial behavior remains unchanged');
      assert.equal(attentionLimit(state.datedSeason.attention, 'sport'), 1, 'club slot reserved before selection');
      const selected = worldCupSelectionAt(state, state.datedSeason, initial, '2026-05-17', false);
      assert.equal(selected.status, 'called');
      assert.equal(worldCupSelectionAt(state, state.datedSeason, initial, '2026-05-17', true).reason, 'injury');
      const offForm = { ...state, player: { ...state.player, fame: 100 }, history: [{ rating: 4 }] };
      const noMinutes = { ...state.datedSeason, calendar: { ...state.datedSeason.calendar, editions: state.datedSeason.calendar.editions.map((edition) =>
        edition.competitionId === 'wc' ? edition : { ...edition, fixtures: edition.fixtures.map((fixture) => ({ ...fixture, status: 'complete' })) }) },
        fixtureAppearances: Object.fromEntries(state.datedSeason.calendar.editions.filter((edition) => edition.competitionId !== 'wc')
          .flatMap((edition) => edition.fixtures.map((fixture) => [fixture.id, { played: false, expectedMinutes: 95 }]))) };
      assert.equal(worldCupSelectionAt(offForm, noMinutes, initial, '2026-05-17', false).reason, 'score');
      for (const [elimination, games] of [['groups', 3], ['round-of-16', 5], ['round-of-8', 6], ['title', 8]]) {
        const outcome = completeWorldEdition(initial, elimination);
        const path = outcome.fixtures.filter((fixture) => [fixture.homeId, fixture.awayId].includes('national-BR'));
        assert.equal(path.length, games);
        assert.equal(worldFixtureMatchIndex(path.at(-1), outcome), games - 1);
        if (elimination === 'title') {
          assert.equal(outcome.winnerId, 'national-BR');
          assert.ok(path.at(-1).score.penalties);
          assert.ok(!outcome.eliminated['national-BR']);
        } else {
          assert.equal(outcome.eliminated['national-BR'].fixtureId, path.at(-1).id);
        }
      }
    }
    let finished = false, decisions = 0;
    for (let step = 0; step < 60 && !finished; step++) {
      const next = advanceCareerCalendar(state, `${competitionId}:advance:${step}`);
      state = next.state;
      if (next.pendingFixture) {
        if (next.pendingFixture.editionId === initial.id) decisions++;
        const moment = state.datedSeason.pendingMoment;
        if (next.pendingFixture.editionId === initial.id) {
          assert.ok(['mapa-pressao', 'zona-ouro', 'rastrear-bola'].includes(state.campaignMiniGames[initial.id]));
          const reloaded = decodeSave(JSON.stringify({ version: 8, career: state })).career;
          assert.equal(reloaded.datedSeason.pendingMoment.fixtureId, next.pendingFixture.id);
          assert.equal(reloaded.campaignMiniGames[initial.id], state.campaignMiniGames[initial.id]);
        }
        if (moment?.mode === 'special3d') {
          const outcome = state.player.position === 'GOL' ? 'keeperCatch' : 'goal';
          state = resolveCareerCalendarSpecialFinal(state, { version: 1, momentId: moment.id,
            fixtureId: next.pendingFixture.id, attemptsUsed: 1, actionResults: [outcome], outcome,
            scoreDelta: { home: outcome === 'goal' ? 1 : 0, away: 0 },
            ...(outcome === 'goal' ? { scorerId: state.player.id } : {}),
            completedAt: `${next.pendingFixture.date}T23:59:00.000Z` });
        } else state = resolveCareerCalendarFinal(state, next.pendingFixture.id, true);
        assert.equal(decodeSave(JSON.stringify({ version: 8, career: state })).career.datedSeason.calendar.currentDate,
          state.datedSeason.calendar.currentDate, 'pending world fixture survives save validation');
      }
      if (next.pendingEvent) {
        const planned = state.datedSeason.eventPlan.find((item) => item.id === next.pendingEvent.id);
        const answer = planned.kind === 'social'
          ? ensureSocialLife(state.socialLife, state.seed, state.datedSeason.calendar.season.id, planned.date).people[0].preference
          : undefined;
        state = resolveCalendarCareerEvent(state, next.pendingEvent.id, 0, answer);
      }
      finished = next.finished;
    }
    assert.ok(finished, `${competitionId}: season reaches final date`);
    const dated = state.datedSeason;
    const edition = dated.calendar.editions.find((item) => item.id === initial.id);
    assert.equal(edition.status, 'complete', `${competitionId}: tournament completes`);
    assert.ok(edition.participants.includes(edition.winnerId));
    assert.equal(edition.fixtures.filter((fixture) => fixture.phase === 'final').length, 1);
    assert.equal(edition.fixtures.filter((fixture) => fixture.status === 'complete').length,
      competitionId === 'wc' ? 103 : 63);
    assert.ok(decisions >= 1, `${competitionId}: at least one playable player match`);
    if (competitionId === 'wc') {
      assert.equal(dated.worldCupSelection.status, 'called');
      assert.equal(dated.worldCupSelection.date, '2026-05-17');
      assert.equal(dated.attention.used.social.length, 1, 'one social scene in a called-up year');
      assert.ok(dated.attention.used.sport.length <= 1 && dated.attention.used.dilemma.length <= 1);
      assert.ok(decisions <= 8, 'World Cup has at most eight playable moments');
      const elimination = edition.eliminated['national-BR'];
      assert.ok(elimination, 'the seeded World Cup includes an eliminated Brazilian team');
      assert.equal(edition.fixtures.filter((fixture) => (fixture.homeId === 'national-BR' || fixture.awayId === 'national-BR') && fixture.date > elimination.date).length, 0, 'eliminated team receives no future fixture');
    }
    const clubCampaigns = calendarCampaigns(dated, state.player.clubId);
    const nationalCampaign = calendarNationalCampaign(dated, state);
    const nationalTeamCampaign = calendarNationalPerformance(dated, state);
    assert.equal(clubCampaigns.filter((campaign) => campaign.competitionId === 'cwc').length,
      competitionId === 'cwc' ? 1 : 0);
    assert.equal(Boolean(nationalCampaign), competitionId === 'wc');
    assert.ok(!clubCampaigns.some((campaign) => campaign.competitionId === 'wc'));
    const snapshot = { tables: calendarLeagueTables(dated), campaigns: clubCampaigns,
      nationalCampaign, nationalTeamCampaign, balance: dated.monthly.wallet,
      salaryPaid: dated.monthly.ledger.filter((entry) => entry.kind === 'salary').reduce((sum, entry) => sum + entry.amount, 0),
      ...calendarPlayerPerformance(dated, state) };
    const settled = simulateSeason(state, snapshot);
    assert.equal((settled.result.finals ?? []).filter((final) => final.competitionId === competitionId).length, 0,
      `${competitionId}: no parallel annual final`);
    assert.equal(settled.result.campaigns.filter((campaign) => campaign.competitionId === competitionId).length, 1,
      `${competitionId}: one campaign from fixtures`);
    if (competitionId === 'wc') {
      assert.equal(settled.result.nationalTeamCampaign.games, nationalTeamCampaign.games);
      assert.equal(settled.result.nationalTeamTitle, edition.winnerId === 'national-BR' ? 'Copa do Mundo' : undefined);
      const winningEdition = completeWorldEdition(initial, 'title');
      const championDates = { ...dated, calendar: { ...dated.calendar, editions: dated.calendar.editions.map((item) => item.id === edition.id ? winningEdition : item) },
        momentResults: dated.momentResults.filter((item) => !edition.fixtures.some((fixture) => fixture.id === item.fixtureId)),
        fixtureAppearances: Object.fromEntries(winningEdition.fixtures.filter((fixture) => [fixture.homeId, fixture.awayId].includes('national-BR'))
          .map((fixture) => [fixture.id, { clubId: 'national-BR', played: true, role: 'estrela', expectedMinutes: 95, injured: false }])) };
      const winningState = { ...state, datedSeason: championDates };
      const nationalChampion = calendarNationalCampaign(championDates, winningState);
      const nationalStats = calendarNationalPerformance(championDates, winningState);
      assert.equal(nationalChampion.status, 'champion');
      assert.equal(nationalStats.games, 8);
      const champion = simulateSeason(winningState, { ...snapshot, nationalCampaign: nationalChampion, nationalTeamCampaign: nationalStats });
      assert.ok(champion.state.nationalTeam.titles.includes('Copa do Mundo'));
      assert.ok(!champion.state.clubHistory.some((record) => record.titles.includes('Copa do Mundo')));
      assert.ok(!champion.result.titles.includes('Copa do Mundo'));
      assert.equal(champion.state.walletEntries.filter((entry) => entry.sourceId === `trophy:${nationalChampion.id}`).length, 1);
      const cup = champion.result.trophies.find((item) => item.scope === 'national');
      assert.equal(cup.winnerId, 'national-BR');
      assert.equal(cup.editionId, winningEdition.id);
      assert.equal(cup.date, champion.state.walletEntries.find((entry) => entry.sourceId === cup.id).date);
      assert.ok(!champion.result.trophies.some((item) => item.scope === 'club' && item.competitionId === 'wc'));
    }
    console.log(`${competitionId}: ${participants} teams, ${edition.fixtures.length} fixtures, ${decisions} playable, winner ${edition.winnerId}`);
  }
} finally { await vite.close(); }
