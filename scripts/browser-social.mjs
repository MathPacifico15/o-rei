import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
let server, browser;
try {
  const { clubs, competitions } = await data.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr } = await data.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason } = await data.ssrLoadModule('/game/calendar-career.ts');
  const { ensureSocialLife } = await data.ssrLoadModule('/game/social-life.ts');
  const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
  const club = clubs.find((item) => item.name === 'Chapecoense');
  const player = { id: 'social-test', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
    preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age: 23, clubId: club.id, attributes: baseAttributes(),
    form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
    saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 18 } };
  const initial = { seed: 104, season: 2027, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
    currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal', balance: 1_000,
    contract: { clubId: club.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
    leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
    shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country,
    highestOvr: computeOvr(player), clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
    competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  const career = enterDatedSeason(initial);
  const dated = career.datedSeason;
  const planned = dated.eventPlan.find((entry) => entry.kind === 'social');
  dated.calendar.currentDate = planned.date;
  dated.pendingEventId = planned.id;
  const social = ensureSocialLife(undefined, career.seed, dated.calendar.season.id, planned.date);
  const [first, second] = social.people;
  const makeRelation = (person, stage, affinity, trust) => ({ id: `relationship:${person.id}:2027-01-01`,
    npcId: person.id, stage, since: '2027-01-01', stageSince: '2027-01-01',
    affinity, trust, exclusive: false, encounterMonths: ['2027-01', '2027-02'], history: [], incidents: [] });
  const fixture = (age) => {
    const relationships = { version: 1, items: age < 18 ? [] : [
      makeRelation(first, 'ficantes', 55, 48), makeRelation(second, 'noivado', 75, 70),
    ], processedActionIds: [] };
    const snapshot = { ...career, player: { ...player, age }, socialLife: { ...social, relationships },
      datedSeason: { ...dated, startingAge: age } };
    const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
      seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
    const save = JSON.stringify({ version: 8, career: snapshot, flow });
    decodeSave(save);
    return save;
  };
  const answers = {
    conversa: 'Puxar uma conversa tranquila', futebol: 'Falar da partida de bairro', musica: 'Ouvir música juntos',
  };

  server = await createServer({ configFile: 'vite.local.config.ts', server: { port: 4199, strictPort: true } });
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const age of [23, 17]) {
    const touch = age === 17;
    const context = await browser.newContext({ hasTouch: touch,
      viewport: touch ? { width: 390, height: 844 } : { width: 1365, height: 900 } });
    await context.addInitScript((save) => {
      if (!localStorage.getItem('o-rei-career')) localStorage.setItem('o-rei-career', save);
    }, fixture(age));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const act = (locator) => touch ? locator.tap() : locator.click();
    const openCareer = async () => {
      const start = page.getByRole('button', { name: /CONTINUAR CARREIRA/ });
      try { await start.waitFor({ timeout: 10_000 }); }
      catch (error) { throw new Error(`Career unavailable: ${await page.locator('body').innerText()} ${JSON.stringify(errors)}`, { cause: error }); }
      await act(start);
    };
    await page.goto('http://127.0.0.1:4199/');
    await openCareer();
    const scene = page.getByRole('region', { name: 'Cena social jogável' });
    await scene.waitFor();
    const complete = scene.getByRole('button', { name: 'Concluir cena' });
    assert.equal(await complete.isEnabled(), false);
    const contact = scene.getByLabel('Com quem passar a folga?');
    const agreement = scene.getByLabel(/Vínculo com/);
    const family = scene.getByLabel(/Projeto familiar/);
    const lifePanel = page.locator('details.social-controls');
    const summary = lifePanel.locator(':scope > summary');
    await act(summary);
    await lifePanel.getByText(/conclua a cena atual/).waitFor();
    assert.equal(await lifePanel.getByRole('button', { name: /Registrar encontro/ }).first().isEnabled(), false);
    if (touch) {
      await act(scene.getByRole('button', { name: answers[first.preference] }));
      assert.equal(await agreement.locator('option[value="ficar"]').count(), 0);
      assert.equal(await family.count(), 0);
      await scene.getByLabel(/Como passar/).selectOption('2');
      await act(complete);
    } else {
      await contact.selectOption(second.id);
      await act(scene.getByRole('button', { name: answers[second.preference] }));
      assert.equal(await agreement.locator('option[value="casar"]').isDisabled(), true);
      assert.match(await agreement.locator('option[value="casar"]').textContent(), /Saldo insuficiente/);
      await contact.selectOption(first.id);
      await act(scene.getByRole('button', { name: Object.values(answers).find((name) => name !== answers[first.preference]) }));
      assert.equal(await agreement.locator('option[value="namorar"]').count(), 0);
      await scene.getByRole('button', { name: answers[first.preference] }).press('Enter');
      await agreement.selectOption('namorar');
      await family.selectOption('gestation');
      await complete.press('Enter');
    }
    await page.waitForFunction((id) => JSON.parse(localStorage.getItem('o-rei-career')).career.socialLife.resolvedEventIds.includes(id), planned.id);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.reload();
    await openCareer();
    await scene.waitFor({ state: 'detached' });
    await summary.press('Enter');
    const save = decodeSave(await page.evaluate(() => localStorage.getItem('o-rei-career')));
    assert.equal(save.career.socialLife.resolvedEventIds.filter((id) => id === planned.id).length, 1);
    if (touch) {
      assert.equal(save.career.socialLife.relationships.items.length, 0);
      await act(lifePanel.getByRole('button', { name: /Registrar encontro/ }).first());
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.socialLife.relationships.items[0]?.stage === 'conhecidos');
    } else {
      assert.equal(save.career.socialLife.relationships.items[0].stage, 'namoro');
      assert.equal(save.career.socialLife.family.plans[0].kind, 'gestation');
      assert.deepEqual(save.career.socialLife.family.plans[0].responsibleIds, [player.id, first.id]);
      const firstCard = lifePanel.locator('article').first();
      await firstCard.getByRole('button', { name: 'Pausar vínculo' }).press('Enter');
      await firstCard.getByRole('button', { name: 'Retomar vínculo' }).press('Enter');
      await firstCard.getByRole('button', { name: 'Encerrar vínculo' }).click();
      await lifePanel.getByText(/Família em construção/).waitFor();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-rei-career')).career.socialLife.relationships.items[0].stage === 'ex');
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('Social: mouse, emulated touch, keyboard, pending save, marriage block, teenager, family and separation passed.');
} finally {
  await browser?.close();
  await server?.close();
  await data.close();
}
