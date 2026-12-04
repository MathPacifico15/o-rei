import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const [buildPath = 'dist-local', outputPath = 'tmp/sports-ui/after', phase = 'after'] = process.argv.slice(2);
assert.ok(phase === 'before' || phase === 'after');
const build = resolve(buildPath);
await mkdir(outputPath, { recursive: true });
const origin = 'http://127.0.0.1:4197';
const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false } });
let browser;
const results = [];

function envelope(career, extra = {}) {
  return { version: 8, career, flow: {
    screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
    seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0,
    finalQueue: [], celebration: null, ...extra,
  } };
}

async function makeFixtures() {
  const { clubs, competitions } = await vite.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr, prepareMarketWindow, searchMarketOffers, simulateSeason } = await vite.ssrLoadModule('/game/engine.ts');
  const { advanceCareerCalendar, careerMoment, enterDatedSeason, resolveCalendarCareerEvent, resolveCareerCalendarFinal, resolveCareerCalendarSpecialFinal } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { createCompetitionEdition } = await vite.ssrLoadModule('/game/calendar-fixtures.ts');
  const { ensureSocialLife, resolveSocialScene } = await vite.ssrLoadModule('/game/social-life.ts');
  const { arriveChild, emptyFamilyLife, planChild, recordChildMemory } = await vite.ssrLoadModule('/game/family-life.ts');
  const { recordCareerMentalEvent } = await vite.ssrLoadModule('/game/career-mental.ts');
  const { defaultAvatarIdentity } = await vite.ssrLoadModule('/game/avatar.ts');
  const { pendingSpecialContext } = await vite.ssrLoadModule('/game/special3d-backup.ts');
  const { beginGesture, newCheckpoint, startScene, stepSpecial } = await vite.ssrLoadModule('/game/special3d.ts');
  const { decodeSave } = await vite.ssrLoadModule('/game/persistence.ts');
  const club = clubs.find((item) => item.id === 'flamengo');
  const opponent = clubs.find((item) => item.id === 'palmeiras');
  const make = (season, seed, elevated = false) => {
    const attributes = baseAttributes();
    for (const key of Object.keys(attributes)) attributes[key] = elevated ? 90 : attributes[key] + 7;
    const player = { id: 'visual-test-athlete', name: 'Alex Silva', nationality: 'Brasil', position: 'ATA',
      preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: club.id, attributes,
      avatar: defaultAvatarIdentity(), form: 70, fame: 10, salary: 40_000, marketValue: 800_000,
      games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [],
      judasAt: [], clubIdolatry: { [club.id]: 18 } };
    return { seed, season, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
      currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal',
      balance: 500_000, contract: { clubId: club.id, monthlySalary: 40_000, seasonsRemaining: 3,
        role: elevated ? 'estrela' : 'titular', expectedMinutes: elevated ? 95 : 72 },
      leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
      shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
      nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country,
      highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
      competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  };
  const practiceState = make(2027, 71);
  let full = enterDatedSeason(practiceState);
  let world = enterDatedSeason(make(2026, 402, true));
  for (const route of ['full', 'world']) {
    let career = route === 'full' ? full : world;
    for (let index = 0; index < 30; index++) {
      const step = advanceCareerCalendar(career, `visual:${route}:${index}`);
      career = step.state;
      if (step.pendingFixture) {
        const moment = career.datedSeason.pendingMoment;
        career = moment.mode === 'special3d'
          ? resolveCareerCalendarSpecialFinal(career, { version: 1, momentId: moment.id,
            fixtureId: step.pendingFixture.id, attemptsUsed: 1, actionResults: ['goal'], outcome: 'goal',
            scoreDelta: { home: 1, away: 0 }, scorerId: career.player.id, completedAt: `${step.pendingFixture.date}T23:59:00.000Z` })
          : resolveCareerCalendarFinal(career, step.pendingFixture.id, true);
      }
      if (step.pendingEvent) {
        const event = career.datedSeason.eventPlan.find((item) => item.id === step.pendingEvent.id);
        const answer = event.kind === 'social'
          ? ensureSocialLife(career.socialLife, career.seed, career.datedSeason.calendar.season.id, event.date).people[0].preference
          : undefined;
        career = resolveCalendarCareerEvent(career, event.id, 0, answer);
      }
      const calendar = career.datedSeason.calendar;
      if (route === 'full' && calendar.currentDate >= '2027-03-19') break;
      if (route === 'world' && calendar.editions.find((item) => item.competitionId === 'wc')?.fixtures
        .some((item) => item.status === 'complete' && [item.homeId, item.awayId].includes('national-BR'))) break;
    }
    if (route === 'full') full = career;
    else world = career;
  }
  assert.equal(world.datedSeason.worldCupSelection.status, 'called');

  const lifeDate = full.datedSeason.calendar.currentDate;
  const seedLife = ensureSocialLife(undefined, full.seed, full.datedSeason.calendar.season.id, lifeDate);
  const life = resolveSocialScene(seedLife, 'visual:encounter', lifeDate, 'Conversa após a partida', seedLife.people[0].preference).life;
  let family = planChild(emptyFamilyLife(), { actionId: 'visual:adoption', careerSeed: full.seed, seasonId: 'season:2025',
    date: '2025-01-01', kind: 'adoption', playerId: full.player.id, playerAge: 21 });
  family = arriveChild(family, { actionId: 'visual:arrival', planId: family.plans[0].id, date: family.plans[0].dueAt, name: 'Lina',
    residence: 'withPlayer' });
  family = recordChildMemory(family, { actionId: 'visual:memory', childId: family.children[0].id,
    date: lifeDate, label: 'Futebol no parque', presenceDelta: 5 });
  const privateLife = recordCareerMentalEvent({ ...full, socialLife: { ...life, family } }, {
    id: 'visual:family-day', date: lifeDate, kind: 'good_encounter', cause: 'Dia no parque com Lina',
  });
  let market = { ...practiceState, marketWindow: prepareMarketWindow(practiceState) };
  market = { ...market, marketWindow: searchMarketOffers(market, 'Brasil') };
  assert.ok(market.marketWindow.offers.length);

  const fieldDate = '2027-06-14';
  const fieldState = enterDatedSeason(practiceState);
  const edition = createCompetitionEdition({ id: 'edition:walkthrough-final', competitionId: 'copa-br',
    seasonId: fieldState.datedSeason.calendar.season.id, start: fieldDate, end: fieldDate,
    participants: [club.id, opponent.id], format: 'knockout', seed: fieldState.seed, tiePolicy: 'extraTimeAndPenalties',
    qualification: { status: 'confirmed', source: 'vaga na Copa do Brasil' } });
  const fixture = edition.fixtures[0];
  const moment = careerMoment(fixture, edition, fieldState, { [club.id]: 88, [opponent.id]: 86 });
  assert.equal(moment.mode, 'special3d');
  const field = { ...fieldState, datedSeason: { ...fieldState.datedSeason,
    calendar: { ...fieldState.datedSeason.calendar, currentDate: fixture.date, editions: [edition] },
    pendingFixtureId: fixture.id, pendingMoment: moment,
    fixtureAppearances: { [fixture.id]: { clubId: club.id, played: true, role: 'titular', expectedMinutes: 72, injured: false } },
  } };
  const context = pendingSpecialContext(field);
  assert.ok(context);
  const rawField = startScene(newCheckpoint(context));
  let resultCheckpoint = rawField;
  for (let index = 0; index < 2000 && resultCheckpoint.phase !== 'result'; index++) {
    if (['pass', 'shot', 'header'].includes(resultCheckpoint.phase)) {
      resultCheckpoint = beginGesture(resultCheckpoint, { x: .2, force: .78, curve: 0 });
    } else resultCheckpoint = stepSpecial(resultCheckpoint, 1 / 60);
  }
  assert.ok(resultCheckpoint.result, 'production 3D physics produces the result');
  const longLegacy = phase === 'after' && process.env.O_REI_LEGACY_26 === '1';
  let retired = simulateSeason({ ...practiceState,
    player: longLegacy ? { ...practiceState.player, age: 16 } : practiceState.player,
    socialLife: { ...life, family } });
  if (longLegacy) {
    for (let index = 1; index < 26; index++) retired = simulateSeason(retired.state);
    retired.state = { ...retired.state, player: { ...retired.state.player, name: 'Alex ' + 'Silva'.repeat(24) },
      retirement: { date: `${retired.result.season}-12-31`, age: retired.state.player.age } };
  }
  const cases = {
    creation: {},
    'calendar-empty': { save: envelope(practiceState) },
    'calendar-full': { save: envelope(full) },
    life: { save: envelope(privateLife) },
    offers: { save: envelope(market) },
    shop: { save: envelope(practiceState) },
    world: { save: envelope(world) },
    field: { save: envelope(field), checkpoint: rawField },
    result: { save: envelope(field), checkpoint: resultCheckpoint },
    legacy: { save: envelope({ ...retired.state, marketWindow: undefined }, { lastResult: retired.result }) },
  };
  for (const item of Object.values(cases)) if (item.save) decodeSave(JSON.stringify(item.save));
  return cases;
}

async function open(page, key) {
  if (key === 'creation') {
    await page.getByRole('button', { name: /Começar carreira|Nova carreira/i }).first().click();
    await page.getByRole('textbox', { name: 'Nome do atleta' }).fill('Alex Silva');
    return;
  }
  await page.getByRole('button', { name: /Continuar carreira/i }).first().click();
  if (key === 'calendar-full' && (phase === 'before' || await page.evaluate(() => innerWidth < 500))) {
    await page.locator('.season-calendar').first().scrollIntoViewIfNeeded();
  }
  if (key === 'life') {
    if (phase === 'before') {
      // The viewport focuses on the family record; keep its unrelated adult-only controls out of the evidence.
      await page.locator('.social-controls > summary').click();
      await page.getByRole('heading', { name: 'Lina', exact: true }).evaluate((node) => node.scrollIntoView({ block: 'start' }));
    } else {
      await page.getByRole('button', { name: 'Vida', exact: true }).first().click();
      const child = page.getByText('Lina', { exact: true });
      if (!(await child.first().isVisible())) {
        const family = page.getByRole('button', { name: 'Família', exact: true }).or(page.locator('summary', { hasText: /^Família$/ })).first();
        if (await family.isVisible()) await family.click();
      }
      await child.first().scrollIntoViewIfNeeded();
    }
  }
  if (key === 'offers') await page.locator('.market-inline').scrollIntoViewIfNeeded();
  if (key === 'shop') await page.getByRole('button', { name: phase === 'before' ? /Abrir loja/i : /^Loja$/i }).first().click();
  if (key === 'world') await page.locator('.season-calendar').first().getByText('Copa do Mundo', { exact: true }).first().scrollIntoViewIfNeeded();
  if (key === 'field' || key === 'result') {
    await page.getByRole('button', { name: /Jogar (?:lance|momento|partida)|Abrir cena|Abrir 3D|(?:Entrar|Voltar) (?:ao|em) campo|Jogar em 3D|Retomar (?:lance|momento)/i }).first().click();
    await page.locator('.special3d-overlay').first().waitFor();
    await page.locator('.special3d-stage canvas').first().waitFor({ timeout: 20_000 });
    if (key === 'field') {
      const resume = page.getByRole('button', { name: /^(Retomar|Continuar)(?: (?:lance|partida))?$/i }).first();
      if (await resume.isVisible()) await resume.click();
    }
    await page.waitForTimeout(450);
    if (key === 'result') await page.locator('.special3d-result').first().waitFor();
  }
  if (key === 'legacy' && process.env.O_REI_LEGACY_26 !== '1') {
    await page.getByRole('button', { name: phase === 'before' ? /^Ver carreira$/i : /^Legado$/i }).first().click();
  }
}

async function capture(key, item, viewport) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width <= 390, reducedMotion: 'reduce',
    deviceScaleFactor: 1, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (item.save) await page.addInitScript(({ raw, checkpoint }) => {
      if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', raw);
      if (checkpoint) {
        const key = 'o-rei:special3d:' + checkpoint.context.momentId;
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(checkpoint));
      }
    }, { raw: JSON.stringify(item.save), checkpoint: item.checkpoint });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const target = resolve(build, url.pathname === '/' ? 'index.html' : '.' + decodeURIComponent(url.pathname));
      if (!target.startsWith(build + sep)) return route.fulfill({ status: 403 });
      try { await route.fulfill({ path: target, headers: { 'Cache-Control': 'no-store' } }); }
      catch { await route.fulfill({ status: 404 }); }
    });
    const start = performance.now();
    await page.goto(origin);
    await open(page, key);
    if (key === 'shop') await page.locator('img[src^="/shop/"]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(100);
    if (key === 'life' && phase === 'before') {
      // The old page can start the family clip far below its first view. Verify the evidence
      // will not include unrelated neighbouring controls.
      const family = page.getByRole('heading', { name: 'Lina', exact: true }).locator('..');
      await family.screenshot({ path: resolve(outputPath, `${key}-${viewport.width}.png`), animations: 'disabled' });
    } else {
      await page.screenshot({ path: resolve(outputPath, `${key}-${viewport.width}.png`), animations: 'disabled' });
    }
    const dimensions = await page.evaluate(() => ({
      width: window.innerWidth, scroll: document.documentElement.scrollWidth,
      main: document.querySelector('main')?.scrollWidth ?? window.innerWidth,
    }));
    const elapsedMs = Math.round(performance.now() - start);
    if (phase === 'after' && key === 'legacy' && process.env.O_REI_LEGACY_26 === '1') {
      await page.getByRole('heading', { name: 'Legado da carreira', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: /Avançar calendário/ }).count(), 0);
      await page.getByRole('button', { name: 'Pessoal', exact: true }).click();
      await page.getByRole('heading', { name: 'Lina', exact: true }).waitFor();
      await page.evaluate(() => {
        URL.createObjectURL = (blob) => {
          window.legacyPng = blob.arrayBuffer().then((data) => ({
            size: data.byteLength, header: Array.from(new Uint8Array(data, 0, 4)), type: blob.type,
          }));
          return 'blob:ore-legacy-test';
        };
      });
      await page.getByRole('button', { name: 'Salvar imagem da carreira', exact: true }).click();
      await page.waitForFunction(() => Boolean(window.legacyPng));
      const png = await page.evaluate(() => window.legacyPng);
      assert.deepEqual(png.header, [137, 80, 78, 71]);
      assert.equal(png.type, 'image/png');
      assert.ok(png.size > 1000);
    }
    if (phase === 'after' && key === 'calendar-empty') {
      const menu = page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Carreira', exact: true }) }).first();
      await menu.getByRole('button', { name: 'Carreira', exact: true }).focus();
      await page.keyboard.press('Enter');
      assert.equal(await menu.getByRole('button', { name: 'Carreira', exact: true }).isVisible(), true);
      const tabs = await menu.getByRole('button').evaluateAll((buttons) => buttons
        .filter((button) => ['Carreira', 'Vida', 'Loja', 'Legado'].includes(button.textContent.trim()))
        .map((button) => ({ text: button.textContent.trim(), height: button.getBoundingClientRect().height })));
      assert.equal(tabs.length, 4);
      assert.ok(tabs.every((tab) => tab.height >= 44), `44 px navigation targets: ${JSON.stringify(tabs)}`);
      const difficulty = page.getByRole('combobox', { name: /Dificuldade/ });
      assert.equal(await difficulty.count(), 0);
      const profile = page.getByRole('button', { name: /Abrir perfil/ });
      await profile.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Alex Silva' });
      await dialog.waitFor();
      assert.equal(await dialog.getByRole('button', { name: 'Fechar perfil' }).evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.equal(await profile.evaluate((node) => node === document.activeElement), true);
      await page.getByRole('button', { name: 'Treinar', exact: true }).click();
      const training = page.getByRole('dialog', { name: 'Centro de treino' });
      assert.equal(await training.locator('.training-game:not(:has(small:text("TREINO EM CAMPO 3D")))').count(), 13);
      await training.locator('.training-game').last().click();
      await difficulty.selectOption('hard');
      await page.locator('.arena').getByRole('button', { name: /Voltar/ }).click();
      await page.locator('.ore-tools > summary').click();
      await page.evaluate(() => {
        URL.createObjectURL = (blob) => {
          window.exportedCareer = blob.text();
          return 'blob:ore-ui-test';
        };
      });
      await page.getByRole('button', { name: 'Exportar save', exact: true }).click();
      const backup = Buffer.from(await page.evaluate(() => window.exportedCareer));
      assert.equal(JSON.parse(backup.toString()).career.player.name, 'Alex Silva');
      await Promise.all([
        page.waitForEvent('load'), page.locator('.ore-tools input[type=file]').setInputFiles({
          name: 'o-rei-save.json', mimeType: 'application/json', buffer: backup,
        }),
      ]);
      await open(page, key);
      await page.getByRole('button', { name: 'Começar temporada', exact: true }).click();
      await page.locator('.season-calendar').getByText(/Temporada em andamento|Decisão pendente/).waitFor();
    }
    if (phase === 'after' && key === 'calendar-full') {
      const name = page.locator('.ore-athlete-card__name h1');
      assert.ok(await name.evaluate((node) => node.offsetHeight <= 2.1 * parseFloat(getComputedStyle(node).lineHeight)), 'athlete name fits in at most two lines');
    }
    if (phase === 'after' && key === 'field') {
      const saved = () => page.evaluate((momentId) => {
        const checkpoint = JSON.parse(localStorage.getItem('o-rei:special3d:' + momentId));
        const career = JSON.parse(localStorage.getItem('o-rei-career')).career;
        return { attempts: checkpoint.attemptsUsed, date: career.datedSeason.calendar.currentDate, momentId: checkpoint.context.momentId, pending: career.datedSeason.pendingFixtureId };
      }, item.checkpoint.context.momentId);
      const original = await saved();
      await page.getByRole('button', { name: 'Pausar', exact: true }).click();
      await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
      await page.locator('.special3d-overlay').waitFor({ state: 'detached' });
      assert.deepEqual(await saved(), original, 'exit keeps the date, pending match and attempts');
      await page.reload();
      await open(page, key);
      assert.deepEqual(await saved(), original, 'reopen after reload keeps the same match and attempts');
      if (process.env.O_REI_WEBGL_QA === '1') {
        const field = page.locator('.special3d-stage');
        await field.locator('canvas').waitFor();
        const graphics = await field.evaluate((stage) => {
          const samples = performance.getEntriesByType('resource');
          return {
            fps: Number(stage.dataset.fps ?? 0),
            heapBytes: performance.memory?.usedJSHeapSize ?? null,
            javascriptBytes: samples.filter((resource) => new URL(resource.name).pathname.endsWith('.js'))
              .reduce((total, resource) => total + resource.encodedBodySize, 0),
          };
        });
        console.log(`Chrome SwiftShader ${viewport.width}px: ${JSON.stringify(graphics)}`);
        assert.equal(await field.locator('canvas').evaluate((canvas) => {
          const gl = canvas.getContext('webgl2');
          const loss = gl?.getExtension('WEBGL_lose_context');
          if (!loss) return false;
          loss.loseContext();
          return true;
        }), true, 'browser supports a real WebGL context loss test');
        await page.getByText(/Gráficos pausados/).waitFor();
        assert.equal(await page.getByRole('button', { name: 'Retomar', exact: true }).isEnabled(), false);
        await page.getByRole('button', { name: 'Sair e manter checkpoint' }).click();
        await page.locator('.special3d-overlay').waitFor({ state: 'detached' });
        assert.deepEqual(await saved(), original, 'graphics loss does not advance the date or consume another attempt');
        await page.reload();
        await open(page, key);
        assert.deepEqual(await saved(), original, 'restoration uses the same match and attempt');
      }
    }
    results.push({ key, width: viewport.width, ...dimensions, errors, elapsedMs });
    console.log(`${phase} ${key} ${viewport.width}: document ${dimensions.scroll}, main ${dimensions.main}, ${errors.length} page errors`);
  } catch (error) {
    results.push({ key, width: viewport.width, error: error.message });
    console.error(`${phase} ${key} ${viewport.width}: ${error.message.slice(0, 500)}`);
  } finally {
    await context.close();
  }
}

try {
  const fixtures = await makeFixtures();
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const filters = (process.env.O_REI_UI_CASES ?? '').split(',').filter(Boolean);
  const viewports = [{ width: 1280, height: 850 }, { width: 390, height: 844 },
    ...(phase === 'after' ? [{ width: 320, height: 740 }] : [])];
  for (const [key, item] of Object.entries(fixtures)) {
    if (filters.length && !filters.includes(key)) continue;
    for (const viewport of viewports) await capture(key, item, viewport);
  }
  await writeFile(resolve(outputPath, filters.length ? `checks-${filters.join('-')}.json` : 'checks.json'), JSON.stringify(results, null, 2));
  assert.ok(results.every((item) => !item.error), 'all requested screenshots captured');
  if (phase === 'after') {
    assert.ok(results.every((item) => item.errors.length === 0), 'no page application errors');
    assert.ok(results.every((item) => item.scroll <= item.width && item.main <= item.width), 'no horizontal page overflow');
  }
} finally {
  await browser?.close();
  await vite.close();
}
