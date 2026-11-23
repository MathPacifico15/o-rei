import assert from 'node:assert/strict';
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';

const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
let server, browser;
try {
  const { clubs } = await data.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr } = await data.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason, startCareerCalendar, calendarCampaigns } = await data.ssrLoadModule('/game/calendar-career.ts');
  const { createCompetitionEdition, effectiveMatchStrength, simulateFixtureScore, totalMatchGoals } = await data.ssrLoadModule('/game/calendar-fixtures.ts');
  const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
  const santos = clubs.find((club) => club.id === 'santos');
  const confianca = clubs.find((club) => club.name === 'Confiança');
  const player = { id: 'test-knockout', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA', preferredFoot: 'Direito',
    heightCm: 180, shirtNumber: 9, age: 23, clubId: santos.id, attributes: baseAttributes(),
    form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
    saves: 0, injuries: 1, titles: [], awards: [], judasAt: [], clubIdolatry: { [santos.id]: 18 } };
  const base = { seed: 0, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: santos.id, titles: [] }],
    currentCompetition: 'Brasileirão Série A', mode: 'normal', balance: 0,
    contract: { clubId: santos.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(clubs.map((club) => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: 'Brasil', highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
    competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  const cupField = (state) => startCareerCalendar(state).calendar.editions.find((edition) => edition.competitionId === 'copa-br').participants;
  assert.ok(!cupField(base).includes(confianca.id), 'catalogue Confiança is in Série C');
  const promoted = { ...base, leagueAssignments: { ...base.leagueAssignments, [confianca.id]: 'bra-a' } };
  assert.ok(cupField(promoted).includes(confianca.id), 'the game admits a club promoted to the top division');
  const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
    seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
  const initialDate = '2027-05-01';
  const matchDate = '2027-05-28';
  const strengths = {
    [santos.id]: effectiveMatchStrength(santos.strength, computeOvr(player), santos.strength),
    [confianca.id]: confianca.strength,
  };
  const examples = new Map();
  for (let seed = 0; seed < 200 && examples.size < 2; seed++) {
    const edition = createCompetitionEdition({ id: 'edition:copa-br:2027-01-01', competitionId: 'copa-br', seasonId: 'season:2027',
      start: matchDate, end: matchDate, participants: [santos.id, confianca.id], format: 'knockout', seed,
      tiePolicy: 'extraTimeAndPenalties', qualification: { status: 'confirmed', source: 'classificados para a final do teste' } });
    const fixture = edition.fixtures[0];
    if (fixture.homeId !== santos.id) continue;
    const score = simulateFixtureScore(edition, fixture.id, strengths);
    const goals = totalMatchGoals(score);
    const key = score.penalties && score.penalties.away > score.penalties.home ? 'upset'
      : goals.home > goals.away && !score.extraTime ? 'favorite' : null;
    if (!key || examples.has(key)) continue;
    const career = enterDatedSeason({ ...promoted, seed });
    const dated = career.datedSeason;
    dated.calendar = { ...dated.calendar, currentDate: initialDate, editions: [edition] };
    dated.eventPlan = [];
    const save = JSON.stringify({ version: 8, career, flow });
    assert.equal(decodeSave(save).career.datedSeason.calendar.editions[0].scoringModel, 'knockout-v2');
    const legacy = structuredClone(career);
    delete legacy.datedSeason.calendar.editions[0].scoringModel;
    assert.equal(decodeSave(JSON.stringify({ version: 8, career: legacy, flow })).career.datedSeason.calendar.editions[0].scoringModel, undefined);
    examples.set(key, { score, goals, save });
  }
  assert.equal(examples.size, 2);

  server = await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4200, strictPort: true } });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [scenario, { score, goals, save }] of examples) {
    const upset = scenario === 'upset';
    const context = await browser.newContext({ hasTouch: upset, viewport: upset ? { width: 390, height: 844 } : { width: 1365, height: 900 } });
    await context.addInitScript((value) => {
      if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', value);
    }, save);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => { if (errors.length < 5) errors.push(error.message); });
    const act = (element) => upset ? element.tap() : element.click();
    const continueCareer = () => act(page.getByRole('button', { name: /CONTINUAR CARREIRA/ }));
    await page.goto('http://127.0.0.1:4200/');
    await continueCareer();
    const advance = page.getByRole('button', { name: 'RETOMAR CALENDÁRIO' });
    await act(advance);
    const pause = page.getByRole('button', { name: 'PAUSAR CALENDÁRIO' });
    const editionStatus = upset ? 'eliminated' : 'champion';
    const edition = page.locator(`article.season-calendar__edition--${editionStatus}`);
    await edition.waitFor();
    await act(pause);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.datedSeason.calendar.editions[0].status === 'complete');
    const verifyScreen = async () => {
      if (upset) await edition.getByText(/Eliminado por Confiança nos pênaltis · Final/).waitFor();
      else assert.match(await edition.locator('.season-calendar__status').innerText(), /Campeão/);
      const summary = edition.getByText('Ver jogos de Copa do Brasil', { exact: true });
      if (upset) await act(summary);
      else await summary.press('Enter');
      const row = edition.locator('li');
      assert.equal(await row.count(), 1);
      assert.match(await row.innerText(), /Final · Casa · Confiança/);
      const expected = `${goals.home}–${goals.away}${score.penalties ? ` · pênaltis ${score.penalties.home}–${score.penalties.away}` : ''}`;
      assert.equal(await row.locator('strong').innerText(), expected);
    };
    await verifyScreen();
    await page.reload();
    await continueCareer();
    await verifyScreen();
    const restored = decodeSave(await page.evaluate(() => localStorage.getItem('o-rei-career'))).career;
    const savedEdition = restored.datedSeason.calendar.editions[0];
    assert.deepEqual(savedEdition.fixtures[0].score, score);
    assert.equal(savedEdition.winnerId, upset ? confianca.id : santos.id);
    const campaign = calendarCampaigns(restored.datedSeason, santos.id)[0];
    assert.equal(campaign.status, editionStatus);
    assert.equal(campaign.matches[0].penaltyShootout, upset ? 'lost' : undefined);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('Knockout in Chrome: favorite won, upset on penalties, correct calendar and reload passed.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.httpServer.close(resolve));
  await data.close();
}
