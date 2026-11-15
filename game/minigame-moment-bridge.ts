import type { MiniResult } from './minigame-engine';
import { minigames, type MiniGameDefinition, type MiniGameId } from './minigames';
import type { MomentObjective } from './match-moments';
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

/** Keep the already persisted match objective; select a modality that can express it. */
export function selectCompatibleMomentGame(candidate: MiniGameDefinition, options: {
  position: Position; objective: MomentObjective; recent?: MiniGameId[]; seed: number;
}): MiniGameDefinition {
  const needed: NormalMomentObjective = options.objective === 'assist' ? 'assist'
    : options.objective === 'createChance' ? 'chance' : options.objective === 'protectLead' ? 'save' : 'goal';
  if (normalMomentObjective(candidate, options.position) === needed) return candidate;
  const compatible = minigames.filter((game) => !game.exclusive
    && (!game.positions || game.positions.includes(options.position))
    && normalMomentObjective(game, options.position) === needed);
  const fresh = compatible.filter((game) => game.id !== options.recent?.at(-1));
  const pool = fresh.length ? fresh : compatible;
  if (!pool.length) throw new Error('Nenhum minijogo compatível com o objetivo em campo');
  return { ...pool[Math.abs(options.seed) % pool.length], difficulty: candidate.difficulty };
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
