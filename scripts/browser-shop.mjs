// Chrome QA for the real career shop. Run after npm run build:local.
// O_REI_QA_OUTPUT optionally receives evidence. O_REI_BROWSER_BUILD enables file-backed responses.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';
import { routeLocalBuild } from './browser-local-build.mjs';

const port = 4292;
const origin = 'http://127.0.0.1:' + port;
const output = process.env.O_REI_QA_OUTPUT;
const dataServer = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
let browser, server;
try {
  const { initialCareerClubs } = await dataServer.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr } = await dataServer.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason } = await dataServer.ssrLoadModule('/game/calendar-career.ts');
  const { purchaseProduct, shopPrice, shopProducts } = await dataServer.ssrLoadModule('/game/economy.ts');
  const { walletDate, walletEntries, walletMoney, walletRound, WALLET_CURRENCY } = await dataServer.ssrLoadModule('/game/wallet.ts');
  const { decodeSave, SAVE_KEY } = await dataServer.ssrLoadModule('/game/persistence.ts');
  const { startOuting, finishOuting } = await dataServer.ssrLoadModule('/game/leisure.ts');
  const date = '2027-06-15';
  const player = { id: 'browser-shop-player', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: 'santos', attributes: baseAttributes(),
    salary: 30_000, marketValue: 800_000, form: 80, fame: 0, games: 0, goals: 0, assists: 0, cleanSheets: 0,
    saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { santos: 25 } };
  const initial = { seed: 42, season: 2027, saveVersion: 8, player, history: [],
    clubHistory: [{ clubId: 'santos', titles: [] }], currentCompetition: 'Brasileirão Série A', mode: 'normal', balance: 3_000_000,
    contract: { clubId: 'santos', monthlySalary: 30_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 75 },
    leagueAssignments: Object.fromEntries(initialCareerClubs.map(club => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, originCountry: 'Brasil', highestOvr: computeOvr(player),
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] } };
  const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false, seasonConsequences: [],
    upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
  const product = id => shopProducts.find(item => item.id === id);
  if (output) await mkdir(output, { recursive: true });
  if (!process.env.O_REI_BROWSER_BUILD) server = await preview({
    configFile: 'vite.local.config.ts',
    preview: { host: '127.0.0.1', port, strictPort: true },
  });
  browser = await chromium.launch({ channel: 'chrome', headless: true });

  const report = { date, currency: WALLET_CURRENCY };
  const serialized = value => JSON.parse(JSON.stringify(value));
  const card = (page, id) => page.locator('[data-product-id="' + id + '"]');
  const details = page => page.getByText(/Extrato da carteira/).first();
  const tab = (page, name) => page.getByRole('navigation', { name: 'Navegação da carreira' }).getByRole('button', { name, exact: true });
  const choose = (page, name) => page.getByRole('group', { name: 'Categoria do catálogo' }).getByRole('button', { name, exact: true });
  const continueCareer = page => page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
  const dialog = page => page.getByRole('dialog');
  const confirmation = page => dialog(page).getByRole('button', { name: /Confirmar (compra|assinatura)/i });
  const read = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)).career, SAVE_KEY);
  const capture = async (locator, name) => {
    if (output) await locator.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
  };
  const waitStored = (page, key, kind, value) => page.waitForFunction(
    ({ key, kind, value }) => {
      const career = JSON.parse(localStorage.getItem(key)).career;
      return kind === 'item' ? career.shop.purchases?.some(item => item.itemId === value)
        : kind === 'outing' ? career.outings?.some(item => item.status === value)
          : career.shop.subscriptions?.some(item => item.status === value);
    }, { key, kind, value },
  );

  async function profile(width, overrides = {}) {
    const state = enterDatedSeason({ ...initial, ...overrides });
    state.datedSeason.calendar.currentDate = date;
    const raw = JSON.stringify({ version: 8, career: state, flow });
    decodeSave(raw);
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500 });
    await context.addInitScript(({ key, raw }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
    }, { key: SAVE_KEY, raw });
    await routeLocalBuild(context, origin);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    await continueCareer(page);
    return { context, page, errors };
  }

  async function openProduct(page, id) {
    await card(page, id).getByRole('button', { name: /Comprar|Assinar/ }).click();
    await dialog(page).waitFor();
  }

  function comparePurchase(before, saved, id) {
    const expected = purchaseProduct(before, id);
    const entries = walletEntries(saved).filter(entry => !walletEntries(before).some(previous => previous.id === entry.id));
    const price = shopPrice(before, product(id));
    assert.equal(saved.balance, walletRound(before.balance - price));
    assert.deepEqual(saved.shop, serialized(expected.shop));
    assert.deepEqual(walletEntries(saved), walletEntries(expected));
    assert.equal(entries.length, 1);
    assert.equal(entries[0].amount, -price);
    assert.equal(entries[0].currency, WALLET_CURRENCY);
    assert.equal(entries[0].date, walletDate(before));
    return { before: before.balance, price, after: saved.balance, entry: entries[0] };
  }

  async function assertLedger(page, entry) {
    const summary = details(page);
    const opened = await summary.evaluate(element => element.closest('details')?.open);
    if (!opened) await summary.click();
    const row = page.locator('[data-entry-id="' + entry.id + '"]');
    assert.equal(await row.getAttribute('data-source-id'), entry.sourceId);
    assert.equal(await row.getAttribute('data-currency'), entry.currency);
    assert.equal(await row.locator('time').getAttribute('datetime'), entry.date);
    const content = (await row.innerText()).replaceAll('−', '-');
    assert.ok(content.includes(walletMoney(entry.amount)));
    assert.ok(content.includes(walletMoney(entry.balanceAfter)));
    return row;
  }

  const main = await profile(390);
  try {
    const { page } = main;
    const initialState = await read(page);
    await tab(page, 'Loja').click();
    await choose(page, 'Patrimônio').click();
    await openProduct(page, 'carro');
    assert.ok((await dialog(page).innerText()).includes(walletMoney(shopPrice(initialState, product('carro')))));
    await page.keyboard.press('Escape');
    await dialog(page).waitFor({ state: 'hidden' });
    assert.equal(await card(page, 'carro').getByRole('button', { name: /Comprar/ }).evaluate(element => element === document.activeElement), true);
    assert.equal((await read(page)).balance, initialState.balance);
    assert.deepEqual(walletEntries(await read(page)), walletEntries(initialState));

    await openProduct(page, 'carro');
    const paint = await confirmation(page).evaluate(button => {
      const style = getComputedStyle(button);
      const linear = value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
      const luma = css => css.match(/[0-9.]+/g).slice(0, 3).reduce((total, value, i) => total + [.2126, .7152, .0722][i] * linear(Number(value) / 255), 0);
      const colors = [luma(style.color), luma(style.backgroundColor)].sort((a, b) => a - b);
      return { ratio: (colors[1] + .05) / (colors[0] + .05), height: button.getBoundingClientRect().height };
    });
    assert.ok(paint.ratio >= 4.5);
    assert.ok(paint.height >= 44);
    report.confirmControl = paint;
    await capture(dialog(page), 'confirmacao-carro-390');
    const target = await confirmation(page).boundingBox();
    await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
    await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
    await waitStored(page, SAVE_KEY, 'item', 'carro');
    const purchased = await read(page);
    report.permanent = comparePurchase(initialState, purchased, 'carro');
    // Save comes before feedback. Reload while the confirmation notice is still on screen.
    await page.locator('.ore-shop-success').waitFor();
    await page.reload();
    await continueCareer(page);
    await tab(page, 'Loja').click();
    assert.equal(await choose(page, 'Patrimônio').getAttribute('aria-pressed'), 'true');
    assert.equal((await read(page)).balance, purchased.balance);
    assert.equal(Number(await page.locator('[data-wallet-balance]').getAttribute('data-wallet-balance')), purchased.balance);
    assert.deepEqual(walletEntries(await read(page)), walletEntries(purchased));
    assert.ok(/adquirido|ativo/i.test(await card(page, 'carro').innerText()));
    await capture(await assertLedger(page, report.permanent.entry), 'lancamento-carro-390');

    await openProduct(page, 'apartamento');
    await confirmation(page).click();
    await waitStored(page, SAVE_KEY, 'item', 'apartamento');
    const property = await read(page);
    report.property = comparePurchase(purchased, property, 'apartamento');
    assert.match(await page.getByRole('region', { name: 'Residência atual' }).innerText(), /Apartamento/);
    await assertLedger(page, report.property.entry);

    await choose(page, 'Equipe').click();
    await openProduct(page, 'psicologo');
    assert.match(await dialog(page).innerText(), /mês|mensal/i);
    await capture(dialog(page), 'confirmacao-assinatura-390');
    await confirmation(page).click();
    await waitStored(page, SAVE_KEY, 'subscription', 'paid');
    const monthly = await read(page);
    report.subscription = comparePurchase(property, monthly, 'psicologo');
    const subscription = monthly.shop.subscriptions.find(item => item.id === 'psicologo');
    report.subscription.paidThrough = subscription.paidThrough;
    assert.ok((await card(page, 'psicologo').locator('time').evaluateAll(times => times.map(time => time.dateTime))).includes(subscription.paidThrough));
    await card(page, 'psicologo').getByRole('button', { name: /Cancelar renovação/ }).click();
    const cancelDialog = dialog(page).getByRole('button', { name: /Confirmar cancelamento/i });
    await cancelDialog.click();
    await waitStored(page, SAVE_KEY, 'subscription', 'canceled');
    assert.deepEqual(walletEntries(await read(page)), walletEntries(monthly));
    await assertLedger(page, report.subscription.entry);
    await page.evaluate(() => new Promise(resolve => {
      window.scrollTo({ top: 500, behavior: 'instant' });
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    const scrollBefore = await page.evaluate(() => scrollY);
    assert.ok(scrollBefore > 0);
    await tab(page, 'Vida').click();
    assert.equal(walletDate(await read(page)), date);
    const outing = page.getByRole('button', { name: /Encontrar amigos/ });
    await outing.click();
    await waitStored(page, SAVE_KEY, 'outing', 'pending');
    const pending = await read(page);
    const expected = startOuting({ ...pending, outings: [] }, 'friends').outings[0];
    assert.deepEqual(pending.outings[0], serialized(expected));
    await dialog(page).getByRole('button', { name: 'Encerrar saída' }).click();
    await waitStored(page, SAVE_KEY, 'outing', 'complete');
    const ended = await read(page);
    assert.deepEqual(ended.outings, finishOuting(pending, expected.id, 0).outings);
    assert.equal(walletDate(ended), date);
    assert.deepEqual(walletEntries(ended), walletEntries(monthly));
    report.freeOuting = { date, id: ended.outings[0].id, balance: ended.balance };
    assert.equal(await page.getByText('Boate', { exact: true }).count(), 1);
    await page.getByText('Conta e saves', { exact: true }).click();
    await page.getByRole('button', { name: 'Ocultar saídas noturnas' }).click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).career.hideNightclub === true, SAVE_KEY);
    assert.equal(await page.getByText('Boate', { exact: true }).count(), 0);
    await page.getByText('Conta e saves', { exact: true }).click();
    await tab(page, 'Loja').click();
    assert.equal(walletDate(await read(page)), date);
    assert.equal(await choose(page, 'Equipe').getAttribute('aria-pressed'), 'true');
    await page.waitForFunction(expected => Math.abs(scrollY - expected) <= 8, scrollBefore);
    report.catalogueResume = { selected: 'Equipe', scrollBefore, scrollAfter: await page.evaluate(() => scrollY) };
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(main.errors, []);
  } finally { await main.context.close(); }

  const failure = await profile(1280);
  try {
    const { page } = failure;
    await tab(page, 'Loja').click();
    await choose(page, 'Temporada').click();
    const before = await read(page);
    await openProduct(page, 'chuteiras');
    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          Storage.prototype.setItem = original;
          throw new Error('Falha de gravação simulada');
        }
        return original.call(this, name, value);
      };
    }, SAVE_KEY);
    await confirmation(page).click();
    await dialog(page).getByRole('alert').waitFor();
    assert.equal((await read(page)).balance, before.balance);
    assert.deepEqual((await read(page)).shop, before.shop);
    assert.deepEqual(walletEntries(await read(page)), walletEntries(before));
    await capture(dialog(page), 'falha-e-repeticao-1280');
    await confirmation(page).click();
    await waitStored(page, SAVE_KEY, 'item', 'chuteiras');
    const retried = await read(page);
    report.seasonalRetry = comparePurchase(before, retried, 'chuteiras');
    const expires = retried.shop.purchases.find(item => item.itemId === 'chuteiras').expiresOn;
    assert.ok((await card(page, 'chuteiras').locator('time').evaluateAll(times => times.map(time => time.dateTime))).includes(expires));
    report.seasonalRetry.expiresOn = expires;

    await tab(page, 'Vida').click();
    await page.getByRole('button', { name: 'Ir à boate' }).click();
    const admission = dialog(page).getByRole('button', { name: 'Pagar entrada' });
    await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    assert.deepEqual(walletEntries(await read(page)), walletEntries(retried));
    await page.getByRole('button', { name: 'Ir à boate' }).click();
    await admission.click();
    await waitStored(page, SAVE_KEY, 'outing', 'pending');
    const paidOuting = await read(page);
    const expectedAdmission = startOuting(retried, 'nightclub');
    assert.deepEqual(paidOuting.outings, serialized(expectedAdmission.outings));
    assert.deepEqual(walletEntries(paidOuting), walletEntries(expectedAdmission));
    await dialog(page).getByRole('button', { name: 'Encerrar saída' }).click();
    await waitStored(page, SAVE_KEY, 'outing', 'complete');
    const finishedOuting = await read(page);
    assert.equal(walletDate(finishedOuting), date);
    assert.deepEqual(walletEntries(finishedOuting), walletEntries(paidOuting));
    report.paidOuting = { id: finishedOuting.outings[0].id, entry: walletEntries(paidOuting).at(-1) };
    assert.deepEqual(failure.errors, []);
  } finally { await failure.context.close(); }

  const blocked = await profile(320, { balance: 0, player: { ...player, age: 17 } });
  try {
    const { page } = blocked;
    await page.route('**/shop/carro.webp', route => route.abort());
    await tab(page, 'Loja').click();
    await choose(page, 'Patrimônio').click();
    const car = card(page, 'carro');
    assert.match(await car.innerText(), /Saldo insuficiente/i);
    assert.ok(await car.getByRole('button').isDisabled());
    await car.scrollIntoViewIfNeeded();
    await car.locator('img[hidden]').waitFor({ state: 'attached' });
    assert.ok(await car.locator('.ore-product-fallback').isVisible());
    const media = await car.locator('.ore-product-media').boundingBox();
    assert.ok(Math.abs(media.width / media.height - 1.5) < .15);
    await capture(car, 'saldo-insuficiente-320');
    await tab(page, 'Vida').click();
    assert.equal(await page.getByText('Boate', { exact: true }).count(), 0);
    assert.equal(await page.getByText('Cassino fictício', { exact: true }).count(), 0);
    assert.equal((await read(page)).balance, 0);
    assert.equal(walletDate(await read(page)), date);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(blocked.errors, []);
    report.insufficient = { balance: 0, age: 17, date, carousel: 'Patrimônio', nightlyOptionVisible: false };
  } finally { await blocked.context.close(); }

  if (output) await writeFile(join(output, 'shop-report.json'), JSON.stringify(report, null, 2));
  console.log('Loja no Chrome: cancelamento, toque duplo, recarga, assinatura, patrimônio, falha/repetição, saldo e lazer aprovados.');
} finally {
  await browser?.close();
  await server?.close();
  await dataServer.close();
}
