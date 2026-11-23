import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';

const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
let browser, server;
try {
  const { initialCareerClubs } = await data.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr } = await data.ssrLoadModule('/game/engine.ts');
  const { careerMoment, enterDatedSeason, resolveCareerCalendarFinal } = await data.ssrLoadModule('/game/calendar-career.ts');
  const { createCompetitionEdition, resolveFixture } = await data.ssrLoadModule('/game/calendar-fixtures.ts');
  const { consumeAttention } = await data.ssrLoadModule('/game/calendar-budget.ts');
  const { minigames } = await data.ssrLoadModule('/game/minigames.ts');
  const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
  const { defaultAvatarIdentity } = await data.ssrLoadModule('/game/avatar.ts');
  const { newTrialState, startTrial, submitTrialAction, trialChallenge } = await data.ssrLoadModule('/game/onboarding.ts');

  const player = { id: 'trophy-atleta', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: 'santos',
    attributes: baseAttributes(), form: 70, fame: 25, salary: 40_000, marketValue: 800_000,
    games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [],
    clubIdolatry: { santos: 18 } };
  const startingCareer = {
    seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: 'santos', titles: [] }],
    currentCompetition: 'Brasileirão Série A', mode: 'normal', balance: 5_000_000,
    contract: { clubId: 'santos', monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(initialCareerClubs.map((club) => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: 'Brasil', highestOvr: computeOvr(player),
  };
  let career = enterDatedSeason(startingCareer);
  const makeEdition = (competitionId, start, end, format) => createCompetitionEdition({
    id: `test:${competitionId}`, competitionId, seasonId: career.datedSeason.calendar.season.id,
    participants: ['santos', 'flamengo'], start, end, format, seed: 13, tiePolicy: 'extraTimeAndPenalties',
    qualification: { status: 'confirmed', source: 'Teste de regressão no navegador' },
  });
  const firstDate = '2027-12-28';
  const secondDate = '2027-12-29';
  const first = makeEdition('lib', firstDate, firstDate, 'knockout');
  const second = makeEdition('copa-br', secondDate, secondDate, 'knockout');
  let league = makeEdition('bra-a', '2027-12-01', '2027-12-05', 'league');
  for (const fixture of league.fixtures) {
    const score = fixture.homeId === 'flamengo' ? { home: 1, away: 0 } : { home: 0, away: 1 };
    league = resolveFixture(league, fixture.id, score, fixture.date);
  }
  // Fixture setup stops at the second final. The saved first trophy is awarded by the actual domain.
  career.datedSeason.calendar.editions = [league, first, second];
  career.datedSeason.eventPlan = [];
  career.datedSeason.attention = consumeAttention(career.datedSeason.attention, 'social', 'test:social');
  const prepareFinal = (edition) => {
    const fixture = edition.fixtures[0];
    const dated = career.datedSeason;
    dated.calendar.currentDate = fixture.date;
    dated.pendingFixtureId = fixture.id;
    dated.pendingMoment = { ...careerMoment(fixture, edition, career, { santos: 80, flamengo: 80 }),
      mode: 'normal', minute: 90, score: fixture.homeId === 'santos' ? { home: 2, away: 0 } : { home: 0, away: 2 } };
    dated.attention = consumeAttention(dated.attention, 'sport', fixture.id);
    return fixture.id;
  };
  const game = minigames.find((item) => item.id === 'duelo-goleiro');
  career = resolveCareerCalendarFinal(career, prepareFinal(first), false, game.id);
  assert.equal(career.player.happiness, 77);
  assert.equal(career.mentalPublic.month.professionalHappinessApplied, 12);
  const secondFixtureId = prepareFinal(second);
  const cupFinal = { competitionId: 'copa-br', competitionName: 'Copa do Brasil · final',
    opponentClubId: 'flamengo', opponentClubName: 'Flamengo', stakes: 'cup', phase: 'title', scope: 'club',
    campaignId: second.id, decisionId: secondFixtureId };
  const lastResult = { season: career.season, games: 0, goals: 0, assists: 0, cleanSheets: 0, injuryWeeks: 0,
    events: [], finalOpportunity: true, cupFinal, finals: [cupFinal], leagueId: 'bra-a', clubId: 'santos' };
  const flow = { screen: 'career', lastResult, event: null, eventQueue: [], seasonSummary: false,
    seasonConsequences: [], upgradeReady: false, activeGame: game, gameAttempt: 0, finalQueue: [], celebration: null };
  const raw = JSON.stringify({ version: 8, career, flow });
  decodeSave(raw);

  server = await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4289, strictPort: true } });
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
  const url = 'http://127.0.0.1:4289/';
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await context.addInitScript((initial) => {
    if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', initial);
  }, raw);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const resume = () => page.getByRole('button', { name: 'CONTINUAR CARREIRA' }).click();
  const stored = async () => decodeSave(await page.evaluate(() => localStorage.getItem('o-rei-career')));
  const waitForScreen = (screen) => page.waitForFunction((target) =>
    JSON.parse(localStorage.getItem('o-rei-career')).flow.screen === target, screen);

  await page.goto(url);
  await resume();
  await page.getByRole('heading', { name: 'Duelo com o goleiro' }).waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: 'COMEÇAR', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Chutar esquerda' }).click();
  await page.getByRole('button', { name: 'CONFIRMAR RESULTADO' }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.mentalPublic.appliedTrophyIds.length === 2);
  const afterFinal = (await stored()).career;
  assert.equal(afterFinal.player.happiness, 81);
  assert.equal(afterFinal.mentalPublic.month.professionalHappinessApplied, 16);
  assert.equal(new Set(afterFinal.mentalPublic.appliedTrophyIds).size, 2);

  const continueFromCelebration = page.getByRole('button', { name: /CONTINUAR A HISTÓRIA/ });
  await continueFromCelebration.waitFor({ timeout: 8000 });
  await waitForScreen('celebration');
  const celebrationSave = (await stored()).career;
  assert.equal(celebrationSave.mentalPublic.month.professionalHappinessApplied, 16);
  assert.deepEqual(celebrationSave.mentalPublic.appliedTrophyIds, afterFinal.mentalPublic.appliedTrophyIds);

  await page.reload();
  await resume();
  await continueFromCelebration.press('Enter');
  await page.reload();
  await resume();
  await waitForScreen('career');
  const reloaded = (await stored()).career;
  assert.equal(await continueFromCelebration.count(), 0);
  assert.deepEqual(reloaded.mentalPublic, celebrationSave.mentalPublic);
  assert.equal(reloaded.player.happiness, celebrationSave.player.happiness);
  assert.deepEqual(reloaded.player.titles, celebrationSave.player.titles);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('Chrome local: duas taças no mesmo mês, teto +16, continuação por teclado e recarga sem crédito duplicado.');

  // The synthetic save ends at the review. The player confirms their promotion through the app.
  let trial = startTrial(newTrialState(startingCareer.seed, 'ATA'));
  for (let index = 0; index < 3; index++) {
    const challenge = trialChallenge(trial);
    trial = submitTrialAction(trial, { actionId: challenge.id, task: challenge.task, timing: challenge.target,
      lane: challenge.lane, sector: challenge.lane, power: challenge.power });
  }
  const prospect = { ...startingCareer, player: { ...player, age: 16, happiness: 84, avatar: defaultAvatarIdentity() },
    initialClubId: player.clubId, onboarding: { version: 1, stage: 'trial', trial, profile: 'equilibrado', sportsMomentsUsed: 0 } };
  const reviewSave = JSON.stringify({ version: 8, career: prospect,
    flow: { ...flow, screen: 'trial', lastResult: null, activeGame: null } });
  decodeSave(reviewSave);
  const debutContext = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await debutContext.addInitScript((initial) => {
    if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', initial);
  }, reviewSave);
  const debutPage = await debutContext.newPage();
  const debutErrors = [];
  debutPage.on('pageerror', (error) => debutErrors.push(error.message));
  const storedDebut = async () => decodeSave(await debutPage.evaluate(() => localStorage.getItem('o-rei-career'))).career;
  await debutPage.goto(url);
  await debutPage.getByRole('button', { name: 'CONTINUAR CARREIRA' }).click();
  await debutPage.getByRole('button', { name: 'CONTINUAR PARA A BASE' }).press('Enter');
  await debutPage.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.onboarding.stage === 'debut');
  const promoted = await storedDebut();
  const beforeDebut = promoted.onboarding.debutAttributesSnapshot;
  assert.equal(promoted.player.happiness, 84);
  assert.equal(beforeDebut.finalizacao, promoted.player.attributes.finalizacao + 2);
  assert.equal(beforeDebut.fisico, promoted.player.attributes.fisico);
  await debutPage.reload();
  await debutPage.getByRole('button', { name: 'CONTINUAR CARREIRA' }).click();
  await debutPage.getByRole('button', { name: /JOGAR ESTREIA 3D/ }).click();
  await debutPage.locator('.special3d-stage canvas').waitFor({ timeout: 20000 });
  await debutPage.getByRole('button', { name: 'ENTRAR EM CAMPO' }).click();
  await debutPage.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
  const checkpointKey = `o-rei:special3d:${promoted.onboarding.debutMomentId}`;
  await debutPage.waitForFunction((key) => Boolean(localStorage.getItem(key)), checkpointKey);
  const checkpoint = await debutPage.evaluate((key) => JSON.parse(localStorage.getItem(key)), checkpointKey);
  assert.equal(checkpoint.context.finishing, beforeDebut.finalizacao);
  assert.deepEqual((await storedDebut()).onboarding.debutAttributesSnapshot, beforeDebut);
  assert.deepEqual(debutErrors, []);
  await debutContext.close();
  console.log('Chrome local: promoção com H84, +2 de finalização na estreia 3D após recarga e checkpoint com os atributos congelados.');
} finally {
  await browser?.close();
  await server?.close();
  await data.close();
}
