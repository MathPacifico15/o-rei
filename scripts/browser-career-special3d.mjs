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
const { exportCareerBackup, importCareerBackup, pendingSpecialContext, PORTABLE_BACKUP_KEY } = await dataServer.ssrLoadModule('/game/special3d-backup.ts');
const { newCheckpoint, startScene, beginGesture, stepWithBall, stepSpecial } = await dataServer.ssrLoadModule('/game/special3d.ts');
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
for (const template of ['pass-shot', 'triangulation', 'shot-block', 'cross-header']) {
  const variant = { ...career, datedSeason: { ...career.datedSeason, pendingMoment: { ...moment, sceneTemplateId: `special3d:${template}` } } };
  const restoredVariant = decodeSave(JSON.stringify({ version: 8, career: variant, flow })).career;
  const variantContext = pendingSpecialContext(restoredVariant);
  assert.equal(variantContext.sceneTemplateId, template, 'career restores the same 3D scene');
  assert.equal(variantContext.heading, attributes.cabecada, 'heading uses the frozen player attribute');
  assert.deepEqual(JSON.parse(JSON.stringify(newCheckpoint(variantContext).context)), JSON.parse(JSON.stringify(variantContext)));
}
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

// Exercise the actual cloud adapter against a fake endpoint; no external requests.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://cloud.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-key';
const { supabaseCareer } = await dataServer.ssrLoadModule('/game/supabase.ts');
const originalFetch = globalThis.fetch;
let storedCloud = null;
let writes = 0;
globalThis.fetch = async (url, options = {}) => {
  assert.ok(String(url).startsWith('https://cloud.invalid/'));
  if (options.method === 'POST') { storedCloud = JSON.parse(options.body).state; writes++; return new Response(null, { status: 204 }); }
  return new Response(JSON.stringify(storedCloud ? [{ state: storedCloud }] : []), { status: 200 });
};
try {
  const snapshot = JSON.parse(portable);
  await supabaseCareer.saveSnapshot('user', 'token', snapshot);
  const cloudSnapshot = await supabaseCareer.loadSnapshot('user', 'token');
  assert.deepEqual(JSON.parse(JSON.stringify(cloudSnapshot.special3dCheckpoint)), JSON.parse(JSON.stringify(pending)));
  const otherDevice = memoryStorage();
  importCareerBackup(otherDevice, JSON.stringify(cloudSnapshot));
  assert.deepEqual(JSON.parse(otherDevice.getItem(checkpointKey)), JSON.parse(JSON.stringify(pending)));
  const previousSnapshot = exportCareerBackup(otherDevice);
  const later = { ...cloudSnapshot, special3dCheckpoint: { ...cloudSnapshot.special3dCheckpoint, windupRemaining: .2 } };
  importCareerBackup(otherDevice, JSON.stringify(later));
  assert.deepEqual(JSON.parse(otherDevice.getItem(PORTABLE_BACKUP_KEY)), JSON.parse(previousSnapshot), 'replaced local career and pending moment remain recoverable');
  await assert.rejects(() => supabaseCareer.saveSnapshot('user', 'token', invalid));
  assert.equal(writes, 1, 'invalid checkpoint cannot overwrite cloud state');
  const moving = stepSpecial(stepWithBall(startScene(newCheckpoint(frozen)), { x: 1, z: -19 }), 1 / 30);
  const movingStore = memoryStorage(); movingStore.setItem('o-rei-career', save); movingStore.setItem(checkpointKey, JSON.stringify(moving));
  await supabaseCareer.saveSnapshot('user', 'token', JSON.parse(exportCareerBackup(movingStore)));
  const resumedCloud = await supabaseCareer.loadSnapshot('user', 'token');
  assert.deepEqual(resumedCloud.special3dCheckpoint.advanceMotion, moving.advanceMotion, 'online checkpoint keeps a partially completed advance');
  assert.deepEqual(resumedCloud.special3dCheckpoint.ball, moving.ball);
  storedCloud = career; // Legacy cloud rows stored the career directly.
  assert.equal((await supabaseCareer.loadSnapshot('user', 'token')).career.player.id, player.id);
  storedCloud = { version: 8, career, special3dCheckpoint: invalid.special3dCheckpoint };
  await assert.rejects(() => supabaseCareer.loadSnapshot('user', 'token'));
} finally { globalThis.fetch = originalFetch; }

const server = await createServer({ configFile: 'vite.local.config.ts', define: { 'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify('https://cloud.invalid'), 'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify('test-key') }, server: { host: '127.0.0.1', port: 4195, strictPort: true } });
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
  await page.getByRole('button', { name: 'Entrar em campo' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
  await page.reload();
  await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
  await page.getByRole('button', { name: 'JOGAR LANCE 3D' }).click();
  await page.locator('.special3d-stage canvas').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Entrar em campo' }).count(), 0, 'checkpoint resumes');
  await page.getByRole('button', { name: 'Retomar', exact: true }).click();
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await page.getByRole('button', { name: 'Passar', exact: true }).count()) {
      await page.getByRole('button', { name: 'Passar', exact: true }).click();
      await page.getByRole('button', { name: 'Chutar', exact: true }).waitFor({ timeout: 7000 });
    }
    await page.getByRole('button', { name: 'Chutar', exact: true }).click();
    await page.waitForTimeout(3100);
    if (await page.locator('.special3d-result').count()) break;
  }
  await page.locator('.special3d-result').waitFor({ timeout: 9000 });
  await page.getByRole('button', { name: 'Voltar à carreira' }).click();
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
  await context.close();
  for (const template of ['pass-shot', 'triangulation', 'shot-block', 'cross-header']) {
    const variant = { ...career, datedSeason: { ...career.datedSeason, pendingMoment: { ...moment, sceneTemplateId: `special3d:${template}` } } };
    const variantContext = await browser.newContext({ viewport: { width: 1365, height: 900 } });
    await variantContext.addInitScript((value) => localStorage.setItem('o-rei-career', value), JSON.stringify({ version: 8, career: variant, flow }));
    const variantPage = await variantContext.newPage();
    const variantErrors = []; variantPage.on('pageerror', (error) => variantErrors.push(error.message));
    await variantPage.goto('http://127.0.0.1:4195/');
    await variantPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await variantPage.getByRole('button', { name: 'JOGAR LANCE 3D' }).click();
    await variantPage.getByRole('button', { name: 'Entrar em campo' }).click();
    for (let attempt = 0; attempt < 2; attempt++) {
      if (template === 'pass-shot' || template === 'triangulation') {
        await variantPage.getByRole('button', { name: 'Passar', exact: true }).click();
        await variantPage.getByRole('button', { name: 'Chutar', exact: true }).waitFor({ timeout: 8000 });
      }
      const action = template === 'cross-header' ? 'Cabecear' : 'Chutar';
      await variantPage.getByRole('button', { name: action, exact: true }).click({ timeout: 8000 });
      try { await variantPage.locator('.special3d-result').waitFor({ timeout: 5000 }); break; } catch { /* A missed first attempt resumes the same fixture. */ }
    }
    await variantPage.getByRole('button', { name: 'Voltar à carreira' }).click({ timeout: 10000 });
    await variantPage.waitForTimeout(300);
    const result = await variantPage.evaluate((fixtureId) => {
      const state = JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason;
      return { fixture: state.calendar.editions.flatMap((item) => item.fixtures).find((item) => item.id === fixtureId), results: state.momentResults.filter((item) => item.fixtureId === fixtureId) };
    }, fixture.id);
    assert.equal(result.fixture.status, 'complete', `${template} resolves its career fixture`);
    assert.equal(result.results.length, 1, `${template} applies its result once`);
    assert.deepEqual(variantErrors, []);
    await variantContext.close();
    console.log(`Career 3D family passed: ${template}`);
  }
  const syncContext = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await syncContext.addInitScript(({ careerSave, key, checkpoint }) => {
    if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', careerSave);
    if (!localStorage.getItem(key)) localStorage.setItem(key, checkpoint);
    localStorage.setItem('o-rei:supabase-session', JSON.stringify({ userId: 'fake-user', token: 'fake-token' }));
  }, { careerSave: save, key: checkpointKey, checkpoint: JSON.stringify(pending) });
  const syncPage = await syncContext.newPage();
  let sentSnapshot;
  await syncPage.route('https://cloud.invalid/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': '*' };
    if (route.request().method() === 'OPTIONS') await route.fulfill({ status: 204, headers });
    else if (route.request().method() === 'POST') { sentSnapshot = JSON.parse(route.request().postData()).state; await route.fulfill({ status: 204, headers }); }
    else await route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify([{ state: JSON.parse(portable) }]) });
  });
  await syncPage.goto('http://127.0.0.1:4195/');
  await syncPage.getByRole('button', { name: /CONTA CONECTADA/ }).click();
  await syncPage.getByRole('button', { name: /NESTE DISPOSITIVO/ }).click();
  await syncPage.getByText('Carreira sincronizada com a conta.').waitFor();
  assert.equal(sentSnapshot.special3dCheckpoint.context.momentId, frozen.momentId, 'account UI uploads the pending moment');
  await syncContext.close();
  console.log('Account UI: local career and pending moment synced to fake service');
  const downloadContext = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await downloadContext.addInitScript(({ careerSave, key, checkpoint }) => {
    if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', careerSave);
    if (!localStorage.getItem(key)) localStorage.setItem(key, checkpoint);
    localStorage.setItem('o-rei:supabase-session', JSON.stringify({ userId: 'fake-user', token: 'fake-token' }));
  }, { careerSave: save, key: checkpointKey, checkpoint: JSON.stringify(pending) });
  const downloadPage = await downloadContext.newPage();
  const remote = JSON.parse(portable); remote.special3dCheckpoint.windupRemaining = .1;
  await downloadPage.route('https://cloud.invalid/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify([{ state: remote }]) }));
  await downloadPage.goto('http://127.0.0.1:4195/');
  await downloadPage.getByRole('button', { name: /CONTA CONECTADA/ }).click();
  await downloadPage.getByRole('button', { name: /SAVE ONLINE/ }).click();
  await downloadPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).waitFor();
  const restoredSync = await downloadPage.evaluate(({ key, backupKey }) => ({ checkpoint: JSON.parse(localStorage.getItem(key)), backup: JSON.parse(localStorage.getItem(backupKey)) }), { key: checkpointKey, backupKey: PORTABLE_BACKUP_KEY });
  assert.equal(restoredSync.checkpoint.windupRemaining, .1, 'account UI restores the online moment');
  assert.equal(restoredSync.backup.special3dCheckpoint.windupRemaining, pending.windupRemaining, 'previous local moment is recoverable');
  await downloadContext.close();
  console.log('Account UI: online moment restored and previous local moment backed up');
} finally { await browser?.close(); await server.close(); await dataServer.close(); }
