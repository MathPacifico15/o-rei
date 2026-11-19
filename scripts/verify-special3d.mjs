import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, watch: null } });
try {
  const scene = await server.ssrLoadModule('/game/special3d.ts');
  const context = { version: 1, momentId: 'test:moment', fixtureId: 'test:fixture', date: '2026-12-31', seed: 123, minute: 87, homeGoals: 1, awayGoals: 1, finishing: 75, speed: 75, power: 75, playerId: 'player:1', avatar: { skin: '#ad7458', hair: '#201e1c', shirt: '#168450', shorts: '#14252f', socks: '#e9e5de', number: 9, name: 'Teste' } };
  const tick = (value) => { let state = value; for (let i = 0; i < 1000 && ['flightPass', 'flightReturn', 'flightCross', 'flightHeader', 'flightShot', 'replay'].includes(state.phase); i++) state = scene.stepSpecial(state, 1 / 120); return state; };
  const start = { ...scene.newCheckpoint(context), phase: 'pass' };
  const moved = scene.stepWithBall(start);
  assert.equal(moved.stepsTaken, 1);
  assert.ok(Math.abs(moved.ball.z - (start.ball.z - .6)) < 1e-8);
  assert.deepEqual(scene.parseCheckpoint(JSON.stringify(moved), context), moved);
  assert.equal(scene.stepWithBall({ ...moved, stepsTaken: 3 }).stepsTaken, 3);
  assert.equal(scene.stepWithBall({ ...moved, phase: 'flightPass' }).ball.z, moved.ball.z);
  const legacyKickoff = { ...start, ball: { x: 0, y: scene.BALL_RADIUS, z: 8 } };
  assert.equal(scene.parseCheckpoint(JSON.stringify(legacyKickoff), context).ball.z, start.ball.z, 'untouched old kickoff is migrated');
  assert.equal(scene.parseCheckpoint(JSON.stringify({ ...legacyKickoff, phase: 'intro' }), context).ball.z, start.ball.z, 'untouched old introduction is migrated');
  const oldInFlight = { ...legacyKickoff, phase: 'flightPass', velocity: { x: 0, y: 1, z: -12 } };
  assert.equal(scene.parseCheckpoint(JSON.stringify(oldInFlight), context).ball.z, 8, 'in-flight checkpoint remains intact');
  const windup = scene.beginGesture(start, { x: 0, force: .8, curve: 0 });
  const beforeContact = scene.stepSpecial(windup, 1 / 120);
  assert.deepEqual(beforeContact.ball, start.ball, 'ball remains still while the kicking motion begins');
  assert.ok(beforeContact.windupRemaining < windup.windupRemaining);
  assert.deepEqual(scene.parseCheckpoint(JSON.stringify(beforeContact), context), beforeContact, 'windup survives reload');
  assert.throws(() => scene.parseCheckpoint(JSON.stringify({ ...beforeContact, windupRemaining: 3 }), context));
  assert.deepEqual(scene.newCheckpoint(context), scene.newCheckpoint(context));
  assert.notEqual(scene.seedValue(context.seed, 1), scene.seedValue(context.seed, 2));
  assert.equal(scene.sceneSeed(123, 'season:2026', 'moment:a'), scene.sceneSeed(123, 'season:2026', 'moment:a'));
  assert.notEqual(scene.sceneSeed(123, 'season:2026', 'moment:a'), scene.sceneSeed(123, 'season:2026', 'moment:b'));
  assert.ok(scene.sceneModifiers(context).targetRadius >= 1);
  const directContext = { ...context, momentId: 'test:blocked-shot', sceneTemplateId: 'shot-block' };
  const directStart = scene.newCheckpoint(directContext);
  assert.equal(scene.sceneDirector(directContext).startPhase, 'shot');
  assert.equal(directStart.ball.z, -18);
  assert.equal(scene.parseCheckpoint(JSON.stringify(directStart), directContext).ball.z, -18);
  assert.throws(() => scene.parseCheckpoint(JSON.stringify(directStart), { ...directContext, sceneTemplateId: 'pass-shot' }), /incompatível/);
  const directOutcomes = new Set();
  for (const x of [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]) {
    const directEnd = tick(scene.beginGesture({ ...directStart, phase: 'shot' }, { x, force: .9, curve: 0 }));
    directOutcomes.add(directEnd.result?.outcome ?? directEnd.actions.at(-1));
    assert.ok(directEnd.actions.every(action => action !== 'received'), 'direct shot has no fictitious pass');
    if (directEnd.phase === 'shot') assert.equal(directEnd.ball.z, -18, 'retry restores the same shot position');
  }
  assert.ok(directOutcomes.has('blocked'), `direct shot must allow a block: ${[...directOutcomes]}`);
  assert.ok(directOutcomes.has('goal'), `direct shot must allow a goal: ${[...directOutcomes]}`);
  const oneTwoContext = { ...context, momentId: 'test:one-two', sceneTemplateId: 'triangulation' };
  const oneTwoStart = scene.newCheckpoint(oneTwoContext);
  assert.equal(scene.sceneDirector(oneTwoContext).startPhase, 'pass');
  assert.equal(oneTwoStart.ball.z, -18);
  const oneTwoShot = tick(scene.beginGesture({ ...oneTwoStart, phase: 'pass' }, { x: 0, force: .8, curve: 0 }));
  assert.equal(oneTwoShot.phase, 'shot', `one-two must come back to the athlete: ${oneTwoShot.phase} ${oneTwoShot.actions}`);
  assert.deepEqual(oneTwoShot.actions, ['received', 'returned']);
  assert.equal(oneTwoShot.ball.z, -18);
  assert.equal(scene.parseCheckpoint(JSON.stringify(oneTwoShot), oneTwoContext).phase, 'shot');
  const headerContext = { ...context, momentId: 'test:header', sceneTemplateId: 'cross-header', heading: 80 };
  const incomingCross = scene.startScene(scene.newCheckpoint(headerContext));
  assert.equal(incomingCross.phase, 'flightCross');
  const header = tick(incomingCross);
  assert.equal(header.phase, 'header', 'cross arrives before the player can act');
  assert.deepEqual(header.actions, ['received']);
  assert.equal(header.attemptsUsed, 0);
  const headerOutcomes = new Set();
  for (const force of [.25, .4, .55, .7, .85]) for (const x of [-4, -3, -2, 0, 2, 3, 4]) {
    const end = tick(scene.beginGesture(header, { x, force, curve: 0 }));
    headerOutcomes.add(end.result?.outcome ?? end.actions.at(-2));
    assert.equal(end.result?.scoreDelta.home ?? 0, end.result?.outcome === 'goal' ? 1 : 0);
  }
  assert.ok(headerOutcomes.has('goal'), `heading must allow a real goal: ${[...headerOutcomes]}`);
  assert.ok(headerOutcomes.has('wide'), `heading must allow a miss: ${[...headerOutcomes]}`);
  assert.ok(scene.sceneModifiers({ ...headerContext, heading: 90 }).targetRadius > scene.sceneModifiers({ ...headerContext, heading: 20 }).targetRadius);
  assert.equal(scene.beginGesture(start, { x: 0, force: .8, curve: 0 }).phase, 'flightPass');
  let returning = scene.beginGesture(start, { x: 0, force: .8, curve: 0 });
  for (let i = 0; i < 1000 && returning.phase === 'flightPass'; i++) returning = scene.stepSpecial(returning, 1 / 120);
  assert.equal(returning.phase, 'flightReturn');
  assert.ok(returning.windupRemaining > .5, 'teammate prepares the return pass');
  const duringReturnWindup = scene.stepSpecial(returning, 1 / 120);
  assert.deepEqual(duringReturnWindup.ball, returning.ball, 'return ball waits for the kick');
  assert.deepEqual(scene.parseCheckpoint(JSON.stringify(duringReturnWindup), context), JSON.parse(JSON.stringify(duringReturnWindup)));
  const headerStrike = scene.beginGesture(header, { x: 0, force: .8, curve: 0 });
  assert.equal(headerStrike.windupRemaining, 0, 'header releases from the prepared contact pose');
  const passed = tick(scene.beginGesture(start, { x: 0, force: .8, curve: 0 }));
  assert.equal(passed.phase, 'shot', `pass outcome: ${passed.actions.join(',')}`);
  assert.equal(passed.ball.z, start.ball.z, 'ball returns to the same stationary player after the pass');
  const outcomes = new Set(); const byAim = [];
  for (const x of [-5, -4, -3.66, -3, -2, -1, 0, 1, 1.2, 2, 3, 3.66, 4, 5]) {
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
    const low = tick(scene.beginGesture({ ...scene.newCheckpoint(slow), phase: 'pass', ball: { x: 0, y: scene.BALL_RADIUS, z: -9 } }, { x: 0, force, curve: 0 }));
    const high = tick(scene.beginGesture({ ...scene.newCheckpoint(fast), phase: 'pass', ball: { x: 0, y: scene.BALL_RADIUS, z: -9 } }, { x: 0, force, curve: 0 }));
    return low.phase !== 'shot' && high.phase === 'shot';
  });
  assert.ok(passWindowDifferentiates, 'speed must affect a playable pass boundary');
  console.log(`Special 3D rules passed. Observed outcomes: ${[...outcomes].join(', ')}. ${byAim.join(' ')}`);
} finally { await server.close(); }
