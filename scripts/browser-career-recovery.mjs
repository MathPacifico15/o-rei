import assert from 'node:assert/strict';
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';

const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
let browser, server;
try {
  const { initialCareerClubs } = await data.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr } = await data.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason } = await data.ssrLoadModule('/game/calendar-career.ts');
  const { createMatchMoment } = await data.ssrLoadModule('/game/match-moments.ts');
  const { minigames } = await data.ssrLoadModule('/game/minigames.ts');
  const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
  const player = { id: 'career-recovery-test', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: 'santos',
    attributes: baseAttributes(), form: 70, fame: 25, salary: 40_000, marketValue: 800_000,
    games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [],
    clubIdolatry: { santos: 18 } };
  const startingCareer = { seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: 'santos', titles: [] }],
    currentCompetition: 'Brasileirão Série A', mode: 'normal', balance: 5_000_000,
    contract: { clubId: 'santos', monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(initialCareerClubs.map((club) => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: 'Brasil', highestOvr: computeOvr(player) };
  const career = enterDatedSeason(startingCareer);
  const baseFlow = { screen: 'career', lastResult: null, event: null, eventQueue: [],
    seasonSummary: false, seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
  const saveOf = (state, flow = baseFlow) => JSON.stringify({ version: 8, career: state, flow });

  server = await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4202, strictPort: true } });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const url = 'http://127.0.0.1:4202/';
  const open = async (raw, touch = false) => {
    const context = await browser.newContext({ hasTouch: touch, viewport: touch ? { width: 390, height: 844 } : { width: 1365, height: 900 } });
    if (raw) {
      decodeSave(raw);
      await context.addInitScript((initial) => {
        if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', initial);
      }, raw);
    }
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => { if (errors.length < 10) errors.push(error.message); });
    await page.goto(url);
    const act = (element) => touch ? element.tap() : element.click();
    const resume = () => act(page.getByRole('button', { name: 'CONTINUAR CARREIRA' }));
    const stored = async () => decodeSave(await page.evaluate(() => localStorage.getItem('o-rei-career')));
    return { page, context, errors, act, resume, stored };
  };

  {
    const { page, context, errors, resume, stored } = await open();
    await page.getByRole('button', { name: /COMEÇAR CARREIRA/ }).click();
    const nickname = page.getByRole('textbox', { name: 'Apelido (opcional)' });
    await nickname.press('M');
    await nickname.press('Tab');
    await page.getByRole('alert').filter({ hasText: /2 a 24 caracteres/ }).waitFor({ timeout: 5000 });
    assert.equal(await page.getByRole('img', { name: /vista de frente/ }).count(), 1);
    await nickname.fill('Maestro');
    await page.getByRole('button', { name: /ENTRAR NA PENEIRA/ }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career') ?? '{}').career?.player.avatar?.nickname === 'Maestro');
    await page.reload();
    await resume();
    assert.equal((await stored()).career.player.avatar.nickname, 'Maestro');
    assert.deepEqual(errors, []);
    await context.close();
  }

  {
    const { page, context, errors, act, resume, stored } = await open(saveOf(career), true);
    await resume();
    await act(page.getByRole('button', { name: 'Abrir loja' }));
    const shop = page.getByRole('dialog', { name: 'Loja da carreira' });
    await act(shop.locator('article').filter({ hasText: 'Carro esportivo' }).getByRole('button'));
    await shop.getByRole('button', { name: 'ATIVO' }).waitFor({ timeout: 5000 });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.balance === 1_400_000);
    await act(shop.getByRole('button', { name: 'Fechar ×' }));
    await act(page.getByRole('button', { name: /PEDIR SAÍDA/ }));
    await page.getByRole('button', { name: 'CANCELAR BUSCA' }).waitFor({ timeout: 5000 });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.marketWindow?.phase === 'preference');
    await page.reload();
    await resume();
    await act(page.getByRole('button', { name: 'CANCELAR BUSCA' }));
    const date = (await stored()).career.datedSeason.calendar.currentDate;
    await act(page.getByRole('button', { name: 'RETOMAR CALENDÁRIO' }));
    await page.waitForFunction((previous) => JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason.calendar.currentDate > previous, date);
    const saved = (await stored()).career;
    assert.ok(saved.shop.ownedPermanent.includes('carro'));
    assert.equal(saved.balance, saved.datedSeason.monthly.wallet);
    assert.equal(saved.player.fame, 27);
    assert.equal(saved.datedSeason.monthly.ledger.filter((entry) => entry.kind === 'purchase').length, 1);
    assert.equal(saved.exitRequests, 1);
    assert.equal(saved.marketWindow, undefined);
    assert.deepEqual(errors, []);
    await context.close();
  }

  {
    const stalled = structuredClone(career);
    const dated = stalled.datedSeason;
    const edition = dated.calendar.editions.find((entry) => entry.competitionId === 'bra-a');
    const fixture = edition.fixtures.find((item) => [item.homeId, item.awayId].includes(player.clubId));
    const moment = createMatchMoment({ fixture, edition, careerSeed: career.seed, playerId: player.id, playerClubId: player.clubId,
      position: player.position, effectiveAttributesSnapshot: player.attributes, strengths: {}, minute: 86, score: { home: 1, away: 1 } });
    dated.calendar.currentDate = fixture.date;
    dated.pendingFixtureId = fixture.id;
    dated.pendingMoment = moment;
    const game = minigames.find((item) => item.id === 'duelo-goleiro');
    stalled.miniGameHistory = [{ season: stalled.season, decisionId: fixture.id, gameId: game.id }];
    const { page, context, errors, act, resume, stored } = await open(saveOf(stalled, { ...baseFlow, activeGame: game }));
    await resume();
    await act(page.getByRole('button', { name: 'RETOMAR CALENDÁRIO' }));
    const briefing = page.locator('.match-briefing');
    await briefing.getByText(/86′ · 1–1/).waitFor({ timeout: 8000 });
    await page.getByRole('heading', { name: 'Duelo com o goleiro' }).waitFor();
    await page.waitForFunction((id) => JSON.parse(localStorage.getItem('o-rei-career')).flow.lastResult?.cupFinal?.decisionId === id, fixture.id);
    const repaired = await stored();
    assert.deepEqual(repaired.career.datedSeason.pendingMoment, moment);
    assert.equal(repaired.flow.activeGame.id, game.id);
    await page.reload();
    await resume();
    await briefing.getByText(/86′ · 1–1/).waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'COMEÇAR', exact: true }).press('Enter');
    await act(page.getByRole('button', { name: 'Chutar esquerda' }));
    await act(page.getByRole('button', { name: 'CONFIRMAR RESULTADO' }));
    await page.waitForFunction((id) => JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason.momentResults?.some((item) => item.fixtureId === id), fixture.id);
    const completed = (await stored()).career.datedSeason.momentResults.filter((item) => item.fixtureId === fixture.id);
    assert.equal(completed.length, 1);
    assert.deepEqual(completed[0].scoreAtMoment, moment.score);
    assert.deepEqual(errors, []);
    await context.close();

    const oldCareer = structuredClone(repaired.career);
    delete oldCareer.datedSeason.pendingMoment;
    const legacy = await open(saveOf(oldCareer, repaired.flow));
    await legacy.resume();
    await legacy.act(legacy.page.getByRole('button', { name: 'RETOMAR CALENDÁRIO' }));
    await legacy.page.waitForFunction((id) =>
      JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason.pendingMoment?.fixtureId === id, fixture.id);
    const restored = await legacy.stored();
    assert.equal(restored.career.datedSeason.pendingFixtureId, fixture.id);
    assert.equal(restored.flow.activeGame.id, game.id);
    assert.deepEqual(legacy.errors, []);
    await legacy.context.close();
  }
  console.log('Chrome: nickname draft, midseason purchase and market cancellation, partial match save and playable recovery passed.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  await data.close();
}
