// Run after npm run build:local using the installed Chrome browser.
import assert from 'node:assert/strict';
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';

const dataServer = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
const { clubs, competitions } = await dataServer.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr, prepareMarketWindow } = await dataServer.ssrLoadModule('/game/engine.ts');
const { decodeSave } = await dataServer.ssrLoadModule('/game/persistence.ts');
const server = await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4196, strictPort: true } });
let browser;
try {
  const club = clubs.find((item) => item.name === 'Cruzeiro' && item.country === 'Brasil');
  assert.ok(club, 'Cruzeiro in catalog');
  const player = { id: 'browser-market-player', name: 'Atleta Mercado', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 24, clubId: club.id, attributes: baseAttributes(),
    form: 72, fame: 25, salary: 48_000, marketValue: 800_000, games: 0, goals: 0, assists: 0,
    cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 28 } };
  const career = { seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
    currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal', balance: 0,
    contract: { clubId: club.id, monthlySalary: 48_000, seasonsRemaining: 2, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: club.country, highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {},
    campaignQualifications: {}, competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: true,
    seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const viewport of [{ width: 1365, height: 900 }, { width: 390, height: 844 }]) {
    for (const kind of ['transfer', 'loan']) {
      const initial = JSON.stringify({ version: 8, career: { ...career, marketWindow: prepareMarketWindow(career, kind) }, flow });
      decodeSave(initial);
      const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
      await context.addInitScript((raw) => { if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', raw); }, initial);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('http://127.0.0.1:4196/');
      await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
      await page.locator('#market-country').selectOption('Grécia');
      await page.getByRole('button', { name: 'BUSCAR PROPOSTAS' }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow?.offers?.length > 0);
      const before = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow);
      assert.equal(before.preferredCountry, 'Grécia');
      assert.equal(before.kind, kind);
      assert.ok(before.offers.length >= 5 && before.offers.length <= 6);
      assert.equal(new Set(before.offers.map((offer) => offer.clubId)).size, before.offers.length);
      assert.ok(before.offers.every((offer) => offer.monthlySalary > 0));
      const generated = before.offers;
      await page.reload();
      await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
      assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow)).offers, generated,
        'reload must retain exact offers');
      if (kind === 'transfer') {
        const first = page.locator('.inline-offers article').first();
        await first.getByRole('button', { name: 'NEGOCIAR PAPEL' }).click();
        const negotiated = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
        assert.equal(negotiated.negotiatedOffers.length, 1);
        await page.reload();
        await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
        assert.equal(await page.locator('.inline-offers article').first().getByRole('button', { name: 'NEGOCIAR PAPEL' }).isDisabled(), true,
          'negotiation remains spent after reload');
      } else {
        assert.ok(before.offers.every((offer) => offer.kind === 'loan' && offer.seasons === 1));
        await page.locator('.inline-offers article').first().getByRole('button', { name: 'ASSINAR' }).click();
        const signed = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
        assert.equal(signed.pendingTransfer.kind, 'loan');
        assert.equal(signed.player.clubId, club.id, 'loan starts only at season transition');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal overflow');
      assert.deepEqual(errors, []);
      console.log(`Market browser ${viewport.width}px ${kind}: country choice, offers, reload and decision passed`);
      await context.close();
    }
    // Old saves may contain an offer above today's OVR and club ceilings.
    // It must survive reload, reject a salary increase and remain signable.
    const target = clubs.find((item) => item.name === 'Mirassol' && item.country === 'Brasil');
    assert.ok(target);
    const offer = { clubId: target.id, monthlySalary: 900_000, seasons: 2, role: 'titular', expectedMinutes: 72, idolatryChange: -2, kind: 'transfer' };
    const oldCareer = { ...career, marketWindow: { ...prepareMarketWindow(career), phase: 'offers', offers: [offer] } };
    const oldSave = JSON.stringify({ version: 8, career: oldCareer, flow }); decodeSave(oldSave);
    const legacyContext = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
    await legacyContext.addInitScript((raw) => { if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', raw); }, oldSave);
    const legacyPage = await legacyContext.newPage(); const legacyErrors = [];
    legacyPage.on('pageerror', (error) => legacyErrors.push(error.message));
    await legacyPage.goto('http://127.0.0.1:4196/');
    await legacyPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    const article = legacyPage.locator('.inline-offers article').first();
    assert.match(await article.innerText(), /900\.000/);
    assert.equal(await legacyPage.getByText('Há poucas propostas para este perfil nesta janela.').count(), 1);
    await article.getByRole('button', { name: /NEGOCIAR SALÁRIO/ }).click();
    assert.equal((await legacyPage.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow.offers[0])).monthlySalary, 900_000);
    await legacyPage.reload(); await legacyPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    assert.equal((await legacyPage.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow.offers[0])).monthlySalary, 900_000);
    await legacyPage.locator('.inline-offers article').first().getByRole('button', { name: 'ASSINAR' }).click();
    await legacyPage.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.pendingTransfer?.clubId);
    const signedLegacy = await legacyPage.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
    assert.equal(signedLegacy.pendingTransfer.monthlySalary, 900_000);
    assert.equal(signedLegacy.contract.monthlySalary, 48_000, 'existing contract remains intact until transfer');
    assert.deepEqual(legacyErrors, []);
    console.log(`Market browser ${viewport.width}px: legacy offer preserved, no extra raise, signed after reload`);
    await legacyContext.close();

    const noLoan = { ...career, marketWindow: { ...prepareMarketWindow(career, 'loan'), phase: 'offers', offers: [] } };
    const emptySave = JSON.stringify({ version: 8, career: noLoan, flow }); decodeSave(emptySave);
    const emptyContext = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
    await emptyContext.addInitScript((raw) => { if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', raw); }, emptySave);
    const emptyPage = await emptyContext.newPage();
    await emptyPage.goto('http://127.0.0.1:4196/');
    await emptyPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    assert.equal(await emptyPage.getByText('Há poucas propostas para este perfil nesta janela.').count(), 1);
    assert.equal(await emptyPage.locator('.inline-offers article').count(), 0);
    await emptyPage.getByRole('button', { name: 'VOLTAR SEM EMPRÉSTIMO' }).click();
    await emptyPage.waitForFunction(() => !JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow);
    const stayed = await emptyPage.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
    assert.equal(stayed.player.clubId, club.id); assert.equal(stayed.pendingTransfer, undefined);
    console.log(`Market browser ${viewport.width}px: no loan offers informs user and never moves player`);
    await emptyContext.close();
  }
} finally { await browser?.close(); await server.close(); await dataServer.close(); }
