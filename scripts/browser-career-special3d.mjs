import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const dataServer = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
const { clubs, competitions } = await dataServer.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr } = await dataServer.ssrLoadModule('/game/engine.ts');
const { enterDatedSeason } = await dataServer.ssrLoadModule('/game/calendar-career.ts');
const { createCompetitionEdition } = await dataServer.ssrLoadModule('/game/calendar-fixtures.ts');
const { createMatchMoment } = await dataServer.ssrLoadModule('/game/match-moments.ts');
const { decodeSave } = await dataServer.ssrLoadModule('/game/persistence.ts');
const { exportCareerBackup, importCareerBackup, pendingSpecialContext } = await dataServer.ssrLoadModule('/game/special3d-backup.ts');
const { newCheckpoint, startScene, beginGesture } = await dataServer.ssrLoadModule('/game/special3d.ts');
const flamengo = clubs.find((item) => item.name === 'Flamengo');
const river = clubs.find((item) => item.name === 'River Plate');
assert.ok(flamengo && river);
const attributes = { ...baseAttributes(), finalizacao: 88, velocidade: 82, forca: 80 };
const player = { id: 'career-3d-player', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
  preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: flamengo.id,
  attributes, form: 78, fame: 35, salary: 80_000, marketValue: 1_800_000, games: 0, goals: 0,
  assists: 0, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [],
  clubIdolatry: { [flamengo.id]: 18 } };
let career = { seed: 104, season: 2027, saveVersion: 8, player, history: [],
  clubHistory: [{ clubId: flamengo.id, titles: [] }], currentCompetition: 'Brasileirão Série A',
  mode: 'normal', balance: 0, contract: { clubId: flamengo.id, monthlySalary: 80_000,
    seasonsRemaining: 3, role: 'estrela', expectedMinutes: 95 },
  leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
  shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
  nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: 'Brasil',
  highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
  competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
career = enterDatedSeason(career);
const edition = createCompetitionEdition({ id: 'edition:lib:2027:career3d', competitionId: 'lib',
  seasonId: career.datedSeason.calendar.season.id, start: '2027-05-20', end: '2027-05-24',
  participants: [flamengo.id, river.id], format: 'knockout', seed: career.seed,
  tiePolicy: 'extraTimeAndPenalties', qualification: { status: 'confirmed', source: 'teste da final jogável' } });
const fixture = edition.fixtures[0];
const moment = { ...createMatchMoment({ fixture, edition, careerSeed: career.seed,
  playerId: player.id, playerClubId: flamengo.id, position: 'ATA', effectiveAttributesSnapshot: attributes,
  strengths: { [flamengo.id]: 80, [river.id]: 78 }, minute: 85, score: { home: 1, away: 1 },
  objective: 'scoreToWin' }), mode: 'special3d' };
career = { ...career, datedSeason: { ...career.datedSeason,
  calendar: { ...career.datedSeason.calendar, currentDate: fixture.date,
    editions: [...career.datedSeason.calendar.editions, edition] },
  pendingFixtureId: fixture.id, pendingMoment: moment,
  fixtureAppearances: { [fixture.id]: { clubId: flamengo.id, played: true,
    role: 'estrela', expectedMinutes: 95, injured: false } } } };
const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
  seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
const save = JSON.stringify({ version: 8, career, flow });
decodeSave(save);

// The portable file must carry the exact pending gesture, and reject another fixture.
const memoryStorage = () => {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)), removeItem: (key) => entries.delete(key) };
};
const source = memoryStorage();
source.setItem('o-rei-career', save);
const frozen = pendingSpecialContext(career);
assert.ok(frozen);
const pending = beginGesture(startScene(newCheckpoint(frozen)), { x: 0, force: .8, curve: 0 });
const checkpointKey = `o-rei:special3d:${frozen.momentId}`;
source.setItem(checkpointKey, JSON.stringify(pending));
const portable = exportCareerBackup(source);
const destination = memoryStorage();
importCareerBackup(destination, portable);
assert.deepEqual(JSON.parse(destination.getItem(checkpointKey)), pending);
const invalid = JSON.parse(portable);
invalid.special3dCheckpoint.context.fixtureId = 'other-fixture';
assert.throws(() => importCareerBackup(destination, JSON.stringify(invalid)));
assert.deepEqual(JSON.parse(destination.getItem(checkpointKey)), pending);

const server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4195, strictPort: true } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await context.addInitScript((value) => { if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value); }, save);
  const page = await context.newPage();
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:4195/');
  await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
  await page.getByRole('button', { name: 'JOGAR LANCE 3D' }).click();
  await page.locator('.special3d-stage canvas').waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'ENTRAR EM CAMPO' }).click();
  await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
  await page.reload();
  await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
  await page.getByRole('button', { name: 'JOGAR LANCE 3D' }).click();
  await page.locator('.special3d-stage canvas').waitFor();
  assert.equal(await page.getByRole('button', { name: 'ENTRAR EM CAMPO' }).count(), 0, 'checkpoint resumes');
  await page.getByRole('button', { name: 'RETOMAR', exact: true }).click();
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await page.getByRole('button', { name: 'PASSAR', exact: true }).count()) {
      await page.getByRole('button', { name: 'PASSAR', exact: true }).click();
      await page.getByText('CHUTE', { exact: true }).waitFor({ timeout: 7000 });
    }
    await page.getByRole('button', { name: 'CHUTAR', exact: true }).click();
    await page.waitForTimeout(3100);
    if (await page.locator('.special3d-result').count()) break;
  }
  await page.locator('.special3d-result').waitFor({ timeout: 9000 });
  await page.getByRole('button', { name: 'VOLTAR À CARREIRA' }).click();
  await page.waitForTimeout(400);
  const settled = await page.evaluate((fixtureId) => {
    const state = JSON.parse(localStorage.getItem('o-rei-career')).career;
    const played = state.datedSeason.calendar.editions.flatMap((edition) => edition.fixtures)
      .find((item) => item.id === fixtureId);
    return { pending: state.datedSeason.pendingFixtureId, results: state.datedSeason.momentResults,
      score: played.score, status: played.status };
  }, fixture.id);
  assert.equal(settled.pending, undefined);
  assert.equal(settled.status, 'complete');
  assert.equal(settled.results.filter((item) => item.fixtureId === fixture.id).length, 1);
  assert.equal(settled.results[0].finalScore.home, settled.score.home);
  assert.deepEqual(errors, []);
  console.log(`Career 3D fixture: checkpoint, gesture, ${settled.score.home}–${settled.score.away}, single result passed`);
} finally { await browser?.close(); await server.close(); await dataServer.close(); }
