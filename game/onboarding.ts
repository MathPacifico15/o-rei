import type { AttributeKey, Attributes, Position } from './types';
import { baseAttributes } from './engine';

/** Peneira e base juvenil pertencem a carreiras novas; saves legados nunca as inferem. */
export type TrialTask = 'pass' | 'shot' | 'control';
export type TrialProfile = 'equilibrado' | 'matador' | 'arrancador' | 'coletivo' | 'armador' | 'condutor' | 'organizador' | 'reflexos' | 'antecipador' | 'comandante';
export interface TrialQualities { pass: number; shot: number; control: number }
export interface TrialBand { age: 16 | 17 | 18 | 19; technicalBonus: 0 | 1 | 3 | 5; fameBonus: 0 | 2 | 4 | 6; label: string }
export interface TrialChallenge { id: string; task: TrialTask; attempt: 1 | 2; target: number; lane: 0 | 1 | 2; power: number; label: string; actionLabel: string }
export type TrialAction =
  | { actionId: string; task: 'pass'; lane: number; timing: number }
  | { actionId: string; task: 'shot'; sector: number; power: number; timing: number }
  | { actionId: string; task: 'control'; timing: number };
export interface TrialState {
  version: 1;
  seed: number;
  position: Position;
  phase: 'tutorial' | 'active' | 'review' | 'confirmed';
  attempt: 1 | 2;
  taskIndex: number;
  scores: Partial<TrialQualities>;
  attempts: TrialQualities[];
  processedActionIds: string[];
}
export interface YouthTrophyCandidate { id: string; title: string; eligible: boolean }
export interface YouthTrophy { id: string; competitionId: string; title: string }
export interface YouthRecord {
  version: 1;
  id: string;
  playerId: string;
  clubId: string;
  position: Position;
  qualities: TrialQualities;
  score: number;
  promotionAge: TrialBand['age'];
  technicalBonus: TrialBand['technicalBonus'];
  fameBonus: TrialBand['fameBonus'];
  narrativeTier: string;
  youthSeasons: number;
  youthGoals: number;
  trophies: YouthTrophy[];
  initialFame: number;
  clubPotential: number;
}

const TASKS: TrialTask[] = ['pass', 'shot', 'control'];
const clamp = (value: number, lower: number, upper: number) => Math.max(lower, Math.min(upper, value));
const boundedScore = (value: number) => Math.round(clamp(Number.isFinite(value) ? value : 0, 0, 100));
function assertQuality(value: number) { if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error('Qualidade da peneira fora de 0–100'); }
function assertInput(value: number, lower: number, upper: number) { if (!Number.isFinite(value) || value < lower || value > upper) throw new Error('Controle da peneira fora do limite'); }

/** Igual à estratégia de seeds por domínio do vNext, sem consumir o RNG de partidas ou loja. */
export function trialDomainSeed(seed: number, domain: string, entityId: string, drawIndex = 0): number {
  const input = `${seed}|onboarding|${domain}|${entityId}|${drawIndex}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) { hash ^= input.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}
function random01(seed: number) { let value = seed >>> 0; value ^= value << 13; value ^= value >>> 17; value ^= value << 5; return (value >>> 0) / 4294967296; }
export function trialScore(qualities: TrialQualities): number {
  assertQuality(qualities.pass); assertQuality(qualities.shot); assertQuality(qualities.control);
  return Math.round(.30 * qualities.pass + .45 * qualities.shot + .25 * qualities.control);
}
export function promotionBand(score: number): TrialBand {
  assertQuality(score);
  if (score < 40) return { age: 19, technicalBonus: 0, fameBonus: 0, label: 'Jogador de grupo' };
  if (score < 70) return { age: 18, technicalBonus: 1, fameBonus: 2, label: 'Destaque do elenco' };
  if (score < 90) return { age: 17, technicalBonus: 3, fameBonus: 4, label: 'Promessa do clube' };
  return { age: 16, technicalBonus: 5, fameBonus: 6, label: 'Joia da base' };
}
export function bestTrial(first: TrialQualities, retry?: TrialQualities) {
  const firstScore = trialScore(first);
  if (!retry) return { qualities: { ...first }, score: firstScore, attemptIndex: 0 as const };
  const retryScore = trialScore(retry);
  return retryScore > firstScore ? { qualities: { ...retry }, score: retryScore, attemptIndex: 1 as const } : { qualities: { ...first }, score: firstScore, attemptIndex: 0 as const };
}

export const trialRules: Record<Position, Record<TrialTask, { label: string; actionLabel: string }>> = {
  ATA: { pass: { label: 'Passe para o corredor', actionLabel: 'Soltar passe' }, shot: { label: 'Finalização', actionLabel: 'Chutar' }, control: { label: 'Primeiro domínio', actionLabel: 'Dominar' } },
  MEI: { pass: { label: 'Passe entre linhas', actionLabel: 'Distribuir' }, shot: { label: 'Chegada de trás', actionLabel: 'Finalizar' }, control: { label: 'Recepção orientada', actionLabel: 'Conduzir' } },
  GOL: { pass: { label: 'Reposição ao companheiro', actionLabel: 'Repor bola' }, shot: { label: 'Defesa de finalização', actionLabel: 'Defender' }, control: { label: 'Encaixe seguro', actionLabel: 'Encaixar' } },
};
export const trialProfiles: Record<Position, Array<{ id: TrialProfile; label: string; description: string }>> = {
  ATA: [
    { id: 'equilibrado', label: 'Equilibrado', description: 'Sem alteração técnica inicial.' },
    { id: 'matador', label: 'Matador', description: '+4 Finalização, −2 Velocidade.' },
    { id: 'arrancador', label: 'Arrancador', description: '+4 Velocidade, −2 Força.' },
    { id: 'coletivo', label: 'Coletivo', description: '+4 Liderança, −2 Finalização.' },
  ],
  MEI: [
    { id: 'equilibrado', label: 'Equilibrado', description: 'Sem alteração técnica inicial.' },
    { id: 'armador', label: 'Armador', description: '+4 Passe, −2 Finalização.' },
    { id: 'condutor', label: 'Condutor', description: '+4 Drible, −2 Liderança.' },
    { id: 'organizador', label: 'Organizador', description: '+4 Liderança, −2 Velocidade.' },
  ],
  GOL: [
    { id: 'equilibrado', label: 'Equilibrado', description: 'Sem alteração técnica inicial.' },
    { id: 'reflexos', label: 'Reflexos', description: '+4 Reflexo, −2 Saída.' },
    { id: 'antecipador', label: 'Antecipador', description: '+4 Posicionamento, −2 Elasticidade.' },
    { id: 'comandante', label: 'Comandante', description: '+4 Liderança, −2 Reflexo.' },
  ],
};

export function newTrialState(seed: number, position: Position): TrialState {
  if (!Number.isInteger(seed) || !trialRules[position]) throw new Error('Peneira inválida');
  return { version: 1, seed, position, phase: 'tutorial', attempt: 1, taskIndex: 0, scores: {}, attempts: [], processedActionIds: [] };
}
export function startTrial(state: TrialState): TrialState { return state.phase === 'tutorial' ? { ...state, phase: 'active' } : state; }
export function trialChallenge(state: TrialState): TrialChallenge | undefined {
  if (state.taskIndex >= TASKS.length || state.phase === 'confirmed') return undefined;
  const task = TASKS[state.taskIndex];
  const id = `trial:${state.seed}:${state.position}:${state.attempt}:${task}`;
  const first = random01(trialDomainSeed(state.seed, 'challenge', id, 0));
  const second = random01(trialDomainSeed(state.seed, 'challenge', id, 1));
  const third = random01(trialDomainSeed(state.seed, 'challenge', id, 2));
  return { id, task, attempt: state.attempt, target: .18 + first * .64, lane: Math.min(2, Math.floor(second * 3)) as 0 | 1 | 2, power: .35 + third * .5, ...trialRules[state.position][task] };
}
export function scoreTrialAction(challenge: TrialChallenge, position: Position, action: TrialAction): number {
  if (challenge.task !== action.task) throw new Error('Ação não pertence à prova atual');
  assertInput(action.timing, 0, 1);
  const distance = Math.abs(action.timing - challenge.target);
  if (action.task === 'control') return boundedScore(100 - distance * (position === 'GOL' ? 220 : 240));
  if (action.task === 'pass') { assertInput(action.lane, 0, 2); if (!Number.isInteger(action.lane)) throw new Error('Faixa de passe inválida'); return boundedScore(100 - Math.abs(action.lane - challenge.lane) * (position === 'MEI' ? 32 : 36) - distance * 150); }
  assertInput(action.sector, 0, 2); assertInput(action.power, 0, 1);
  if (!Number.isInteger(action.sector)) throw new Error('Setor de chute inválido');
  if (position === 'GOL') return boundedScore(100 - Math.abs(action.sector - challenge.lane) * 40 - distance * 120);
  return boundedScore(100 - Math.abs(action.sector - challenge.lane) * (position === 'ATA' ? 30 : 33) - Math.abs(action.power - challenge.power) * 55 - distance * 100);
}
export function practiceTrialAction(state: TrialState, action: TrialAction): number {
  const challenge = trialChallenge(state);
  if (!challenge) throw new Error('Peneira sem prova ativa');
  return scoreTrialAction(challenge, state.position, action);
}
/** O mesmo actionId e a mesma etapa não pontuam duas vezes após clique duplo/reload. */
export function submitTrialAction(state: TrialState, action: TrialAction): TrialState {
  if (state.processedActionIds.includes(action.actionId)) return state;
  if (state.phase !== 'active') throw new Error('Peneira não está em jogo');
  if (!action.actionId || action.actionId.length > 120) throw new Error('Ação sem ID estável');
  const challenge = trialChallenge(state);
  if (!challenge) throw new Error('Peneira concluída');
  const score = scoreTrialAction(challenge, state.position, action);
  const scores = { ...state.scores, [challenge.task]: score };
  const taskIndex = state.taskIndex + 1;
  if (taskIndex < TASKS.length) return { ...state, taskIndex, scores, processedActionIds: [...state.processedActionIds, action.actionId] };
  const full = scores as TrialQualities;
  return { ...state, taskIndex, scores: full, attempts: [...state.attempts, full], phase: 'review', processedActionIds: [...state.processedActionIds, action.actionId] };
}
export function retryTrial(state: TrialState): TrialState {
  if (state.phase !== 'review' || state.attempt !== 1 || state.attempts.length !== 1) return state;
  return { ...state, phase: 'tutorial', attempt: 2, taskIndex: 0, scores: {} };
}
export function confirmTrial(state: TrialState): TrialState {
  if (state.phase === 'confirmed') return state;
  if (state.phase !== 'review' || state.attempts.length === 0) throw new Error('Conclua a peneira antes de confirmar');
  return { ...state, phase: 'confirmed' };
}
export function bestCompletedTrial(state: TrialState) {
  if (state.attempts.length === 0) throw new Error('Nenhuma peneira concluída');
  return bestTrial(state.attempts[0], state.attempts[1]);
}
/** A fronteira de persistência rejeita corrupção sem inventar uma tentativa concluída. */
export function parseTrialState(raw: string): TrialState {
  const value = JSON.parse(raw) as TrialState;
  const validQualities = (qualities: TrialQualities) => !!qualities && ['pass', 'shot', 'control'].every((key) => Number.isInteger(qualities[key as TrialTask]) && qualities[key as TrialTask] >= 0 && qualities[key as TrialTask] <= 100);
  const scores = value?.scores;
  if (value?.version !== 1 || !Number.isInteger(value.seed) || !trialRules[value.position] || !['tutorial', 'active', 'review', 'confirmed'].includes(value.phase) || ![1, 2].includes(value.attempt) || !Number.isInteger(value.taskIndex) || value.taskIndex < 0 || value.taskIndex > 3 || !scores || typeof scores !== 'object' || !Array.isArray(value.attempts) || value.attempts.length > 2 || !value.attempts.every(validQualities) || !Array.isArray(value.processedActionIds) || value.processedActionIds.some((id) => typeof id !== 'string' || !id || id.length > 120) || new Set(value.processedActionIds).size !== value.processedActionIds.length) throw new Error('Save da peneira incompatível');
  const done = value.phase === 'review' || value.phase === 'confirmed';
  const expectedAttempts = done ? value.attempt : value.attempt - 1;
  const expectedActions = done ? value.attempt * 3 : (value.attempt - 1) * 3 + value.taskIndex;
  if (value.attempts.length !== expectedAttempts || value.processedActionIds.length !== expectedActions || (done && value.taskIndex !== 3) || (!done && value.taskIndex >= 3) || (value.phase === 'tutorial' && value.taskIndex !== 0)) throw new Error('Save da peneira incompatível');
  for (const [key, score] of Object.entries(scores)) if (!TASKS.includes(key as TrialTask) || !Number.isInteger(score) || (score ?? -1) < 0 || (score ?? 101) > 100) throw new Error('Save da peneira incompatível');
  if (Object.keys(scores).length !== (done ? 3 : value.taskIndex)) throw new Error('Save da peneira incompatível');
  return value;
}

const V2_CORE: Record<Position, Partial<Attributes>> = {
  ATA: { finalizacao: 52, velocidade: 55, forca: 50, lideranca: 40, fisico: 60 },
  MEI: { passe: 54, drible: 53, velocidade: 55, lideranca: 43, fisico: 60 },
  GOL: { reflexo: 54, elasticidade: 55, posicionamento: 53, saida: 51, lideranca: 40, fisico: 60 },
};
const TECHNICAL_KEYS: Record<Position, AttributeKey[]> = {
  ATA: ['finalizacao', 'velocidade', 'forca', 'lideranca'],
  MEI: ['passe', 'drible', 'velocidade', 'lideranca'],
  GOL: ['reflexo', 'elasticidade', 'posicionamento', 'saida'],
};
const PROFILE_DELTAS: Record<TrialProfile, Partial<Attributes>> = {
  equilibrado: {}, matador: { finalizacao: 4, velocidade: -2 }, arrancador: { velocidade: 4, forca: -2 }, coletivo: { lideranca: 4, finalizacao: -2 },
  armador: { passe: 4, finalizacao: -2 }, condutor: { drible: 4, lideranca: -2 }, organizador: { lideranca: 4, velocidade: -2 },
  reflexos: { reflexo: 4, saida: -2 }, antecipador: { posicionamento: 4, elasticidade: -2 }, comandante: { lideranca: 4, reflexo: -2 },
};
/** POT v2 usa `forca` como proxy de potência; `fisico` segue resistência/condição e nunca recebe o bônus técnico. */
export function youthAttributes(position: Position, profile: TrialProfile, technicalBonus: number, mode: 'normal' | 'generational' = 'normal', baseline?: Attributes): Attributes {
  if (!trialProfiles[position]?.some((entry) => entry.id === profile)) throw new Error('Perfil incompatível com a posição');
  if (!Number.isInteger(technicalBonus) || technicalBonus < 0 || technicalBonus > 5) throw new Error('Bônus técnico inválido');
  const current = baseline ?? baseAttributes();
  const attributes = { ...current };
  for (const [key, value] of Object.entries(V2_CORE[position])) {
    const attribute = key as AttributeKey;
    attributes[attribute] = mode === 'generational' ? Math.max(current[attribute], value ?? 1) : value ?? current[attribute];
  }
  for (const key of TECHNICAL_KEYS[position]) attributes[key] = clamp(attributes[key] + technicalBonus, 1, 99);
  for (const [key, delta] of Object.entries(PROFILE_DELTAS[profile])) {
    const attribute = key as AttributeKey;
    attributes[attribute] = clamp(attributes[attribute] + (delta ?? 0), 1, 99);
  }
  return attributes;
}
/** Referência da proposta v2. O OVR jogável continua sendo o cálculo por posição de `game/overall.ts`. */
export function proposedAttackerTechnicalOvr(attributes: Attributes) {
  return Math.round(.40 * attributes.finalizacao + .25 * attributes.velocidade + .20 * attributes.forca + .15 * attributes.lideranca);
}
export function buildYouthRecord(input: {
  careerSeed: number; playerId: string; clubId: string; position: Position; qualities: TrialQualities; clubPotential: number; youthTrophies: YouthTrophyCandidate[];
}): YouthRecord {
  if (!input.playerId || !input.clubId || !Number.isInteger(input.careerSeed)) throw new Error('Identidade da base inválida');
  assertInput(input.clubPotential, 0, 100);
  if (!Number.isInteger(input.clubPotential)) throw new Error('Potencial da base inválido');
  const score = trialScore(input.qualities);
  const band = promotionBand(score);
  const youthSeasons = band.age - 14;
  const bonusDraw = random01(trialDomainSeed(input.careerSeed, 'youth-trophies', input.playerId, 0));
  const requestedTrophies = clamp(Math.floor(score / 35) + (bonusDraw < input.clubPotential / 200 ? 1 : 0), 0, 3);
  const eligible = [...new Map(input.youthTrophies.filter((entry) => entry.eligible && entry.id && entry.title).map((entry) => [entry.id, entry])).values()]
    .sort((a, b) => trialDomainSeed(input.careerSeed, 'youth-trophy-order', `${input.playerId}:${a.id}`) - trialDomainSeed(input.careerSeed, 'youth-trophy-order', `${input.playerId}:${b.id}`));
  const trophies = eligible.slice(0, requestedTrophies).map((entry) => ({ id: `youth:${input.playerId}:${entry.id}`, competitionId: entry.id, title: entry.title }));
  const goalDraw = random01(trialDomainSeed(input.careerSeed, 'youth-goals', input.playerId, 0));
  const youthGoals = input.position === 'GOL' ? 0 : Math.round(youthSeasons * (input.position === 'ATA' ? 1.1 : .45) * score / 30 + goalDraw * (input.position === 'ATA' ? 3 : 2));
  return { version: 1, id: `youth:${input.playerId}`, playerId: input.playerId, clubId: input.clubId, position: input.position, qualities: { ...input.qualities }, score,
    promotionAge: band.age, technicalBonus: band.technicalBonus, fameBonus: band.fameBonus, narrativeTier: band.label, youthSeasons, youthGoals, trophies, initialFame: Math.min(14, 5 + band.fameBonus + trophies.length), clubPotential: input.clubPotential };
}
export function parseYouthRecord(value: unknown): YouthRecord {
  if (!value || typeof value !== 'object') throw new Error('História da base incompatível');
  const record = value as YouthRecord;
  if (record.version !== 1 || !record.playerId || !record.clubId || record.id !== `youth:${record.playerId}` || !trialRules[record.position] || !record.qualities || !Number.isInteger(record.clubPotential) || record.clubPotential < 0 || record.clubPotential > 100 || !Number.isInteger(record.youthGoals) || record.youthGoals < 0 || !Array.isArray(record.trophies) || record.trophies.length > 3) throw new Error('História da base incompatível');
  let score: number;
  try { score = trialScore(record.qualities); } catch { throw new Error('História da base incompatível'); }
  const band = promotionBand(score);
  if (record.score !== score || record.promotionAge !== band.age || record.technicalBonus !== band.technicalBonus || record.fameBonus !== band.fameBonus || record.narrativeTier !== band.label || record.youthSeasons !== band.age - 14 || record.initialFame !== Math.min(14, 5 + band.fameBonus + record.trophies.length) || (record.position === 'GOL' && record.youthGoals !== 0)) throw new Error('História da base incompatível');
  const ids = new Set<string>();
  for (const trophy of record.trophies) {
    if (!trophy || typeof trophy.title !== 'string' || !trophy.title || typeof trophy.competitionId !== 'string' || !trophy.competitionId || trophy.id !== `youth:${record.playerId}:${trophy.competitionId}` || ids.has(trophy.id)) throw new Error('História da base incompatível');
    ids.add(trophy.id);
  }
  return record;
}

export const debutMomentDate = (season: number) => `${season}-03-01`;
