import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
const { clubs } = await data.ssrLoadModule('/game/catalog.ts');
const { baseAttributes } = await data.ssrLoadModule('/game/engine.ts');
const club = clubs[0];
const player = { id: 'two-tabs', name: 'Teste', nationality: 'Brasil', position: 'ATA', preferredFoot: 'Direito', heightCm: 180,
  shirtNumber: 9, age: 20, clubId: club.id, attributes: baseAttributes(), form: 70, fame: 5, salary: 1000, marketValue: 10000,
  games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: {} };
const career = { seed: 123, season: 2026, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
  currentCompetition: 'Liga', mode: 'normal', balance: 0, contract: { clubId: club.id, monthlySalary: 1000, seasonsRemaining: 1,
    role: 'titular', expectedMinutes: 70 }, leagueAssignments: {}, leagueTables: {}, shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
  nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country, highestOvr: 50 };
const save = { version: 8, career };
const server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4197, strictPort: true } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([first.goto('http://127.0.0.1:4197/'), second.goto('http://127.0.0.1:4197/')]);
  const moduleUrl = `/@fs/${process.cwd().replaceAll('\\', '/')}/game/persistence.ts`;
  const backupUrl = `/@fs/${process.cwd().replaceAll('\\', '/')}/game/special3d-backup.ts`;
  const expected = JSON.stringify(save);
  await first.evaluate(({ raw }) => localStorage.setItem('o-rei-career', raw), { raw: expected });
  const attempt = (page, balance) => page.evaluate(async ({ moduleUrl, expected, save, balance }) => {
    const { writeSaveIfUnchanged } = await import(moduleUrl);
    try {
      await writeSaveIfUnchanged(localStorage, { ...save, career: { ...save.career, balance } }, expected, navigator.locks);
      return 'saved';
    } catch (error) { return error.name; }
  }, { moduleUrl, expected, save, balance });
  const results = await Promise.all([attempt(first, 1000), attempt(second, 2000)]);
  assert.equal(results.filter((item) => item === 'saved').length, 1);
  assert.equal(results.filter((item) => item === 'SaveConflictError').length, 1);
  const observed = await first.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.balance);
  assert.ok([1000, 2000].includes(observed));
  const importedSave = { ...save, career: { ...save.career, balance: 350 } };
  const restored = await second.evaluate(async ({ backupUrl, save }) => {
    const { exportCareerBackup, importCareerBackup } = await import(backupUrl);
    const portable = exportCareerBackup(localStorage);
    importCareerBackup(localStorage, JSON.stringify(save));
    return { portable: JSON.parse(portable), current: JSON.parse(localStorage.getItem('o-rei-career')) };
  }, { backupUrl, save: importedSave });
  assert.equal(restored.portable.career.balance, observed, 'export preserves the newer career');
  assert.equal(restored.current.career.balance, 350, 'explicit import remains available');
  const afterImport = await attempt(first, 3000);
  assert.equal(afterImport, 'SaveConflictError', 'a stale tab cannot overwrite an imported career');
  await Promise.all([first.close(), second.close()]);
  const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
    seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
  const seedPage = await context.newPage();
  await seedPage.goto('http://127.0.0.1:4197/');
  await seedPage.evaluate((value) => localStorage.setItem('o-rei-career', JSON.stringify(value)), { ...save, flow });
  await seedPage.close();
  const uiA = await context.newPage(), uiB = await context.newPage();
  await Promise.all([uiA.goto('http://127.0.0.1:4197/'), uiB.goto('http://127.0.0.1:4197/')]);
  await Promise.all([uiA.getByRole('button', { name: 'CONTINUAR CARREIRA' }).waitFor(), uiB.getByRole('button', { name: 'CONTINUAR CARREIRA' }).waitFor()]);
  await uiA.getByRole('button', { name: 'CONTINUAR CARREIRA' }).click();
  await uiA.getByRole('button', { name: 'Abrir loja' }).click();
  await uiA.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career') ?? '{}').flow?.screen === 'shop');
  const newest = await uiA.evaluate(() => localStorage.getItem('o-rei-career'));
  await uiB.getByRole('button', { name: 'CONTINUAR CARREIRA' }).click();
  await uiB.getByRole('heading', { name: 'A carreira mudou em outra aba.' }).waitFor({ timeout: 10000 });
  assert.equal(await uiA.evaluate(() => localStorage.getItem('o-rei-career')), newest, 'stale app tab did not overwrite the latest save');
  assert.equal(await uiB.getByRole('button', { name: 'EXPORTAR ESTA ABA' }).count(), 1, 'stale tab can export its work');
  await uiB.getByRole('button', { name: 'RECARREGAR CARREIRA' }).click();
  await uiB.getByRole('button', { name: 'CONTINUAR CARREIRA' }).waitFor();
  assert.equal(await uiB.getByRole('heading', { name: 'A carreira mudou em outra aba.' }).count(), 0, 'reload clears the conflict');
  console.log('Two app tabs: visible conflict, preserved save, export option and recovery passed.');
  console.log('Two browser tabs: conflicting writes, export and import passed.');
  await context.close();
} finally { await browser?.close(); await server.close(); await data.close(); }
