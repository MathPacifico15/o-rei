import type { MiniResult } from './minigame-engine';
import type { MiniGameDefinition, MiniGameId } from './minigames';
import type { Position } from './types';

export type NormalMomentObjective = 'goal' | 'assist' | 'save' | 'chance';

/** A normal challenge decides only its assigned opportunity. Fixture scoring stays in the match reducer. */
export interface NormalMomentInput {
  version: 1;
  source: 'normal-minigame';
  decisionId: string;
  fixtureId: string;
  miniResultId: string;
  gameId: MiniGameId;
  objective: NormalMomentObjective;
  won: boolean;
  seed: number;
  elapsedMs: number;
  /** Rounds within one modality are unrelated to the two-attempt limit of a 3D scene. */
  normalRounds: number;
}

const cognitiveModes = new Set<MiniGameDefinition['mode']>([
  'code', 'cups', 'maze', 'ticTacToe', 'pairs', 'puzzle', 'montyHall', 'pressureMap', 'ballTrack',
]);

export function normalMomentObjective(game: MiniGameDefinition, position: Position): NormalMomentObjective {
  if (game.positions && !game.positions.includes(position)) throw new Error('Modalidade indisponível para a posição');
  if (cognitiveModes.has(game.mode)) return position === 'GOL' ? 'save' : 'chance';
  if (position === 'GOL') return 'save';
  if (game.mode === 'throughPass') return 'assist';
  return 'goal';
}

export function normalMiniResultToMoment(result: MiniResult, game: MiniGameDefinition, options: {
  decisionId: string; fixtureId: string; position: Position;
}): NormalMomentInput | null {
  if (result.context === 'treino' || result.context.startsWith('laboratorio:')) return null;
  if (!options.decisionId || !options.fixtureId || !Number.isFinite(result.seed)
    || !Number.isFinite(result.elapsedMs) || result.elapsedMs < 0 || typeof result.won !== 'boolean'
    || result.gameId !== game.mode || !result.id.startsWith(`${result.context}:${game.id}:`))
    throw new Error('Resultado de minijogo incompatível com a decisão');
  return {
    version: 1, source: 'normal-minigame', decisionId: options.decisionId, fixtureId: options.fixtureId,
    miniResultId: result.id, gameId: game.id, objective: normalMomentObjective(game, options.position),
    won: result.won, seed: result.seed, elapsedMs: result.elapsedMs, normalRounds: game.rounds,
  };
}
