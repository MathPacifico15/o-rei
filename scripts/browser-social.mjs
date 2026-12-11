import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { routeLocalBuild } from './browser-local-build.mjs';

const origin = 'http://127.0.0.1:4199';
const key = 'o-rei-career';
const output = process.env.O_REI_QA_OUTPUT;
const answers = {
  conversa: 'Puxar uma conversa tranquila', futebol: 'Falar da partida de bairro', musica: 'Ouvir música juntos',
};
const reports = [];
const data = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, ws: false } });
let server, browser;
try {
  const { clubs, competitions } = await data.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes, computeOvr } = await data.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason } = await data.ssrLoadModule('/game/calendar-career.ts');
  const { ensureSocialLife } = await data.ssrLoadModule('/game/social-life.ts');
  const { emptyFamilyLife, planChild, arriveChild, recordChildMemory, familyRecurringCosts } = await data.ssrLoadModule('/game/family-life.ts');
  const { decodeSave } = await data.ssrLoadModule('/game/persistence.ts');
  const club = clubs.find((item) => item.name === 'Chapecoense');
  assert.ok(club);

  function initialCareer(age, season) {
    const player = { id: 'social-test', name: 'Atleta Teste', nationality: 'Brasil', position: 'ATA',
      preferredFoot: 'Direito', heightCm: 180, shirtNumber: 9, age, clubId: club.id, attributes: baseAttributes(),
      form: 70, fame: 25, salary: 40_000, marketValue: 800_000, games: 0, goals: 0, assists: 0, cleanSheets: 0,
      saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: { [club.id]: 18 } };
    return { seed: 104, season, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
      currentCompetition: competitions.find((item) => item.id === club.leagueId).name, mode: 'normal', balance: 1_000,
      contract: { clubId: club.id, monthlySalary: 40_000, seasonsRemaining: 3, role: 'titular', expectedMinutes: 72 },
      leagueAssignments: Object.fromEntries(clubs.map((item) => [item.id, item.leagueId])), leagueTables: {},
      shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] }, originCountry: club.country, highestOvr: computeOvr(player),
      nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, clubDynamics: {}, clubHonors: {}, campaignQualifications: {},
      competitionWinners: {}, campaignMiniGames: {}, recentEventIds: [], recentCardIds: [], recentMiniGameIds: [] };
  }

  const envelope = (career) => {
    const flow = { screen: 'career', lastResult: null, event: null, eventQueue: [], seasonSummary: false,
      seasonConsequences: [], upgradeReady: false, activeGame: null, gameAttempt: 0, finalQueue: [], celebration: null };
    const save = JSON.stringify({ version: 8, career, flow });
    decodeSave(save);
    return save;
  };

  function socialFixture(age) {
    const minor = age < 18;
    const initial = initialCareer(age, minor ? 2027 : 2028);
    const seasonId = 'season:' + initial.season;
    const life = ensureSocialLife(undefined, initial.seed, seasonId, initial.season + '-01-01');
    const [first, second] = life.people;
    const historyDate = (initial.season - 1) + '-09-10';
    if (minor) {
      first.givenName = 'Maria Carolina da Vitória';
      first.surname = 'dos Santos de Albuquerque Nogueira';
      first.history.push({ eventId: 'friends-birthday', date: historyDate, choice: 'Reunir os amigos no bairro', success: true });
      initial.contentHistory = [{ eventId: 'friends-birthday', templateId: 'birthday-invite', version: 1,
        season: initial.season - 1, date: historyDate, choice: 0, npcId: first.id }];
    } else {
      const makeRelation = (person, stage, affinity, trust) => ({ id: 'relationship:' + person.id + ':2027-01-01',
        npcId: person.id, stage, since: '2027-01-01', stageSince: '2027-01-01', affinity, trust, exclusive: false,
        encounterMonths: ['2027-01', '2027-02'], history: [], incidents: [] });
      life.relationships = { version: 1, processedActionIds: [], items: [
        makeRelation(first, 'namoro', 65, 58), makeRelation(second, 'noivado', 75, 70),
      ] };
      const parent = { actionId: 'fixture-family', careerSeed: initial.seed, seasonId: 'season:2027',
        date: '2027-04-01', kind: 'gestation', playerId: initial.player.id, playerAge: age, partnerId: first.id, partnerAge: 22 };
      const plannedFamily = planChild(emptyFamilyLife(), parent);
      const plan = plannedFamily.plans[0];
      const arrived = arriveChild(plannedFamily, { actionId: 'fixture-arrival', planId: plan.id, date: plan.dueAt, name: 'Uma Criança da Família' });
      life.family = recordChildMemory(arrived, { actionId: 'fixture-memory', childId: arrived.children[0].id,
        date: '2028-02-01', label: 'Uma tarde no parque', presenceDelta: 5 });
    }
    const career = enterDatedSeason({ ...initial, socialLife: life });
    const dated = career.datedSeason;
    const planned = dated.eventPlan.find((entry) => entry.kind === 'social');
    assert.ok(planned);
    if (minor) {
      assert.equal(planned.event.npcId, first.id);
      assert.ok(planned.event.contentFlags.includes('friendship-only'));
    } else {
      assert.equal(planned.event.templateId, 'open-afternoon');
    }
    return { planned, first, second, save: envelope({ ...career,
      datedSeason: { ...dated, calendar: { ...dated.calendar, currentDate: planned.date, editions: [] }, eventPlan: [planned] },
    }) };
  }

  function arrivalFixture() {
    const career = enterDatedSeason(initialCareer(23, 2028));
    const seasonId = career.datedSeason.calendar.season.id;
    const life = ensureSocialLife(undefined, career.seed, seasonId, '2028-01-01');
    const family = planChild(emptyFamilyLife(), { actionId: 'fixture-adoption', careerSeed: career.seed, seasonId, date: '2027-10-01',
      kind: 'adoption', playerId: career.player.id, playerAge: career.player.age });
    const plan = family.plans[0];
    const dated = career.datedSeason;
    return { plan, save: envelope({ ...career, socialLife: { ...life, family },
      datedSeason: { ...dated, calendar: { ...dated.calendar, currentDate: plan.dueAt } },
    }) };
  }

  const testCases = [
    { name: 'amizade-menor', width: 320, touch: true, age: 17 },
    { name: 'vinculos-familia', width: 1280, touch: false, age: 23 },
    { name: 'chegada-familia', width: 390, touch: true, age: 23, arrival: true },
  ];
  if (output) await mkdir(output, { recursive: true });
  if (!process.env.O_REI_BROWSER_BUILD) {
    server = await createServer({ configFile: 'vite.local.config.ts', server: { host: '127.0.0.1', port: 4199, strictPort: true } });
    await server.listen();
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const test of testCases) {
    const fixture = test.arrival ? arrivalFixture() : socialFixture(test.age);
    const context = await browser.newContext({ viewport: { width: test.width, height: 900 },
      hasTouch: test.touch, reducedMotion: test.touch ? 'reduce' : 'no-preference' });
    await routeLocalBuild(context, origin);
    await context.addInitScript(({ saveKey, save }) => {
      if (!localStorage.getItem(saveKey)) localStorage.setItem(saveKey, save);
    }, { saveKey: key, save: fixture.save });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const act = (locator) => test.touch ? locator.tap() : locator.click();
    const openCareer = () => act(page.getByRole('button', { name: /CONTINUAR CARREIRA/ }));
    const readSave = async () => decodeSave(await page.evaluate((saveKey) => localStorage.getItem(saveKey), key));
    const capture = async (locator, suffix) => {
      if (output) await locator.screenshot({ path: join(output, test.name + '-' + suffix + '.png'), animations: 'disabled' });
    };
    const dataRow = (attribute, id) => page.locator('[' + attribute + '="' + id + '"]');
    try {
      await page.goto(origin);
      await openCareer();
      const report = { scenario: test.name, viewport: test.width, age: test.age, reducedMotion: test.touch };
      if (test.arrival) {
        const arrival = page.getByRole('region', { name: 'Chegada à família' });
        const name = arrival.getByLabel(/Nome/);
        const register = arrival.getByRole('button', { name: 'Registrar chegada' });
        await arrival.waitFor();
        assert.equal(await arrival.getAttribute('data-plan-id'), fixture.plan.id);
        await page.reload();
        await openCareer();
        assert.equal(await arrival.getAttribute('data-plan-id'), fixture.plan.id);
        await name.fill('<>');
        await act(register);
        await arrival.getByRole('alert').waitFor();
        assert.equal((await readSave()).career.socialLife.family.children.length, 0);
        await name.fill('Lia');
        await capture(arrival, 'formulario');
        await name.press('Enter');
        await arrival.waitFor({ state: 'detached' });
        const after = (await readSave()).career.socialLife.family;
        assert.deepEqual(after.children.map((child) => [child.id, child.born, child.name, child.responsibleIds]),
          [['child:' + fixture.plan.id, fixture.plan.dueAt, 'Lia', fixture.plan.responsibleIds]]);
        assert.equal(after.plans[0].status, 'arrived');
        Object.assign(report, { planId: fixture.plan.id, childId: after.children[0].id, born: after.children[0].born });
      } else {
        const scene = page.getByRole('region', { name: 'Cena social jogável' });
        await act(page.getByRole('button', { name: 'Avançar calendário' }));
        await scene.waitFor();
        await page.waitForFunction(({ saveKey, id }) =>
          JSON.parse(localStorage.getItem(saveKey)).career.datedSeason.pendingEventId === id, { saveKey: key, id: fixture.planned.id });
        const pending = (await readSave()).career;
        assert.equal(pending.datedSeason.pendingEventId, fixture.planned.id);
        assert.equal(await scene.getAttribute('data-event-id'), fixture.planned.id);
        assert.equal(await scene.getAttribute('data-person-id'), fixture.first.id);
        const portrait = scene.locator('.narrative-person__initials svg');
        assert.equal(await portrait.count(), 1);
        const portraitMarkup = await portrait.innerHTML();
        const pendingSnapshot = pending.datedSeason.eventPlan.find((entry) => entry.id === fixture.planned.id);
        await page.reload();
        await openCareer();
        await scene.waitFor();
        const reloaded = (await readSave()).career;
        assert.equal(reloaded.datedSeason.pendingEventId, fixture.planned.id);
        assert.deepEqual(reloaded.datedSeason.eventPlan.find((entry) => entry.id === fixture.planned.id), pendingSnapshot);
        assert.equal(await portrait.innerHTML(), portraitMarkup);
        assert.equal(await scene.getAttribute('data-person-id'), fixture.first.id);
        assert.match(await scene.innerText(), new RegExp(fixture.first.givenName + ' ' + fixture.first.surname));
        const complete = scene.getByRole('button', { name: 'Concluir cena' });
        assert.equal(await complete.isEnabled(), false);
        const answer = scene.getByRole('button', { name: answers[fixture.first.preference] });
        if (!test.touch) {
          const contact = scene.getByLabel('Com quem passar a folga?');
          await contact.selectOption(fixture.second.id);
          await scene.getByRole('button', { name: answers[fixture.second.preference] }).press('Enter');
          const marriage = scene.getByLabel(/Vínculo com/).locator('option[value="casar"]');
          assert.equal(await marriage.isDisabled(), true);
          assert.match(await marriage.textContent(), /Saldo insuficiente/);
          await contact.selectOption(fixture.first.id);
          await answer.press('Enter');
        } else {
          await act(answer);
          assert.equal(await scene.getByLabel(/Vínculo com|Projeto familiar/).count(), 0);
        }
        await capture(scene, 'cena-retomada');
        await act(complete);
        await page.waitForFunction(({ saveKey, id }) =>
          JSON.parse(localStorage.getItem(saveKey)).career.socialLife.resolvedEventIds.includes(id), { saveKey: key, id: fixture.planned.id });
        const navigation = page.getByRole('navigation', { name: 'Navegação da carreira' });
        await act(navigation.getByRole('button', { name: 'Vida', exact: true }));
        const life = page.getByRole('region', { name: 'Pessoas e vínculos' });
        const contactCard = life.locator('article:not([data-relationship-id])[data-person-id="' + fixture.first.id + '"]');
        await contactCard.waitFor();
        const committed = (await readSave()).career;
        const person = committed.socialLife.people.find((entry) => entry.id === fixture.first.id);
        assert.equal(committed.socialLife.resolvedEventIds.filter((id) => id === fixture.planned.id).length, 1);
        assert.equal(person.history.filter((entry) => entry.eventId === fixture.planned.id).length, 1);
        assert.equal(person.history.at(-1).date, fixture.planned.date);
        assert.equal(committed.contentHistory.at(-1).npcId, fixture.first.id);
        Object.assign(report, { eventId: fixture.planned.id, personId: fixture.first.id, historyDate: person.history.at(-1).date });
        await act(contactCard.locator('summary').first());
        const memory = contactCard.locator('[data-history-id="' + fixture.planned.id + '"]');
        assert.equal(await memory.locator('time').getAttribute('datetime'), fixture.planned.date);
        if (test.touch) {
          assert.equal(committed.socialLife.relationships?.items.length ?? 0, 0);
          assert.equal(await life.getByRole('button', { name: /Começar a ficar|Começar a namorar|Planejar família/ }).count(), 0);
          assert.equal(await page.getByRole('button', { name: 'Planejar adoção' }).count(), 0);
          await act(contactCard.getByRole('button', { name: /Registrar encontro/ }));
          await page.waitForFunction(({ saveKey, id }) => JSON.parse(localStorage.getItem(saveKey)).career.socialLife.relationships?.items
            .some((entry) => entry.npcId === id && entry.stage === 'conhecidos'), { saveKey: key, id: fixture.first.id });
          const friendship = (await readSave()).career.socialLife.relationships.items.find((entry) => entry.npcId === fixture.first.id);
          await capture(contactCard, 'amizade');
          Object.assign(report, { relationshipId: friendship.id, stage: friendship.stage });
        } else {
          const relationship = committed.socialLife.relationships.items.find((entry) => entry.npcId === fixture.first.id);
          const original = committed.socialLife.family;
          const child = original.children[0];
          const childCard = dataRow('data-child-id', child.id);
          assert.equal(relationship.stage, 'namoro');
          assert.equal(await childCard.count(), 1);
          assert.match(await childCard.innerText(), /Custo mensal estimado.*800/s);
          const familyCosts = familyRecurringCosts(original, committed.contract.monthlySalary, committed.datedSeason.calendar.currentDate);
          assert.equal(familyCosts[0].amount, 800);
          await contactCard.getByRole('button', { name: 'Pausar vínculo' }).press('Enter');
          await contactCard.getByRole('button', { name: 'Retomar vínculo' }).press('Enter');
          await act(contactCard.getByRole('button', { name: 'Encerrar vínculo' }));
          const dialog = page.getByRole('dialog', { name: /Encerrar vínculo/ });
          await dialog.getByRole('button', { name: 'Confirmar encerramento' }).press('Enter');
          await page.waitForFunction(({ saveKey, id }) => JSON.parse(localStorage.getItem(saveKey)).career.socialLife.relationships.items
            .some((entry) => entry.id === id && entry.stage === 'ex'), { saveKey: key, id: relationship.id });
          await page.reload();
          await openCareer();
          if (!await navigation.getByRole('button', { name: 'Vida', exact: true }).getAttribute('aria-current'))
            await act(navigation.getByRole('button', { name: 'Vida', exact: true }));
          await act(life.getByText(/Histórico dos vínculos/, { exact: false }));
          const archived = dataRow('data-relationship-id', relationship.id);
          await archived.waitFor();
          assert.match(await archived.innerText(), /encerrado/i);
          const record = await readSave();
          const restored = record.career.socialLife;
          assert.deepEqual(restored.family, original);
          assert.deepEqual(familyRecurringCosts(restored.family, record.career.contract.monthlySalary,
            record.career.datedSeason.calendar.currentDate), familyCosts);
          const ended = restored.relationships.items.find((entry) => entry.id === relationship.id);
          const history = ended.history.at(-1);
          assert.equal(ended.stage, 'ex');
          assert.equal(history.action, 'terminar');
          assert.equal(history.date, record.career.datedSeason.calendar.currentDate);
          await act(archived.locator('summary'));
          assert.equal(await archived.locator('[data-history-id="' + history.id + '"] time').getAttribute('datetime'), history.date);
          await capture(archived, 'historico');
          await act(childCard.locator('summary'));
          assert.equal(await childCard.locator('[data-history-id="fixture-memory"] time').getAttribute('datetime'), '2028-02-01');
          await capture(childCard, 'filho');
          const priorCharges = record.career.datedSeason.monthly.ledger.map((entry) => entry.id);
          await act(navigation.getByRole('button', { name: 'Carreira', exact: true }));
          await act(page.getByRole('button', { name: 'Avançar calendário' }));
          await page.waitForFunction(({ saveKey, costId, before }) => JSON.parse(localStorage.getItem(saveKey)).career.datedSeason.monthly.ledger
            .some((entry) => entry.kind === 'recurring' && entry.sourceId === costId && !before.includes(entry.id)), {
            saveKey: key, costId: familyCosts[0].id, before: priorCharges,
          });
          const paid = (await readSave()).career.datedSeason.monthly.ledger.find((entry) => entry.kind === 'recurring'
            && entry.sourceId === familyCosts[0].id && !priorCharges.includes(entry.id));
          assert.equal(paid.amount, -800);
          Object.assign(report, { relationshipId: ended.id, stage: ended.stage, breakupAt: history.date, childId: child.id,
            responsibleIds: child.responsibleIds, monthlyCost: familyCosts[0].amount, chargeId: paid.id, charge: paid.amount });
        }
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      reports.push(report);
      console.log('Social Browser: ' + JSON.stringify(report));
    } catch (error) {
      if (output) await page.screenshot({ path: join(output, test.name + '-falha.png') }).catch(() => {});
      throw error;
    } finally {
      await context.close();
    }
  }
  if (output) await writeFile(join(output, 'relatorio-social.json'), JSON.stringify(reports, null, 2));
} finally {
  await browser?.close();
  await server?.close();
  await data.close();
}
