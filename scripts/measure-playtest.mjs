import assert from 'node:assert/strict';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium, errors as playwrightErrors } from 'playwright';
import { createServer } from 'vite';

const build = resolve(process.env.O_REI_PLAYTEST_BUILD ?? 'dist-local');
const publicAssets = resolve('public');
const target = resolve(process.argv[2] ?? 'tmp/playtest/browser-baseline.json');
const origin = 'http://127.0.0.1:4197';
const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false } });
const { clubs, competitions } = await vite.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr } = await vite.ssrLoadModule('/game/engine.ts');
const club = clubs.find((item) => item.name === 'Chapecoense');
assert.ok(club);
const player = { id: 'benchmark-player', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
  preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: club.id, attributes: baseAttributes(),
  form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0,
  cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 18 } };
const career = { seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
  currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal',
  balance: 0, contract: { clubId: club.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
  leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
  shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
  nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country,
  highestOvr: computeOvr(player) };
const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
  seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
const save = JSON.stringify({ version: 8, career, flow });

const rounded = (elapsed) => Math.round(elapsed);
async function measure(browser, viewport) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  const run = { viewport, loadMs: 0, runMs: 0, errors: [], completed: false, telemetry: null };
  page.on('pageerror', (error) => run.errors.push(error.message));
  await page.addInitScript((value) => {
    if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value);
  }, save);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') return route.continue();
    if (url.origin !== origin) return route.abort();
    const resource = url.pathname === '/' ? 'index.html' : '.' + decodeURIComponent(url.pathname);
    const path = resolve(build, resource);
    if (!path.startsWith(build + sep)) return route.fulfill({ status: 403 });
    let file = path;
    try { await access(file); }
    catch {
      file = resolve(publicAssets, resource);
      if (!file.startsWith(publicAssets + sep)) return route.fulfill({ status: 403 });
    }
    try { await route.fulfill({ path: file, headers: { 'Cache-Control': 'no-store' } }); }
    catch { await route.fulfill({ status: 404 }); }
  });
  const started = performance.now();
  try {
    await page.goto(origin + '/?playtest=1');
    await page.getByRole('button', { name: /Continuar carreira/i }).click();
    await page.locator('.season-calendar__advance').waitFor();
    run.loadMs = rounded(performance.now() - started);
    const seasonStart = performance.now();
    while (performance.now() - seasonStart < 100_000) {
      if (await page.locator('.season-summary, .celebration-shell').first().isVisible()) {
        const confirmation = page.locator('.celebration-shell button').first();
        if (await confirmation.isVisible()) await confirmation.click();
        await page.locator('.season-summary').waitFor();
        run.completed = true;
        break;
      }
      const field = page.locator('.special3d-overlay');
      const actions = await field.isVisible() ? [
        field.getByRole('button', {
          name: /^(Entrar em campo|Retomar|Passar|Finalizar|Chutar|Cabecear|Repor|Mergulhar|Pular replay|Voltar à carreira)$/i,
        }).first(),
      ] : [
        page.getByRole('button', { name: 'Fechar aviso', exact: true }).first(),
        page.getByRole('button', { name: 'Concluir cena', exact: true }).first(),
        page.locator('.social-controls fieldset button[aria-pressed=false]').first(),
        page.locator('.inline-event:not(.social-controls,.season-summary,.market-inline) button:visible').first(),
        page.locator('.arena').getByRole('button', { name: /^Começar$/i }).first(),
        page.locator('.arena').getByRole('button', { name: /^(Confirmar resultado|Chutar esquerda|Parar|Soltar passe)/i }).first(),
        page.getByRole('button', { name: /^(Começar temporada|Avançar calendário)$/i }).first(),
      ];
      let acted = false;
      for (const locator of actions) {
        if (!(await locator.isVisible()) || !(await locator.isEnabled())) continue;
        try {
          await locator.click({ timeout: 600 });
          acted = true;
        } catch (error) {
          if (!(error instanceof playwrightErrors.TimeoutError)) throw error;
        }
        break;
      }
      if (!acted) await page.waitForTimeout(125);
    }
    run.runMs = rounded(performance.now() - seasonStart);
    if (!run.completed) {
      const stage = await page.locator('.arena h2, .inline-event h3, .special3d-overlay h2, .season-calendar__advance')
        .allTextContents();
      run.errors.push(`A temporada não foi concluída no limite do roteiro automatizado. Estado visível: ${stage.join(' / ')}`);
    }
    run.telemetry = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei:playtest:v1') ?? 'null'));
  } catch (error) {
    run.runMs = rounded(performance.now() - started - run.loadMs);
    run.errors.push(error.message);
    run.telemetry = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei:playtest:v1') ?? 'null')).catch(() => null);
  } finally { await context.close(); }
  return run;
}

let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const runs = [];
  for (const viewport of [{ width: 1280, height: 850 }, { width: 390, height: 844 }]) {
    const run = await measure(browser, viewport);
    runs.push(run);
    console.log(JSON.stringify(run));
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify({ method: 'automated scripted season from an existing save', runs }, null, 2));
  assert.ok(runs.every((run) => run.completed && run.errors.length === 0), 'automated seasons complete without errors');
  assert.ok(runs.every(({ telemetry }) => telemetry?.sessions?.some((session) =>
    session.years === 1 && session.attempts > 0 && session.errors === 0 &&
    session.ms.calendar > 0 && session.ms.minigame > 0 && session.ms.optional === 0)),
  'instrumented build records one year, active time and match attempts without optional play');
} finally {
  await browser?.close();
  await vite.close();
}
