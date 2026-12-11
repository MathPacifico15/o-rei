// Run after npm run build:local using the installed Chrome browser.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { routeLocalBuild } from './browser-local-build.mjs';
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4288';
const output = process.env.O_REI_QA_OUTPUT;
const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
let browser, server;
try {
  const { initialCareerClubs } = await data.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr } = await data.ssrLoadModule('/game/engine.ts');
  const { createMentalPublicState, applyMentalPublicEvent, openMentalPublicMonth, openPublicIncident, advancePublicIncident, registerPublicObligation } = await data.ssrLoadModule('/game/mental-public.ts');
  const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
  const date = '2026-03-15';
  let mental = openMentalPublicMonth(createMentalPublicState({ happiness: 84, fame: 70, followers: 1_000_000 }), '2026-03');
  mental = applyMentalPublicEvent(mental, { id: 'continental', date: '2026-03-03', cause: 'Título continental', kind: 'continental_title', trophyId: 'trophy:lib:2026' });
  mental = applyMentalPublicEvent(mental, { id: 'press-test', date: '2026-03-10', cause: 'Entrevista em apuração', mood: { id: 'under_pressure', durationMonths: 1 }, fameDelta: 4, followerPercent: -.10, publicTrustDelta: -8 });
  mental = registerPublicObligation(mental, { id: 'test-contract', establishedAt: '2026-03-02', maxCost: 100, cause: 'Prazo combinado' });
  mental = openPublicIncident(mental, { id: 'test-story', date: '2026-03-10', cause: 'Alegação de atraso', evidence: 'unverified', personIds: ['npc:jornalista'], reach: 'national', severity: 3, obligationId: 'test-contract' });
  mental = advancePublicIncident(mental, 'test-story', { id: 'publish-test', date: '2026-03-12', type: 'publish' });
  mental = openPublicIncident(mental, { id: 'recorded-story', date: '2026-03-11', cause: 'Entrevista arquivada',
    evidence: 'recorded', evidenceRef: 'fixture:press', personIds: ['npc:jornalista'], reach: 'local', severity: 1 });
  const player = { id: 'mental-ui-test', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA', preferredFoot: 'Direito',
    heightCm: 180, shirtNumber: 9, age: 23, clubId: 'santos', attributes: baseAttributes(), form: 70, fame: mental.fame,
    happiness: mental.happiness, followers: mental.followers, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0,
    cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { santos: 18 } };
  const career = { seed: 104, season: 2026, saveVersion: 8, player, history: [], clubHistory: [{ clubId: 'santos', titles: [] }],
    currentCompetition: 'Brasileirão Série A', mode: 'normal', balance: 0, lastCalendarDate: date,
    contract: { clubId: 'santos', monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(initialCareerClubs.map((club) => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: 'Brasil', highestOvr: computeOvr(player), mentalPublic: mental };
  const fixture = (value) => JSON.stringify({ version: 8, career: value, flow: { screen: 'career',
    lastResult: null, event: null, eventQueue: [], seasonSummary: false, seasonConsequences: [], upgradeReady: false,
    activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null } });
  const raw = fixture(career);
  decodeSave(raw);
  if (!process.env.O_REI_BROWSER_BUILD)
    server = await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4288, strictPort: true } });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  if (output) await mkdir(output, { recursive: true });

  async function profile(save, width, reducedMotion = 'no-preference') {
    const context = await browser.newContext({ hasTouch: true, viewport: { width, height: 844 }, reducedMotion });
    await context.addInitScript((value) => {
      if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value);
    }, save);
    await routeLocalBuild(context, origin);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin);
    return { context, page, errors };
  }

  async function life(page) {
    await page.getByRole('button', { name: 'CONTINUAR CARREIRA' }).tap();
    if (!await page.getByRole('region', { name: 'Bem-estar', exact: true }).isVisible()) {
      await page.getByRole('button', { name: 'Vida', exact: true }).tap();
    }
    await page.getByRole('region', { name: 'Mídia', exact: true }).waitFor();
  }

  const { context, page, errors } = await profile(raw, 390);
  await life(page);
  const wellbeing = page.getByRole('region', { name: 'Bem-estar', exact: true });
  const media = page.getByRole('region', { name: 'Mídia', exact: true });
  await wellbeing.locator('.mental-public__mood').filter({ hasText: /^Sob pressão$/ }).waitFor();
  const impact = wellbeing.locator('.mental-public__cause');
  assert.equal(await impact.getAttribute('data-effect-id'), 'press-test');
  assert.deepEqual(await impact.locator('time').evaluateAll(nodes => nodes.map(node => node.dateTime)), ['2026-03-10', '2026-04-01']);
  assert.match(await impact.innerText(), /Entrevista em apuração.*Expira em/);
  assert.match(await wellbeing.locator('.mental-public__impact').innerText(), /−1 técnico/);
  assert.equal(await media.getByText('896.490', { exact: true }).count(), 1);
  assert.match(await media.locator('[data-metric=fame]').innerText(), /Em alta \+4/);
  assert.match(await media.locator('[data-metric=followers]').innerText(), /Em queda −99\.610/);
  assert.match(await media.locator('[data-metric=publicTrust]').innerText(), /Em queda −8/);
  assert.equal(await media.getByRole('meter', { name: 'Confiança pública' }).getAttribute('value'), '42');
  for (const key of ['fame', 'followers', 'publicTrust']) {
    assert.match(await media.locator('[data-metric=' + key + ']').innerText(), /Entrevista em apuração/);
  }
  const why = wellbeing.getByText('Por que estou assim?', { exact: true });
  await why.focus();
  await why.press('Enter');
  assert.ok(await wellbeing.getByText('Título continental', { exact: true }).isVisible());
  assert.ok(await wellbeing.getByText('Latente', { exact: true }).isVisible());
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const incident = media.getByRole('article', { name: 'Alegação de atraso' });
  const recorded = media.getByRole('article', { name: 'Entrevista arquivada' });
  assert.ok(await incident.getByText('Alegação sem evidência verificada', { exact: true }).isVisible());
  assert.ok(await recorded.getByText('Evidência registrada', { exact: true }).isVisible());
  assert.ok(await recorded.getByText('Rumor', { exact: true }).isVisible());
  const respond = incident.getByRole('button', { name: 'Contestar a alegação' });
  assert.ok((await respond.boundingBox()).height >= 44);
  assert.ok(await incident.getByText(/Prazo combinado.*Custo máximo/).isVisible());
  if (output) await media.locator('.mental-public__metrics').screenshot({ path: join(output, 'midia-metricas-390.png') });
  await respond.tap();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.mentalPublic.incidents
    .find(item => item.id === 'test-story').response === 'deny');
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.mentalPublic);
  await page.reload();
  await life(page);
  await wellbeing.locator('.mental-public__mood').filter({ hasText: /^Sob pressão$/ }).waitFor();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.mentalPublic);
  assert.deepEqual(after, before);
  assert.equal(await wellbeing.locator('.mental-public__cause').getAttribute('data-effect-id'), 'press-test');
  assert.deepEqual(errors, []);
  await context.close();

  const april = openMentalPublicMonth(mental, '2026-04');
  const future = fixture({ ...career, lastCalendarDate: '2026-04-02', mentalPublic: april,
    player: { ...player, happiness: april.happiness, followers: april.followers } });
  decodeSave(future);
  const later = await profile(future, 320, 'reduce');
  await life(later.page);
  const resumed = later.page.getByRole('region', { name: 'Bem-estar', exact: true });
  await resumed.locator('.mental-public__mood').filter({ hasText: /^Eufórico$/ }).waitFor();
  assert.equal(await resumed.locator('.mental-public__cause').getAttribute('data-effect-id'), 'continental');
  assert.equal(await resumed.locator('.mental-public__mood').filter({ hasText: /^Sob pressão$/ }).count(), 0);
  assert.equal(await later.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(later.errors, []);
  if (output) await resumed.screenshot({ path: join(output, 'bem-estar-apos-vigencia-320.png') });
  await later.context.close();
  console.log('Vida/Bem-estar e Mídia: teclado, toque, alta de fama e queda de seguidores, origem, rumor e evidência, validade em 390/320 px e recarga passaram.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  await data.close();
}
