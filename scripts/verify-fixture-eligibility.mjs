import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false } });
try {
  const {
    advanceEligibility, completeInjuredDebut, evaluateFixtureEligibility, fixtureInjuryRisk, injurySeverity, injuryUnavailableUntil,
    recordPlayedFixtureHealth, registerEventInjury, validateEligibility,
  } = await vite.ssrLoadModule('/game/eligibility.ts');
  const state = {
    seed: 183, season: 2030, lastCalendarDate: '2030-05-31',
    player: { id: 'eligibility-athlete', attributes: { velocidade: 90, fisico: 70, forca: 82 }, fatigue: 80, injuries: 0 },
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
  };
  const match = (fixtureId, competitionId = 'bra-a', date = '2030-06-10', selected = true) => ({
    fixtureId, competitionId, date, seasonId: 'season:2030', selected,
  });
  assert.ok(Math.abs(fixtureInjuryRisk(state, '2030-06-10') - .0084) < Number.EPSILON);
  const permanent = { ...state, shop: { ...state.shop, ownedPermanent: ['fisio'] } };
  assert.equal(fixtureInjuryRisk(permanent, '2030-06-10'), fixtureInjuryRisk(state, '2030-06-10') * .65);
  assert.deepEqual([.699, .7, .949, .95].map(injurySeverity), ['mild', 'medium', 'medium', 'severe']);

  const withLegacy = { ...state, player: { ...state.player, injuries: 3 } };
  const firstWorldGame = match('world:1', 'wc', '2030-06-15');
  assert.equal(injuryUnavailableUntil(withLegacy, firstWorldGame.date), '2030-06-21');
  const blocked = evaluateFixtureEligibility(withLegacy, firstWorldGame);
  assert.equal(blocked.reason, 'injury');
  assert.equal(blocked.state.eligibility.injuries[0].severity, 'legacy');
  const available = advanceEligibility(blocked.state, '2030-06-21');
  assert.equal(available.player.injuries, 0);
  assert.deepEqual(available.player.attributes, state.player.attributes, 'a legacy injury carries no second consequence');
  const training = registerEventInjury(state, 'training', '2030-06-10', 2);
  assert.equal(injuryUnavailableUntil(training, '2030-06-11'), '2030-06-24', 'debut is postponed until the athlete is available');
  assert.equal(evaluateFixtureEligibility(training, match('possible-debut', 'debut', '2030-06-11')).reason, 'injury');
  assert.equal(registerEventInjury(training, 'training', '2030-06-10', 2), training);

  const bench = evaluateFixtureEligibility(state, match('bench', 'bra-a', '2030-06-10', false));
  assert.equal(bench.reason, 'bench');
  assert.equal(bench.state, state);
  let cautioned = [1, 2, 3].reduce((current, index) => recordPlayedFixtureHealth(current, match(`yellow:${index}`, 'bra-a', `2030-06-0${index + 1}`), 'yellow'), state);
  assert.equal(cautioned.eligibility.discipline['bra-a'].remainingMatches, 1);
  assert.equal(evaluateFixtureEligibility(cautioned, match('national', 'wc')).reason, undefined);
  assert.equal(evaluateFixtureEligibility(cautioned, match('cup', 'cdb')).reason, undefined);
  const suspended = evaluateFixtureEligibility(cautioned, match('serve:1'));
  assert.equal(suspended.reason, 'suspension');
  cautioned = suspended.state;
  assert.equal(cautioned.eligibility.discipline['bra-a'].remainingMatches, 0);
  assert.equal(evaluateFixtureEligibility(cautioned, match('serve:1')).reason, 'suspension', 'retry preserves the recorded decision');
  assert.equal(evaluateFixtureEligibility(cautioned, match('next')).reason, undefined);
  const redMatch = match('red');
  const red = recordPlayedFixtureHealth(state, redMatch, 'red');
  assert.equal(red.eligibility.discipline['bra-a'].remainingMatches, 2);
  assert.equal(recordPlayedFixtureHealth(red, redMatch), red);
  const everServed = evaluateFixtureEligibility(red, match('serve-from-bench', 'bra-a', '2030-06-11', false));
  assert.equal(everServed.reason, 'suspension');
  assert.equal(everServed.state.eligibility.discipline['bra-a'].remainingMatches, 1);

  const injuries = new Map();
  for (let index = 0; index < 20_000 && injuries.size < 3; index++) {
    const fixture = match(`risk-test:${index}`);
    const next = recordPlayedFixtureHealth(state, fixture);
    const injury = next.eligibility.injuries[0];
    if (injury && !injuries.has(injury.severity)) injuries.set(injury.severity, { next, fixture, injury });
  }
  assert.equal(injuries.size, 3, 'every severity has a real, independent draw from the same risk formula');
  for (const [severity, days] of [['mild', 14], ['medium', 45], ['severe', 180]]) {
    const { next, fixture, injury } = injuries.get(severity);
    assert.equal((Date.parse(injury.availableOn) - Date.parse(injury.injuredOn)) / 86_400_000, days);
    assert.equal(recordPlayedFixtureHealth(next, fixture), next);
    assert.deepEqual(recordPlayedFixtureHealth(state, fixture), next);
    assert.equal(evaluateFixtureEligibility(next, match('injured-world', 'wc', '2030-06-11')).reason, 'injury');
    assert.deepEqual(next.player.attributes, state.player.attributes, 'injury does not reduce attributes before recovery');
    const restored = JSON.parse(JSON.stringify(next));
    validateEligibility(restored);
    const recovered = advanceEligibility(restored, injury.availableOn);
    assert.equal(recovered.player.injuries, 0);
    assert.equal(recovered.player.attributes.velocidade, 90 - Number(severity === 'severe'));
    assert.equal(recovered.player.attributes.forca, 82 - Number(severity === 'severe'));
    assert.equal(advanceEligibility(recovered, injury.availableOn), recovered, 'recovery cannot apply twice');
  }

  const onboarding = await vite.ssrLoadModule('/game/onboarding.ts');
  const { baseAttributes } = await vite.ssrLoadModule('/game/engine.ts');
  const { pendingSpecialContext, exportCareerBackup, decodePortableCareer } = await vite.ssrLoadModule('/game/special3d-backup.ts');
  const { newCheckpoint } = await vite.ssrLoadModule('/game/special3d.ts');
  const { SAVE_KEY, decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const seedCareer = { ...state, lastCalendarDate: undefined };
  const clubId = 'santos';
  let trial = onboarding.startTrial(onboarding.newTrialState(state.seed, 'ATA'));
  for (const task of ['pass', 'shot', 'control']) {
    const { id: actionId, target: timing, lane, power } = onboarding.trialChallenge(trial);
    trial = onboarding.submitTrialAction(trial, { task, actionId, timing, lane, sector: lane, power });
  }
  trial = onboarding.confirmTrial(trial);
  const youth = onboarding.buildYouthRecord({ careerSeed: state.seed, playerId: state.player.id,
    clubId, position: 'ATA', qualities: onboarding.bestCompletedTrial(trial).qualities, clubPotential: 70, youthTrophies: [] });
  const healthyProspect = {
    ...seedCareer, initialClubId: clubId, saveVersion: 8, history: [], clubHistory: [{ clubId, titles: [] }],
    balance: 0, currentCompetition: 'Liga', mode: 'normal', originCountry: 'Brasil', highestOvr: 60, leagueAssignments: {}, leagueTables: {},
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    player: { ...state.player, clubId, name: 'Atleta Teste', position: 'ATA', nationality: 'Brasil', age: youth.promotionAge,
      preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, attributes: baseAttributes(), form: 70, fame: 5,
      salary: 6_000, marketValue: 180_000, games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0,
      titles: [], awards: [], judasAt: [], clubIdolatry: {} },
    contract: { clubId, monthlySalary: 6_000, seasonsRemaining: 3, role: 'promessa', expectedMinutes: 25 },
    onboarding: { version: 1, stage: 'debut', trial, youth, profile: 'equilibrado', debutMomentId: `debut:${state.player.id}:2030`, sportsMomentsUsed: 0 },
  };
  const save = (career) => JSON.stringify({ version: 8, career });
  const debut = pendingSpecialContext(healthyProspect);
  assert.ok(debut);
  const twoAttempts = { version: 1, momentId: debut.momentId, fixtureId: debut.fixtureId, attemptsUsed: 2,
    actionResults: ['received', 'returned', 'post', 'received', 'returned', 'wide'],
    scoreDelta: { home: 0, away: 0 }, outcome: 'wide', completedAt: `${debut.date}T23:59:00.000Z` };
  const completedDebut = { ...healthyProspect, onboarding: { ...healthyProspect.onboarding,
    stage: 'complete', debut: twoAttempts, sportsMomentsUsed: 1 } };
  const reopenedDebut = decodeSave(save(completedDebut)).career;
  assert.deepEqual(reopenedDebut.onboarding.debut, twoAttempts);
  assert.equal(reopenedDebut.player.goals, 0);
  assert.equal(pendingSpecialContext(reopenedDebut), null);
  assert.equal(completeInjuredDebut(healthyProspect), healthyProspect);
  const injuredProspect = registerEventInjury(healthyProspect, 'last-youth-training', '2030-02-25', 2);
  assert.equal(pendingSpecialContext(decodeSave(save(injuredProspect)).career), null);
  const checkpoint = newCheckpoint(debut);
  const entries = new Map([[SAVE_KEY, save(injuredProspect)], [`o-rei:special3d:${debut.momentId}`, JSON.stringify(checkpoint)]]);
  const portable = exportCareerBackup({ getItem: (key) => entries.get(key) ?? null });
  assert.equal(decodePortableCareer(portable).special3dCheckpoint, undefined);
  assert.throws(() => decodePortableCareer(JSON.stringify({ ...JSON.parse(portable), special3dCheckpoint: checkpoint })), /sem partida/);
  const missed = completeInjuredDebut(injuredProspect);
  const restored = decodeSave(save(missed)).career;
  assert.equal(restored.onboarding.stage, 'complete');
  assert.equal(restored.onboarding.debut, undefined);
  assert.equal(restored.onboarding.sportsMomentsUsed, 0);
  assert.deepEqual(restored.onboarding.debutMissedForInjury, { date: '2030-03-01', availableOn: '2030-03-11' });
  assert.deepEqual(restored.onboarding.youth, youth);
  assert.equal(completeInjuredDebut(restored), restored);
  assert.throws(() => decodeSave(save({ ...missed, eligibility: undefined })), /médico/);

  const { enterDatedSeason, advanceCareerCalendar } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { setWorldCupCall } = await vite.ssrLoadModule('/game/calendar-budget.ts');
  const { clubs } = await vite.ssrLoadModule('/game/catalog.ts');
  const worldPlayer = { ...healthyProspect.player, age: 26, fame: 2,
    attributes: Object.fromEntries(Object.keys(baseAttributes()).map((key) => [key, 95])) };
  const worldCareer = enterDatedSeason({ ...healthyProspect, season: 2026, onboarding: undefined, player: worldPlayer,
    contract: { ...healthyProspect.contract, role: 'estrela', expectedMinutes: 95 },
    leagueAssignments: Object.fromEntries(clubs.map((club) => [club.id, club.leagueId])) });
  const dated = worldCareer.datedSeason;
  const cup = dated.calendar.editions.find((edition) => edition.competitionId === 'wc');
  const rosterDate = new Date(Date.parse(cup.start) - 86_400_000).toISOString().slice(0, 10);
  const openRoster = { ...worldCareer, datedSeason: { ...dated, eventPlan: [],
    calendar: { ...dated.calendar, currentDate: rosterDate, editions: [cup] } } };
  const beforeCall = registerEventInjury(openRoster, 'training-before-world-cup', rosterDate, 4);
  const notCalled = advanceCareerCalendar(beforeCall, 'world-cup-injured-before-call').state;
  assert.equal(notCalled.datedSeason.worldCupSelection.status, 'not-called');
  assert.equal(notCalled.datedSeason.worldCupSelection.reason, 'injury');
  assert.equal(notCalled.datedSeason.attention.worldCupPending, false);
  const called = { ...openRoster, datedSeason: { ...openRoster.datedSeason, attention: setWorldCupCall(dated.attention, true) } };
  const injuredAfterCall = registerEventInjury(called, 'training-after-call', rosterDate, 4);
  let world = injuredAfterCall;
  for (let step = 0; step < 3; step++) {
    const next = advanceCareerCalendar(world, `world-cup-after-call:${step}`);
    world = next.state;
    const absences = Object.values(world.datedSeason.fixtureAppearances ?? {}).filter((appearance) => appearance.clubId === 'national-BR');
    if (absences.length) {
      assert.equal(absences[0].played, false);
      assert.equal(absences[0].reason, 'injury');
      assert.equal(next.pendingFixture, undefined);
      break;
    }
  }
  assert.ok(Object.values(world.datedSeason.fixtureAppearances ?? {}).some((appearance) =>
    appearance.clubId === 'national-BR' && appearance.reason === 'injury'));
  assert.equal(decodeSave(save(world)).career.datedSeason.pendingMoment, undefined);
  console.log('Fixture eligibility: dated recovery, severity, bench, scoped suspensions, injured debut and World Cup absences passed.');
} finally {
  await vite.close();
}
