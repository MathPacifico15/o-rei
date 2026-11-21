/** Deterministic, renderer-independent rules for the first true-3D career scene. */
export type SpecialPhase = 'intro' | 'pass' | 'flightPass' | 'flightReturn' | 'flightCross' | 'header' | 'flightHeader' | 'shot' | 'flightShot' | 'keeperDistribution' | 'flightDistribution' | 'keeperRead' | 'flightSave' | 'replay' | 'result';
export type ActionOutcome = 'received' | 'returned' | 'intercepted' | 'goal' | 'saved' | 'blocked' | 'post' | 'wide' | 'short' | 'keeperCatch' | 'keeperMiss';
import type { AvatarIdentity } from './avatar';
export interface AvatarSpec { skin: string; hair: string; shirt: string; shorts: string; socks: string; number: number; name: string; age?: number; appearance?: AvatarIdentity }
export interface Vec3 { x: number; y: number; z: number }
export interface Gesture { x: number; force: number; curve: number }
export type SceneTemplate = 'pass-shot' | 'shot-block' | 'triangulation' | 'cross-header';
export const CAREER_SCENE_TEMPLATES: readonly SceneTemplate[] = ['pass-shot', 'triangulation', 'shot-block', 'cross-header'];
/** Older careers used 'finish'; keep their existing pass-and-shot scene. */
export function careerSceneTemplate(id: unknown): SceneTemplate {
  const value = typeof id === 'string' && id.startsWith('special3d:') ? id.slice('special3d:'.length) : '';
  return CAREER_SCENE_TEMPLATES.find((item) => item === value) ?? 'pass-shot';
}
export interface FrozenMoment { version: 1; momentId: string; fixtureId: string; date: string; seed: number; minute: number; homeGoals: number; awayGoals: number; finishing: number; heading?: number; speed: number; power: number; playerId: string; avatar: AvatarSpec; role?: 'outfield' | 'keeper'; sceneTemplateId?: SceneTemplate; maxAttempts?: 1 | 2; assistedRetry?: boolean }
export interface SpecialCheckpoint { version: 1; context: FrozenMoment; phase: SpecialPhase; attemptsUsed: number; actions: ActionOutcome[]; ball: Vec3; velocity: Vec3; curve: number; elapsed: number; keeperX: number; keeperTarget: number; stepsTaken?: number; advanceDestination?: { x: number; z: number }; advanceMotion?: { from: { x: number; z: number }; to: { x: number; z: number }; elapsed: number; duration: number }; windupRemaining?: number; diveForce?: number; diveAt?: number; replayUntil?: number; result?: MatchMomentResult }
export interface MatchMomentResult { version: 1; momentId: string; fixtureId: string; attemptsUsed: number; actionResults: ActionOutcome[]; scoreDelta: { home: number; away: number }; scorerId?: string; assisterId?: string; outcome: ActionOutcome; completedAt: string }
export const BALL_RADIUS = 0.11;
export const GOAL_Z = -48;
export const GOAL_HALF_WIDTH = 3.66;
export const CROSSBAR = 2.44;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export function playableSceneTemplate(context: FrozenMoment): 'keeper-save' | SceneTemplate {
  if (context.role === 'keeper') return 'keeper-save';
  if (context.sceneTemplateId === 'triangulation') return 'triangulation';
  if (context.sceneTemplateId === 'cross-header') return 'cross-header';
  return context.sceneTemplateId === 'shot-block' ? 'shot-block' : 'pass-shot';
}
export function sceneDirector(context: FrozenMoment) {
  const template = playableSceneTemplate(context);
  if (template === 'keeper-save') return { template, startPhase: 'keeperDistribution' as const, ballStart: { x: 0, y: BALL_RADIUS, z: -42 }, athleteZ: -46.7, receiverZ: -19, cameraZ: -54 };
  if (template === 'shot-block') return { template, startPhase: 'shot' as const, ballStart: { x: 0, y: BALL_RADIUS, z: -18 }, athleteZ: -18, receiverZ: -25, cameraZ: -5 };
  if (template === 'triangulation') return { template, startPhase: 'pass' as const, ballStart: { x: 0, y: BALL_RADIUS, z: -18 }, athleteZ: -18, receiverZ: -12, cameraZ: -5 };
  if (template === 'cross-header') return { template, startPhase: 'flightCross' as const, ballStart: { x: -9, y: 1.8, z: -30 }, athleteZ: -39, receiverZ: -30, cameraZ: -22 };
  return { template, startPhase: 'pass' as const, ballStart: { x: 0, y: BALL_RADIUS, z: -18 }, athleteZ: -17.3, receiverZ: -24, cameraZ: -9 };
}
export function seedValue(seed: number, salt: number) { let value = (seed ^ Math.imul(salt, 2654435761)) >>> 0; value ^= value << 13; value ^= value >>> 17; value ^= value << 5; return (value >>> 0) / 4294967296; }
export function sceneSeed(careerSeed: number, seasonId: string, momentId: string): number {
  const input = `${careerSeed}|${seasonId}|special3d|${momentId}|0`;
  let value = 2166136261;
  for (let index = 0; index < input.length; index++) { value ^= input.charCodeAt(index); value = Math.imul(value, 16777619); }
  return value >>> 0;
}
export function newCheckpoint(context: FrozenMoment): SpecialCheckpoint {
  return { version: 1, context, phase: 'intro', attemptsUsed: 0, actions: [], ball: sceneDirector(context).ballStart, velocity: { x: 0, y: 0, z: 0 }, curve: 0, elapsed: 0, keeperX: 0, keeperTarget: (seedValue(context.seed, 4) - 0.5) * 4.5 };
}
export function startScene(checkpoint: SpecialCheckpoint): SpecialCheckpoint {
  if (checkpoint.phase !== 'intro') return checkpoint;
  const director = sceneDirector(checkpoint.context);
  return { ...checkpoint, phase: director.startPhase, velocity: director.template === 'cross-header' ? { x: 13, y: 4, z: -13 } : checkpoint.velocity };
}
export const MAX_ADVANCE_DISTANCE = 6;
/** One player-directed movement per moment; out-of-range targets are rejected. */
export function stepWithBall(checkpoint: SpecialCheckpoint, destination: { x: number; z: number }): SpecialCheckpoint {
  if (!['pass', 'shot'].includes(checkpoint.phase) || checkpoint.context.role === 'keeper' || (checkpoint.stepsTaken ?? 0) >= 1 || !Number.isFinite(destination.x) || !Number.isFinite(destination.z)) return checkpoint;
  const distance = Math.hypot(destination.x - checkpoint.ball.x, destination.z - checkpoint.ball.z);
  if (distance < .2 || distance > MAX_ADVANCE_DISTANCE || Math.abs(destination.x) > 29 || destination.z < -46 || destination.z > 47) return checkpoint;
  const from = { x: checkpoint.ball.x, z: checkpoint.ball.z };
  return { ...checkpoint, stepsTaken: 1, advanceDestination: { ...destination }, advanceMotion: { from, to: { ...destination }, elapsed: 0, duration: Math.max(.3, distance / 2.5) } };
}
function playerBallDestination(checkpoint: SpecialCheckpoint) {
  return checkpoint.advanceDestination ?? { x: 0, z: sceneDirector(checkpoint.context).ballStart.z - (checkpoint.stepsTaken ?? 0) * .6 };
}
export function sceneModifiers(context: FrozenMoment) {
  const touchSkill = context.sceneTemplateId === 'cross-header' ? context.heading ?? context.finishing : context.finishing;
  return { targetRadius: clamp(0.85 + touchSkill / 200, 0.95, 1.35), passWindowMs: clamp(900 + 8 * context.speed, 1050, 1600), ballSpeed: clamp(0.8 + context.power / 250, 0.9, 1.2) };
}
export function beginGesture(checkpoint: SpecialCheckpoint, gesture: Gesture): SpecialCheckpoint {
  if (checkpoint.advanceMotion) return checkpoint;
  if (checkpoint.phase === 'keeperRead') return { ...checkpoint, phase: 'flightSave', keeperTarget: -clamp(gesture.x, -3.5, 3.5), diveForce: clamp(gesture.force, 0.2, 1), diveAt: checkpoint.elapsed };
  if (checkpoint.phase === 'keeperDistribution') {
    const force = clamp(gesture.force, 0.2, 1);
    const speed = (12 + force * 11) * sceneModifiers(checkpoint.context).ballSpeed;
    const targetX = -clamp(gesture.x, -4, 4);
    const distance = -19 - checkpoint.ball.z;
    return { ...checkpoint, phase: 'flightDistribution', elapsed: 0, windupRemaining: 1.6333333 * .35, curve: clamp(gesture.curve, -1, 1), velocity: { x: targetX / distance * speed, y: .8 + force * 1.3, z: speed } };
  }
  if (checkpoint.phase !== 'pass' && checkpoint.phase !== 'shot' && checkpoint.phase !== 'header') return checkpoint;
  const modifier = sceneModifiers(checkpoint.context);
  const force = clamp(gesture.force, 0.2, 1);
  const targetZ = checkpoint.phase === 'pass' ? sceneDirector(checkpoint.context).receiverZ : GOAL_Z;
  const targetX = clamp(gesture.x, checkpoint.phase === 'pass' ? -5 : -5.5, checkpoint.phase === 'pass' ? 5 : 5.5);
  const distance = Math.max(.2, Math.abs(targetZ - checkpoint.ball.z));
  const speed = (checkpoint.phase === 'pass' ? 11 + force * 9 : checkpoint.phase === 'header' ? 12 + force * 12 : 18 + force * 20) * modifier.ballSpeed;
  const vx = (targetX - checkpoint.ball.x) / distance * speed;
  const vy = checkpoint.phase === 'shot' ? 1.2 + force * 3.1 : checkpoint.phase === 'header' ? 1.4 + force * 1.5 : 0.8 + force * 1.3;
  const variation = Math.abs(checkpoint.context.seed + checkpoint.attemptsUsed);
  // Contact points measured in the corresponding animation clips. The ball stays
  // still while the character winds up; the physics trajectory itself is unchanged.
  // The header animation is already at its contact pose when the cross arrives.
  const windupRemaining = checkpoint.phase === 'pass' ? 1.6333333 * .35 : checkpoint.phase === 'header' ? 0 : variation % 2 ? 1.3333333 * .32 : 1.5333333 * .5;
  return { ...checkpoint, phase: checkpoint.phase === 'pass' ? 'flightPass' : checkpoint.phase === 'header' ? 'flightHeader' : 'flightShot', elapsed: 0, windupRemaining, curve: clamp(gesture.curve, -1, 1),
    velocity: { x: vx, y: vy, z: Math.sign(targetZ - checkpoint.ball.z) * speed }, keeperTarget: clamp(targetX + (seedValue(checkpoint.context.seed, checkpoint.attemptsUsed + 11) - 0.5) * 1.6, -3.2, 3.2) };
}
function result(checkpoint: SpecialCheckpoint, outcome: ActionOutcome): SpecialCheckpoint {
  const actions = [...checkpoint.actions, outcome];
  const keeper = checkpoint.context.role === 'keeper';
  const won = outcome === 'goal' && !keeper || outcome === 'keeperCatch' && keeper;
  const attemptsUsed = checkpoint.attemptsUsed + (checkpoint.phase === 'flightShot' || checkpoint.phase === 'flightHeader' || checkpoint.phase === 'flightSave' || checkpoint.phase === 'keeperRead' || outcome !== 'received' ? 1 : 0);
  if (!won && attemptsUsed < (checkpoint.context.maxAttempts ?? 2)) return { ...checkpoint, phase: sceneDirector(checkpoint.context).startPhase, attemptsUsed, actions, advanceMotion: undefined, ...(checkpoint.stepsTaken ? { advanceDestination: { x: sceneDirector(checkpoint.context).ballStart.x, z: sceneDirector(checkpoint.context).ballStart.z } } : {}), ball: sceneDirector(checkpoint.context).ballStart, velocity: sceneDirector(checkpoint.context).template === 'cross-header' ? { x: 13, y: 4, z: -13 } : { x: 0, y: 0, z: 0 }, curve: 0, elapsed: 0, keeperX: 0, keeperTarget: 0, diveForce: undefined, diveAt: undefined };
  const final: MatchMomentResult = { version: 1, momentId: checkpoint.context.momentId, fixtureId: checkpoint.context.fixtureId, attemptsUsed,
    actionResults: actions, scoreDelta: { home: won && !keeper ? 1 : 0, away: 0 }, outcome, completedAt: `${checkpoint.context.date}T23:59:00.000Z`,
    ...(won && !keeper ? { scorerId: checkpoint.context.playerId } : {}) };
  return { ...checkpoint, phase: 'replay', attemptsUsed, actions, result: final, replayUntil: 2, velocity: { x: 0, y: 0, z: 0 } };
}
export function stepSpecial(checkpoint: SpecialCheckpoint, dt: number): SpecialCheckpoint {
  if (checkpoint.advanceMotion) {
    const motion = checkpoint.advanceMotion;
    const elapsed = Math.min(motion.duration, motion.elapsed + clamp(dt, 0, 1 / 30));
    const progress = elapsed / motion.duration;
    const ball = { ...checkpoint.ball, x: motion.from.x + (motion.to.x - motion.from.x) * progress, z: motion.from.z + (motion.to.z - motion.from.z) * progress };
    return { ...checkpoint, ball, advanceMotion: elapsed >= motion.duration ? undefined : { ...motion, elapsed } };
  }
  if (!['flightPass', 'flightReturn', 'flightCross', 'flightHeader', 'flightShot', 'flightDistribution', 'keeperRead', 'flightSave', 'replay'].includes(checkpoint.phase)) return checkpoint;
  if (checkpoint.phase === 'replay') {
    const remaining = Math.max(0, (checkpoint.replayUntil ?? 0) - dt);
    return { ...checkpoint, replayUntil: remaining, phase: remaining === 0 ? 'result' : 'replay' };
  }
  if ((checkpoint.windupRemaining ?? 0) > 0) return { ...checkpoint, windupRemaining: Math.max(0, (checkpoint.windupRemaining ?? 0) - clamp(dt, 0, 1 / 30)) };
  const step = clamp(dt, 0, 1 / 30);
  const elapsed = checkpoint.elapsed + step;
  const v = { ...checkpoint.velocity }, b = { ...checkpoint.ball };
  v.y -= 9.81 * step;
  v.x += checkpoint.curve * Math.abs(v.z) * .017 * step;
  b.x += v.x * step; b.y += v.y * step; b.z += v.z * step;
  if (b.y < BALL_RADIUS) { b.y = BALL_RADIUS; v.y = Math.abs(v.y) > 0.7 ? -v.y * 0.46 : 0; const rollingFriction = checkpoint.phase === 'keeperRead' || checkpoint.phase === 'flightSave' || checkpoint.phase === 'flightReturn' ? .999 : .988; v.x *= rollingFriction; v.z *= rollingFriction; }
  const goalkeeperDive = checkpoint.phase === 'flightSave' && elapsed - (checkpoint.diveAt ?? elapsed) > .14;
  const diveSpeed = (2.1 + (checkpoint.diveForce ?? .2) * 2) * (checkpoint.context.assistedRetry && checkpoint.attemptsUsed > 0 ? 1.2 : 1);
  const keeperX = (checkpoint.phase === 'flightShot' || checkpoint.phase === 'flightHeader') && elapsed > 0.45 ? checkpoint.keeperX + clamp(checkpoint.keeperTarget - checkpoint.keeperX, -2.5 * step, 2.5 * step)
    : goalkeeperDive ? checkpoint.keeperX + clamp(checkpoint.keeperTarget - checkpoint.keeperX, -diveSpeed * step, diveSpeed * step) : checkpoint.keeperX;
  const advanced = { ...checkpoint, ball: b, velocity: v, elapsed, keeperX };
  if (checkpoint.phase === 'flightCross') {
    if (b.z <= -39) return { ...advanced, phase: 'header', ball: b, velocity: { x: 0, y: 0, z: 0 }, elapsed: 0, actions: [...checkpoint.actions, 'received'] };
    return advanced;
  }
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
  if (checkpoint.phase === 'flightReturn') {
    const destination = playerBallDestination(checkpoint);
    const reached = Math.abs(v.z) < 1e-8 ? (Math.abs(v.x) < 1e-8 || (v.x > 0 ? b.x >= destination.x : b.x <= destination.x)) : (v.z > 0 ? b.z >= destination.z : b.z <= destination.z);
    if (reached) return { ...advanced, phase: 'shot', ball: { x: destination.x, y: BALL_RADIUS, z: destination.z }, velocity: { x: 0, y: 0, z: 0 }, elapsed: 0, actions: [...checkpoint.actions, 'returned'] };
    return elapsed > 3 ? result(advanced, 'intercepted') : advanced;
  }
  if (checkpoint.phase === 'flightPass') {
    const defender = { x: 1.1 + seedValue(checkpoint.context.seed, 2) * 2.2 + Math.sin(elapsed * 2) * 0.25, z: -4 };
    if (Math.hypot(b.x - defender.x, b.z - defender.z) < 0.72 && b.y < 1.55) return result(advanced, 'intercepted');
    const receiverZ = sceneDirector(checkpoint.context).receiverZ;
    if (v.z > 0 ? b.z >= receiverZ : b.z <= receiverZ) {
      const radius = sceneModifiers(checkpoint.context).targetRadius;
      if (Math.abs(b.x) <= radius && b.y < 1.75 && elapsed * 1000 <= sceneModifiers(checkpoint.context).passWindowMs) {
        const destination = playerBallDestination(checkpoint);
        const speed = 24, dx = destination.x - b.x, dz = destination.z - receiverZ, distance = Math.hypot(dx, dz);
        return { ...advanced, phase: 'flightReturn', ball: { x: b.x, y: BALL_RADIUS, z: receiverZ }, velocity: { x: distance > 1e-8 ? dx / distance * speed : 0, y: .8, z: distance > 1e-8 ? dz / distance * speed : 0 }, windupRemaining: 1.6333333 * .35, elapsed: 0, actions: [...checkpoint.actions, 'received'] };
      }
      return result(advanced, 'intercepted');
    }
    if (elapsed > 3.5) return result(advanced, 'short');
  } else {
    const blocker = { x: -1.4 + (seedValue(checkpoint.context.seed, 3) - 0.5) * 2 + Math.sin(elapsed * 1.5) * 0.25, z: -27 };
    if (checkpoint.phase !== 'flightHeader' && Math.hypot(b.x - blocker.x, b.z - blocker.z) < 0.72 && b.y < 1.9) return result(advanced, 'blocked');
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
  const validPhases: SpecialPhase[] = keeper ? ['intro', 'keeperDistribution', 'flightDistribution', 'keeperRead', 'flightSave', 'replay', 'result'] : ['intro', 'pass', 'flightPass', 'flightReturn', 'flightCross', 'header', 'flightHeader', 'shot', 'flightShot', 'replay', 'result'];
  const validVector = (v: Vec3 | undefined) => v && [v.x, v.y, v.z].every((n) => Number.isFinite(n) && Math.abs(n) < 1000);
  const motion = value?.advanceMotion;
  if (motion !== undefined) {
    const points = [motion?.from, motion?.to];
    if (!['pass', 'shot'].includes(value.phase) || value.stepsTaken !== 1 || !value.advanceDestination
      || points.some((p) => !p || !Number.isFinite(p.x) || !Number.isFinite(p.z) || Math.abs(p.x) > 29 || p.z < -46 || p.z > 47)
      || motion.to.x !== value.advanceDestination.x || motion.to.z !== value.advanceDestination.z
      || !Number.isFinite(motion.duration) || motion.duration < .3 || motion.duration > 2.4
      || !Number.isFinite(motion.elapsed) || motion.elapsed < 0 || motion.elapsed >= motion.duration
      || Math.hypot(motion.to.x - motion.from.x, motion.to.z - motion.from.z) > MAX_ADVANCE_DISTANCE + 1e-8) throw new Error('Checkpoint 3D incompatível');
    const progress = motion.elapsed / motion.duration;
    if (!value.ball || Math.abs(value.ball.x - (motion.from.x + (motion.to.x - motion.from.x) * progress)) > 1e-6
      || Math.abs(value.ball.z - (motion.from.z + (motion.to.z - motion.from.z) * progress)) > 1e-6) throw new Error('Checkpoint 3D incompatível');
  }
  const validAction = (action: ActionOutcome) => ['received', 'returned', 'intercepted', 'goal', 'saved', 'blocked', 'post', 'wide', 'short', 'keeperCatch', 'keeperMiss'].includes(action);
  const validResult = (result: MatchMomentResult | undefined) => result?.version === 1 && result.momentId === context.momentId && result.fixtureId === context.fixtureId && result.attemptsUsed === value.attemptsUsed && result.attemptsUsed >= 1 && validAction(result.outcome) && (keeper ? ['keeperCatch', 'keeperMiss', 'intercepted', 'short'].includes(result.outcome) : ['goal', 'saved', 'blocked', 'post', 'wide', 'intercepted', 'short'].includes(result.outcome)) && Array.isArray(result.actionResults) && result.actionResults.every(validAction) && result.actionResults.at(-1) === result.outcome && JSON.stringify(result.actionResults) === JSON.stringify(value.actions) && result.scoreDelta?.home === (!keeper && result.outcome === 'goal' ? 1 : 0) && result.scoreDelta?.away === 0 && result.completedAt === `${context.date}T23:59:00.000Z` && (result.scorerId === undefined || !keeper && result.outcome === 'goal' && result.scorerId === context.playerId);
  if (value?.version !== 1 || value.context?.momentId !== context.momentId || value.context?.fixtureId !== context.fixtureId || value.context?.seed !== context.seed || (value.context?.role ?? 'outfield') !== (context.role ?? 'outfield') || playableSceneTemplate(value.context) !== playableSceneTemplate(context) || !validPhases.includes(value.phase) || !Number.isInteger(value.attemptsUsed) || value.attemptsUsed < 0 || value.attemptsUsed > (context.maxAttempts ?? 2) || (value.stepsTaken !== undefined && (!Number.isInteger(value.stepsTaken) || value.stepsTaken < 0 || value.stepsTaken > 3)) || (value.advanceDestination !== undefined && (!Number.isFinite(value.advanceDestination.x) || !Number.isFinite(value.advanceDestination.z) || Math.abs(value.advanceDestination.x) > 29 || value.advanceDestination.z < -46 || value.advanceDestination.z > 47)) || !validVector(value.ball) || !validVector(value.velocity) || !Number.isFinite(value.curve) || Math.abs(value.curve) > 1 || (value.windupRemaining !== undefined && (!Number.isFinite(value.windupRemaining) || value.windupRemaining < 0 || value.windupRemaining > 1.2 || (value.windupRemaining > 0 && !['flightPass', 'flightReturn', 'flightShot', 'flightHeader', 'flightDistribution'].includes(value.phase)))) || !Number.isFinite(value.elapsed) || value.elapsed < 0 || value.elapsed > 6 || !Number.isFinite(value.keeperX) || !Number.isFinite(value.keeperTarget) || (value.diveForce !== undefined && (!Number.isFinite(value.diveForce) || value.diveForce < .2 || value.diveForce > 1)) || (value.diveAt !== undefined && (!Number.isFinite(value.diveAt) || value.diveAt < 0 || value.diveAt > 6)) || !Array.isArray(value.actions) || value.actions.length > (context.maxAttempts ?? 2) * 3 || !value.actions.every(validAction) || (value.phase === 'replay' && (!Number.isFinite(value.replayUntil) || (value.replayUntil ?? 0) < 0 || (value.replayUntil ?? 0) > 2)) || (['replay', 'result'].includes(value.phase) && !validResult(value.result))) throw new Error('Checkpoint 3D incompatível');
  // Migrate only an untouched pre-update kick-off; in-flight attempts and
  // recorded outcomes must never be rewritten during a restore.
  const untouchedLegacyKickoff = playableSceneTemplate(context) === 'pass-shot' && (value.phase === 'pass' || value.phase === 'intro')
    && value.attemptsUsed === 0 && value.actions.length === 0 && value.stepsTaken === undefined
    && value.ball.x === 0 && value.ball.z === 8 && value.velocity.x === 0 && value.velocity.y === 0 && value.velocity.z === 0;
  return { ...value, context, ...(untouchedLegacyKickoff ? { ball: sceneDirector(context).ballStart } : {}) };
}
