import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { clubs, competitions } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr, simulateSeason } = await vite.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason, advanceCareerCalendar, worldCupMomentAvailable, resolveCalendarCareerEvent, resolveCareerCalendarFinal, resolveCareerCalendarSpecialFinal,
    calendarCampaigns, calendarLeagueTables, calendarPlayerPerformance, calendarNationalCampaign,
    calendarNationalPerformance } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { ensureSocialLife } = await vite.ssrLoadModule('/game/social-life.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');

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

  for (const [year, competitionId, participants] of [[2026, 'wc', 48], [2029, 'cwc', 32]]) {
    let state = enterDatedSeason(career(year, 402));
    const initial = state.datedSeason.calendar.editions.find((edition) => edition.competitionId === competitionId);
    assert.ok(initial, `${competitionId}: eligible athlete gets a dated edition`);
    assert.equal(initial.participants.length, participants);
    assert.equal(initial.fixtures.some((fixture) => fixture.phase === 'final'), false,
      `${competitionId}: future finalist is not determined at season start`);
    assert.equal(initial.winnerId, undefined);
    if (competitionId === 'wc') {
      const sampleResults = initial.fixtures.slice(0, 7).map((fixture) => ({ fixtureId: fixture.id }));
      const withUsed = (count) => ({ ...state.datedSeason, momentResults: sampleResults.slice(0, count) });
      assert.equal(worldCupMomentAvailable(withUsed(5), initial, 'semifinal'), true, 'sixth opportunity can be played before the final');
      assert.equal(worldCupMomentAvailable(withUsed(6), initial, 'semifinal'), false, 'seventh slot is reserved for a possible final');
      assert.equal(worldCupMomentAvailable(withUsed(6), initial, 'final'), true, 'the final can use the seventh slot');
      assert.equal(worldCupMomentAvailable(withUsed(7), initial, 'final'), false, 'legacy seven-moment save cannot create an eighth');
      assert.equal(worldCupMomentAvailable({ ...withUsed(6), momentResults: [...sampleResults.slice(0, 6), sampleResults[0], { fixtureId: 'another-edition' }] }, initial, 'final'), true, 'duplicates and another edition cannot consume a slot');
      assert.equal(worldCupMomentAvailable(withUsed(7), { ...initial, competitionId: 'cwc' }, 'semifinal'), true, 'existing Super Mundial behavior remains unchanged');
    }
    let finished = false, decisions = 0;
    for (let step = 0; step < 60 && !finished; step++) {
      const next = advanceCareerCalendar(state, `${competitionId}:advance:${step}`);
      state = next.state;
      if (next.pendingFixture) {
        if (next.pendingFixture.editionId === initial.id) decisions++;
        const moment = state.datedSeason.pendingMoment;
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
      assert.ok(decisions <= 7, 'World Cup has at most seven playable moments');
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
    }
    console.log(`${competitionId}: ${participants} teams, ${edition.fixtures.length} fixtures, ${decisions} playable, winner ${edition.winnerId}`);
  }
} finally { await vite.close(); }
