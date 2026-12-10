import { routeLocalBuild } from './browser-local-build.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4194';
const output = process.env.O_REI_QA_OUTPUT;
const dataServer = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
const { clubs, competitions } = await dataServer.ssrLoadModule('/game/catalog.ts');
const { baseAttributes, computeOvr, prepareMarketWindow } = await dataServer.ssrLoadModule('/game/engine.ts');
const { decodeSave } = await dataServer.ssrLoadModule('/game/persistence.ts');
const { enterDatedSeason, advanceCareerCalendar, resolveCalendarCareerEvent,
  resolveCareerCalendarFinal, resolveCareerCalendarSpecialFinal } = await dataServer.ssrLoadModule('/game/calendar-career.ts');
const server = process.env.O_REI_BROWSER_BUILD ? undefined
  : await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4194, strictPort: true } });
const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
  seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
const report = [];
let browser;

function seedCareer(clubId, seed = 104) {
  const club = clubs.find((item) => item.id === clubId);
  assert.ok(club);
  const player = { id: 'browser-calendar-player:' + clubId, name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId, attributes: baseAttributes(),
    form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
    saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [clubId]: 18 } };
  return { seed, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId, titles: [] }],
    currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal',
    balance: 0, contract: { clubId, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country,
    highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
    competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
}

const readSave = (page) => page.evaluate(() => localStorage.getItem('o-rei-career'));
const readCareer = async (page) => JSON.parse(await readSave(page)).career;
const capture = async (page, filename) => {
  if (output) await page.screenshot({ path: join(output, filename + '.png'), animations: 'disabled' });
};
const currentDate = (page) => page.locator('.season-calendar__date time').getAttribute('datetime');
const calendarStatus = (page, status) => page.locator('.season-calendar[data-calendar-status="' + status + '"]').waitFor();
const continueCareer = (page) => page.getByRole('button', { name: /CONTINUAR CARREIRA/ }).click();
const nextButton = (page) => page.getByRole('button', { name: 'Avançar calendário', exact: true });
const pauseButton = (page) => page.getByRole('button', { name: 'Pausar calendário', exact: true });
const currentCommitment = async (page) => {
  const item = page.locator('.season-calendar__commitment[data-commitment-id]');
  if (!await item.count()) return null;
  return { id: await item.getAttribute('data-commitment-id'), competitionId: await item.getAttribute('data-competition-id'),
    date: await item.locator('time').first().getAttribute('datetime') };
};

async function checkPrimaryControl(page) {
  const primary = nextButton(page);
  await primary.focus();
  assert.equal(await primary.evaluate((button) => button === document.activeElement), true);
  return primary.evaluate((button) => {
    const style = getComputedStyle(button);
    const luminance = (color) => {
      const rgb = color.match(/[\d.]+/g).map(Number).slice(0, 3);
      return rgb.map((part) => {
        const channel = part / 255;
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
    };
    const text = luminance(style.color);
    const surface = luminance(style.backgroundColor);
    return { height: button.getBoundingClientRect().height, contrast: (Math.max(text, surface) + .05) / (Math.min(text, surface) + .05) };
  });
}

function confirmCommitment(item, state) {
  if (!item?.competitionId) return;
  const edition = state.datedSeason.calendar.editions.find((row) => row.fixtures.some((fixture) => fixture.id === item.id));
  const fixture = edition?.fixtures.find((row) => row.id === item.id);
  assert.ok(fixture, 'UI commitment belongs to a stored edition');
  assert.equal(item.competitionId, edition.competitionId);
  assert.equal(item.date, fixture.date);
  assert.equal(fixture.status, 'scheduled');
}

async function openCareer(viewport, career) {
  const save = JSON.stringify({ version: 8, career, flow });
  decodeSave(save);
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500, reducedMotion: 'reduce' });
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

async function completeSpecial(page) {
  const scene = page.locator('.special3d-shell');
  if (!await scene.count()) await page.getByRole('button', { name: 'JOGAR LANCE 3D' }).click();
  await page.locator('.special3d-stage[data-animation-status="ready"]').waitFor({ timeout: 20000 });
  const resume = scene.getByRole('button', { name: 'Retomar', exact: true });
  if (await resume.isVisible()) await resume.click();
  const enter = scene.getByRole('button', { name: 'Entrar em campo', exact: true });
  if (await enter.isVisible()) await enter.click();
  const action = scene.getByRole('button', { name: /^(Passar|Chutar|Cabecear|Repor|Defender)$/ }).first();
  const finish = scene.getByRole('button', { name: 'Voltar à carreira', exact: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await finish.isVisible()) break;
    const replay = scene.getByRole('button', { name: 'Pular replay', exact: true });
    if (await replay.isVisible()) break;
    await action.or(replay).or(finish).waitFor({ timeout: 14000 });
    if (!await action.isVisible()) break;
    await scene.getByRole('slider', { name: 'Direção' }).press('End');
    await scene.getByRole('slider', { name: 'Força' }).press('Home');
    await action.click();
  }
  await finish.click({ timeout: 12000 });
}

async function completeArena(page) {
  const arena = page.locator('.arena');
  await arena.waitFor();
  const start = arena.getByRole('button', { name: /^Começar$/i });
  const confirm = arena.getByRole('button', { name: /^Confirmar resultado$/i });
  const resume = arena.getByRole('button', { name: /^(Continuar|Retomar)$/i });
  if (await start.isVisible()) await start.click();
  if (await resume.isVisible()) await resume.click();
  for (let input = 0; input < 12 && !await confirm.isVisible(); input++) {
    const action = arena.getByRole('button', { name: /^(Parar · Espaço|Soltar passe · Espaço|Chutar esquerda|Chuteira 1|Trocar|Revelar código|Cone 1|Casa 1(?:[:, ]|$)|Número 1)/i })
      .and(arena.locator('button:enabled')).first();
    if (await action.isVisible()) await action.click();
    await page.waitForTimeout(600);
  }
  if (!await confirm.isVisible()) {
    // Run the actual arena clock for activities that cannot be completed by a single input.
    await page.clock.install();
    for (let elapsed = 0; elapsed < 160_000 && !await confirm.isVisible(); elapsed += 8000) await page.clock.runFor(8000);
    await page.clock.resume();
  }
  await confirm.click();
}

async function playSeason(page) {
  let decision;
  for (let turn = 0; turn < 80; turn++) {
    const state = await readCareer(page);
    const dated = state.datedSeason;
    if (state.history.length === 1) break;
    const dismiss = page.getByRole('button', { name: 'Fechar aviso', exact: true });
    if (await dismiss.isVisible()) await dismiss.click();
    if (dated?.pendingFixtureId) {
      const fixture = dated.calendar.editions.flatMap((edition) => edition.fixtures).find((item) => item.id === dated.pendingFixtureId);
      const edition = dated.calendar.editions.find((edition) => edition.id === fixture.editionId);
      const moment = dated.pendingMoment;
      assert.ok(moment);
      assert.equal(moment.fixtureId, fixture.id);
      assert.equal(dated.calendar.currentDate, fixture.date);
      if (!decision) {
        await calendarStatus(page, 'pending');
        assert.equal(await currentDate(page), fixture.date);
        const actual = await currentCommitment(page);
        assert.equal(actual?.id, fixture.id);
        assert.equal(actual?.competitionId, edition.competitionId);
        await capture(page, 'decisao-' + edition.competitionId);
        await page.reload();
        await continueCareer(page);
        await calendarStatus(page, 'pending');
        assert.deepEqual(await currentCommitment(page), actual);
        assert.deepEqual((await readCareer(page)).datedSeason.pendingMoment, moment);
        if (moment.mode !== 'special3d') {
          const toDecision = page.getByRole('link', { name: 'Ir à decisão', exact: true });
          assert.equal(await toDecision.getAttribute('href'), '#calendar-decision');
          await toDecision.click();
          assert.equal(new URL(page.url()).hash, '#calendar-decision');
          await page.locator('#calendar-decision').waitFor({ state: 'attached' });
        }
      }
      if (moment.mode === 'special3d') await completeSpecial(page);
      else await completeArena(page);
      await page.waitForFunction((id) => JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason?.momentResults.some((item) => item.fixtureId === id), fixture.id);
      const settled = (await readCareer(page)).datedSeason;
      const result = settled?.momentResults.find((item) => item.fixtureId === fixture.id);
      const played = settled?.calendar.editions.find((item) => item.id === edition.id)?.fixtures.find((item) => item.id === fixture.id);
      assert.ok(result, 'result persisted for the played fixture');
      const latest = page.locator('.season-calendar__latest[data-fixture-id="' + fixture.id + '"]');
      if (!decision) {
        await latest.waitFor({ timeout: 5000 });
        if (await pauseButton(page).isVisible()) await pauseButton(page).click();
        await latest.scrollIntoViewIfNeeded();
        const text = await latest.innerText();
        assert.ok(played?.score);
        assert.match(text, new RegExp(played.score.home + '\\s*[×x–-]\\s*' + played.score.away));
        await capture(page, 'resultado-' + edition.competitionId);
        decision = { fixtureId: fixture.id, competitionId: edition.competitionId, date: fixture.date,
          phase: fixture.phase, minute: moment.minute, scoreBefore: moment.score, scoreAfter: result.finalScore };
      }
      continue;
    }
    const social = page.getByRole('region', { name: 'Cena social jogável' });
    if (await social.isVisible()) {
      await social.locator('fieldset button').first().click();
      await social.getByRole('button', { name: 'Concluir cena' }).click();
      continue;
    }
    const decisions = page.locator('.inline-event:not(.season-summary) button:visible');
    if (dated?.pendingEventId && await decisions.count()) {
      await decisions.first().click();
      const confirm = page.getByRole('dialog').getByRole('button', { name: 'Confirmar escolha', exact: true });
      if (await confirm.count()) await confirm.click();
      continue;
    }
    if (await nextButton(page).isVisible() && await nextButton(page).isEnabled()) await nextButton(page).click();
    else await page.waitForTimeout(800);
  }
  assert.ok(decision, 'at least one played fixture was compared before and after reload and play');
  return decision;
}

async function verifyPortability(page) {
  await page.locator('.ore-tools > summary').click();
  const exportButton = page.getByRole('button', { name: 'Exportar save', exact: true });
  let exported;
  if (process.env.O_REI_BROWSER_BUILD) {
    await page.evaluate(() => {
      URL.createObjectURL = (blob) => {
        window.exportedCareer = blob.text();
        return 'blob:ore-calendar-export';
      };
    });
    await exportButton.click();
    exported = await page.evaluate(() => window.exportedCareer);
  } else {
    const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
    exported = await readFile(await download.path(), 'utf8');
  }
  assert.equal(decodeSave(exported).career.history.length, 1);
  await Promise.all([page.waitForEvent('load'), page.locator('.ore-tools input[type="file"]').setInputFiles({
    name: 'o-rei-save.json', mimeType: 'application/json', buffer: Buffer.from(exported),
  })]);
  assert.equal(decodeSave(await readSave(page)).career.history.length, 1);
  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
  assert.equal(manifest.short_name, 'O REI');
}

async function verifyTransfer() {
  let career = enterDatedSeason(seedCareer('flamengo', 104));
  const newClub = 'boca';
  const offer = { offerId: 'browser-boca-july', clubId: newClub, monthlySalary: 80_000,
    seasons: 3, role: 'titular', expectedMinutes: 70, idolatryChange: 0, kind: 'transfer', startsAt: '2027-07-01' };
  for (let step = 0; step < 25 && !career.datedSeason.calendar.currentDate.startsWith('2027-06'); step++) {
    const next = advanceCareerCalendar(career, 'browser-prepare-transfer:' + step);
    career = next.state;
    if (next.pendingEvent) {
      const plan = career.datedSeason.eventPlan.find((item) => item.id === next.pendingEvent.id);
      career = resolveCalendarCareerEvent(career, next.pendingEvent.id, plan.kind === 'social' ? 2 : 0, plan.kind === 'social' ? 'solo' : undefined);
    }
    if (next.pendingFixture) {
      const moment = career.datedSeason.pendingMoment;
      career = moment.mode === 'special3d'
        ? resolveCareerCalendarSpecialFinal(career, { version: 1, momentId: moment.id, fixtureId: next.pendingFixture.id,
            attemptsUsed: 1, actionResults: ['wide'], outcome: 'wide', scoreDelta: { home: 0, away: 0 },
            completedAt: next.pendingFixture.date + 'T23:59:00.000Z' })
        : resolveCareerCalendarFinal(career, next.pendingFixture.id, false);
    }
  }
  assert.match(career.datedSeason.calendar.currentDate, /^2027-06/);
  const oldAttention = career.datedSeason.attention;
  const oldEditionIds = career.datedSeason.calendar.editions.map((item) => item.id);
  const { context, page, errors } = await openCareer({ width: 1280, height: 850 }, {
    ...career, marketWindow: { ...prepareMarketWindow(career), phase: 'offers', offers: [offer] },
  });
  try {
    await page.getByRole('button', { name: /^Assinar$/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar assinatura', exact: true }).click();
    await page.getByText(/Transferência assinada para Boca Juniors/).waitFor();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.pendingTransfer?.startsAt === '2027-07-01');
    await nextButton(page).click();
    await page.waitForFunction((clubId) => JSON.parse(localStorage.getItem('o-rei-career')).career.player.clubId === clubId, newClub);
    if (await pauseButton(page).isVisible()) await pauseButton(page).click();
    const moved = (await readCareer(page)).datedSeason;
    assert.equal(moved.calendar.season.id, career.datedSeason.calendar.season.id);
    assert.deepEqual(moved.attention, oldAttention);
    assert.deepEqual(moved.clubStints.map((item) => item.clubId), ['flamengo', newClub]);
    assert.ok(moved.calendar.editions.some((item) => oldEditionIds.includes(item.id)));
    assert.ok(moved.calendar.editions.some((item) => item.competitionId === 'arg-lp'));
    await page.reload();
    await continueCareer(page);
    const resumed = await readCareer(page);
    assert.equal(resumed.player.clubId, newClub);
    assert.deepEqual(resumed.datedSeason.attention, oldAttention);
    confirmCommitment(await currentCommitment(page), resumed);
    await capture(page, 'transferencia-1280');
    const competition = page.locator('.season-calendar__edition[data-competition-id="arg-lp"]');
    await competition.getByText('Classificação', { exact: true }).click();
    const table = competition.getByRole('table');
    if (await table.count()) {
      assert.match(await table.locator('tr[data-career-club]').innerText(), /Boca Juniors/);
      await table.scrollIntoViewIfNeeded();
      await capture(page, 'classificacao-arg-lp');
    } else {
      await competition.getByText('Classificação ainda indisponível nesta edição.', { exact: true }).waitFor();
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    report.push({ transfer: { from: 'flamengo', to: newClub, seasonId: moved.calendar.season.id,
      date: moved.calendar.currentDate, preservedAttention: oldAttention.used, nextCommitment: await currentCommitment(page) } });
  } finally { await context.close(); }
}

try {
  if (output) await mkdir(output, { recursive: true });
  await server?.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const chapecoense = clubs.find((item) => item.name === 'Chapecoense');
  assert.ok(chapecoense);
  const widths = [320, 390, 768, 1280].filter((width) => !process.env.O_REI_WIDTH || width === Number(process.env.O_REI_WIDTH));
  for (const width of widths) {
    const { context, page, errors } = await openCareer({ width, height: width < 500 ? 844 : 900 }, seedCareer(chapecoense.id));
    try {
      await calendarStatus(page, 'idle');
      await capture(page, 'entrada-' + width);
      await page.getByRole('button', { name: 'Começar temporada', exact: true }).click();
      await calendarStatus(page, 'running');
      await pauseButton(page).click();
      await calendarStatus(page, 'paused');
      const paused = await readCareer(page);
      const date = paused.datedSeason.calendar.currentDate;
      assert.equal(await currentDate(page), date);
      const next = await currentCommitment(page);
      assert.ok(next?.id, 'next commitment visible at ' + width + 'px');
      confirmCommitment(next, paused);
      await page.waitForTimeout(1600);
      assert.equal((await readCareer(page)).datedSeason.calendar.currentDate, date, 'pause stops the calendar for two advances');
      decodeSave(await readSave(page));
      await page.reload();
      await continueCareer(page);
      await calendarStatus(page, 'paused');
      assert.equal(await currentDate(page), date);
      assert.equal((await readCareer(page)).datedSeason.calendar.currentDate, date);
      assert.deepEqual(await currentCommitment(page), next);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'page has no horizontal overflow');
      await capture(page, 'agenda-retomada-' + width);
      const control = await checkPrimaryControl(page);
      await capture(page, 'acao-calendario-' + width);
      assert.ok(control.height >= 44, 'calendar primary action has a 44px target');
      assert.ok(control.contrast >= 4.5, 'calendar primary action has readable contrast');
      const evidence = { width, date, next, control, isolatedProfile: true };
      if (width === 390 && !process.env.O_REI_SKIP_FULL) {
        await nextButton(page).click();
        evidence.decision = await playSeason(page);
        const final = await readCareer(page);
        assert.equal(final.history.length, 1, 'season completes through its actual controls');
        assert.equal(final.attentionHistory[0].used.social.length, 1);
        assert.equal(final.attentionHistory[0].used.retrospective.length, 1);
        assert.equal(final.player.age, 24);
        assert.ok(final.balance >= 480_000, 'salary credited monthly');
        await calendarStatus(page, 'finished');
        await capture(page, 'temporada-encerrada-' + width);
        await verifyPortability(page);
      }
      assert.deepEqual(errors, []);
      report.push(evidence);
      console.log('Calendar browser', JSON.stringify(evidence));
    } catch (error) {
      await capture(page, 'falha-calendario-' + width);
      throw error;
    } finally { await context.close(); }
  }
  if (!process.env.O_REI_WIDTH || process.env.O_REI_WIDTH === '1280') await verifyTransfer();
  if (output) await writeFile(join(output, 'calendar-report.json'), JSON.stringify(report, null, 2));
} finally { await browser?.close(); await server?.close(); await dataServer.close(); }
