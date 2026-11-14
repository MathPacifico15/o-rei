import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, watch: null } });
try {
  const scene = await server.ssrLoadModule('/game/special3d.ts');
  const context = { version: 1, momentId: 'test:moment', fixtureId: 'test:fixture', date: '2026-12-31', seed: 123, minute: 87, homeGoals: 1, awayGoals: 1, finishing: 75, speed: 75, power: 75, playerId: 'player:1', avatar: { skin: '#ad7458', hair: '#201e1c', shirt: '#168450', shorts: '#14252f', socks: '#e9e5de', number: 9, name: 'Teste' } };
  const tick = (value) => { let state = value; for (let i = 0; i < 1000 && (state.phase === 'flightPass' || state.phase === 'flightShot' || state.phase === 'replay'); i++) state = scene.stepSpecial(state, 1 / 120); return state; };
  const start = { ...scene.newCheckpoint(context), phase: 'pass' };
  assert.deepEqual(scene.newCheckpoint(context), scene.newCheckpoint(context));
  assert.notEqual(scene.seedValue(context.seed, 1), scene.seedValue(context.seed, 2));
  assert.equal(scene.sceneSeed(123, 'season:2026', 'moment:a'), scene.sceneSeed(123, 'season:2026', 'moment:a'));
  assert.notEqual(scene.sceneSeed(123, 'season:2026', 'moment:a'), scene.sceneSeed(123, 'season:2026', 'moment:b'));
  assert.ok(scene.sceneModifiers(context).targetRadius >= 1);
  assert.equal(scene.beginGesture(start, { x: 0, force: .8, curve: 0 }).phase, 'flightPass');
  const passed = tick(scene.beginGesture(start, { x: 0, force: .8, curve: 0 }));
  assert.equal(passed.phase, 'shot', `pass outcome: ${passed.actions.join(',')}`);
  const outcomes = new Set(); const byAim = [];
  for (const x of [-5, -4, -3.66, -3, -2, -1, 0, 1, 2, 3, 3.66, 4, 5]) {
    const flight = scene.beginGesture(passed, { x, force: .9, curve: 0 });
    const ended = tick(flight);
    assert.ok(ended.phase === 'result' || ended.phase === 'pass');
    outcomes.add(ended.result?.outcome ?? ended.actions.at(-1));
    byAim.push(`${x}:${ended.result?.outcome ?? ended.actions.at(-1)}`);
    if (ended.result) {
      assert.equal(ended.result.momentId, context.momentId);
      assert.equal(ended.result.fixtureId, context.fixtureId);
      assert.ok(ended.result.attemptsUsed <= 2);
      assert.equal(ended.result.scoreDelta.home, ended.result.outcome === 'goal' ? 1 : 0);
    }
  }
  for (const required of ['goal', 'saved', 'blocked', 'post', 'wide']) assert.ok(outcomes.has(required), `missing ${required}: ${[...outcomes]}`);
  const miss = tick(scene.beginGesture(start, { x: 5, force: .2, curve: 0 }));
  assert.equal(miss.phase, 'pass'); assert.equal(miss.attemptsUsed, 1);
  assert.equal(scene.parseCheckpoint(JSON.stringify(miss), context).attemptsUsed, 1);
  assert.throws(() => scene.parseCheckpoint(JSON.stringify(miss), { ...context, momentId: 'other' }), /incompatível/);
  assert.throws(() => scene.parseCheckpoint(JSON.stringify({ ...miss, ball: { x: Number.NaN, y: 0, z: 0 } }), context), /incompatível/);
  const secondMiss = tick(scene.beginGesture(miss, { x: 5, force: .2, curve: 0 }));
  assert.equal(secondMiss.phase, 'result'); assert.equal(secondMiss.attemptsUsed, 2);
  assert.deepEqual(tick(scene.beginGesture(start, { x: 0, force: .8, curve: 0 })), passed);
  const slow = { ...context, speed: 20 };
  const fast = { ...context, speed: 95 };
  assert.ok(scene.sceneModifiers(slow).passWindowMs < scene.sceneModifiers(fast).passWindowMs);
  const passWindowDifferentiates = [.3, .4, .5, .6, .7, .8, .9, 1].some((force) => {
    const low = tick(scene.beginGesture({ ...scene.newCheckpoint(slow), phase: 'pass' }, { x: 0, force, curve: 0 }));
    const high = tick(scene.beginGesture({ ...scene.newCheckpoint(fast), phase: 'pass' }, { x: 0, force, curve: 0 }));
    return low.phase !== 'shot' && high.phase === 'shot';
  });
  assert.ok(passWindowDifferentiates, 'speed must affect a playable pass boundary');
  console.log(`Special 3D rules passed. Observed outcomes: ${[...outcomes].join(', ')}. ${byAim.join(' ')}`);
} finally { await server.close(); }
