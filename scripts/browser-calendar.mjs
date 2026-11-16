import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const dataServer = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
const { clubs, competitions } = await dataServer.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr } = await dataServer.ssrLoadModule('/game/engine.ts');
const { decodeSave } = await dataServer.ssrLoadModule('/game/persistence.ts');
const server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4194, strictPort: true } });
await server.listen();
let browser;
try {
  const club = clubs.find((item) => item.name === 'Chapecoense');
  assert.ok(club);
  const player = { id: 'browser-calendar-player', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: club.id, attributes: baseAttributes(),
    form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
    saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 18 } };
  const career = { seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
    currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal',
    balance: 0, contract: { clubId: club.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country,
    highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
    competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
    seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
  const save = JSON.stringify({ version: 8, career, flow });
  decodeSave(save);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const viewport of [{ width: 1365, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
    await context.addInitScript((value) => {
      if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value);
    }, save);
    const page = await context.newPage();
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('http://127.0.0.1:4194/');
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await page.getByRole('button', { name: 'CONTINUAR', exact: true }).click();
    await page.locator('.season-calendar').waitFor();
    assert.equal(await page.getByText('Temporada em andamento').count(), 1);
    await page.getByRole('button', { name: 'PAUSAR CALENDÁRIO' }).click();
    const paused = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason.calendar.currentDate);
    await page.waitForTimeout(1100);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason.calendar.currentDate), paused, 'pause stops dates');
    const beforeReload = await page.evaluate(() => localStorage.getItem('o-rei-career'));
    decodeSave(beforeReload);
    await page.reload();
    const beforeContinue = await page.evaluate(() => ({
      date: JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason?.calendar.currentDate,
      warning: document.querySelector('[role="alert"]')?.textContent,
    }));
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    const resumed = await page.evaluate(() => ({
      date: JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason?.calendar.currentDate,
      screen: document.body.innerText.slice(0, 400),
    }));
    assert.equal(resumed.date, paused, `reload retains date: ${JSON.stringify({ beforeContinue, resumed })}`);
    const speed = page.getByRole('button', { name: /MODO NORMAL/ });
    if (await speed.count()) await speed.click();
    await page.getByRole('button', { name: 'RETOMAR CALENDÁRIO' }).click();
    for (let turn = 0; turn < 65; turn++) {
      const state = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
      if (state.history.length === 1) break;
      const completeSocial = page.getByRole('button', { name: 'Concluir cena' });
      if (await completeSocial.count() && await completeSocial.isEnabled()) { await completeSocial.click(); continue; }
      const decisions = page.locator('.inline-event:not(.season-summary) button:visible');
      if (await decisions.count()) { await decisions.first().click(); continue; }
      if (await page.locator('.arena').count()) {
        if (await page.getByRole('button', { name: 'COMEÇAR', exact: true }).count()) await page.getByRole('button', { name: 'COMEÇAR', exact: true }).click();
        if (await page.locator('.arena-mode-shot').count()) await page.getByRole('button', { name: 'Chutar esquerda' }).click();
        else if (await page.locator('.arena-mode-timing, .arena-mode-goldZone').count()) await page.getByRole('button', { name: 'PARAR · ESPAÇO' }).click();
        else if (await page.locator('.arena-mode-throughPass').count()) {
          for (let attempt = 0; attempt < 3 && await page.locator('.arena').count(); attempt++) await page.getByRole('button', { name: 'SOLTAR PASSE · ESPAÇO' }).click();
        }
        else throw new Error(`Uncovered playable moment: ${(await page.locator('.arena header h2').innerText())}`);
        await page.locator('.arena').waitFor({ state: 'detached', timeout: 5000 });
        continue;
      }
      const continueCalendar = page.getByRole('button', { name: /^(CONTINUAR|RETOMAR CALENDÁRIO)$/ });
      if (await continueCalendar.count() && await continueCalendar.isEnabled()) { await continueCalendar.click(); continue; }
      await page.waitForTimeout(700);
    }
    const final = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
    const storageLengths = await page.evaluate(() => Object.fromEntries(['o-rei-career', 'o-rei-career:backup', 'o-rei-career:damaged'].map((key) => [key, localStorage.getItem(key)?.length ?? 0])));
    let saveError = 'valid'; try { decodeSave(await page.evaluate(() => localStorage.getItem('o-rei-career'))); } catch (error) { saveError = error.message; }
    assert.equal(final.history.length, 1, `season completed at ${final.datedSeason?.calendar.currentDate ?? 'no dated season'}; lengths ${JSON.stringify(storageLengths)}; decode ${saveError}; ${JSON.stringify((await page.locator('body').innerText()).slice(-500))}`);
    assert.equal(final.attentionHistory[0].used.social.length, 1, 'social scene persisted');
    assert.equal(final.attentionHistory[0].used.retrospective.length, 1, 'retrospective once');
    assert.equal(final.player.age, 24, 'birthday once');
    assert.equal(final.balance >= 480_000, true, 'salary credited monthly');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no horizontal overflow');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'EXPORTAR SAVE' }).click()]);
    const exported = await readFile(await download.path(), 'utf8');
    assert.equal(decodeSave(exported).career.history.length, 1, 'export includes completed season');
    await Promise.all([page.waitForEvent('load'), page.locator('.save-tools input[type="file"]').last().setInputFiles({ name: 'o-rei-save.json', mimeType: 'application/json', buffer: Buffer.from(exported) })]);
    assert.equal(decodeSave(await page.evaluate(() => localStorage.getItem('o-rei-career'))).career.history.length, 1, 'import restores completed season');
    const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
    assert.equal(manifest.short_name, 'O REI', 'PWA manifest still served');
    assert.deepEqual(errors, []);
    console.log(`Calendar browser ${viewport.width}px: pause, reload, social event, 12 months, export/import, PWA manifest passed`);
    await context.close();
  }
} finally { await browser?.close(); await server.close(); await dataServer.close(); }
