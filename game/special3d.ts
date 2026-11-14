/** Deterministic, renderer-independent rules for the first true-3D career scene. */
export type SpecialPhase = 'intro' | 'pass' | 'flightPass' | 'shot' | 'flightShot' | 'keeperDistribution' | 'flightDistribution' | 'keeperRead' | 'flightSave' | 'replay' | 'result';
export type ActionOutcome = 'received' | 'intercepted' | 'goal' | 'saved' | 'blocked' | 'post' | 'wide' | 'short' | 'keeperCatch' | 'keeperMiss';
import type { AvatarIdentity } from './avatar';
export interface AvatarSpec { skin: string; hair: string; shirt: string; shorts: string; socks: string; number: number; name: string; age?: number; appearance?: AvatarIdentity }
export interface Vec3 { x: number; y: number; z: number }
export interface Gesture { x: number; force: number; curve: number }
export interface FrozenMoment { version: 1; momentId: string; fixtureId: string; date: string; seed: number; minute: number; homeGoals: number; awayGoals: number; finishing: number; speed: number; power: number; playerId: string; avatar: AvatarSpec; role?: 'outfield' | 'keeper'; maxAttempts?: 1 | 2; assistedRetry?: boolean }
export interface SpecialCheckpoint { version: 1; context: FrozenMoment; phase: SpecialPhase; attemptsUsed: number; actions: ActionOutcome[]; ball: Vec3; velocity: Vec3; curve: number; elapsed: number; keeperX: number; keeperTarget: number; diveForce?: number; diveAt?: number; replayUntil?: number; result?: MatchMomentResult }
export interface MatchMomentResult { version: 1; momentId: string; fixtureId: string; attemptsUsed: number; actionResults: ActionOutcome[]; scoreDelta: { home: number; away: number }; scorerId?: string; assisterId?: string; outcome: ActionOutcome; completedAt: string }
export const BALL_RADIUS = 0.11;
export const GOAL_Z = -48;
export const GOAL_HALF_WIDTH = 3.66;
export const CROSSBAR = 2.44;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export function seedValue(seed: number, salt: number) { let value = (seed ^ Math.imul(salt, 2654435761)) >>> 0; value ^= value << 13; value ^= value >>> 17; value ^= value << 5; return (value >>> 0) / 4294967296; }
export function sceneSeed(careerSeed: number, seasonId: string, momentId: string): number {
  const input = `${careerSeed}|${seasonId}|special3d|${momentId}|0`;
  let value = 2166136261;
  for (let index = 0; index < input.length; index++) { value ^= input.charCodeAt(index); value = Math.imul(value, 16777619); }
  return value >>> 0;
}
export function newCheckpoint(context: FrozenMoment): SpecialCheckpoint {
  return { version: 1, context, phase: 'intro', attemptsUsed: 0, actions: [], ball: { x: 0, y: BALL_RADIUS, z: context.role === 'keeper' ? -42 : 8 }, velocity: { x: 0, y: 0, z: 0 }, curve: 0, elapsed: 0, keeperX: 0, keeperTarget: (seedValue(context.seed, 4) - 0.5) * 4.5 };
}
export function sceneModifiers(context: FrozenMoment) {
  return { targetRadius: clamp(0.85 + context.finishing / 200, 0.95, 1.35), passWindowMs: clamp(900 + 8 * context.speed, 1050, 1600), ballSpeed: clamp(0.8 + context.power / 250, 0.9, 1.2) };
}
export function beginGesture(checkpoint: SpecialCheckpoint, gesture: Gesture): SpecialCheckpoint {
  if (checkpoint.phase === 'keeperRead') return { ...checkpoint, phase: 'flightSave', keeperTarget: -clamp(gesture.x, -3.5, 3.5), diveForce: clamp(gesture.force, 0.2, 1), diveAt: checkpoint.elapsed };
  if (checkpoint.phase === 'keeperDistribution') {
    const force = clamp(gesture.force, 0.2, 1);
    const speed = (12 + force * 11) * sceneModifiers(checkpoint.context).ballSpeed;
    const targetX = -clamp(gesture.x, -4, 4);
    const distance = -19 - checkpoint.ball.z;
    return { ...checkpoint, phase: 'flightDistribution', elapsed: 0, curve: clamp(gesture.curve, -1, 1), velocity: { x: targetX / distance * speed, y: .8 + force * 1.3, z: speed } };
  }
  if (checkpoint.phase !== 'pass' && checkpoint.phase !== 'shot') return checkpoint;
  const modifier = sceneModifiers(checkpoint.context);
  const force = clamp(gesture.force, 0.2, 1);
  const targetZ = checkpoint.phase === 'pass' ? -12 : GOAL_Z;
  const targetX = clamp(gesture.x, checkpoint.phase === 'pass' ? -5 : -5.5, checkpoint.phase === 'pass' ? 5 : 5.5);
  const distance = Math.abs(targetZ - checkpoint.ball.z);
  const speed = (checkpoint.phase === 'pass' ? 11 + force * 9 : 18 + force * 20) * modifier.ballSpeed;
  const vx = (targetX - checkpoint.ball.x) / distance * speed;
  const vy = checkpoint.phase === 'shot' ? 1.2 + force * 3.1 : 0.8 + force * 1.3;
  return { ...checkpoint, phase: checkpoint.phase === 'pass' ? 'flightPass' : 'flightShot', elapsed: 0, curve: clamp(gesture.curve, -1, 1),
    velocity: { x: vx, y: vy, z: -speed }, keeperTarget: clamp(targetX + (seedValue(checkpoint.context.seed, checkpoint.attemptsUsed + 11) - 0.5) * 1.6, -3.2, 3.2) };
}
function result(checkpoint: SpecialCheckpoint, outcome: ActionOutcome): SpecialCheckpoint {
  const actions = [...checkpoint.actions, outcome];
  const keeper = checkpoint.context.role === 'keeper';
  const won = outcome === 'goal' && !keeper || outcome === 'keeperCatch' && keeper;
  const attemptsUsed = checkpoint.attemptsUsed + (checkpoint.phase === 'flightShot' || checkpoint.phase === 'flightSave' || checkpoint.phase === 'keeperRead' || outcome !== 'received' ? 1 : 0);
  if (!won && attemptsUsed < (checkpoint.context.maxAttempts ?? 2)) return { ...checkpoint, phase: keeper ? 'keeperDistribution' : 'pass', attemptsUsed, actions, ball: { x: 0, y: BALL_RADIUS, z: keeper ? -42 : 8 }, velocity: { x: 0, y: 0, z: 0 }, curve: 0, elapsed: 0, keeperX: 0, keeperTarget: 0, diveForce: undefined, diveAt: undefined };
  const final: MatchMomentResult = { version: 1, momentId: checkpoint.context.momentId, fixtureId: checkpoint.context.fixtureId, attemptsUsed,
    actionResults: actions, scoreDelta: { home: won && !keeper ? 1 : 0, away: 0 }, outcome, completedAt: `${checkpoint.context.date}T23:59:00.000Z`,
    ...(won && !keeper ? { scorerId: checkpoint.context.playerId } : {}) };
  return { ...checkpoint, phase: 'replay', attemptsUsed, actions, result: final, replayUntil: 2, velocity: { x: 0, y: 0, z: 0 } };
}
export function stepSpecial(checkpoint: SpecialCheckpoint, dt: number): SpecialCheckpoint {
  if (!['flightPass', 'flightShot', 'flightDistribution', 'keeperRead', 'flightSave', 'replay'].includes(checkpoint.phase)) return checkpoint;
  if (checkpoint.phase === 'replay') {
    const remaining = Math.max(0, (checkpoint.replayUntil ?? 0) - dt);
    return { ...checkpoint, replayUntil: remaining, phase: remaining === 0 ? 'result' : 'replay' };
  }
  const step = clamp(dt, 0, 1 / 30);
  const elapsed = checkpoint.elapsed + step;
  const v = { ...checkpoint.velocity }, b = { ...checkpoint.ball };
  v.y -= 9.81 * step;
  v.x += checkpoint.curve * Math.abs(v.z) * .017 * step;
  b.x += v.x * step; b.y += v.y * step; b.z += v.z * step;
  if (b.y < BALL_RADIUS) { b.y = BALL_RADIUS; v.y = Math.abs(v.y) > 0.7 ? -v.y * 0.46 : 0; const rollingFriction = checkpoint.phase === 'keeperRead' || checkpoint.phase === 'flightSave' ? .999 : .988; v.x *= rollingFriction; v.z *= rollingFriction; }
  const goalkeeperDive = checkpoint.phase === 'flightSave' && elapsed - (checkpoint.diveAt ?? elapsed) > .14;
  const diveSpeed = (2.1 + (checkpoint.diveForce ?? .2) * 2) * (checkpoint.context.assistedRetry && checkpoint.attemptsUsed > 0 ? 1.2 : 1);
  const keeperX = checkpoint.phase === 'flightShot' && elapsed > 0.45 ? checkpoint.keeperX + clamp(checkpoint.keeperTarget - checkpoint.keeperX, -2.5 * step, 2.5 * step)
    : goalkeeperDive ? checkpoint.keeperX + clamp(checkpoint.keeperTarget - checkpoint.keeperX, -diveSpeed * step, diveSpeed * step) : checkpoint.keeperX;
  const advanced = { ...checkpoint, ball: b, velocity: v, elapsed, keeperX };
  if (checkpoint.phase === 'flightDistribution') {
    const defender = { x: 2 + seedValue(checkpoint.context.seed, 42) * 1.2, z: -29 };
    if (Math.hypot(b.x - defender.x, b.z - defender.z) < .72 && b.y < 1.55) return result(advanced, 'intercepted');
    if (b.z >= -19) {
      const modifier = sceneModifiers(checkpoint.context);
      if (Math.abs(b.x) <= modifier.targetRadius && b.y < 1.75 && elapsed * 1000 <= modifier.passWindowMs + 200) {
        const targetX = (seedValue(checkpoint.context.seed, 53 + checkpoint.attemptsUsed) * 2 - 1) * 2.6;
        const startX = -targetX * .35;
        const shotSpeed = 15.5;
        return { ...advanced, phase: 'keeperRead', ball: { x: startX, y: .65, z: -22 }, velocity: { x: (targetX - startX) / 26 * shotSpeed, y: .2, z: -shotSpeed }, elapsed: 0, actions: [...checkpoint.actions, 'received'], keeperTarget: targetX };
      }
      return result(advanced, 'intercepted');
    }
    if (elapsed > 3.5) return result(advanced, 'short');
    return advanced;
  }
  if (checkpoint.phase === 'keeperRead' || checkpoint.phase === 'flightSave') {
    const radius = sceneModifiers(checkpoint.context).targetRadius * (checkpoint.context.assistedRetry && checkpoint.attemptsUsed > 0 ? 1.2 : 1);
    if (b.z <= GOAL_Z + 1.35) {
      if (checkpoint.phase === 'flightSave' && Math.abs(b.x - keeperX) <= radius && b.y < 1.95) return result(advanced, 'keeperCatch');
      return result(advanced, 'keeperMiss');
    }
    if (elapsed > 3) return result(advanced, 'keeperMiss');
    return advanced;
  }
  if (checkpoint.phase === 'flightPass') {
    const defender = { x: 1.1 + seedValue(checkpoint.context.seed, 2) * 2.2 + Math.sin(elapsed * 2) * 0.25, z: -4 };
    if (Math.hypot(b.x - defender.x, b.z - defender.z) < 0.72 && b.y < 1.55) return result(advanced, 'intercepted');
    if (b.z <= -12) {
      const radius = sceneModifiers(checkpoint.context).targetRadius;
      if (Math.abs(b.x) <= radius && b.y < 1.75 && elapsed * 1000 <= sceneModifiers(checkpoint.context).passWindowMs)
        return { ...advanced, phase: 'shot', ball: { x: b.x, y: BALL_RADIUS, z: -12 }, velocity: { x: 0, y: 0, z: 0 }, elapsed: 0, actions: [...checkpoint.actions, 'received'] };
      return result(advanced, 'intercepted');
    }
    if (elapsed > 3.5) return result(advanced, 'short');
  } else {
    const blocker = { x: -1.4 + (seedValue(checkpoint.context.seed, 3) - 0.5) * 2 + Math.sin(elapsed * 1.5) * 0.25, z: -27 };
    if (Math.hypot(b.x - blocker.x, b.z - blocker.z) < 0.72 && b.y < 1.9) return result(advanced, 'blocked');
    if (b.z <= GOAL_Z + 1.3 && Math.abs(b.x - keeperX) < 1.08 && b.y < 2.0) return result(advanced, 'saved');
    if (b.z <= GOAL_Z) {
      const frame = (Math.abs(Math.abs(b.x) - GOAL_HALF_WIDTH) <= BALL_RADIUS && b.y < CROSSBAR + BALL_RADIUS)
        || (Math.abs(b.y - CROSSBAR) <= BALL_RADIUS && Math.abs(b.x) < GOAL_HALF_WIDTH + BALL_RADIUS);
      if (frame) return result(advanced, 'post');
      return result(advanced, Math.abs(b.x) < GOAL_HALF_WIDTH - BALL_RADIUS && b.y < CROSSBAR - BALL_RADIUS && b.y > BALL_RADIUS * 0.5 ? 'goal' : 'wide');
    }
    if (elapsed > 5) return result(advanced, 'short');
  }
  return advanced;
}
export function parseCheckpoint(raw: string, context: FrozenMoment): SpecialCheckpoint {
  const value = JSON.parse(raw) as SpecialCheckpoint;
  const keeper = context.role === 'keeper';
  const validPhases: SpecialPhase[] = keeper ? ['intro', 'keeperDistribution', 'flightDistribution', 'keeperRead', 'flightSave', 'replay', 'result'] : ['intro', 'pass', 'flightPass', 'shot', 'flightShot', 'replay', 'result'];
  const validVector = (v: Vec3 | undefined) => v && [v.x, v.y, v.z].every((n) => Number.isFinite(n) && Math.abs(n) < 1000);
  const validAction = (action: ActionOutcome) => ['received', 'intercepted', 'goal', 'saved', 'blocked', 'post', 'wide', 'short', 'keeperCatch', 'keeperMiss'].includes(action);
  const validResult = (result: MatchMomentResult | undefined) => result?.version === 1 && result.momentId === context.momentId && result.fixtureId === context.fixtureId && result.attemptsUsed === value.attemptsUsed && result.attemptsUsed >= 1 && validAction(result.outcome) && (keeper ? ['keeperCatch', 'keeperMiss', 'intercepted', 'short'].includes(result.outcome) : ['goal', 'saved', 'blocked', 'post', 'wide', 'intercepted', 'short'].includes(result.outcome)) && Array.isArray(result.actionResults) && result.actionResults.every(validAction) && result.actionResults.at(-1) === result.outcome && JSON.stringify(result.actionResults) === JSON.stringify(value.actions) && result.scoreDelta?.home === (!keeper && result.outcome === 'goal' ? 1 : 0) && result.scoreDelta?.away === 0 && result.completedAt === `${context.date}T23:59:00.000Z` && (result.scorerId === undefined || !keeper && result.outcome === 'goal' && result.scorerId === context.playerId);
  if (value?.version !== 1 || value.context?.momentId !== context.momentId || value.context?.fixtureId !== context.fixtureId || value.context?.seed !== context.seed || (value.context?.role ?? 'outfield') !== (context.role ?? 'outfield') || !validPhases.includes(value.phase) || !Number.isInteger(value.attemptsUsed) || value.attemptsUsed < 0 || value.attemptsUsed > (context.maxAttempts ?? 2) || !validVector(value.ball) || !validVector(value.velocity) || !Number.isFinite(value.curve) || Math.abs(value.curve) > 1 || !Number.isFinite(value.elapsed) || value.elapsed < 0 || value.elapsed > 6 || !Number.isFinite(value.keeperX) || !Number.isFinite(value.keeperTarget) || (value.diveForce !== undefined && (!Number.isFinite(value.diveForce) || value.diveForce < .2 || value.diveForce > 1)) || (value.diveAt !== undefined && (!Number.isFinite(value.diveAt) || value.diveAt < 0 || value.diveAt > 6)) || !Array.isArray(value.actions) || value.actions.length > (context.maxAttempts ?? 2) * 2 || !value.actions.every(validAction) || (value.phase === 'replay' && (!Number.isFinite(value.replayUntil) || (value.replayUntil ?? 0) < 0 || (value.replayUntil ?? 0) > 2)) || (['replay', 'result'].includes(value.phase) && !validResult(value.result))) throw new Error('Checkpoint 3D incompatível');
  return value;
}
