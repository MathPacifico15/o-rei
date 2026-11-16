import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const source = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
const { clubs, competitions } = await source.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr } = await source.ssrLoadModule('/game/engine.ts');
const { effectiveSalaryBounds } = await source.ssrLoadModule('/game/salary.ts');
const { decodeSave } = await source.ssrLoadModule('/game/persistence.ts');
const server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4195, strictPort: true } });
await server.listen();
let browser;
try {
  const club = clubs.find((item) => item.name === 'Cruzeiro');
  assert.ok(club);
  const player = { id: 'browser-salary-player', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA', preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 26, clubId: club.id, attributes: baseAttributes(), form: 75, fame: 30, salary: 100_000, marketValue: 2_000_000, games: 30, goals: 10, assists: 5, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 30 } };
  const career = { seed: 9188, season: 2028, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }], currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal', balance: 300_000, contract: { clubId: club.id, monthlySalary: 100_000, seasonsRemaining: 2, role: 'titular', expectedMinutes: 72 }, leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {}, shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country, highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {}, competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: true, seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const bands = [69, 70, 79, 80, 85, 86, 89, 90, 94, 95, 99];
  let nonRound = 0;
  for (const viewport of [{ width: 1365, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
    const page = await context.newPage();
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    for (const ovr of bands) {
      const state = structuredClone(career);
      state.seed += ovr;
      state.player.attributes = Object.fromEntries(Object.keys(state.player.attributes).map((key) => [key, ovr]));
      state.highestOvr = ovr;
      state.player.salary = Math.min(100_000, effectiveSalaryBounds(state, club, ovr).maximum);
      state.contract.monthlySalary = state.player.salary;
      const initial = JSON.stringify({ version: 8, career: state, flow }); decodeSave(initial);
      await page.goto('http://127.0.0.1:4195/');
      await page.evaluate((raw) => localStorage.setItem('o-rei-career', raw), initial);
      await page.reload();
      await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
      await page.getByRole('button', { name: /PEDIR SAÍDA/ }).click();
      await page.getByRole('combobox', { name: 'País de preferência' }).selectOption('Grécia');
      await page.getByRole('button', { name: 'BUSCAR PROPOSTAS' }).click();
      const current = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
      const offers = current.marketWindow.offers;
      assert.ok(offers.length > 0, `OVR ${ovr}: at least one offer`);
      assert.equal(new Set(offers.map((offer) => offer.clubId)).size, offers.length, 'clubs do not repeat');
      assert.equal(await page.locator('.inline-offers article').count(), offers.length);
      for (const offer of offers) {
        const target = clubs.find((item) => item.id === offer.clubId); assert.ok(target);
        assert.ok(offer.monthlySalary <= effectiveSalaryBounds(current, target, ovr).maximum, `OVR ${ovr}: ${target.name} respects cap`);
        assert.equal(offer.monthlySalary % 1000, 0);
        if (offer.monthlySalary % 50_000 !== 0) nonRound++;
      }
      await page.reload();
      await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
      const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow.offers);
      assert.deepEqual(restored, offers, `OVR ${ovr}: offers persist across reload`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `OVR ${ovr}: market fits ${viewport.width}px`);
    }
    assert.deepEqual(errors, [], `browser errors at ${viewport.width}px`);
    await context.close();
    console.log(`Market/salary browser ${viewport.width}px: ${bands.length} OVR transitions, caps, reload and layout passed`);
  }
  assert.ok(nonRound > 0, 'non-round salary appears');
  console.log(`Non-round salaries observed: ${nonRound}`);
} finally { await browser?.close(); await server.close(); await source.close(); }
