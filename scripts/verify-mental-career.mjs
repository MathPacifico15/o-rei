import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { clubs, initialCareerClubs } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes } = await vite.ssrLoadModule('/game/engine.ts');
  const { careerMoment, enterDatedSeason, resolveCareerCalendarFinal } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { createCompetitionEdition } = await vite.ssrLoadModule('/game/calendar-fixtures.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const { createMentalPublicState } = await vite.ssrLoadModule('/game/mental-public.ts');
  const { advanceCareerMedia, careerMentalState, recordMentalCareerChoice, respondToCareerIncident, recordMentalSocialChanges,
    recordCareerMentalEvent, withCareerMental } = await vite.ssrLoadModule('/game/career-mental.ts');
  const club = clubs.find((item) => item.id === 'santos');
  const player = { id: 'test-mental', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA', age: 23,
    clubId: club.id, attributes: { ...baseAttributes(), finalizacao: 80 }, form: 73, fame: 70, salary: 40_000,
    marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0, injuries: 0,
    titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 18 } };
  const initial = { seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
    currentCompetition: 'Brasileirão Série A', mode: 'normal', balance: 10_000,
    contract: { clubId: club.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(initialCareerClubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: 'Brasil' };
  const reload = (career) => decodeSave(JSON.stringify({ version: 8, career })).career;
  for (const saveVersion of [6, 7, 8]) {
    const legacy = decodeSave(JSON.stringify({ ...initial, saveVersion, player: { ...player, happiness: 42, followers: 999 } })).career;
    assert.equal(careerMentalState(legacy).happiness, 42);
    assert.equal(careerMentalState(legacy).followers, 999);
    assert.equal(careerMentalState(legacy).effects.length, 0);
  }
  assert.equal(careerMentalState(initial).followers, 500);

  let career = enterDatedSeason(initial);
  const date = '2027-10-22';
  const finals = ['lib', 'copa-br'].map((competitionId) => createCompetitionEdition({
    id: `test:${competitionId}`, competitionId, seasonId: 'season:2027', participants: ['santos', 'flamengo'],
    start: date, end: date, format: 'knockout', seed: 13, tiePolicy: 'extraTimeAndPenalties',
    qualification: { status: 'confirmed', source: 'final de teste' },
  }));
  career.datedSeason.calendar.editions = finals;
  career.datedSeason.calendar.currentDate = date;
  for (const edition of finals) {
    const fixture = edition.fixtures[0];
    const generated = careerMoment(fixture, edition, career, { santos: 80, flamengo: 80 });
    career.datedSeason.pendingFixtureId = fixture.id;
    career.datedSeason.pendingMoment = { ...generated, mode: 'normal', minute: 90,
      score: fixture.homeId === 'santos' ? { home: 2, away: 0 } : { home: 0, away: 2 } };
    career = reload(resolveCareerCalendarFinal(career, fixture.id, false, 'duelo-goleiro'));
    assert.strictEqual(resolveCareerCalendarFinal(career, fixture.id, false, 'duelo-goleiro'), career);
  }
  assert.equal(career.player.happiness, 81);
  assert.equal(career.mentalPublic.month.professionalHappinessApplied, 16);
  assert.equal(career.mentalPublic.appliedTrophyIds.length, 2);
  assert.equal(career.player.form, player.form);
  assert.deepEqual(career.player.attributes, player.attributes);

  const stable = withCareerMental(enterDatedSeason(initial), createMentalPublicState({ happiness: 87.4, fame: 70, followers: 1_000_000 }));
  const confident = recordCareerMentalEvent(stable, { id: 'confidence', date: '2027-10-15', cause: 'Confiança da equipe',
    mood: { id: 'confident', durationMonths: 2 } });
  const nextFixture = finals[0].fixtures[0];
  const snapshot = careerMoment(nextFixture, finals[0], confident, { santos: 80, flamengo: 80 });
  assert.equal(snapshot.effectiveAttributesSnapshot.finalizacao, 83);
  assert.equal(snapshot.effectiveAttributesSnapshot.fisico, player.attributes.fisico);
  assert.equal(confident.player.attributes.finalizacao, 80);

  const marketEvent = (mentalTemplate, id) => ({ id, title: 'Campanha ficcional',
    copy: 'Uma marca fictícia registrou uma participação em campanha com custo máximo de US$ 1.500.',
    context: 'imprensa', mentalTemplate, choices: [{ label: 'Aceitar' }, { label: 'Faltar' }] });
  let publicCareer = enterDatedSeason({ ...initial, player: { ...player, followers: 1_000_000 } });
  publicCareer = recordMentalCareerChoice(publicCareer, marketEvent('press-contract', 'contract'), 0, '2027-03-02', 'choice:contract');
  publicCareer = recordMentalCareerChoice(publicCareer, marketEvent('press-obligation', 'absence'), 1, '2027-04-02', 'choice:absence');
  publicCareer = advanceCareerMedia(publicCareer, '2027-04-03');
  publicCareer.datedSeason.calendar.currentDate = '2027-04-03';
  publicCareer = reload(respondToCareerIncident(publicCareer, 'media:absence', 'explain'));
  publicCareer = reload(advanceCareerMedia(publicCareer, '2027-04-04'));
  assert.equal(publicCareer.mentalPublic.incidents[0].outcome, 'confirmed');
  assert.equal(publicCareer.mentalPublic.incidents[0].cost, 1_500);
  assert.equal(publicCareer.balance, 8_500);
  assert.equal(publicCareer.balance, publicCareer.datedSeason.monthly.wallet);
  publicCareer = reload(advanceCareerMedia(publicCareer, '2027-04-05'));
  assert.equal(publicCareer.mentalPublic.incidents[0].phase, 'closed');
  assert.equal(publicCareer.datedSeason.monthly.ledger.filter((entry) => entry.kind === 'media').length, 1);

  const child = { id: 'test-child', born: date };
  const family = { ...career, socialLife: { family: { children: [child] } } };
  const arrived = recordMentalSocialChanges(career, family);
  assert.equal(arrived.player.happiness, 91);
  assert.equal(recordMentalSocialChanges(career, arrived).player.happiness, 91);
  assert.throws(() => reload({ ...career, mentalPublic: { ...career.mentalPublic, followers: -1 } }), /incompatível/);
  assert.deepEqual(reload(career).mentalPublic, career.mentalPublic);
  console.log('Career mental/public: legacy hydration, two trophies, frozen skills, fiction, registered penalty, family and reload passed.');
} finally {
  await vite.close();
}
