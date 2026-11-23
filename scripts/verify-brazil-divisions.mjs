import assert from 'node:assert/strict';
import { createServer, preview } from 'vite';

const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { clubs, initialCareerClubs, clubDivisionFor, competitions } = await data.ssrLoadModule('/game/catalog.ts');
  const { startCareerCalendar, enterDatedSeason } = await data.ssrLoadModule('/game/calendar-career.ts');
  const { applyFinalConsequence, baseAttributes, computeOvr, simulateSeason } = await data.ssrLoadModule('/game/engine.ts');
  const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
  const expectedA = ['Athletico-PR', 'Atlético-MG', 'Bahia', 'Botafogo', 'Chapecoense', 'Corinthians', 'Coritiba',
    'Cruzeiro', 'Flamengo', 'Fluminense', 'Grêmio', 'Internacional', 'Mirassol', 'Palmeiras', 'Red Bull Bragantino',
    'Remo', 'Santos', 'São Paulo', 'Vasco da Gama', 'Vitória'].sort();
  const divisions = ['bra-a', 'bra-b', 'bra-c', 'bra-d'];
  const santos = clubs.find((club) => club.id === 'santos');
  const namedClub = (name) => initialCareerClubs.find((club) => club.name === name && club.country === 'Brasil');
  const independência = namedClub('Independência-AC');
  for (const [name, division] of [['Independência-AC', 'bra-d'], ['Manaus', 'bra-d'],
    ['Brusque', 'bra-c'], ['Ferroviária', 'bra-c'], ['Confiança', 'bra-c']]) {
    assert.equal(namedClub(name).leagueId, division);
  }
  const legacyIds = ['ponte-preta', 'nautico', 'santa-cruz', 'portuguesa'];
  assert.ok(legacyIds.every((id) => clubs.some((club) => club.id === id) && !initialCareerClubs.some((club) => club.id === id)));

  const player = { id: 'test-brazil-divisions', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: santos.id, attributes: baseAttributes(),
    form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
    saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [santos.id]: 18 } };
  const initial = { seed: 17, season: 2026, saveVersion: 8, player, history: [], clubHistory: [{ clubId: santos.id, titles: [] }],
    currentCompetition: 'Brasileirão Série A', mode: 'normal', balance: 0,
    contract: { clubId: santos.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(initialCareerClubs.map((club) => [club.id, club.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] },
    originCountry: 'Brasil', highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
    competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  const initialDated = startCareerCalendar(initial);
  const editionFor = (dated, id) => dated.calendar.editions.find((edition) => edition.competitionId === id);
  for (const [index, id] of divisions.entries()) assert.equal(editionFor(initialDated, id).participants.length, [20, 20, 20, 96][index]);
  const initialSerieA = editionFor(initialDated, 'bra-a');
  assert.deepEqual(initialSerieA.participants.map((id) => clubs.find((club) => club.id === id).name).sort(), expectedA);
  assert.equal(initialSerieA.fixtures.length, 380);
  assert.equal(initialSerieA.fixtures.filter((fixture) => [fixture.homeId, fixture.awayId].includes(santos.id)).length, 38);

  const historical = { ...initial, leagueAssignments: { ...initial.leagueAssignments, 'santa-cruz': 'bra-a' } };
  const savedHistorical = decodeSave(JSON.stringify({ version: 8, career: enterDatedSeason(historical) })).career;
  assert.equal(savedHistorical.leagueAssignments['santa-cruz'], 'bra-a');
  assert.ok(editionFor(savedHistorical.datedSeason, 'bra-a').participants.includes('santa-cruz'), 'a legacy edition stays intact');
  assert.equal(savedHistorical.divisionMovements, undefined, 'a legacy promotion history is not invented');
  const foreign = { ...initial, leagueAssignments: { ...initial.leagueAssignments, liverpool: 'bra-a' } };
  assert.ok(!editionFor(startCareerCalendar(foreign), 'bra-a').participants.includes('liverpool'));

  const tablesFor = (career) => Object.fromEntries(divisions.map((division, tier) => {
    const entries = initialCareerClubs.filter((club) => clubDivisionFor(club, career.leagueAssignments) === division)
      .sort((a, b) => Number(b.id === independência.id || b.id === career.player.clubId)
        - Number(a.id === independência.id || a.id === career.player.clubId))
      .map((club, index, list) => ({ clubId: club.id, position: index + 1, played: 2 * (list.length - 1),
        wins: list.length - index, draws: 0, losses: list.length + index - 2,
        goalsFor: list.length - index, goalsAgainst: index, points: 3 * (list.length - index) }));
    return [division, { competitionId: division, season: career.season, entries,
      promotionPlaces: tier ? 4 : 0, relegationPlaces: tier < 3 ? 4 : 0 }];
  }));
  let career = initial;
  for (const [index, expected] of ['bra-c', 'bra-b', 'bra-a'].entries()) {
    const before = career.leagueAssignments[independência.id];
    const tables = tablesFor(career);
    if (index === 0) tables['bra-b'].entries.unshift({ ...tables[before].entries[0] });
    const result = simulateSeason(career, { tables, campaigns: [], balance: 0, salaryPaid: 480_000,
      playerGames: 32, playerGoals: 5, playerAssists: 2, playerCleanSheets: 0, playerSaves: 0 });
    career = decodeSave(JSON.stringify({ version: 8, career: result.state })).career;
    assert.equal(career.leagueAssignments[independência.id], expected);
    assert.deepEqual(career.divisionMovements.filter((move) => move.clubId === independência.id).at(-1),
      { season: 2026 + index, clubId: independência.id, from: before, to: expected });
    const moves = career.divisionMovements.filter((move) => move.season === 2026 + index && divisions.includes(move.from));
    assert.equal(new Set(moves.map((move) => move.clubId)).size, moves.length);
    assert.ok(moves.every((move) => Math.abs(divisions.indexOf(move.from) - divisions.indexOf(move.to)) === 1));
    for (const [tier, id] of divisions.entries()) assert.equal(initialCareerClubs.filter((club) =>
      clubDivisionFor(club, career.leagueAssignments) === id).length, [20, 20, 20, 96][tier]);
  }
  const finalCareer = enterDatedSeason({ ...career, marketWindow: undefined });
  const finalA = editionFor(finalCareer.datedSeason, 'bra-a');
  assert.equal(finalA.participants.length, 20);
  assert.equal(finalA.fixtures.filter((fixture) => [fixture.homeId, fixture.awayId].includes(santos.id)
    && [fixture.homeId, fixture.awayId].includes(independência.id)).length, 2);

  const chapecoense = namedClub('Chapecoense');
  const pending = { ...initial, season: 2027, player: { ...initial.player, clubId: chapecoense.id }, leagueTables: tablesFor(initial),
    pendingDivisionSettlement: { country: 'Brasil', playerClubId: chapecoense.id, playerLeagueId: 'bra-a' } };
  const relegation = { competitionId: 'bra-a', stakes: 'relegation', targetLeagueId: 'bra-b' };
  assert.strictEqual(applyFinalConsequence(pending, { ...relegation, targetLeagueId: 'bra-c' }, false), pending);
  assert.strictEqual(applyFinalConsequence(pending, { ...relegation, stakes: 'cup' }, true), pending);
  const dropped = applyFinalConsequence(pending, relegation, false);
  assert.equal(dropped.leagueAssignments[chapecoense.id], 'bra-b');
  assert.ok(dropped.divisionMovements.some((move) => move.clubId === chapecoense.id && move.season === 2026));
  assert.strictEqual(applyFinalConsequence(dropped, relegation, false), dropped);
  assert.equal(competitions.find((item) => item.id === dropped.leagueAssignments[chapecoense.id]).name, dropped.currentCompetition);
  console.log('Brazilian divisions: official 2026 membership, legacy compatibility, three consecutive promotions and relegation passed.');

  if (process.argv.includes('--browser')) await verifyBrowser(finalCareer);
} finally {
  await data.close();
}

async function verifyBrowser(career) {
  const { chromium } = await import('playwright');
  const server = await preview({ configFile: 'vite.local.config.ts', preview: { host: '127.0.0.1', port: 4201, strictPort: true } });
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const url = 'http://127.0.0.1:4201/';
    const creation = await browser.newPage();
    await creation.goto(url);
    await creation.getByRole('button', { name: /COMEÇAR CARREIRA/ }).click();
    const roster = creation.locator('.club-picker .club-choice');
    await roster.first().waitFor();
    assert.equal(await roster.count(), 20);
    for (const name of ['Independência-AC', 'Manaus', 'Brusque', 'Confiança', 'Ferroviária']) {
      assert.equal(await roster.filter({ hasText: name }).count(), 0);
    }
    await creation.getByRole('button', { name: /Liga de início/ }).press('Enter');
    await creation.getByRole('button', { name: 'Brasileirão Série C', exact: true }).click();
    assert.equal(await roster.count(), 20);
    assert.equal(await roster.filter({ hasText: 'Confiança' }).count(), 1);
    await creation.getByRole('button', { name: /Liga de início/ }).press('Enter');
    await creation.getByRole('button', { name: 'Brasileirão Série D', exact: true }).click();
    assert.equal(await roster.count(), 96);
    assert.equal(await roster.filter({ hasText: 'Independência-AC' }).count(), 1);
    await creation.close();

    const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
    await context.addInitScript((raw) => {
      if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', raw);
    }, JSON.stringify({ version: 8, career }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => { if (errors.length < 5) errors.push(error.message); });
    await page.goto(url);
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.getByRole('button', { name: 'CONTINUAR CARREIRA' }).tap();
      const league = page.locator('article.season-calendar__edition').filter({ has: page.getByRole('heading', { name: 'Brasileirão Série A', exact: true }) });
      await league.getByText('Ver jogos de Brasileirão Série A').tap();
      const fixtures = league.locator('li').filter({ hasText: 'Independência-AC' });
      assert.equal(await fixtures.count(), 2);
      assert.equal(await fixtures.filter({ hasText: 'Acesso em 2028 · Brasileirão Série B' }).count(), 2);
      if (attempt === 0) await page.reload();
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Chrome: 2026 club picker, access in the following Série A calendar and persisted note passed.');
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.httpServer.close(resolve));
  }
}
