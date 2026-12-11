import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const {
    createMentalPublicState, mentalPublicSchema, openMentalPublicMonth, applyMentalPublicEvent,
    activeEmotionalEffects, visibleMood, mentalAttributeSnapshot, personalityTraits,
    openPublicIncident, advancePublicIncident, registerPublicObligation,
  } = await server.ssrLoadModule('/game/mental-public.ts');
  const event = (id, date, changes) => ({ id, date, cause: id, ...changes });
  const restored = (state) => mentalPublicSchema.parse(JSON.parse(JSON.stringify(state)));
  assert.equal(createMentalPublicState().happiness, 65);
  assert.equal(createMentalPublicState().followers, 500);
  let monthly = createMentalPublicState({ happiness: 30, fame: 70, followers: 1_000_000 });
  monthly = openMentalPublicMonth(monthly, '2026-01');
  assert.equal(monthly.happiness, 35.3);
  assert.equal(monthly.followers, 996_100);
  monthly = applyMentalPublicEvent(monthly, event('press', '2026-01-03', {
    fameDelta: 4, followerPercent: -.10, publicTrustDelta: -8,
  }));
  assert.equal(monthly.fame, 74);
  assert.equal(monthly.followers, 896_490);
  assert.equal(monthly.publicTrust, 42);
  const changes = restored(monthly).metricChanges;
  const source = { sourceId: 'press', cause: 'press', date: '2026-01-03' };
  assert.deepEqual(changes.fame, { ...source, from: 70, to: 74 });
  assert.deepEqual(changes.followers, { ...source, from: 996_100, to: 896_490 });
  assert.deepEqual(changes.publicTrust, { ...source, from: 50, to: 42 });
  assert.equal(changes.happiness.sourceId, 'mental-month:2026-01');
  assert.equal(restored(createMentalPublicState()).metricChanges, undefined, 'legacy saves have no invented record');
  assert.throws(() => restored({ ...monthly, metricChanges: { fame: { ...source, from: 74, to: 74 } } }));
  const noChange = applyMentalPublicEvent(monthly, event('no-change', '2026-01-04', {}));
  assert.deepEqual(noChange.metricChanges, changes, 'an unrelated observation does not replace the last real change');
  assert.strictEqual(openMentalPublicMonth(monthly, '2026-01'), monthly);
  for (const id of ['second', 'third', 'fourth']) {
    monthly = applyMentalPublicEvent(monthly, event(id, '2026-01-04', { followerPercent: -.15 }));
  }
  assert.equal(monthly.followers, 747_075);

  let title = createMentalPublicState();
  title = applyMentalPublicEvent(title, event('continental', '2026-03-03', { kind: 'continental_title', trophyId: 'lib:2026' }));
  title = applyMentalPublicEvent(title, event('domestic', '2026-03-04', { kind: 'league_title', trophyId: 'league:2026' }));
  assert.equal(title.happiness, 81);
  assert.equal(applyMentalPublicEvent(title, event('another-win', '2026-03-04', { kind: 'big_win' })).happiness, 81);
  assert.strictEqual(applyMentalPublicEvent(title, event('animation', '2026-03-04', { kind: 'league_title', trophyId: 'league:2026' })), title);
  title = applyMentalPublicEvent(title, event('pressured', '2026-03-12', { mood: { id: 'under_pressure', durationMonths: 1 } }));
  assert.deepEqual(activeEmotionalEffects(restored(title), '2026-03-15').map((effect) => effect.mood), ['under_pressure', 'euphoric', 'confident']);
  assert.equal(visibleMood(title, '2026-04-02').id, 'euphoric');
  assert.equal(visibleMood(title, '2026-05-01').id, 'neutral');

  const attributes = { reflexo: 70, elasticidade: 70, posicionamento: 70, saida: 70, lideranca: 70, fisico: 80,
    velocidade: 70, passe: 70, finalizacao: 80, drible: 70, cabecada: 70, forca: 70 };
  const confident = applyMentalPublicEvent(createMentalPublicState({ happiness: 84 }), event('dressing', '2026-01-01', { mood: { id: 'confident', durationMonths: 2 } }));
  const frozen = mentalAttributeSnapshot(attributes, 'ATA', confident, '2026-01-01', { technicalItems: { finalizacao: 0, fisico: 10 } });
  assert.equal(frozen.finalizacao, 83);
  assert.equal(frozen.fisico, 80);
  assert.equal(attributes.finalizacao, 80);
  assert.equal(mentalAttributeSnapshot(attributes, 'ATA', confident, '2026-01-01', { technicalItems: { finalizacao: 15 } }).finalizacao, 85);
  const sad = applyMentalPublicEvent(createMentalPublicState({ happiness: 30 }), event('loss', '2026-01-01', { mood: { id: 'sad', durationMonths: 2 } }));
  assert.equal(mentalAttributeSnapshot(attributes, 'ATA', sad, '2026-01-01').finalizacao, 78);
  assert.equal(mentalAttributeSnapshot(attributes, 'ATA', sad, '2026-01-01', { psychologist: true }).finalizacao, 79);
  assert.equal(visibleMood(sad, '2026-01-15', { psychologist: true }).id, 'sad');
  assert.equal(visibleMood(sad, '2026-02-01', { psychologist: true }).id, 'neutral');
  const neutralHWithSadMood = { ...sad, happiness: 65 };
  assert.equal(mentalAttributeSnapshot(attributes, 'ATA', neutralHWithSadMood, '2026-01-01', { psychologist: true }).finalizacao,
    mentalAttributeSnapshot(attributes, 'ATA', createMentalPublicState({ happiness: 65 }), '2026-01-01').finalizacao);
  assert.equal(sad.happiness, 35.3);
  const lateInjury = applyMentalPublicEvent(createMentalPublicState(), event('late-injury', '2026-12-31', { kind: 'injury' }));
  assert.equal(visibleMood(lateInjury, '2026-12-31', { psychologist: true }).effect.effectiveEndsAt, '2027-01-01');
  assert.equal(visibleMood(lateInjury, '2027-01-01').id, 'neutral');
  assert.equal(visibleMood(lateInjury, '2026-12-30').id, 'neutral');

  let personality = createMentalPublicState();
  for (let index = 1; index <= 5; index++) {
    personality = applyMentalPublicEvent(personality, event(`choice:${index}`, '2026-03-01', {
      personality: { exposure: 4, discipline: 3 },
    }));
    if (index < 5) assert.deepEqual(personalityTraits(personality), []);
  }
  assert.deepEqual(personalityTraits(restored(personality)), ['Holofotes', 'Disciplinado']);
  personality = applyMentalPublicEvent(personality, event('quiet', '2026-03-01', { personality: { exposure: -6 } }));
  assert.ok(personalityTraits(personality).includes('Holofotes'));
  personality = applyMentalPublicEvent(personality, event('quieter', '2026-03-01', { personality: { exposure: -6 } }));
  assert.ok(!personalityTraits(personality).includes('Holofotes'));
  for (let index = 0; index < 4; index++) {
    personality = applyMentalPublicEvent(personality, event(`privacy:${index}`, '2026-03-01', { personality: { exposure: -6 } }));
  }
  assert.equal(personality.personality.axes.exposure, 34);
  assert.ok(!personalityTraits(personality).includes('Reservado'), 'opposite label has a stronger threshold');
  personality = applyMentalPublicEvent(personality, event('private', '2026-03-01', { personality: { exposure: -4 } }));
  assert.ok(personalityTraits(personality).includes('Reservado'));
  const marriage = applyMentalPublicEvent(personality, event('marriage', '2026-03-01', { kind: 'marriage', personality: { bond: 6 } }));
  assert.deepEqual(marriage.personality, personality.personality);
  assert.throws(() => applyMentalPublicEvent(personality, event('invalid', '2026-03-01', { personality: { exposure: 7 } })));
  assert.throws(() => applyMentalPublicEvent(personality, event('invalid', '2026-03-01', { personality: { exposure: 1, bond: 1, discipline: 1 } })));

  let media = createMentalPublicState({ fame: 70, followers: 1_000_000 });
  const incident = { id: 'interview', cause: 'Entrevista de personagem fictício', severity: 3, reach: 'national',
    evidence: 'unverified', personIds: ['npc:reporter'], date: '2026-02-08' };
  media = openPublicIncident(media, incident);
  const act = (type, options) => ({ id: `interview:${type}`, type, date: '2026-02-08', ...options });
  media = advancePublicIncident(media, incident.id, act('publish'));
  assert.equal(media.fame, 70, 'publishing a rumor does not assert wrongdoing');
  media = advancePublicIncident(media, incident.id, act('respond', { response: 'deny' }));
  assert.throws(() => advancePublicIncident(media, incident.id, act('apply_consequence', { outcome: 'confirmed' })));
  media = advancePublicIncident(media, incident.id, act('apply_consequence', { outcome: 'contested' }));
  media = advancePublicIncident(media, incident.id, act('close'));
  assert.equal(restored(media).incidents[0].phase, 'closed');
  assert.strictEqual(advancePublicIncident(media, incident.id, act('close')), media);
  assert.throws(() => openPublicIncident(media, { ...incident, id: 'real-person', personIds: ['real:athlete'] }));
  assert.throws(() => openPublicIncident(media, { ...incident, id: 'missing-obligation', obligationId: 'unknown' }), /Obrigação prévia/);
  const registered = registerPublicObligation(createMentalPublicState(), { id: 'fictional-contract', establishedAt: '2026-01-01', maxCost: 100, cause: 'Prazo pactuado' });
  let contractual = openPublicIncident(registered, { ...incident, evidence: 'recorded', obligationId: 'fictional-contract' });
  contractual = advancePublicIncident(contractual, incident.id, act('publish'));
  contractual = advancePublicIncident(contractual, incident.id, act('respond', { response: 'explain' }));
  assert.throws(() => advancePublicIncident(contractual, incident.id, act('apply_consequence', { outcome: 'confirmed', cost: 101 })));
  contractual = advancePublicIncident(contractual, incident.id, act('apply_consequence', { outcome: 'confirmed', cost: 100 }));
  assert.equal(restored(contractual).incidents[0].cost, 100);
  console.log('Mental and public state: recovery, trophy cap, mood priority, immutable attributes, personality and media passed.');
} finally { await server.close(); }
