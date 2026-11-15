import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const calendar = await server.ssrLoadModule('/game/calendar-fixtures.ts');
  const { createSeason, createCompetitionEdition, createCalendar, addEditionToCalendar, advanceCalendarToDate,
    resolveCalendarFixture, clubEditionStatus, leagueTableFromEdition, scheduleExternalFixtures } = calendar;

  assert.deepEqual(createSeason('br:2028', 'calendar', 2028), {
    id: 'br:2028', competitionSeason: 'calendar', startDate: '2028-01-01', endDate: '2028-12-31',
  });
  assert.equal(createSeason('eu:2028', 'european', 2028).endDate, '2029-06-30');
  const ids = ['a', 'b', 'c', 'd'];
  const leagueInput = { id: 'bra-a:2028', competitionId: 'bra-a', seasonId: 'br:2028', start: '2028-01-15', end: '2028-12-01',
    participants: ids, format: 'league', seed: 47, qualification: { status: 'confirmed', source: 'assignments:2028' } };
  const league = createCompetitionEdition(leagueInput);
  assert.equal(league.fixtures.length, 12);
  assert.equal(new Set(league.fixtures.map((fixture) => fixture.id)).size, 12);
  assert.equal(league.fixtures.filter((fixture) => fixture.homeId === 'a' && fixture.awayId === 'b').length, 1);
  assert.equal(league.fixtures.filter((fixture) => fixture.homeId === 'b' && fixture.awayId === 'a').length, 1);
  assert.equal(league.winnerId, undefined);
  assert.deepEqual(createCompetitionEdition(leagueInput), league);
  assert.equal(leagueTableFromEdition(league).relegationPlaces, 4);
  assert.throws(() => createCompetitionEdition({ ...leagueInput, qualification: undefined }), /Classificação/);
  assert.throws(() => createCompetitionEdition({ ...leagueInput, participants: ['a', 'a'] }), /repetidos/);
  const withLeague = addEditionToCalendar(createCalendar(createSeason('br:2028', 'calendar', 2028)), league);
  const strengths = Object.fromEntries(ids.map((id) => [id, 68]));
  const first = league.fixtures[0];
  const paused = advanceCalendarToDate(withLeague, '2028-12-31', strengths, (fixture) => fixture.id === first.id);
  assert.equal(paused.pendingFixture.id, first.id);
  assert.equal(paused.calendar.editions[0].fixtures.filter((fixture) => fixture.status === 'complete').length, 0);
  const played = resolveCalendarFixture(paused.calendar, league.id, first.id, { home: 1, away: 0 }, first.date);
  assert.equal(played.editions[0].standings.find((row) => row.clubId === first.homeId).points, 3);
  assert.equal(resolveCalendarFixture(played, league.id, first.id, { home: 1, away: 0 }, first.date), played);
  assert.throws(() => resolveCalendarFixture(played, league.id, first.id, { home: 0, away: 1 }, first.date), /já concluída/);
  const leagueDone = advanceCalendarToDate(played, '2028-12-31', strengths).calendar.editions[0];
  assert.equal(leagueDone.status, 'complete');
  assert.equal(leagueDone.fixtures.filter((fixture) => fixture.status === 'complete').length, 12);
  assert.equal(leagueDone.standings.reduce((sum, row) => sum + row.played, 0), 24);
  assert.ok(ids.includes(leagueDone.winnerId));
  assert.deepEqual(advanceCalendarToDate(played, '2028-12-31', strengths).calendar.editions[0], leagueDone);

  const cupInput = { id: 'eng-fa:2028', competitionId: 'eng-fa', seasonId: 'eu:2028', start: '2028-08-01', end: '2029-05-30',
    participants: ids, format: 'knockout', seed: 901, qualification: { status: 'confirmed', source: 'eligible-first-division' }, tiePolicy: 'extraTimeAndPenalties' };
  let cup = createCompetitionEdition(cupInput);
  assert.equal(cup.fixtures.length, 2, 'the final must not exist before semifinals finish');
  assert.equal(cup.winnerId, undefined);
  const initialIds = cup.fixtures.map((fixture) => fixture.id);
  cup = calendar.resolveFixture(cup, initialIds[0], { home: 0, away: 1 }, cup.fixtures[0].date);
  assert.equal(clubEditionStatus(cup, cup.fixtures[0].homeId), 'eliminated');
  assert.equal(cup.fixtures.length, 2);
  cup = calendar.resolveFixture(cup, initialIds[1], { home: 2, away: 0 }, cup.fixtures[1].date);
  assert.equal(cup.fixtures.length, 3);
  assert.equal(cup.winnerId, undefined);
  const final = cup.fixtures[2];
  assert.ok(!cup.eliminated[final.homeId] && !cup.eliminated[final.awayId]);
  assert.throws(() => calendar.resolveFixture(cup, final.id, { home: 1, away: 1 }, final.date), /vencedor/);
  cup = calendar.resolveFixture(cup, final.id, { home: 1, away: 1, extraTime: { home: 0, away: 0 }, penalties: { home: 4, away: 5 } }, final.date);
  assert.equal(cup.status, 'complete');
  assert.equal(cup.winnerId, final.awayId);
  assert.equal(Object.keys(cup.eliminated).length, 3);
  assert.equal(clubEditionStatus(cup, final.awayId), 'champion');

  const sixTeam = createCompetitionEdition({ ...cupInput, id: 'eng-fa:2029', participants: ['a', 'b', 'c', 'd', 'e', 'f'] });
  assert.equal(sixTeam.roundByes.length, 2);
  assert.equal(sixTeam.fixtures.length, 2);
  assert.throws(() => createCompetitionEdition({ ...cupInput, competitionId: 'wc', format: 'external' }), /participantes do Mundial/);
  const world = createCompetitionEdition({ ...cupInput, id: 'wc:2030', competitionId: 'wc', format: 'external',
    start: '2030-06-01', end: '2030-07-31', seasonId: 'br:2030',
    participants: Array.from({ length: 48 }, (_, i) => `nation:${i}`) });
  assert.equal(world.fixtures.length, 0);
  const worldScheduled = scheduleExternalFixtures(world, [{ id: 'wc:2030:group:A:1', date: '2030-06-05', homeId: 'nation:0', awayId: 'nation:1', phase: 'group-A' }]);
  assert.equal(worldScheduled.fixtures.length, 1);
  assert.equal(worldScheduled.winnerId, undefined);
  const clubWorld = createCompetitionEdition({ ...cupInput, id: 'cwc:2029', competitionId: 'cwc', format: 'external',
    start: '2029-06-01', end: '2029-07-31', seasonId: 'eu:2028',
    participants: Array.from({ length: 32 }, (_, i) => `club:${i}`) });
  assert.equal(clubWorld.participants.length, 32);

  for (let seed = 0; seed < 1000; seed++) {
    const sample = createCompetitionEdition({ ...leagueInput, id: `bra-a:${seed}`, seed });
    const done = advanceCalendarToDate(addEditionToCalendar(createCalendar(createSeason('br:2028', 'calendar', 2028)), sample), '2028-12-31', strengths).calendar.editions[0];
    assert.equal(done.status, 'complete');
    assert.equal(done.fixtures.length, 12);
    assert.equal(done.standings.reduce((sum, row) => sum + row.played, 0), 24);
    assert.equal(new Set(done.standings.map((row) => row.clubId)).size, 4);
  }
  console.log('calendar-fixtures: 1,000 seeded seasons, scheduling, idempotency, knockout, World Cup rosters OK');
} finally {
  await server.close();
}
