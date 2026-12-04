import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { createMatchMoment, resolveMatchMoment, matchLambdas } = await vite.ssrLoadModule('/game/match-moments.ts');
  const { matchGoalRates } = await vite.ssrLoadModule('/game/calendar-fixtures.ts');
  const fixture = { id: 'fixture:1', editionId: 'edition:1', date: '2026-05-20', homeId: 'home', awayId: 'away',
    phase: 'final', status: 'scheduled', decisive: true };
  const edition = { id: 'edition:1', seasonId: 'season:2026', tiePolicy: 'extraTimeAndPenalties' };
  const input = { fixture, edition, careerSeed: 19, playerId: 'player:1', playerClubId: 'home', position: 'ATA',
    effectiveAttributesSnapshot: { finalizacao: 80 }, strengths: { home: 80, away: 78 } };
  const moment = createMatchMoment({ ...input, minute: 85, score: { home: 1, away: 1 } });
  assert.equal(moment.objective, 'scoreToWin');
  assert.deepEqual(createMatchMoment({ ...input, minute: 85, score: { home: 1, away: 1 } }), moment);
  const goal = resolveMatchMoment(moment, { won: true, gameId: 'zone' }, { fixture, edition, strengths: input.strengths });
  assert.equal(goal.result.scoreDelta.home, 1);
  assert.equal(goal.playerStats.goals, 1);
  assert.equal(goal.playerStats.assists, 0);
  assert.equal(goal.result.scorerId, 'player:1');
  const equalizer = createMatchMoment({ ...input, minute: 85, score: { home: 0, away: 1 } });
  assert.equal(equalizer.objective, 'scoreToEqualize');
  const extraTime = Array.from({ length: 32 }, (_, index) => resolveMatchMoment(
    createMatchMoment({ ...input, careerSeed: index, minute: 85, score: equalizer.score }),
    { won: true, gameId: 'zone' }, { fixture, edition, strengths: input.strengths },
  )).find(({ result }) => result.finalScore.extraTime);
  assert.ok(extraTime, 'a late equalizer can require extra time');
  assert.deepEqual(extraTime.result.scoreDelta, { home: 1, away: 0 });
  assert.equal(extraTime.playerStats.goals, 1);
  assert.equal(extraTime.result.finalScore.home, extraTime.result.finalScore.away);
  assert.deepEqual(resolveMatchMoment(goal.moment, { won: true, gameId: 'zone' }, { fixture, edition, strengths: input.strengths }), goal);
  assert.throws(() => resolveMatchMoment(goal.moment, { won: false, gameId: 'zone' }, { fixture, edition, strengths: input.strengths }), /já concluído/);
  const miss = resolveMatchMoment(moment, { won: false, gameId: 'zone' }, { fixture, edition, strengths: input.strengths });
  assert.deepEqual(miss.result.scoreDelta, { home: 0, away: 0 });
  assert.deepEqual(miss.playerStats, { goals: 0, assists: 0, saves: 0 });
  assert.equal(miss.result.finalScore.home >= 1 && miss.result.finalScore.away >= 1, true);
  const assistMoment = createMatchMoment({ ...input, objective: 'assist', minute: 90, score: { home: 0, away: 0 } });
  const assist = resolveMatchMoment(assistMoment, { won: true, gameId: 'pass' }, { fixture, edition, strengths: input.strengths });
  assert.deepEqual(assist.playerStats, { goals: 0, assists: 1, saves: 0 });
  assert.equal(assist.result.finalScore.home, 1);
  assert.equal(assist.result.scorerId, undefined);
  assert.equal(assist.result.assisterId, 'player:1');
  const keeper = createMatchMoment({ ...input, position: 'GOL', minute: 90, score: { home: 1, away: 0 } });
  const save = resolveMatchMoment(keeper, { won: true, gameId: 'keeper' }, { fixture, edition, strengths: input.strengths });
  assert.deepEqual(save.playerStats, { goals: 0, assists: 0, saves: 1 });
  assert.deepEqual(save.result.scoreDelta, { home: 0, away: 0 });
  const tie = resolveMatchMoment(createMatchMoment({ ...input, minute: 90, score: { home: 1, away: 1 } }),
    { won: false, gameId: 'zone' }, { fixture, edition, strengths: input.strengths });
  assert.ok(tie.result.finalScore.extraTime);
  if (tie.result.finalScore.extraTime.home === tie.result.finalScore.extraTime.away) assert.ok(tie.result.finalScore.penalties);
  const secondLeg = resolveMatchMoment(createMatchMoment({ ...input, minute: 90, score: { home: 1, away: 0 },
    aggregate: { home: 0, away: 2 } }), { won: false, gameId: 'zone' }, { fixture, edition, strengths: input.strengths });
  assert.deepEqual(secondLeg.fixtureScore.aggregate, { home: 1, away: 2 });
  assert.equal(secondLeg.fixtureScore.penalties, undefined, 'aggregate is decisive without a shootout');
  assert.throws(() => resolveMatchMoment(createMatchMoment({ ...input, mode: 'special3d', minute: 90 }),
    { won: false, gameId: '3d', attemptsUsed: 3 }, { fixture, edition, strengths: input.strengths }), /Tentativas/);
  assert.equal(resolveMatchMoment(createMatchMoment({ ...input, mode: 'normal', minute: 90 }),
    { won: false, gameId: 'normal', attemptsUsed: 3 }, { fixture, edition, strengths: input.strengths }).result.attemptsUsed, 3);
  assert.ok(matchLambdas(80, 78).home > matchLambdas(80, 78).away);
  const newEdition = { ...edition, scoringModel: 'knockout-v2' };
  assert.deepEqual(matchLambdas(74, 66, newEdition.scoringModel), matchGoalRates(74, 66, newEdition.scoringModel));
  const playable = createMatchMoment({ ...input, edition: newEdition, minute: 88, score: { home: 0, away: 0 } });
  const action = { won: false, gameId: 'zone' };
  const context = { fixture, edition: newEdition, strengths: input.strengths };
  assert.deepEqual(resolveMatchMoment(playable, action, context),
    resolveMatchMoment(JSON.parse(JSON.stringify(playable)), action, JSON.parse(JSON.stringify(context))), 'new knockout keeps its score after reload');
  console.log('Match moments: deterministic score, goal/assist/save, miss, penalties and idempotency passed.');
} finally { await vite.close(); }
