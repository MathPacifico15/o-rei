import { z } from 'zod';
import type { CareerState, Player } from './types';
import type { CareerFlow } from './persistence';
import { shopProducts } from './economy';

export const VNEXT_VERSION = 9 as const;
const id = z.string().min(1);
const money = z.number().finite().nonnegative();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}, 'Data civil inválida');
const pendingResult = z.object({ version: z.literal(1), won: z.boolean(), goalsFor: z.number().int().min(0), goalsAgainst: z.number().int().min(0) });
const event = z.object({ id, templateId: id, date, seed: z.number().int(), status: z.enum(['pending', 'resolved']), choices: z.array(z.object({ id, walletDelta: z.number().finite().optional() })).min(1), result: z.object({ version: z.literal(1), choiceId: id }).optional() });
const fixture = z.object({ id, editionId: id, homeId: id, awayId: id, date, homeGoals: z.number().int().min(0), awayGoals: z.number().int().min(0), status: z.enum(['scheduled', 'active', 'complete']) });
const moment = z.object({ id, fixtureId: id.optional(), clubId: id.optional(), date, seed: z.number().int(), status: z.enum(['pending', 'resolved']), scoreSnapshot: z.object({ home: z.number().int().min(0), away: z.number().int().min(0) }).optional(), reward: money.optional(), result: pendingResult.optional(), legacyUnknown: z.boolean().optional() });
const walletEntry = z.object({ id, date, kind: id, amount: z.number().finite(), balanceAfter: money, sourceId: id });
const legacyCareerSchema = z.custom<CareerState>((value) => !!value && typeof value === 'object');
const playerSchema = z.custom<Player>((value) => {
  if (!value || typeof value !== 'object') return false;
  const player = value as Player;
  return typeof player.id === 'string' && player.id.length > 0 && typeof player.clubId === 'string' && player.clubId.length > 0
    && ['ATA', 'MEI', 'GOL'].includes(player.position) && !!player.attributes
    && Object.values(player.attributes).length === 12
    && Object.values(player.attributes).every((attribute) => Number.isFinite(attribute) && attribute >= 0 && attribute <= 100);
});
export const careerVNextSchema = z.object({
  careerId: id, schemaVersion: z.literal(VNEXT_VERSION), seed: z.number().int(), date,
  seasonId: id, phase: z.enum(['preseason', 'inSeason', 'decision', 'summary', 'retired']),
  player: playerSchema,
  seasons: z.array(z.object({ id, year: z.number().int(), closed: z.boolean() })),
  competitionEditions: z.array(z.object({ id, competitionId: id, seasonId: id, status: z.enum(['scheduled', 'active', 'complete']), winnerId: id.optional(), legacyUnknown: z.boolean().optional() })),
  fixtures: z.array(fixture), matchMoments: z.array(moment),
  relationships: z.array(z.object({ id, npcId: id, stage: id })),
  children: z.array(z.object({ id, name: id, birthDate: date })),
  eventQueue: z.array(event), walletLedger: z.array(walletEntry),
  emotionalEffects: z.array(z.object({ id, mood: id, startsAt: date, endsAt: date })),
  personality: z.record(z.string(), z.number().min(0).max(100)),
  publicImage: z.object({ followers: z.number().int().nonnegative(), trust: z.number().min(0).max(100) }),
  clubStints: z.array(z.object({ id, clubId: id, startedAt: date, endedAt: date.optional(), legacyUnknown: z.boolean().optional() })),
  trophies: z.array(z.object({ id, editionId: id, winnerId: id, legacyUnknown: z.boolean().optional() })),
  rewardsLedger: z.array(z.object({ id, sourceId: id, kind: id, amount: z.number().finite() })),
  rngCounters: z.record(z.string(), z.number().int().nonnegative()),
  processedCommandIds: z.array(id), wallet: money,
  currentContract: z.object({ clubId: id, monthlySalary: money }),
  subscriptions: z.array(z.object({ id, monthlyCost: money, active: z.boolean() })),
  ownedItems: z.array(id), bets: z.array(z.object({ id, seasonId: id, stake: money, outcome: z.enum(['red', 'black']), winning: z.boolean(), seed: z.number().int() })),
  legacy: z.object({ career: legacyCareerSchema, flow: z.custom<CareerFlow>().optional(), sourceVersion: z.number().int().min(6).max(8) }).optional(),
  legacyUnknown: z.array(id),
});
export type CareerVNext = z.infer<typeof careerVNextSchema>;
export type MatchMomentResult = z.infer<typeof pendingResult>;
export type EventResult = z.infer<typeof event.shape.result>;

function hash(input: string): number {
  let value = 2166136261;
  for (let index = 0; index < input.length; index++) { value ^= input.charCodeAt(index); value = Math.imul(value, 16777619); }
  return value >>> 0;
}
export function domainSeed(careerSeed: number, seasonId: string, domain: string, entityId: string, drawIndex: number) {
  return hash(`${careerSeed}|${seasonId}|${domain}|${entityId}|${drawIndex}`);
}
export function migrateLegacyCareer(career: CareerState, flow?: CareerFlow, sourceVersion = 8): CareerVNext {
  const dated = career.datedSeason;
  const activeYear = flow?.lastResult?.season ?? career.season;
  const seasonId = dated?.calendar.season.id ?? `season:${activeYear}`;
  const careerId = `career:${hash(`${career.seed}|${career.player.id}|${career.originCountry}`)}`;
  const legacyFinal = flow?.lastResult?.cupFinal;
  const pendingId = legacyFinal ? legacyFinal.decisionId ?? `legacy-final:${career.season}:${legacyFinal.competitionId}:${legacyFinal.campaignMatchIndex ?? 0}` : undefined;
  // A dated fixture is also represented in the legacy UI's lastResult and
  // activeGame. Preserve that flow in legacy, but migrate its decision once.
  const sameDatedDecision = !!dated?.pendingMoment && dated.pendingFixtureId === pendingId;
  const pendingFinal = pendingId && flow?.activeGame && !sameDatedDecision
    ? [{ id: pendingId, date: `${activeYear}-12-31`, seed: domainSeed(career.seed, seasonId, 'moment', pendingId, 0), status: 'pending' as const, legacyUnknown: true }]
    : [];
  const editions = dated?.calendar.editions.map((edition) => ({ id: edition.id, competitionId: edition.competitionId,
    seasonId: edition.seasonId, status: edition.status, winnerId: edition.winnerId })) ?? [];
  const fixtures = dated?.calendar.editions.flatMap((edition) => edition.fixtures.map((item) => ({
    id: item.id, editionId: item.editionId, homeId: item.homeId, awayId: item.awayId, date: item.date,
    homeGoals: item.score?.home ?? (dated.pendingMoment?.fixtureId === item.id ? dated.pendingMoment.score.home : 0),
    awayGoals: item.score?.away ?? (dated.pendingMoment?.fixtureId === item.id ? dated.pendingMoment.score.away : 0),
    status: item.status === 'complete' ? 'complete' as const : dated.pendingFixtureId === item.id ? 'active' as const : 'scheduled' as const,
  }))) ?? [];
  const pendingDatedMoment = dated?.pendingMoment ? [{ id: dated.pendingMoment.id, fixtureId: dated.pendingMoment.fixtureId,
    clubId: dated.pendingMoment.playerClubId, date: fixtures.find((item) => item.id === dated.pendingMoment?.fixtureId)?.date ?? dated.calendar.currentDate,
    seed: dated.pendingMoment.seed, status: 'pending' as const, scoreSnapshot: dated.pendingMoment.score }] : [];
  const knownRelationships = career.socialLife?.relationships?.items.map((item) => ({ id: item.id, npcId: item.npcId, stage: item.stage })) ?? [];
  const knownChildren = career.socialLife?.family?.children.map((child) => ({ id: child.id, name: child.name, birthDate: child.born })) ?? [];
  const next: CareerVNext = {
    careerId, schemaVersion: VNEXT_VERSION, seed: career.seed, date: dated?.calendar.currentDate ?? (pendingFinal.length || flow?.event ? `${activeYear}-12-31` : `${activeYear}-01-01`), seasonId,
    phase: pendingDatedMoment.length || pendingFinal.length || flow?.event || dated?.pendingEventId ? 'decision' : dated ? 'inSeason' : 'summary', player: structuredClone(career.player),
    seasons: [{ id: seasonId, year: activeYear, closed: false }], competitionEditions: editions, fixtures, matchMoments: [...pendingDatedMoment, ...pendingFinal],
    relationships: knownRelationships, children: knownChildren, eventQueue: (flow?.event ? [flow.event, ...flow.eventQueue] : flow?.eventQueue ?? []).map((item, index) => ({ id: `legacy-event:${activeYear}:${index}:${item.id}`, templateId: item.id, date: dated?.calendar.currentDate ?? `${activeYear}-12-31`, seed: domainSeed(career.seed, seasonId, 'event', item.id, index), status: 'pending', choices: item.choices.map((_, choiceIndex) => ({ id: String(choiceIndex) })) })),
    walletLedger: [], emotionalEffects: [], personality: {}, publicImage: { followers: 0, trust: 50 },
    clubStints: dated?.clubStints.map((stint) => ({ id: stint.id, clubId: stint.clubId, startedAt: stint.start, endedAt: stint.end }))
      ?? [{ id: `legacy-stint:${career.player.clubId}:${activeYear}`, clubId: career.player.clubId, startedAt: `${activeYear}-01-01`, legacyUnknown: true }],
    trophies: [], rewardsLedger: [], rngCounters: {}, processedCommandIds: [], wallet: career.balance, currentContract: { clubId: career.contract.clubId, monthlySalary: career.contract.monthlySalary }, subscriptions: [], ownedItems: [...career.shop.ownedPermanent], bets: [],
    legacy: { career: structuredClone(career), flow: flow ? structuredClone(flow) : undefined, sourceVersion },
    legacyUnknown: ['historicalFixtures', 'historicalWalletEntries', 'youthTitles', 'monthlyTransactions', 'historicalCompetitionEditions',
      ...(!career.socialLife?.relationships ? ['relationships'] : []), ...(!career.socialLife?.family ? ['children'] : [])],
  };
  assertCareerVNext(next);
  return next;
}

export type VNextCommand =
  | { type: 'ADVANCE_TO_NEXT_EVENT'; commandId: string; nextDate: string }
  | { type: 'RESOLVE_EVENT'; commandId: string; eventId: string; choiceId: string }
  | { type: 'COMPLETE_MOMENT'; commandId: string; momentId: string; result: MatchMomentResult }
  | { type: 'BUY_ITEM'; commandId: string; itemId: string; price: number }
  | { type: 'PAY_MONTH'; commandId: string; monthId: string }
  | { type: 'TRANSFER'; commandId: string; clubId: string; date: string }
  | { type: 'PLACE_BET'; commandId: string; betId: string; stake: number; outcome: 'red' | 'black' }
  | { type: 'CLOSE_SEASON'; commandId: string; nextSeasonId: string; nextDate: string };

function unique(items: Array<{ id: string }>) { return new Set(items.map((item) => item.id)).size === items.length; }
export function assertCareerVNext(value: unknown): asserts value is CareerVNext {
  const parsed = careerVNextSchema.parse(value);
  for (const [items, label] of [[parsed.seasons, 'season'], [parsed.competitionEditions, 'edition'], [parsed.fixtures, 'fixture'], [parsed.matchMoments, 'moment'], [parsed.eventQueue, 'event'], [parsed.walletLedger, 'wallet'], [parsed.rewardsLedger, 'reward'], [parsed.clubStints, 'stint'], [parsed.trophies, 'trophy'], [parsed.bets, 'bet']] as const) {
    if (!unique(items)) throw new Error(`ID duplicado: ${label}`);
  }
  if (new Set(parsed.processedCommandIds).size !== parsed.processedCommandIds.length) throw new Error('Comando duplicado');
  if (new Set(parsed.trophies.map((item) => item.editionId)).size !== parsed.trophies.length) throw new Error('Edição com dois campeões');
  if (new Set(parsed.ownedItems).size !== parsed.ownedItems.length) throw new Error('Item duplicado');
  if (parsed.walletLedger.length && parsed.walletLedger.at(-1)?.balanceAfter !== parsed.wallet) throw new Error('Carteira divergente');
  for (const item of parsed.matchMoments) if (item.fixtureId && !parsed.fixtures.some((fixture) => fixture.id === item.fixtureId && (!item.clubId || [fixture.homeId, fixture.awayId].includes(item.clubId)))) throw new Error('Momento sem partida ou clube participante');
  for (const fixture of parsed.fixtures) if (!parsed.competitionEditions.some((edition) => edition.id === fixture.editionId)) throw new Error('Partida sem edição');
}

export function reduceCareerVNext(current: CareerVNext, command: VNextCommand): CareerVNext {
  assertCareerVNext(current);
  if (!command.commandId) throw new Error('commandId obrigatório');
  if (current.processedCommandIds.includes(command.commandId)) return current;
  if (current.phase === 'retired') throw new Error('Carreira encerrada');
  const next: CareerVNext = structuredClone(current);
  const debit = (amount: number, kind: string, sourceId: string) => {
    if (!Number.isFinite(amount) || next.wallet + amount < 0) throw new Error('Saldo insuficiente ou valor inválido');
    next.wallet += amount;
    next.walletLedger.push({ id: `wallet:${command.commandId}:${next.walletLedger.length}`, date: next.date, kind, amount, balanceAfter: next.wallet, sourceId });
  };
  switch (command.type) {
    case 'ADVANCE_TO_NEXT_EVENT':
      if (next.eventQueue.some((item) => item.status === 'pending' && item.date <= command.nextDate) || next.matchMoments.some((item) => item.status === 'pending' && item.date <= command.nextDate)) throw new Error('Decisão pendente');
      if (command.nextDate < next.date) throw new Error('Data retroativa');
      next.date = command.nextDate;
      break;
    case 'RESOLVE_EVENT': {
      const item = next.eventQueue.find((entry) => entry.id === command.eventId && entry.status === 'pending');
      const choice = item?.choices.find((entry) => entry.id === command.choiceId);
      if (!item || !choice) throw new Error('Escolha indisponível');
      item.status = 'resolved'; item.result = { version: 1, choiceId: command.choiceId };
      if (choice.walletDelta) debit(choice.walletDelta, 'event', item.id);
      break;
    }
    case 'COMPLETE_MOMENT': {
      const item = next.matchMoments.find((entry) => entry.id === command.momentId && entry.status === 'pending');
      if (!item) throw new Error('Momento indisponível');
      const result = pendingResult.parse(command.result);
      if (result.goalsFor < result.goalsAgainst && result.won) throw new Error('Vitória incompatível com o placar');
      if (item.fixtureId) {
        const fixture = next.fixtures.find((entry) => entry.id === item.fixtureId)!;
        if (!item.scoreSnapshot || fixture.homeGoals !== item.scoreSnapshot.home || fixture.awayGoals !== item.scoreSnapshot.away) throw new Error('Placar alterado após a abertura');
        const away = item.clubId === fixture.awayId;
        fixture.homeGoals += away ? result.goalsAgainst : result.goalsFor;
        fixture.awayGoals += away ? result.goalsFor : result.goalsAgainst;
      }
      item.result = result; item.status = 'resolved';
      if (item.reward) { debit(item.reward, 'moment', item.id); next.rewardsLedger.push({ id: `reward:${item.id}`, sourceId: item.id, kind: 'moment', amount: item.reward }); }
      break;
    }
    case 'BUY_ITEM':
      if (next.ownedItems.includes(command.itemId)) throw new Error('Item já adquirido');
      if (!shopProducts.some((product) => product.id === command.itemId && product.price === command.price)) throw new Error('Preço ou produto inválido');
      debit(-command.price, 'purchase', command.itemId); next.ownedItems.push(command.itemId);
      break;
    case 'PAY_MONTH':
      if (next.walletLedger.some((entry) => entry.sourceId === command.monthId && entry.kind === 'salary')) throw new Error('Mês já pago');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(command.monthId)) throw new Error('Mês inválido');
      debit(next.currentContract.monthlySalary, 'salary', command.monthId);
      for (const subscription of next.subscriptions.filter((entry) => entry.active)) debit(-subscription.monthlyCost, 'recurring', command.monthId);
      break;
    case 'TRANSFER': {
      if (!command.clubId || command.date < next.date) throw new Error('Transferência inválida');
      const acceptedOffer = next.legacy?.career.pendingTransfer;
      if (acceptedOffer?.clubId !== command.clubId) throw new Error('Oferta de transferência não confirmada');
      const active = next.clubStints.at(-1);
      if (active?.clubId === command.clubId) throw new Error('Clube atual');
      if (active) active.endedAt = command.date;
      next.clubStints.push({ id: `stint:${command.commandId}`, clubId: command.clubId, startedAt: command.date });
      next.player.clubId = command.clubId;
      next.player.salary = acceptedOffer.monthlySalary;
      next.currentContract = { clubId: command.clubId, monthlySalary: acceptedOffer.monthlySalary };
      if (next.legacy) next.legacy.career.pendingTransfer = undefined;
      break;
    }
    case 'PLACE_BET': {
      if (next.player.age < 18 || next.bets.some((entry) => entry.id === command.betId) || command.stake < 1 || command.stake > 10_000 || command.stake > next.wallet * 0.02 || next.bets.filter((entry) => entry.seasonId === next.seasonId).length >= 5) throw new Error('Aposta inválida');
      const drawIndex = next.rngCounters.casino ?? 0;
      const seed = domainSeed(next.seed, next.seasonId, 'casino', command.betId, drawIndex);
      next.rngCounters.casino = drawIndex + 1;
      const number = seed % 37;
      const red = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
      const winning = number !== 0 && (red.has(number) ? 'red' : 'black') === command.outcome;
      debit(-command.stake, 'bet', command.betId);
      if (winning) debit(command.stake * 2, 'betWin', command.betId);
      next.bets.push({ id: command.betId, seasonId: next.seasonId, stake: command.stake, outcome: command.outcome, winning, seed });
      break;
    }
    case 'CLOSE_SEASON':
      if (next.eventQueue.some((item) => item.status === 'pending') || next.matchMoments.some((item) => item.status === 'pending')) throw new Error('Decisões pendentes');
      if (command.nextDate <= next.date || next.seasons.some((item) => item.id === command.nextSeasonId)) throw new Error('Temporada inválida');
      next.seasons.at(-1)!.closed = true; next.seasons.push({ id: command.nextSeasonId, year: Number(command.nextDate.slice(0, 4)), closed: false });
      next.date = command.nextDate; next.seasonId = command.nextSeasonId; next.phase = 'preseason';
      break;
  }
  next.processedCommandIds.push(command.commandId);
  assertCareerVNext(next);
  return next;
}
