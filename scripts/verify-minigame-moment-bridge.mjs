import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { minigames } = await vite.ssrLoadModule('/game/minigames.ts');
  const { normalMomentObjective, normalMiniResultToMoment, selectCompatibleMomentGame } = await vite.ssrLoadModule('/game/minigame-moment-bridge.ts');
  assert.equal(minigames.length, 13);
  for (const game of minigames) {
    const position = game.positions?.[0] ?? 'ATA';
    const context = 'career:final:fixture-7';
    const result = { id: `${context}:${game.id}:31`, gameId: game.mode, context,
      seed: 31, difficulty: 'standard', won: true, elapsedMs: 950 };
    const input = normalMiniResultToMoment(result, game, { decisionId: 'decision-7', fixtureId: 'fixture-7', position });
    assert.equal(input.gameId, game.id);
    assert.equal(input.won, true);
    assert.equal(input.normalRounds, game.rounds);
    assert.deepEqual(normalMiniResultToMoment(result, game, { decisionId: 'decision-7', fixtureId: 'fixture-7', position }), input);
    assert.equal(normalMiniResultToMoment({ ...result, context: 'treino' }, game,
      { decisionId: 'decision-7', fixtureId: 'fixture-7', position }), null, 'training has no career input');
    assert.equal(normalMiniResultToMoment({ ...result, context: 'laboratorio:standard' }, game,
      { decisionId: 'decision-7', fixtureId: 'fixture-7', position }), null, 'laboratory has no career input');
    assert.throws(() => normalMiniResultToMoment({ ...result, gameId: 'wrong-mode' }, game,
      { decisionId: 'decision-7', fixtureId: 'fixture-7', position }), /incompatível/);
  }
  assert.equal(normalMomentObjective(minigames.find((game) => game.id === 'pareamento'), 'ATA'), 'chance');
  assert.equal(normalMomentObjective(minigames.find((game) => game.id === 'pareamento'), 'GOL'), 'save');
  assert.equal(normalMomentObjective(minigames.find((game) => game.id === 'passe-entrelinhas'), 'MEI'), 'assist');
  assert.equal(normalMomentObjective(minigames.find((game) => game.id === 'marca-vermelha'), 'GOL'), 'save');
  assert.throws(() => normalMomentObjective(minigames.find((game) => game.id === 'duelo-goleiro'), 'GOL'), /posição/);
  const frozenMoment = { objective: 'scoreToEqualize', minute: 85, score: { home: 0, away: 1 } };
  const candidate = minigames.find((game) => game.id === 'pareamento');
  const gameForEqualizer = selectCompatibleMomentGame(candidate, { position: 'ATA', objective: frozenMoment.objective,
    recent: ['marca-vermelha'], seed: 27 });
  assert.equal(normalMomentObjective(gameForEqualizer, 'ATA'), 'goal');
  assert.deepEqual(frozenMoment, { objective: 'scoreToEqualize', minute: 85, score: { home: 0, away: 1 } },
    'game selection cannot rewrite a persisted score objective');
  console.log('Minigame bridge: 13 modalities, training isolation, role objectives and stable input passed.');
} finally { await vite.close(); }
