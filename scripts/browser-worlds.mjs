import { routeLocalBuild } from './browser-local-build.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const origin = 'http://127.0.0.1:4197';
const output = process.env.O_REI_QA_OUTPUT;
const data = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
const { clubs, competitions } = await data.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr } = await data.ssrLoadModule('/game/engine.ts');
const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
const { enterDatedSeason, advanceCareerCalendar, resolveCalendarCareerEvent, resolveCareerCalendarFinal,
  resolveCareerCalendarSpecialFinal } = await data.ssrLoadModule('/game/calendar-career.ts');

const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
  seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
const report = [];
const server = process.env.O_REI_BROWSER_BUILD ? undefined
  : await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4197, strictPort: true } });
let browser;

function worldCareer(year) {
  const club = clubs.find((item) => item.id === 'flamengo');
  assert.ok(club);
  const attributes = Object.fromEntries(Object.keys(baseAttributes()).map((key) => [key, 90]));
  const player = { id: 'browser-world:' + year, name: 'Teste Mundial', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 26, clubId: club.id, attributes, form: 85,
    fame: 70, salary: 120_000, marketValue: 3_000_000, games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0,
    injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 50 } };
  return enterDatedSeason({ seed: 402, season: year, saveVersion: 8, player, history: [],
    clubHistory: [{ clubId: club.id, titles: [] }], currentCompetition: competitions.find((item) => item.id === club.leagueId).name,
    mode: 'normal', balance: 0, contract: { clubId: club.id, monthlySalary: 120_000, seasonsRemaining: 3, role: 'estrela', expectedMinutes: 95 },
    leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: club.country, highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
    competitionWinners: year === 2029 ? { lib: [{ clubId: club.id, season: 2027 }] } : {},
    campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] });
}

function worldCheckpoints(id, year, participants) {
  let state = worldCareer(year);
  const editionId = state.datedSeason.calendar.editions.find((edition) => edition.competitionId === id)?.id;
  assert.ok(editionId);
  const getEdition = () => state.datedSeason.calendar.editions.find((edition) => edition.id === editionId);
  assert.equal(getEdition().participants.length, participants);
  const side = id === 'wc' ? 'national-BR' : state.player.clubId;
  let pending;
  let eliminated;
  for (let index = 0; index < 70 && !eliminated; index++) {
    const before = state;
    const step = advanceCareerCalendar(state, id + ':prepare-browser:' + index);
    state = step.state;
    if (step.pendingEvent) {
      const plan = state.datedSeason.eventPlan.find((item) => item.id === step.pendingEvent.id);
      state = resolveCalendarCareerEvent(state, step.pendingEvent.id, plan.kind === 'social' ? 2 : 0, plan.kind === 'social' ? 'solo' : undefined);
    }
    if (step.pendingFixture) {
      const fixture = step.pendingFixture;
      const moment = state.datedSeason.pendingMoment;
      if (!pending && fixture.editionId === editionId) {
        assert.equal(moment.mode, 'normal');
        pending = { before, fixture, moment, game: state.campaignMiniGames[editionId] };
      }
      state = moment.mode === 'special3d'
        ? resolveCareerCalendarSpecialFinal(state, { version: 1, momentId: moment.id, fixtureId: fixture.id,
            attemptsUsed: 1, actionResults: ['wide'], outcome: 'wide', scoreDelta: { home: 0, away: 0 },
            completedAt: fixture.date + 'T23:59:00.000Z' })
        : resolveCareerCalendarFinal(state, fixture.id, false);
    }
    const edition = getEdition();
    if (edition.eliminated[side]) {
      const marker = edition.eliminated[side];
      const fixture = edition.fixtures.find((item) => item.id === marker.fixtureId);
      assert.ok(fixture?.score);
      eliminated = { career: state, marker, fixture };
    }
    if (step.finished) break;
  }
  assert.ok(pending, id + ' has a playable fixture');
  assert.ok(eliminated, id + ' has a deterministic elimination fixture');
  return { editionId, pending, eliminated, side };
}

const careerOnPage = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('o-rei-career')).career);
const continueCareer = (page) => page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
const capture = (page, name) => output && page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
const advance = (page) => page.getByRole('button', { name: 'Avançar calendário', exact: true });

async function open(viewport, career) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500, reducedMotion: 'reduce' });
  const save = JSON.stringify({ version: 8, career, flow });
  decodeSave(save);
  await context.addInitScript((value) => {
    if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value);
  }, save);
  await routeLocalBuild(context, origin);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin);
  await continueCareer(page);
  return { context, page, errors };
}

async function playWorldMoment(page) {
  const arena = page.locator('.arena');
  await arena.waitFor();
  const start = arena.getByRole('button', { name: /^Começar$/i });
  if (await start.isVisible()) await start.click();
  const stop = arena.getByRole('button', { name: /^PARAR · ESPAÇO$/i });
  const confirm = arena.getByRole('button', { name: /^Confirmar resultado$/i });
  if (await stop.isVisible()) {
    await arena.locator('.arena-toolbar').getByText(/SUA VEZ/).waitFor();
    await stop.click();
  } else {
    const choose = arena.locator('.arena-grid button:enabled').first();
    for (let step = 0; step < 16 && !await confirm.isVisible(); step++) {
      await choose.or(confirm).first().waitFor({ timeout: 10000 });
      if (await choose.isVisible() && !await confirm.isVisible()) await choose.click();
    }
  }
  if (await confirm.isVisible()) await confirm.click();
}

try {
  if (output) await mkdir(output, { recursive: true });
  await server?.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [id, year, participants, width] of [['wc', 2026, 48, 390], ['cwc', 2029, 32, 1280]]) {
    const { editionId, pending, eliminated, side } = worldCheckpoints(id, year, participants);
    const viewport = { width, height: 850 };
    const scope = id === 'wc' ? /Seleção/i : /Flamengo/i;
    const fixtureSelector = '.season-calendar__commitment[data-commitment-id="' + pending.fixture.id + '"]';
    const fixtureCard = '.season-calendar__edition[data-edition-id="' + editionId + '"]';
    const active = await open(viewport, pending.before);
    try {
      const { page } = active;
      await advance(page).click();
      await page.locator('.season-calendar[data-calendar-status="pending"]').waitFor();
      await page.locator(fixtureSelector).waitFor();
      assert.equal(await page.locator(fixtureSelector).getAttribute('data-competition-id'), id);
      const editionText = await page.locator(fixtureCard).innerText();
      assert.match(editionText, scope);
      assert.match(editionText, new RegExp(participants + ' participantes'));
      const live = await careerOnPage(page);
      assert.equal(live.datedSeason.pendingFixtureId, pending.fixture.id);
      assert.equal(live.datedSeason.pendingMoment.playerClubId, side);
      assert.deepEqual(live.datedSeason.pendingMoment.score, pending.moment.score);
      assert.equal(await page.locator('.season-calendar__date time').getAttribute('datetime'), pending.fixture.date);
      await capture(page, id + '-jogo-pendente');
      await page.reload();
      await continueCareer(page);
      await page.locator(fixtureSelector).waitFor();
      assert.deepEqual((await careerOnPage(page)).datedSeason.pendingMoment, live.datedSeason.pendingMoment);
      await playWorldMoment(page);
      await page.waitForFunction((id) => JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason?.momentResults
        .some((item) => item.fixtureId === id), pending.fixture.id);
      const settled = (await careerOnPage(page)).datedSeason;
      const result = settled.momentResults.find((item) => item.fixtureId === pending.fixture.id);
      const played = settled.calendar.editions.find((item) => item.id === editionId).fixtures.find((item) => item.id === pending.fixture.id);
      const latest = page.locator('.season-calendar__latest[data-fixture-id="' + pending.fixture.id + '"]');
      await latest.waitFor();
      const pause = page.getByRole('button', { name: 'Pausar calendário', exact: true });
      if (await pause.isVisible()) await pause.click();
      await latest.scrollIntoViewIfNeeded();
      assert.match(await latest.innerText(), new RegExp(played.score.home + '\\s*[×x–-]\\s*' + played.score.away));
      await capture(page, id + '-resultado');
      assert.deepEqual(active.errors, []);
      report.push({ competitionId: id, participants, editionId, side, width, decision: {
        fixtureId: pending.fixture.id, date: pending.fixture.date, phase: pending.fixture.phase,
        scoreBefore: pending.moment.score, scoreAfter: result.finalScore, game: pending.game, sameAfterReload: true,
      } });
    } catch (error) {
      await capture(active.page, id + '-falha');
      throw error;
    } finally { await active.context.close(); }
    const closed = await open(viewport, eliminated.career);
    try {
      const { page } = closed;
      const card = page.locator(fixtureCard);
      assert.match(await card.innerText(), /Eliminado/);
      const { fixture, marker } = eliminated;
      assert.match(await card.innerText(), new RegExp(fixture.score.home + '\\s*[×x–-]\\s*' + fixture.score.away));
      const next = page.locator('.season-calendar__commitment[data-competition-id]');
      if (await next.count()) assert.notEqual(await next.getAttribute('data-competition-id'), id);
      await page.reload();
      await continueCareer(page);
      const restored = await careerOnPage(page);
      const restoredEdition = restored.datedSeason.calendar.editions.find((edition) => edition.id === editionId);
      assert.deepEqual(restoredEdition.eliminated[side], marker);
      assert.deepEqual(restoredEdition.fixtures.find((item) => item.id === fixture.id).score, fixture.score);
      assert.equal((await careerOnPage(page)).player.clubId, 'flamengo');
      assert.match(await card.innerText(), /Eliminado/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await card.scrollIntoViewIfNeeded();
      await capture(page, id + '-eliminado');
      assert.deepEqual(closed.errors, []);
      report.at(-1).elimination = { fixtureId: fixture.id, date: marker.date, phase: fixture.phase, score: fixture.score,
        returnedToClub: true, sameAfterReload: true, nextCompetitionId: await next.count() ? await next.getAttribute('data-competition-id') : undefined };
      console.log('World browser', JSON.stringify(report.at(-1)));
    } catch (error) {
      await capture(closed.page, id + '-eliminacao-falha');
      throw error;
    } finally { await closed.context.close(); }
  }
  if (output) await writeFile(join(output, 'world-report.json'), JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  await server?.close();
  await data.close();
}
