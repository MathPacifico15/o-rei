// Run after npm run build:local using the installed Chrome browser.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { routeLocalBuild } from './browser-local-build.mjs';
import assert from 'node:assert/strict';
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';

const dataServer = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
const { clubs, competitions } = await dataServer.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr, prepareMarketWindow } = await dataServer.ssrLoadModule('/game/engine.ts');
const { decodeSave } = await dataServer.ssrLoadModule('/game/persistence.ts');
const { enterDatedSeason } = await dataServer.ssrLoadModule('/game/calendar-career.ts');
const server = process.env.O_REI_BROWSER_BUILD ? undefined : await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4196, strictPort: true } });
const origin = 'http://127.0.0.1:4196';
const output = process.env.O_REI_QA_OUTPUT;
const readSave = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')));
const reports = {};
let browser;

async function openReview(page, action) {
  await action.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirmar assinatura', exact: true }).waitFor();
  return dialog;
}

async function confirm(page, action) {
  const dialog = await openReview(page, action);
  await dialog.getByRole('button', { name: 'Confirmar assinatura', exact: true }).click();
}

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
  if (output) await mkdir(output, { recursive: true });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const viewport of [{ width: 1365, height: 900 }, { width: 390, height: 844 }]) {
    for (const kind of ['transfer', 'loan']) {
      const initial = JSON.stringify({ version: 8, career: { ...career, marketWindow: prepareMarketWindow(career, kind) }, flow });
      decodeSave(initial);
      const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
      await context.addInitScript((raw) => { if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', raw); }, initial);
      await routeLocalBuild(context, origin);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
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
        await first.getByRole('button', { name: 'NEGOCIAR PAPEL', exact: true }).click();
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.negotiatedOffers?.length === 1);
        const negotiated = await page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
        assert.equal(negotiated.negotiatedOffers.length, 1);
        assert.equal(negotiated.negotiatedOffers[0], generated[0].offerId);
        await page.reload();
        await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
        assert.deepEqual((await readSave(page)).career.negotiatedOffers, negotiated.negotiatedOffers,
          'negotiation remains spent after reload');
        assert.deepEqual((await readSave(page)).career.marketWindow.offers, negotiated.marketWindow.offers,
          'accepted, rejected or withdrawn terms remain exact');
      } else {
        assert.ok(before.offers.every((offer) => offer.kind === 'loan' && offer.seasons === 1));
        await confirm(page, page.locator('.inline-offers article').first().getByRole('button', { name: 'ASSINAR', exact: true }));
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.pendingTransfer?.kind === 'loan');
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
    await routeLocalBuild(legacyContext, origin);
    const legacyPage = await legacyContext.newPage(); const legacyErrors = [];
    legacyPage.on('pageerror', (error) => legacyErrors.push(error.message));
    await legacyPage.goto(origin, { waitUntil: 'domcontentloaded' });
    await legacyPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    const article = legacyPage.locator('.inline-offers article').first();
    assert.match(await article.innerText(), /900\.000/);
    await article.getByRole('button', { name: /SALÁRIO ATÉ|NEGOCIAR SALÁRIO/i }).click();
    assert.equal((await legacyPage.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow.offers[0])).monthlySalary, 900_000);
    await legacyPage.reload(); await legacyPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    assert.equal((await legacyPage.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow.offers[0])).monthlySalary, 900_000);
    await confirm(legacyPage, legacyPage.locator('.inline-offers article').first().getByRole('button', { name: 'ASSINAR', exact: true }));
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
    await routeLocalBuild(emptyContext, origin);
    const emptyPage = await emptyContext.newPage();
    await emptyPage.goto(origin, { waitUntil: 'domcontentloaded' });
    await emptyPage.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    await emptyPage.getByText(/Nenhuma proposta|Sem propostas/i).first().waitFor();
    assert.equal(await emptyPage.locator('.inline-offers article').count(), 0);
    await emptyPage.getByRole('button', { name: 'VOLTAR SEM EMPRÉSTIMO' }).click();
    await emptyPage.waitForFunction(() => !JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow);
    const stayed = await emptyPage.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
    assert.equal(stayed.player.clubId, club.id); assert.equal(stayed.pendingTransfer, undefined);
    console.log(`Market browser ${viewport.width}px: no loan offers informs user and never moves player`);
    await emptyContext.close();
  }
  const toReview = (page) => page.locator('.inline-offers article').first().getByRole('button', { name: 'ASSINAR', exact: true });
  const toConfirm = (dialog) => dialog.getByRole('button', { name: 'Confirmar assinatura', exact: true });
  const contractFacts = ({ player, contract, pendingTransfer, balance, walletEntries }) =>
    ({ clubId: player.clubId, salary: player.salary, contract, pendingTransfer, balance, walletEntries });
  const viewport = { width: 390, height: 844 };
  async function open(state) {
    const raw = JSON.stringify({ version: 8, career: state, flow });
    decodeSave(raw);
    const context = await browser.newContext({ viewport, hasTouch: true });
    await routeLocalBuild(context, origin);
    await context.addInitScript((value) => {
      if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value);
    }, raw);
    const page = await context.newPage();
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
    return { context, page };
  }

  const dated = enterDatedSeason(career);
  const reviewCareer = { ...dated, datedSeason: { ...dated.datedSeason,
    calendar: { ...dated.datedSeason.calendar, currentDate: '2027-06-10' } } };
  const destination = clubs.find((item) => item.name === 'Fluminense' && item.country === 'Brasil');
  assert.ok(destination);
  const offer = {
    offerId: 'browser-market-july', clubId: destination.id, monthlySalary: 60_000, seasons: 2,
    role: 'titular', expectedMinutes: 75, idolatryChange: -3, signingBonus: 5000, kind: 'transfer',
    startsAt: '2027-07-01', endsAt: '2029-07-01', expiresAt: '2027-06-10',
  };
  const offered = { ...reviewCareer,
    marketWindow: { ...prepareMarketWindow(reviewCareer), phase: 'offers', offers: [offer] } };
  function afterExpiry(state) {
    return { ...state, datedSeason: { ...state.datedSeason, calendar: {
      ...state.datedSeason.calendar, currentDate: '2027-06-11',
    } } };
  }
  async function assertExpired(page, before) {
    const dialog = await openReview(page, page.getByRole('button', { name: 'VER PROPOSTA', exact: true }));
    assert.match(await dialog.innerText(), /expir|vencid/i);
    assert.ok(await toConfirm(dialog).isDisabled());
    assert.deepEqual(contractFacts((await readSave(page)).career), before);
    if (output) await dialog.screenshot({ path: join(output, 'oferta-vencida.png') });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  }

  const outcomes = [];
  for (const interaction of ['single', 'repeat-enter', 'double-tap']) {
    const { context, page } = await open(offered);
    try {
      const action = toReview(page);
      const previous = contractFacts((await readSave(page)).career);
      const dialog = await openReview(page, action);
      assert.match(await dialog.innerText(), /Fluminense/);
      assert.match(await dialog.innerText(), /60\.000/);
      if (interaction === 'single') {
        assert.ok(await dialog.evaluate(element => element.contains(document.activeElement)));
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.ok(await action.evaluate(element => element === document.activeElement));
        await openReview(page, action);
        if (output) await dialog.screenshot({ path: join(output, 'oferta-vigencia-futura.png') });
        await toConfirm(dialog).click();
      } else if (interaction === 'repeat-enter') {
        await toConfirm(dialog).focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
      } else {
        await toConfirm(dialog).scrollIntoViewIfNeeded();
        const target = await toConfirm(dialog).boundingBox();
        assert.ok(target);
        const x = target.x + target.width / 2, y = target.y + target.height / 2;
        await page.touchscreen.tap(x, y);
        await page.touchscreen.tap(x, y);
      }
      await page.waitForFunction((id) => JSON.parse(localStorage.getItem('o-rei-career')).career.pendingTransfer?.offerId === id, offer.offerId);
      const settled = contractFacts((await readSave(page)).career);
      assert.equal(settled.pendingTransfer.startsAt, offer.startsAt);
      assert.equal(settled.pendingTransfer.endsAt, offer.endsAt);
      assert.deepEqual(settled.contract, previous.contract);
      assert.equal(settled.contract.monthlySalary, career.contract.monthlySalary);
      assert.equal(settled.clubId, career.player.clubId);
      assert.equal(settled.pendingTransfer.monthlySalary, offer.monthlySalary);
      assert.equal(settled.balance, previous.balance);
      assert.deepEqual(settled.walletEntries, previous.walletEntries);
      await page.reload();
      await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
      assert.deepEqual(contractFacts((await readSave(page)).career), settled);
      outcomes.push(settled);
    } finally { await context.close(); }
  }
  assert.deepEqual(outcomes[1], outcomes[0], 'repeated Enter matches one confirmation');
  assert.deepEqual(outcomes[2], outcomes[0], 'double touch matches one confirmation');
  reports.singleAndRepeatedSignature = { inputs: ['single', 'repeat-enter', 'double-tap'], ...outcomes[0] };
  console.log('Market browser: Escape restores focus, repeated Enter and double touch preserve one saved future signature.');

  {
    const { context, page } = await open(offered);
    try {
      const dialog = await openReview(page, toReview(page));
      const before = contractFacts((await readSave(page)).career);
      const next = await readSave(page);
      next.career = afterExpiry(next.career);
      const secondTab = await context.newPage();
      await secondTab.goto(origin, { waitUntil: 'domcontentloaded' });
      await secondTab.evaluate(raw => localStorage.setItem('o-rei-career', raw), JSON.stringify(next));
      await secondTab.close();
      await toConfirm(dialog).click();
      await page.getByRole('heading', { name: /A carreira mudou em outra aba/ }).waitFor();
      assert.deepEqual(contractFacts((await readSave(page)).career), before, 'stale click cannot replace the newer save');
      await page.getByRole('button', { name: /RECARREGAR CARREIRA/ }).click();
      await page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
      await assertExpired(page, before);
      reports.expired = { offerId: offer.offerId, expiresAt: offer.expiresAt,
        actualDate: next.career.datedSeason.calendar.currentDate, facts: before };
      console.log('Market browser: a second tab changes the date with the dialog open; stale acceptance is refused, reload explains expiry.');
    } finally { await context.close(); }
  }

  {
    const market = { ...prepareMarketWindow(career), phase: 'offers', offers: [] };
    const { context, page } = await open({ ...career, marketWindow: market });
    try {
      const renewal = page.locator('.market-renewal');
      await confirm(page, renewal);
      await page.waitForFunction(() => !JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow);
      const signed = (await readSave(page)).career;
      assert.equal(signed.player.clubId, career.player.clubId);
      assert.equal(signed.contract.monthlySalary, market.renewal.monthlySalary);
      assert.equal(signed.contract.seasonsRemaining, market.renewal.seasons);
      assert.equal(signed.pendingTransfer, undefined);
      reports.renewal = contractFacts(signed);
      console.log('Market browser: no offers, compatible renewal stays at the same club and applies the saved salary.');
    } finally { await context.close(); }
  }
  {
    const { context, page } = await open({ ...offered, marketWindow: { ...offered.marketWindow, season: career.season - 1 } });
    try {
      await page.getByRole('heading', { name: 'Janela encerrada' }).waitFor();
      const before = contractFacts((await readSave(page)).career);
      await page.getByRole('button', { name: 'FECHAR JANELA' }).click();
      await page.waitForFunction(() => !JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow);
      assert.deepEqual(contractFacts((await readSave(page)).career), before);
      reports.closedWindow = true;
    } finally { await context.close(); }
  }
  if (output) await writeFile(join(output, 'market-report.json'), JSON.stringify(reports, null, 2));
} finally { await browser?.close(); await server?.close(); await dataServer.close(); }
