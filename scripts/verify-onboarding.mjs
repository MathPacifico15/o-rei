import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, watch: null } });
try {
  const onboarding = await server.ssrLoadModule('/game/onboarding.ts');
  const { baseAttributes, generationalAttributes } = await server.ssrLoadModule('/game/engine.ts');
  const { clubs, youthTrophyCandidates } = await server.ssrLoadModule('/game/catalog.ts');
  for (const club of clubs) {
    const candidates = youthTrophyCandidates(club);
    assert.equal(candidates.length, 3, `catalogue must cover ${club.name} (${club.country}/${club.leagueId})`);
    assert.equal(new Set(candidates.map(({ id }) => id)).size, 3, `stable youth IDs must be unique for ${club.id}`);
    assert.ok(candidates.every(({ eligible }) => eligible));
    assert.deepEqual(youthTrophyCandidates(club), candidates, 'same club must receive the same youth catalogue');
  }
  const brazilian = clubs.find((club) => club.country === 'Brasil' && club.leagueId === 'bra-a');
  const brazilianLower = clubs.find((club) => club.country === 'Brasil' && club.leagueId === 'bra-b');
  assert.ok(brazilian && brazilianLower);
  assert.notEqual(youthTrophyCandidates(brazilian)[0].id, youthTrophyCandidates(brazilianLower)[0].id);
  assert.equal(youthTrophyCandidates(brazilian)[1].id, youthTrophyCandidates(brazilianLower)[1].id);
  assert.deepEqual(youthTrophyCandidates({ ...brazilian, country: 'Grécia' }), [], 'mismatched league/country is ineligible');
  assert.deepEqual(youthTrophyCandidates({ ...brazilian, leagueId: 'unknown-league' }), [], 'unknown league is ineligible');
  for (const [score, age, bonus, fame] of [[0, 19, 0, 0], [39, 19, 0, 0], [40, 18, 1, 2], [69, 18, 1, 2], [70, 17, 3, 4], [89, 17, 3, 4], [90, 16, 5, 6], [100, 16, 5, 6]]) {
    const band = onboarding.promotionBand(score);
    assert.deepEqual([band.age, band.technicalBonus, band.fameBonus], [age, bonus, fame]);
  }
  assert.equal(onboarding.trialScore({ pass: 50, shot: 60, control: 70 }), 60);
  assert.throws(() => onboarding.trialScore({ pass: -1, shot: 50, control: 50 }), /0–100/);
  assert.equal(onboarding.bestTrial({ pass: 90, shot: 90, control: 90 }, { pass: 40, shot: 40, control: 40 }).attemptIndex, 0);
  assert.equal(onboarding.bestTrial({ pass: 30, shot: 30, control: 30 }, { pass: 100, shot: 100, control: 100 }).attemptIndex, 1);

  const tieFirst = { pass: 65, shot: 65, control: 65 };
  const tieRetry = { pass: 64, shot: 65, control: 66 };
  assert.equal(onboarding.trialScore(tieFirst), onboarding.trialScore(tieRetry));
  const tie = onboarding.bestTrial(tieFirst, tieRetry);
  assert.equal(tie.attemptIndex, 0, 'first attempt wins a tie');
  assert.deepEqual(tie.qualities, tieFirst);

  const submitBest = (position, seed) => {
    let state = onboarding.startTrial(onboarding.newTrialState(seed, position));
    for (const task of ['pass', 'shot', 'control']) {
      const challenge = onboarding.trialChallenge(state);
      assert.equal(challenge.task, task);
      const action = task === 'pass' ? { task, lane: challenge.lane, timing: challenge.target }
        : task === 'shot' ? { task, sector: challenge.lane, power: challenge.power, timing: challenge.target }
          : { task, timing: challenge.target };
      const withId = { ...action, actionId: challenge.id };
      assert.equal(onboarding.practiceTrialAction(state, withId), 100);
      const next = onboarding.submitTrialAction(state, withId);
      assert.strictEqual(onboarding.submitTrialAction(next, withId), next, 'same action must not score twice');
      state = next;
    }
    assert.equal(state.phase, 'review');
    assert.equal(onboarding.bestCompletedTrial(state).score, 100);
    assert.deepEqual(onboarding.parseTrialState(JSON.stringify(state)), state);
    return state;
  };
  for (const position of ['ATA', 'MEI', 'GOL']) {
    const state = submitBest(position, 123);
    assert.ok(onboarding.trialRules[position].pass.label);
    const retry = onboarding.startTrial(onboarding.retryTrial(state));
    assert.equal(retry.attempt, 2);
    assert.equal(retry.attempts.length, 1);
    let worse = retry;
    for (const task of ['pass', 'shot', 'control']) {
      const challenge = onboarding.trialChallenge(worse);
      const timing = challenge.target < .5 ? 1 : 0;
      const action = task === 'pass' ? { task, lane: (challenge.lane + 2) % 3, timing }
        : task === 'shot' ? { task, sector: (challenge.lane + 2) % 3, power: challenge.power < .5 ? 1 : 0, timing }
          : { task, timing };
      worse = onboarding.submitTrialAction(worse, { ...action, actionId: challenge.id });
    }
    assert.equal(worse.phase, 'review');
    assert.equal(worse.attempts.length, 2);
    assert.equal(onboarding.bestCompletedTrial(worse).score, 100, 'lower retry cannot replace first attempt');
    const confirmed = onboarding.confirmTrial(worse);
    assert.strictEqual(onboarding.confirmTrial(confirmed), confirmed, 'confirmation must be idempotent');
    assert.deepEqual(onboarding.parseTrialState(JSON.stringify(confirmed)), confirmed);
  }
  assert.throws(() => onboarding.parseTrialState(JSON.stringify({ ...onboarding.newTrialState(5, 'ATA'), scores: { pass: Number.NaN } })), /incompatível/);
  assert.throws(() => onboarding.parseTrialState('{invalid'), /SyntaxError/);

  const baseline = baseAttributes();
  const attacker = onboarding.youthAttributes('ATA', 'equilibrado', 0);
  assert.deepEqual([attacker.finalizacao, attacker.velocidade, attacker.forca, attacker.lideranca, attacker.fisico], [52, 55, 50, 40, 60]);
  assert.equal(attacker.passe, baseline.passe);
  assert.equal(attacker.drible, baseline.drible);
  assert.equal(attacker.cabecada, baseline.cabecada);
  assert.equal(onboarding.proposedAttackerTechnicalOvr(attacker), 51);
  const boosted = onboarding.youthAttributes('ATA', 'matador', 5);
  assert.deepEqual([boosted.finalizacao, boosted.velocidade, boosted.forca, boosted.lideranca, boosted.fisico], [61, 58, 55, 45, 60]);
  const highBase = Object.fromEntries(Object.keys(baseline).map((key) => [key, 97]));
  const bounded = onboarding.youthAttributes('ATA', 'matador', 5, 'generational', highBase);
  assert.ok(Object.values(bounded).every((value) => value >= 1 && value <= 99));
  assert.equal(bounded.fisico, 97);
  assert.throws(() => onboarding.youthAttributes('GOL', 'matador', 0), /incompatível/);
  for (const position of ['ATA', 'MEI', 'GOL']) {
    const attributes = onboarding.youthAttributes(position, 'equilibrado', 3, 'generational', generationalAttributes(position, 12));
    assert.ok(attributes.fisico >= 60);
    assert.ok(Object.values(attributes).every((value) => value >= 1 && value <= 99));
  }

  const trophies = [
    { id: 'regional-u17', title: 'Copa Regional Sub-17', eligible: true },
    { id: 'national-u20', title: 'Taça Nacional Sub-20', eligible: true },
    { id: 'continental-u20', title: 'Copa Continental Sub-20', eligible: false },
    { id: 'club-youth', title: 'Torneio do Clube', eligible: true },
    { id: 'national-u20', title: 'Duplicado', eligible: true },
  ];
  const input = { careerSeed: 42, playerId: 'player:1', clubId: 'club:1', position: 'ATA', qualities: { pass: 100, shot: 100, control: 100 }, clubPotential: 100, youthTrophies: trophies };
  const top = onboarding.buildYouthRecord(input);
  for (const [score, count] of [[0, 0], [35, 1], [70, 2]]) {
    const record = onboarding.buildYouthRecord({ ...input, clubPotential: 0,
      qualities: { pass: score, shot: score, control: score } });
    assert.equal(record.trophies.length, count);
    assert.deepEqual(onboarding.parseYouthRecord(JSON.parse(JSON.stringify(record))), record);
  }
  for (const [score, age, bonus] of [[20, 19, 0], [95, 16, 5]]) {
    const youth = onboarding.buildYouthRecord({ ...input, qualities: { pass: score, shot: score, control: score } });
    assert.deepEqual([youth.score, youth.promotionAge, youth.technicalBonus], [score, age, bonus]);
    assert.ok(youth.trophies.every((trophy) => trophy.id.startsWith('youth:')));
  }
  const catalogued = onboarding.buildYouthRecord({ ...input, clubId: brazilian.id, youthTrophies: youthTrophyCandidates(brazilian) });
  assert.ok(catalogued.trophies.every(({ competitionId }) => youthTrophyCandidates(brazilian).some(({ id }) => id === competitionId)));
  assert.equal(new Set(catalogued.trophies.map(({ id }) => id)).size, catalogued.trophies.length);
  assert.deepEqual(top, onboarding.buildYouthRecord(input), 'same career seed must reproduce the base');
  assert.deepEqual(onboarding.parseYouthRecord(JSON.parse(JSON.stringify(top))), top);
  assert.throws(() => onboarding.parseYouthRecord({ ...top, initialFame: 99 }), /incompatível/);
  assert.equal(top.promotionAge, 16); assert.equal(top.youthSeasons, 2);
  assert.ok(top.trophies.length >= 2 && top.trophies.length <= 3);
  assert.ok(top.trophies.every((title) => title.competitionId !== 'continental-u20'));
  assert.equal(new Set(top.trophies.map((title) => title.id)).size, top.trophies.length);
  assert.equal(top.initialFame, Math.min(14, 5 + 6 + top.trophies.length));
  assert.ok(top.youthGoals > 0);
  const low = onboarding.buildYouthRecord({ ...input, qualities: { pass: 0, shot: 0, control: 0 }, clubPotential: 0 });
  assert.equal(low.promotionAge, 19); assert.equal(low.trophies.length, 0); assert.equal(low.initialFame, 5);
  const keeper = onboarding.buildYouthRecord({ ...input, position: 'GOL' });
  assert.equal(keeper.youthGoals, 0);
  const noEligible = onboarding.buildYouthRecord({ ...input, youthTrophies: trophies.map((trophy) => ({ ...trophy, eligible: false })) });
  assert.equal(noEligible.trophies.length, 0);
  let foundThree = false;
  for (let seed = 0; seed < 50; seed++) if (onboarding.buildYouthRecord({ ...input, careerSeed: seed }).trophies.length === 3) { foundThree = true; break; }
  assert.ok(foundThree, 'three youth trophies reachable with strong trial and potential');
  assert.notEqual(onboarding.trialDomainSeed(42, 'youth-goals', 'player:1'), onboarding.trialDomainSeed(42, 'youth-trophies', 'player:1'));
  console.log('Onboarding domain: boundaries, ATA/MEI/GOL, idempotent actions, retry, attributes and youth history passed.');
} finally { await server.close(); }
