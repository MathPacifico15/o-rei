// Run after npm run build:local using the installed Chrome browser.
import assert from 'node:assert/strict';
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';

const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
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
  const raw = JSON.stringify({ version: 8, career, flow: { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
    seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null } });
  decodeSave(raw);
  server = await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4288, strictPort: true } });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  await context.addInitScript((save) => { if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', save); }, raw);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:4288/');
  await page.getByRole('button', { name: 'CONTINUAR CARREIRA' }).tap();
  const panel = page.getByRole('region', { name: 'Bem-estar e imagem pública' });
  const mood = panel.getByRole('definition').filter({ hasText: 'Sob pressão' });
  await mood.waitFor();
  assert.match(await panel.locator('.mental-public__cause').innerText(), /Entrevista em apuração.*Expira em/);
  assert.equal(await panel.getByText('896.490', { exact: true }).count(), 1);
  assert.equal(await panel.getByRole('meter', { name: 'Confiança pública' }).getAttribute('value'), '42');
  const why = panel.getByText('Por que estou assim?', { exact: true });
  await why.focus();
  await why.press('Enter');
  assert.ok(await panel.getByText('Título continental', { exact: true }).isVisible());
  assert.ok(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
  const respond = panel.getByRole('button', { name: 'Contestar a alegação' });
  assert.ok(await respond.isVisible());
  assert.ok((await respond.boundingBox()).height >= 44);
  assert.ok(await panel.getByText(/Prazo combinado.*Custo máximo/).isVisible());
  await respond.tap();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.mentalPublic.incidents[0].response === 'deny');
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.mentalPublic);
  await page.reload();
  await page.getByRole('button', { name: 'CONTINUAR CARREIRA' }).tap();
  await mood.waitFor();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.mentalPublic);
  assert.deepEqual(after, before);
  assert.deepEqual(errors, []);
  console.log('Mental public UI: keyboard disclosure, visible cause/latency and obligation, touch response, and unchanged mental/media save after reload.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  await data.close();
}
