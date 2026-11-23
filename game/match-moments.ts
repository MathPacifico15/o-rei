import { domainSeed } from './vnext';
import { matchGoalRates, sampleMatchGoals, type CompetitionEdition, type Fixture, type FixtureScore } from './calendar-fixtures';

export type MomentObjective = 'scoreToEqualize' | 'scoreToWin' | 'score' | 'assist' | 'createChance' | 'protectLead';
export interface MatchMoment {
  version: 1;
  id: string;
  fixtureId: string;
  editionId: string;
  seasonId: string;
  playerId: string;
  playerClubId: string;
  position: 'ATA' | 'MEI' | 'GOL';
  mode: 'normal' | 'special3d';
  minute: number;
  score: { home: number; away: number };
  aggregate?: { home: number; away: number };
  objective: MomentObjective;
  sceneTemplateId: string;
  effectiveAttributesSnapshot: Record<string, number>;
  attemptsUsed: number;
  phase: 'pending' | 'resolved';
  seed: number;
  resolved?: MatchMomentResult;
}
export interface MatchMomentResult {
  version: 1;
  momentId: string;
  fixtureId: string;
  gameId: string;
  won: boolean;
  attemptsUsed: number;
  outcome: 'goal' | 'assist' | 'save' | 'pass' | 'miss';
  scoreAtMoment: { home: number; away: number };
  scoreDelta: { home: number; away: number };
  finalScore: FixtureScore;
  playerStats: { goals: number; assists: number; saves: number };
  scorerId?: string;
  assisterId?: string;
  completedAt: string;
  /** Exact physical input retained for safe duplicate handling; absent in older saves. */
  physicalResult?: import('./special3d').MatchMomentResult;
}
export interface MomentInput {
  fixture: Fixture;
  edition: CompetitionEdition;
  careerSeed: number;
  playerId: string;
  playerClubId: string;
  position: MatchMoment['position'];
  mode?: MatchMoment['mode'];
  effectiveAttributesSnapshot: Record<string, number>;
  strengths: Record<string, number>;
  minute?: number;
  score?: { home: number; away: number };
  objective?: MomentObjective;
  aggregate?: { home: number; away: number };
  sceneTemplateId?: string;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const roll = (seed: number, seasonId: string, domain: string, fixtureId: string, index: number) =>
  domainSeed(seed, seasonId, domain, fixtureId, index) / 0x1_0000_0000;
function momentGoals(lambda: number, seed: number, seasonId: string, domain: string, fixtureId: string,
  scoringModel: CompetitionEdition['scoringModel']): number {
  if (scoringModel === 'knockout-v2') return sampleMatchGoals(lambda, roll(seed, seasonId, domain, fixtureId, 0));
  let product = 1;
  const limit = Math.exp(-lambda);
  for (let index = 0; index < 20; index++) {
    product *= Math.max(Number.EPSILON, roll(seed, seasonId, domain, fixtureId, index));
    if (product <= limit) return index;
  }
  return 19;
}
export function matchLambdas(homeStrength: number, awayStrength: number, scoringModel?: CompetitionEdition['scoringModel']) {
  if (scoringModel) return matchGoalRates(homeStrength, awayStrength, scoringModel);
  const diff = clamp(homeStrength + 3 - (awayStrength - 3), -100, 100);
  return { home: clamp(1.25 + diff * .025, .35, 3.20), away: clamp(1.25 - diff * .025, .35, 3.20) };
}
export function chooseMomentObjective(position: MatchMoment['position'], score: { home: number; away: number }, playerHome: boolean): MomentObjective {
  if (position === 'GOL') return 'protectLead';
  const own = playerHome ? score.home : score.away;
  const other = playerHome ? score.away : score.home;
  if (own < other) return own + 1 === other ? 'scoreToEqualize' : 'createChance';
  if (own === other) return 'scoreToWin';
  return position === 'MEI' ? 'assist' : 'score';
}
export function createMatchMoment(input: MomentInput): MatchMoment {
  const { fixture, edition } = input;
  if (fixture.editionId !== edition.id || fixture.status !== 'scheduled' || ![fixture.homeId, fixture.awayId].includes(input.playerClubId)) throw new Error('Momento fora da partida');
  if (!input.playerId || !Number.isInteger(input.careerSeed)) throw new Error('Identidade do momento inválida');
  const minute = input.minute ?? 65 + Math.floor(roll(input.careerSeed, edition.seasonId, 'moment-minute', fixture.id, 0) * 24);
  if (!Number.isInteger(minute) || minute < 1 || minute > 90) throw new Error('Minuto inválido');
  const model = edition.scoringModel;
  const lambdas = matchLambdas(input.strengths[fixture.homeId] ?? 50, input.strengths[fixture.awayId] ?? 50, model);
  const score = input.score ?? {
    home: momentGoals(lambdas.home * minute / 90, input.careerSeed, edition.seasonId, 'moment-before-home', fixture.id, model),
    away: momentGoals(lambdas.away * minute / 90, input.careerSeed, edition.seasonId, 'moment-before-away', fixture.id, model),
  };
  if (![score.home, score.away].every((n) => Number.isInteger(n) && n >= 0)) throw new Error('Placar anterior inválido');
  const objective = input.objective ?? chooseMomentObjective(input.position, score, fixture.homeId === input.playerClubId);
  return { version: 1, id: `moment:${fixture.id}:${input.playerId}`, fixtureId: fixture.id, editionId: edition.id,
    seasonId: edition.seasonId, playerId: input.playerId, playerClubId: input.playerClubId,
    position: input.position, mode: input.mode ?? 'normal', minute, score: { ...score }, ...(input.aggregate ? { aggregate: { ...input.aggregate } } : {}),
    objective, sceneTemplateId: input.sceneTemplateId ?? (input.position === 'GOL' ? 'keeper-save' : objective === 'assist' ? 'through-pass' : 'finish'),
    effectiveAttributesSnapshot: { ...input.effectiveAttributesSnapshot }, attemptsUsed: 0,
    phase: 'pending', seed: domainSeed(input.careerSeed, edition.seasonId, 'match-moment', fixture.id, 0) };
}
export function resolveMatchMoment(moment: MatchMoment, action: { won: boolean; gameId: string; attemptsUsed?: number },
  context: { fixture: Fixture; edition: CompetitionEdition; strengths: Record<string, number> }): { moment: MatchMoment; result: MatchMomentResult; fixtureScore: FixtureScore; playerStats: MatchMomentResult['playerStats'] } {
  if (moment.phase === 'resolved' && moment.resolved) {
    if (moment.resolved.won === action.won && moment.resolved.gameId === action.gameId) return { moment, result: moment.resolved,
      fixtureScore: moment.resolved.finalScore, playerStats: moment.resolved.playerStats };
    throw new Error('Momento já concluído com outro resultado');
  }
  const { fixture, edition, strengths } = context;
  if (moment.phase !== 'pending' || moment.fixtureId !== fixture.id || moment.editionId !== edition.id || fixture.status !== 'scheduled' || !action.gameId) throw new Error('Resultado incompatível com a partida');
  const attemptsUsed = action.attemptsUsed ?? 1;
  if (!Number.isInteger(attemptsUsed) || attemptsUsed < 1 || attemptsUsed > (moment.mode === 'special3d' ? 2 : 3)) throw new Error('Tentativas inválidas');
  const homePlayer = fixture.homeId === moment.playerClubId;
  const chanceFinished = moment.objective === 'createChance'
    && roll(moment.seed, moment.seasonId, 'created-chance-finish', fixture.id, 0) < .55;
  const scored = action.won && moment.position !== 'GOL' && moment.objective !== 'protectLead'
    && (moment.objective !== 'createChance' || chanceFinished);
  const assisted = scored && ['assist', 'createChance'].includes(moment.objective);
  const goal = scored && !assisted;
  const scoreDelta = { home: scored && homePlayer ? 1 : 0, away: scored && !homePlayer ? 1 : 0 };
  const model = edition.scoringModel;
  const lambdas = matchLambdas(strengths[fixture.homeId] ?? 50, strengths[fixture.awayId] ?? 50, model);
  const remaining = (90 - moment.minute) / 90;
  const score: FixtureScore = {
    home: moment.score.home + scoreDelta.home + momentGoals(lambdas.home * remaining, moment.seed, moment.seasonId, 'moment-after-home', fixture.id, model),
    away: moment.score.away + scoreDelta.away + momentGoals(lambdas.away * remaining, moment.seed, moment.seasonId, 'moment-after-away', fixture.id, model),
  };
  if (moment.aggregate) score.aggregate = {
    home: moment.aggregate.home + score.home, away: moment.aggregate.away + score.away,
  };
  if (fixture.decisive && (score.aggregate?.home ?? score.home) === (score.aggregate?.away ?? score.away)) {
    if (edition.tiePolicy === 'extraTimeAndPenalties') {
      score.extraTime = { home: momentGoals(lambdas.home / 3, moment.seed, moment.seasonId, 'moment-extra-home', fixture.id, model),
        away: momentGoals(lambdas.away / 3, moment.seed, moment.seasonId, 'moment-extra-away', fixture.id, model) };
    }
    if (!score.extraTime || score.extraTime.home === score.extraTime.away) {
      const homeWins = roll(moment.seed, moment.seasonId, 'moment-penalties', fixture.id, 0) < .5;
      score.penalties = homeWins ? { home: 5, away: 4 } : { home: 4, away: 5 };
    }
  }
  const outcome: MatchMomentResult['outcome'] = !action.won ? 'miss' : moment.position === 'GOL' ? 'save' : assisted ? 'assist' : goal ? 'goal' : 'pass';
  const playerStats = { goals: goal ? 1 : 0, assists: assisted ? 1 : 0, saves: outcome === 'save' ? 1 : 0 };
  const result: MatchMomentResult = { version: 1, momentId: moment.id, fixtureId: fixture.id, gameId: action.gameId,
    won: action.won, attemptsUsed, outcome, scoreAtMoment: { ...moment.score }, scoreDelta, finalScore: score,
    playerStats, ...(goal ? { scorerId: moment.playerId } : {}), ...(assisted ? { assisterId: moment.playerId } : {}),
    completedAt: `${fixture.date}T23:59:00.000Z` };
  return { moment: { ...moment, attemptsUsed, phase: 'resolved', resolved: result }, result, fixtureScore: score, playerStats };
}
