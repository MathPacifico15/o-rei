import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { emptyFamilyLife, planChild, arriveChild, childAge, dueFamilyPlans,
    familyMonthlyCost, familyRecurringCosts, recordChildMemory, familyLegacy, validateChildName } = await vite.ssrLoadModule('/game/family-life.ts');
  const base = emptyFamilyLife();
  const adult = { actionId: 'family:a', careerSeed: 123, seasonId: 'season:2027', date: '2027-01-31',
    kind: 'gestation', playerId: 'player:1', playerAge: 25, partnerId: 'npc:1', partnerAge: 24 };
  assert.throws(() => planChild(base, { ...adult, playerAge: 17 }), /adultos/);
  const planned = planChild(base, adult);
  assert.equal(planned.plans[0].dueAt, '2027-10-31');
  assert.equal(dueFamilyPlans(planned, '2027-09-30').length, 0);
  assert.equal(dueFamilyPlans(planned, '2027-10-31').length, 1);
  assert.throws(() => planChild(planned, adult), /duplicado/);
  assert.throws(() => arriveChild(planned, { actionId: 'arrive:a', planId: planned.plans[0].id, date: '2027-09-30', name: 'Lia' }), /anterior/);
  const arrived = arriveChild(planned, { actionId: 'arrive:a', planId: planned.plans[0].id, date: '2027-10-31', name: '  Lia  ' });
  assert.equal(arrived.children[0].name, 'Lia');
  assert.deepEqual(arrived.children[0].responsibleIds, ['player:1', 'npc:1']);
  assert.equal(childAge(arrived.children[0].born, '2028-10-30'), 0);
  assert.equal(childAge(arrived.children[0].born, '2028-10-31'), 1);
  assert.equal(familyMonthlyCost(arrived, 100000), 2000);
  assert.equal(familyMonthlyCost(arrived, 0), 0);
  assert.throws(() => validateChildName('<script>'), /Nome/);
  const remembered = recordChildMemory(arrived, { actionId: 'memory:a', childId: arrived.children[0].id,
    date: '2028-10-31', label: 'Comemorou aniversário depois do jogo', presenceDelta: 4 });
  assert.equal(remembered.children[0].memories.length, 1);
  assert.equal(remembered.children[0].presence, 54);
  assert.throws(() => recordChildMemory(remembered, { actionId: 'memory:a', childId: arrived.children[0].id,
    date: '2028-10-31', label: 'Duplicado', presenceDelta: 4 }), /duplicada/);
  const adoption = planChild(remembered, { ...adult, actionId: 'family:b', date: '2029-01-01', kind: 'adoption', partnerId: undefined });
  assert.ok(adoption.plans[1].dueAt >= '2029-07-01' && adoption.plans[1].dueAt <= '2030-01-01');
  assert.equal(familyLegacy(adoption).pending.length, 1);
  const reloaded = JSON.parse(JSON.stringify(adoption));
  assert.equal(reloaded.children[0].id, arrived.children[0].id);
  assert.equal(reloaded.children[0].responsibleIds.length, 2);
  let largerFamily = arrived;
  for (let index = 1; index < 9; index++) {
    const actionId = `family:extra:${index}`;
    largerFamily = planChild(largerFamily, { ...adult, actionId, date: `2028-01-${String(index).padStart(2, '0')}` });
    const nextPlan = largerFamily.plans.at(-1);
    largerFamily = arriveChild(largerFamily, { actionId: `arrival:${actionId}`, planId: nextPlan.id,
      date: nextPlan.dueAt, name: `Criança ${index}` });
  }
  assert.equal(largerFamily.children.length, 9, 'family history is not capped at four children');
  assert.equal(familyRecurringCosts(largerFamily, 100_000, '2030-01-01').reduce((sum, entry) => sum + entry.amount, 0), 15_000,
    'all children share the 15% salary ceiling');
  console.log('Family life: age, due dates, naming, idempotency, memories, costs and pending legacy passed.');
} finally { await vite.close(); }
