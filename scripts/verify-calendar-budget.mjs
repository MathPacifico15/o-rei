import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const calendar = await server.ssrLoadModule('/game/calendar-budget.ts');
  const { baseAttributes, applyCard } = await server.ssrLoadModule('/game/engine.ts');
  const { enterDatedSeason, advanceCareerCalendar, calendarPlayerPerformance } = await server.ssrLoadModule('/game/calendar-career.ts');
  const { ensureSocialLife, resolveSocialScene } = await server.ssrLoadModule('/game/social-life.ts');
  const { createRelationshipState, relationshipActions } = await server.ssrLoadModule('/game/relationships.ts');
  const { createMentalPublicState, applyMentalPublicEvent, mentalPublicSchema } = await server.ssrLoadModule('/game/mental-public.ts');
  const { placeRouletteBet, settleRouletteBet, validateLeisure, startOuting } = await server.ssrLoadModule('/game/leisure.ts');
  const { creditTrophy } = await server.ssrLoadModule('/game/wallet.ts');
  const initial = calendar.createAttentionBudget('season:2028', { worldCupPending: true, debutId: 'debut:2028' });
  assert.equal(calendar.attentionLimit(initial, 'sport'), 1);
  assert.throws(() => calendar.consumeAttention(initial, 'sport', 'other'), /esgotado/);
  assert.equal(calendar.setWorldCupCall(initial, false).worldCupPending, false);
  assert.equal(calendar.attentionLimit(calendar.setWorldCupCall(initial, false), 'sport'), 3);
  assert.deepEqual(calendar.consumeAttention(initial, 'sport', 'debut:2028'), initial);
  assert.deepEqual(calendar.missingRequiredAttention(initial), ['card', 'social', 'retrospective']);
  const oldDilemmas = [
    { id: 'shown', date: '2028-03-10', kind: 'dilemma', shown: true },
    { id: 'planned', date: '2028-05-10', kind: 'dilemma' },
  ];
  const urgent = { id: 'urgent', date: '2028-05-08', kind: 'dilemma', urgent: true };
  const replacement = calendar.scheduleUrgentContinuation(calendar.setWorldCupCall(initial, false), oldDilemmas, urgent);
  assert.equal(replacement.displaced.id, 'planned');
  assert.deepEqual(replacement.planned.map((entry) => entry.id), ['shown', 'urgent']);
  assert.deepEqual(calendar.scheduleUrgentContinuation(initial, replacement.planned, urgent).planned, replacement.planned);

  const collision = calendar.arrangeMonthlyAgenda([
    { id: 'fixture', date: '2028-05-15', kind: 'match', fixed: true, interactive: true },
    { id: 'birth', date: '2028-05-15', kind: 'family', fixed: true, interactive: true },
    { id: 'flex', date: '2028-05-15', kind: 'dilemma', interactive: true },
    { id: 'simulated', date: '2028-05-20', kind: 'match', fixed: true, interactive: false },
  ]);
  assert.equal(collision.conflicts.length, 0);
  assert.equal(collision.arranged.find((entry) => entry.id === 'flex').date.slice(0, 7), '2028-06');
  const may = calendar.monthlyBatch('2028-05', collision.arranged);
  assert.deepEqual(may.agenda.map((entry) => entry.id), ['fixture', 'birth']);
  assert.deepEqual(may.notices.map((entry) => entry.id), ['simulated']);
  assert.equal(may.deferred.length, 0);
  assert.equal(calendar.calendarSeed(12, 's1', 'final', 'x'), calendar.calendarSeed(12, 's1', 'final', 'x'));
  assert.notEqual(calendar.calendarSeed(12, 's1', 'final', 'x'), calendar.calendarSeed(12, 's1', 'shop', 'x'));
  assert.throws(() => calendar.arrangeMonthlyAgenda([{ id: 'bad', date: '2028-02-30', kind: 'notice' }]), /Data inválida/);

  const monthly = {
    wallet: 0, happiness: 30, fatigue: 50, fame: 70, followers: 1_000_000,
    monthlySalary: 1000, recurringCosts: [{ id: 'housing', amount: 150, active: true }],
    effects: [{ id: 'older', startsAt: '2028-01-01', endsAt: '2028-04-30', mood: 'Confiante' }, { id: 'new', startsAt: '2028-05-28', endsAt: '2028-05-31', mood: 'Feliz' }],
    processedMonths: [], processedActionIds: [], ledger: [],
  };
  const actions = [{ id: 'match:1', date: '2028-05-12', kind: 'fixture', fameDelta: 4, happinessDelta: -10 }, { id: 'birthday', date: '2028-05-20', kind: 'birthday', happinessDelta: 2 }];
  const closed = calendar.closeCalendarMonth(monthly, '2028-05', actions);
  assert.deepEqual(closed.stages, ['expireEffects', 'recover', 'salaryAndBills', 'organicFollowers', 'datedFixturesAndEvents', 'birthdayMoodAttributes', 'summaryAndSave']);
  assert.equal(closed.state.wallet, 850);
  assert.equal(closed.state.followers, 996_100); // Fame 70 at opening, not 74 after match.
  assert.equal(closed.state.happiness, 27.3);
  assert.deepEqual(closed.state.effects.map((effect) => effect.id), ['new']);
  assert.equal(calendar.closeCalendarMonth(closed.state, '2028-05', actions).state, closed.state);
  assert.throws(() => calendar.closeCalendarMonth(closed.state, '2028-04', []), /fora de ordem/);
  const transferSalary = calendar.proratedMonthlySalary('2028-06', [
    { id: 'old', startsAt: '2028-01-01', endsAt: '2028-06-14', monthlySalary: 1000 },
    { id: 'new', startsAt: '2028-06-15', monthlySalary: 2000 },
  ]);
  assert.equal(transferSalary, 1533.33);
  const transferred = calendar.closeCalendarMonth({ ...closed.state, salarySegments: [
    { id: 'old', startsAt: '2028-01-01', endsAt: '2028-06-14', monthlySalary: 1000 },
    { id: 'new', startsAt: '2028-06-15', monthlySalary: 2000 },
  ] }, '2028-06', []);
  assert.equal(transferred.state.ledger.filter((item) => item.monthId === '2028-06' && item.kind === 'salary').length, 1);
  assert.equal(transferred.state.wallet, 2233.33);

  for (let seed = 1; seed <= 1000; seed++) {
    const seasonId = `season:${2028 + seed}`;
    const cup = seed % 4 === 0;
    let budget = calendar.createAttentionBudget(seasonId, { worldCupPending: cup, debutId: seed === 1 ? 'debut' : undefined });
    budget = calendar.consumeAttention(budget, 'card', `${seasonId}:card`);
    budget = calendar.consumeAttention(budget, 'social', `${seasonId}:social`);
    budget = calendar.consumeAttention(budget, 'retrospective', `${seasonId}:recap`);
    budget = calendar.setWorldCupCall(budget, cup && seed % 8 === 0);
    for (let index = budget.used.sport.length; index < calendar.attentionLimit(budget, 'sport'); index++) budget = calendar.consumeAttention(budget, 'sport', `${seasonId}:sport:${index}`);
    for (let index = 0; index < calendar.attentionLimit(budget, 'dilemma'); index++) budget = calendar.consumeAttention(budget, 'dilemma', `${seasonId}:dilemma:${index}`);
    assert.equal(calendar.missingRequiredAttention(budget).length, 0);
    assert.equal(new Set(Object.values(budget.used).flat()).size, Object.values(budget.used).flat().length);
    assert.ok(budget.used.sport.length <= calendar.attentionLimit(budget, 'sport'));
    assert.ok(budget.used.dilemma.length <= calendar.attentionLimit(budget, 'dilemma'));
    const events = [];
    for (let index = 0; index < 8; index++) {
      const month = String(1 + (calendar.calendarSeed(seed, seasonId, 'event-month', `${index}`) % 12)).padStart(2, '0');
      events.push({ id: `${seasonId}:event:${index}`, date: `${2028 + seed}-${month}-15`, kind: 'dilemma', interactive: true });
    }
    const arranged = calendar.arrangeMonthlyAgenda(events);
    assert.equal(arranged.arranged.length + arranged.conflicts.length, events.length);
    const monthCounts = new Map();
    for (const event of arranged.arranged) monthCounts.set(event.date.slice(0, 7), (monthCounts.get(event.date.slice(0, 7)) ?? 0) + 1);
    assert.ok([...monthCounts.values()].every((count) => count === 1));
    const date = `${2028 + seed}-04-30`;
    const first = ensureSocialLife(undefined, seed, seasonId, date);
    const contact = first.people[0];
    const social = resolveSocialScene(first, `social:${seasonId}`, date, 'Encontrar os amigos', contact.preference);
    const reused = ensureSocialLife(JSON.parse(JSON.stringify(social.life)), seed, seasonId, date);
    assert.equal(new Set(reused.people.map((person) => person.id)).size, reused.people.length);
    assert.deepEqual([reused.people[0].id, reused.people[0].givenName, reused.people[0].surname],
      [contact.id, contact.givenName, contact.surname]);
    for (const person of reused.people)
      for (const value of [person.affinity, person.trust]) assert.ok(value >= 0 && value <= 100);
    const before = createMentalPublicState({ happiness: seed % 101, fame: seed % 101, followers: seed });
    const after = applyMentalPublicEvent(before, { id: `test:${seed}`, date, cause: 'Verificação', fameDelta: seed % 2 ? -7 : 7,
      publicTrustDelta: -8, followerPercent: -.10, personality: { discipline: seed % 2 ? -5 : 5 } });
    mentalPublicSchema.parse(after);
    const age = seed % 2 ? 17 : 24;
    const player = { position: 'ATA', age, attributes: { ...baseAttributes(), finalizacao: 95 + seed % 5 } };
    const trained = applyCard(player, { eligible: ['ATA'], changes: { finalizacao: 7 } });
    assert.ok(Object.values(trained.attributes).every((value) => value >= 1 && value <= 99));
    const career = { seed, season: 2028 + seed, player, balance: 10_000, history: [], lastCalendarDate: date };
    const fixture = { id: `fixture:${seed}`, date, homeId: 'club:player', awayId: 'club:rival',
      status: 'complete', score: { home: seed % 4, away: seed % 3 } };
    const performance = calendarPlayerPerformance({
      calendar: { season: { id: seasonId }, editions: [{ fixtures: [fixture] }] },
      clubStints: [{ id: 'club-stint', clubId: fixture.homeId, start: date }],
      fixtureAppearances: { [fixture.id]: { played: true } },
    }, career);
    assert.equal(performance.playerGames, 1);
    assert.ok(performance.playerGoals + performance.playerAssists <= fixture.score.home);
    const credited = creditTrophy(career, `edition:${seed}`, 100, date);
    assert.strictEqual(creditTrophy(credited, `edition:${seed}`, 100, date), credited);
    if (age === 17) {
      assert.throws(() => placeRouletteBet(credited, 100, 'red', 'test'), /indisponível/);
      assert.throws(() => startOuting(credited, 'nightclub'), /18/);
      assert.deepEqual(relationshipActions(createRelationshipState(), contact, date, `${2028 + seed - age}-04-30`), ['encontro']);
    } else {
      const pending = placeRouletteBet(credited, 100, 'red', 'test');
      assert.strictEqual(placeRouletteBet(pending, 100, 'red', 'test'), pending);
      const settled = settleRouletteBet(JSON.parse(JSON.stringify(pending)), 'test');
      assert.equal(settled.rouletteBets[0].outcome, pending.rouletteBets[0].outcome);
      assert.strictEqual(settleRouletteBet(settled, 'test'), settled);
      assert.ok(settled.balance >= 0);
      validateLeisure(settled);
    }
    const retired = { ...career, retirement: { date, age: 42 } };
    assert.strictEqual(enterDatedSeason(retired), retired);
    assert.strictEqual(advanceCareerCalendar(retired, 'retry').state, retired);
  }
  console.log('calendar-budget: 1000 seeds, agenda, NPC, bem-estar, atributos, carteira, idade e aposentadoria OK');
} finally {
  await server.close();
}
