import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const calendar = await server.ssrLoadModule('/game/calendar-fixtures.ts');
  const { createSeason, createCompetitionEdition, createCalendar, addEditionToCalendar, advanceCalendarToDate,
    resolveCalendarFixture, clubEditionStatus, leagueTableFromEdition, scheduleExternalFixtures, scheduleWorldGroupStage,
    effectiveMatchStrength, participationForRole, simulateFixtureScore } = calendar;
  assert.deepEqual(calendar.totalMatchGoals({ home: 0, away: 0, extraTime: { home: 0, away: 1 } }), { home: 0, away: 1 }, 'extra-time goals count in the match score');
  assert.deepEqual(calendar.totalMatchGoals({ home: 1, away: 1, extraTime: { home: 0, away: 0 }, penalties: { home: 5, away: 4 } }), { home: 1, away: 1 }, 'shootout kicks are not match goals');
  assert.deepEqual(calendar.totalMatchGoals({ home: 1, away: 0, aggregate: { home: 1, away: 3 } }), { home: 1, away: 0 }, 'aggregate is not the score of this leg');
  const { SeasonCalendar } = await server.ssrLoadModule('/components/season-calendar.tsx');
  const { clubs } = await server.ssrLoadModule('/game/catalog.ts');
  const displayed = renderToStaticMarkup(React.createElement(SeasonCalendar, {
    season: 2026, state: 'paused', seasonStart: '2026-01-01', seasonEnd: '2026-12-31', currentDate: '2026-06-01',
    editions: [{ id: 'cup', competitionId: 'cup', competitionName: 'Copa', category: 'COPA', format: 'knockout',
      status: 'champion', phase: 'final', fixtures: [
        { id: 'f', date: '2026-06-01', phase: 'final', opponentName: 'Rival', homeName: 'Clube', awayName: 'Rival', status: 'played',
          score: { home: 1, away: 1, aggregate: { home: 2, away: 2 }, extraTime: { home: 0, away: 0 }, penalties: { home: 5, away: 4 } } },
        { id: 'missing-score', date: '2026-05-23', phase: 'semifinal', opponentName: 'Outro rival',
          homeName: 'Outro rival', awayName: 'Clube', status: 'played' },
      ] }],
  }));
  for (const [label, score] of [['Tempo normal', '1–1'], ['Agregado', '2–2'], ['Prorrogação', '0–0'], ['Pênaltis', '5–4']]) {
    assert.ok(displayed.includes('<dt>' + label + '</dt><dd>' + score + '</dd>'), label + ' uses its own score');
  }
  assert.match(displayed, /Jogado · placar indisponível/, 'absent legacy score is labeled');


  const santos = clubs.find((club) => club.id === 'santos');
  const confianca = clubs.find((club) => club.name === 'Confiança');
  const cupFixture = { id: 'edition:copa-br:2027-01-01:round:0:match:0', phase: 'final', date: '2027-02-02',
    editionId: 'edition:copa-br:2027-01-01', homeId: santos.id, awayId: confianca.id, status: 'scheduled', decisive: true };
  const cupStrengths = { [santos.id]: santos.strength, [confianca.id]: confianca.strength };
  const sample = { id: cupFixture.editionId, competitionId: 'copa-br', seasonId: 'season:2027',
    start: cupFixture.date, end: '2027-12-19', participants: [santos.id, confianca.id], format: 'knockout',
    tiePolicy: 'extraTimeAndPenalties', qualification: { status: 'confirmed', source: 'test' } };
  const countUpsets = (home, version) => {
    let upsets = 0;
    for (let seed = 0; seed < 5000; seed++) {
      const fixture = home ? cupFixture : { ...cupFixture, homeId: confianca.id, awayId: santos.id };
      const edition = { ...createCompetitionEdition({ ...sample, seed }), fixtures: [fixture], scoringModel: version };
      const score = simulateFixtureScore(edition, fixture.id, cupStrengths);
      const decided = calendar.resolveFixture(edition, fixture.id, score, fixture.date);
      const loser = decided.winnerId === santos.id ? confianca.id : santos.id;
      assert.equal(decided.eliminated[loser].fixtureId, fixture.id);
      if (decided.winnerId === confianca.id) upsets++;
    }
    return upsets / 5000;
  };
  const oldHome = countUpsets(true, undefined);
  const newHome = countUpsets(true, 'knockout-v2');
  const newAway = countUpsets(false, 'knockout-v2');
  assert.ok(newHome > .10 && newHome < oldHome - .04, 'a real underdog can still win, but less often');
  assert.ok(newAway > newHome && newAway < .50, 'venue matters without reversing the favorite');
  console.log(`Santos × Confiança: zebras em casa ${(oldHome * 100).toFixed(1)}% → ${(newHome * 100).toFixed(1)}%; Santos fora ${(newAway * 100).toFixed(1)}%`);

  assert.equal(effectiveMatchStrength(70, 100, 50), 73, 'player contribution capped at +3');
  assert.equal(effectiveMatchStrength(70, 30, 80), 67, 'player contribution capped at -3');
  assert.equal(effectiveMatchStrength(70, 70, 70, 'home'), 73);
  assert.equal(effectiveMatchStrength(70, 70, 70, 'away'), 67);
  assert.equal(effectiveMatchStrength(99, 99, 1, 'home'), 100, 'match strength capped at 100');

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
  assert.deepEqual(simulateFixtureScore(league, league.fixtures[0].id, strengthsFor(ids, 68)),
    simulateFixtureScore(league, league.fixtures[0].id, strengthsFor(ids, 68)), 'fixture draw is stable');
  assert.equal(leagueTableFromEdition(league).relegationPlaces, 4);
  assert.throws(() => createCompetitionEdition({ ...leagueInput, qualification: undefined }), /Classificação/);
  assert.throws(() => createCompetitionEdition({ ...leagueInput, participants: ['a', 'a'] }), /repetidos/);
  const withLeague = addEditionToCalendar(createCalendar(createSeason('br:2028', 'calendar', 2028)), league);
  const strengths = Object.fromEntries(ids.map((id) => [id, 68]));
  const first = league.fixtures[0];
  assert.throws(() => calendar.resolveFixture(league, first.id, { home: 0, away: 0, penalties: { home: 5, away: 4 } }, first.date), /fora do jogo decisivo/);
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
  assert.throws(() => calendar.resolveFixture(cup, final.id, { home: 2, away: 1, aggregate: { home: 1, away: 2 } }, final.date), /Agregado/);
  assert.throws(() => calendar.resolveFixture(cup, final.id, { home: 0, away: 0, extraTime: { home: 0, away: 0 }, penalties: { home: 5, away: 5 } }, final.date), /sem vencedor/);
  assert.ok(!cup.eliminated[final.homeId] && !cup.eliminated[final.awayId]);
  const secondLeg = calendar.resolveFixture(cup, final.id, { home: 1, away: 0, aggregate: { home: 1, away: 2 } }, final.date);
  assert.equal(secondLeg.winnerId, final.awayId, 'aggregate decides two-leg tie despite home leg victory');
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
  for (const entry of [world, clubWorld]) {
    const year = entry.competitionId === 'wc' ? 2030 : 2029;
    const staged = scheduleWorldGroupStage({ ...entry, start: `${year}-05-18`, end: `${year}-06-24` });
    const groupGames = entry.competitionId === 'wc' ? 72 : 48;
    assert.equal(staged.fixtures.length, groupGames, 'only group stage is known at draw');
    assert.equal(staged.fixtures.filter((fixture) => fixture.phase === 'final').length, 0);
    assert.equal(staged.winnerId, undefined);
    const fieldStrength = Object.fromEntries(entry.participants.map((id, index) => [id, 83 - Math.floor(index / 8)]));
    const season = createSeason(entry.seasonId, entry.competitionId === 'wc' ? 'calendar' : 'european',
      entry.competitionId === 'wc' ? 2030 : 2028);
    const completed = advanceCalendarToDate(createCalendar(season, season.startDate, [staged]), season.endDate, fieldStrength).calendar.editions[0];
    assert.equal(completed.status, 'complete', 'world edition closes after its final');
    assert.ok(completed.winnerId && completed.participants.includes(completed.winnerId));
    assert.equal(completed.fixtures.filter((fixture) => fixture.phase === 'final').length, 1);
    assert.equal(completed.fixtures.filter((fixture) => fixture.status === 'complete').length,
      groupGames + (entry.competitionId === 'wc' ? 31 : 15));
    assert.equal(Object.keys(completed.eliminated).length, entry.participants.length - 1);
    for (const [teamId, loss] of Object.entries(completed.eliminated)) {
      const fixture = completed.fixtures.find((item) => item.id === loss.fixtureId);
      assert.ok([fixture.homeId, fixture.awayId].includes(teamId), 'group or knockout exit points to a match involving that team');
    }
  }

  for (let seed = 0; seed < 1000; seed++) {
    const sample = createCompetitionEdition({ ...leagueInput, id: `bra-a:${seed}`, seed });
    const done = advanceCalendarToDate(addEditionToCalendar(createCalendar(createSeason('br:2028', 'calendar', 2028)), sample), '2028-12-31', strengths).calendar.editions[0];
    assert.equal(done.status, 'complete');
    assert.equal(done.fixtures.length, 12);
    assert.equal(done.standings.reduce((sum, row) => sum + row.played, 0), 24);
    assert.equal(new Set(done.standings.map((row) => row.clubId)).size, 4);
  }
  const participation = Object.fromEntries(['promessa', 'rotacao', 'titular', 'estrela'].map((role) => [role,
    Array.from({ length: 1000 }, (_, index) => participationForRole(role, 50, 97, 'season:2028', `fixture:${index}`, 'player:1'))
      .filter(Boolean).length / 1000]));
  assert.ok(participation.promessa >= .15 && participation.promessa <= .35);
  assert.ok(participation.rotacao >= .35 && participation.rotacao <= .60);
  assert.ok(participation.titular >= .60 && participation.titular <= .85);
  assert.ok(participation.estrela >= .75 && participation.estrela <= .95);
  assert.equal(participationForRole('titular', 70, 97, 'season:2028', 'fixture:11', 'player:1'),
    participationForRole('titular', 70, 97, 'season:2028', 'fixture:11', 'player:1'));
  console.log('calendar-fixtures: 1,000 seeded seasons, scheduling, idempotency, knockout, World Cup rosters OK');
} finally {
  await server.close();
}

function strengthsFor(ids, strength) { return Object.fromEntries(ids.map((id) => [id, strength])); }
