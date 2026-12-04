import type { CareerState } from './types';
import { domainSeed } from './vnext';
import { recordCareerMentalEvent } from './career-mental';
import { postWallet, validateWallet, walletDate } from './wallet';
import { salaryAt } from './shop-rules';

export type RouletteChoice = 'red' | 'black';
export interface RouletteBet {
  betId: string; date: string; season: number; stake: number; choice: RouletteChoice;
  outcome: number; seed: number; ledgerDebitId: string; ledgerCreditId?: string;
  status: 'pending' | 'settled';
}
export const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const rouletteColor = (outcome: number) => outcome === 0 ? 'zero' : RED_NUMBERS.has(outcome) ? 'red' : 'black';
export const rouletteLimit = (state: CareerState) => Math.min(10_000, Math.floor(state.balance * .02));
export const rouletteSpins = (state: CareerState) => (state.rouletteBets ?? []).filter((bet) => bet.season === state.season).length;
const rouletteSeed = (state: CareerState, season: number, betId: string) =>
  domainSeed(state.seed, `season:${season}`, 'virtual-roulette', betId, 0);
function rouletteOutcome(seed: number) {
  const bound = Math.floor(0x100000000 / 37) * 37;
  let draw = seed;
  for (let index = 1; draw >= bound; index++) draw = domainSeed(seed, 'roulette', 'rejection', 'wheel', index);
  return draw % 37;
}

export function placeRouletteBet(state: CareerState, stake: number, choice: RouletteChoice, betId: string): CareerState {
  const bets = state.rouletteBets ?? [];
  const previous = bets.find((item) => item.betId === betId);
  if (previous) {
    if (previous.stake !== stake || previous.choice !== choice) throw Error('Aposta já registrada.');
    return state;
  }
  if (state.player.age < 18 || !betId || !['red', 'black'].includes(choice)) throw Error('Rodada indisponível.');
  if (bets.some((bet) => bet.status === 'pending')) throw Error('Uma rodada já está em andamento.');
  if (rouletteSpins(state) >= 5) throw Error('Limite de cinco rodadas por temporada.');
  if (!Number.isInteger(stake) || stake < 1 || stake > rouletteLimit(state)) throw Error('Valor fora do limite da rodada.');
  const date = walletDate(state);
  const seed = rouletteSeed(state, state.season, betId);
  const ledgerDebitId = `roulette-debit:${betId}`;
  const next = postWallet(state, { id: ledgerDebitId, sourceId: betId, date, amount: -stake, kind: 'roulette-stake' });
  return { ...next, rouletteBets: [...bets, { betId, date, season: state.season, stake, choice, seed,
    outcome: rouletteOutcome(seed), ledgerDebitId, status: 'pending' }] };
}

export function settleRouletteBet(state: CareerState, betId: string): CareerState {
  const bet = state.rouletteBets?.find((item) => item.betId === betId);
  if (!bet || bet.status === 'settled') return state;
  const won = rouletteColor(bet.outcome) === bet.choice;
  const ledgerCreditId = won ? `roulette-credit:${betId}` : undefined;
  const next = ledgerCreditId ? postWallet(state, { id: ledgerCreditId, sourceId: betId,
    date: walletDate(state), amount: bet.stake * 2, kind: 'roulette-payout' }) : state;
  return { ...next, rouletteBets: state.rouletteBets!.map((item) =>
    item === bet ? { ...item, status: 'settled', ledgerCreditId } : item) };
}

export function validateLeisure(state: CareerState) {
  validateWallet(state);
  const entries = new Map((state.walletEntries ?? []).map((item) => [item.id, item]));
  const ids = new Set<string>();
  const seasons = new Map<number, number>();
  let pending = 0;
  for (const bet of state.rouletteBets ?? []) {
    const debit = entries.get(bet.ledgerDebitId);
    const credit = bet.ledgerCreditId && entries.get(bet.ledgerCreditId);
    const count = (seasons.get(bet.season) ?? 0) + 1;
    const won = rouletteColor(bet.outcome) === bet.choice;
    const expectedSeed = rouletteSeed(state, bet.season, bet.betId);
    if (!bet.betId || ids.has(bet.betId) || !Number.isInteger(bet.stake) || bet.stake < 1 || bet.stake > 10_000
      || !['red', 'black'].includes(bet.choice) || !['pending', 'settled'].includes(bet.status)
      || bet.seed !== expectedSeed || bet.outcome !== rouletteOutcome(expectedSeed)
      || debit?.sourceId !== bet.betId || debit.kind !== 'roulette-stake' || debit.amount !== -bet.stake || debit.date !== bet.date
      || count > 5 || (bet.status === 'pending' && ++pending > 1)
      || (bet.status === 'settled' && won
        ? !credit || credit.sourceId !== bet.betId || credit.kind !== 'roulette-payout' || credit.amount !== bet.stake * 2
        : bet.ledgerCreditId)) throw Error('Rodada divergente do extrato.');
    ids.add(bet.betId);
    seasons.set(bet.season, count);
  }
  const outingIds = new Set<string>();
  let previous: Outing | undefined;
  let pendingOutings = 0;
  for (const outing of state.outings ?? []) {
    const debit = outing.price ? entries.get(outing.id) : undefined;
    if (!outing.id || outingIds.has(outing.id) || !['nightclub', 'friends'].includes(outing.kind)
      || !['pending', 'complete'].includes(outing.status) || (outing.status === 'pending' && ++pendingOutings > 1)
      || (outing.status === 'complete' && (!Number.isInteger(outing.hits) || outing.hits! < 0 || outing.hits! > RHYTHM_BEATS))
      || !Number.isFinite(Date.parse(outing.date)) || (previous && dayDistance(previous.date, outing.date) < 90)
      || (outing.kind === 'nightclub' && (outing.price < 100 || debit?.sourceId !== outing.id || debit.amount !== -outing.price))
      || (outing.kind === 'friends' && outing.price !== 0)) throw Error('Saída divergente do extrato.');
    outingIds.add(outing.id);
    previous = outing;
  }
}

export type OutingKind = 'nightclub' | 'friends';
export interface Outing {
  id: string; date: string; season: number; kind: OutingKind; price: number;
  status: 'pending' | 'complete'; late: boolean; warning?: string; hits?: number;
}
export const RHYTHM_BEATS = 15;
const dayDistance = (first: string, second: string) => (Date.parse(second) - Date.parse(first)) / 86_400_000;
export const nightclubPrice = (state: CareerState) => Math.max(100, Math.round(salaryAt(state, walletDate(state)) * .02));
export const seasonOutings = (state: CareerState) => (state.outings ?? []).filter((outing) => outing.season === state.season);
export function outingHappiness(state: CareerState, outing: Outing, hits: number) {
  const first = state.outings?.find((item) => item.season === outing.season);
  return Math.round((first?.id === outing.id ? 5 : 2) * hits / RHYTHM_BEATS);
}
export function outingBlock(state: CareerState, kind: OutingKind) {
  if (kind === 'nightclub' && state.player.age < 18) return 'Disponível a partir dos 18 anos do atleta.';
  if (kind === 'nightclub' && state.hideNightclub) return 'Saídas noturnas estão ocultas nas preferências.';
  if (state.outings?.some((item) => item.status === 'pending')) return 'Conclua a atividade em andamento.';
  if (seasonOutings(state).length >= 2) return 'Duas saídas já usadas nesta temporada.';
  const previous = state.outings?.at(-1);
  if (previous && dayDistance(previous.date, walletDate(state)) < 90) return 'A próxima saída exige um intervalo de 90 dias.';
  if (kind === 'nightclub' && state.balance < nightclubPrice(state)) return 'Saldo insuficiente para a entrada.';
}

export function outingCommitment(state: CareerState) {
  const date = walletDate(state);
  const fixture = state.datedSeason?.calendar.editions.flatMap((edition) => edition.fixtures).find((item) =>
    item.status === 'scheduled' && dayDistance(date, item.date) >= 0 && dayDistance(date, item.date) <= 1
    && [item.homeId, item.awayId].includes(state.player.clubId));
  const event = state.datedSeason?.eventPlan.find((item) => item.event.mentalTemplate === 'press-obligation'
    && !item.shown && dayDistance(date, item.date) >= 0 && dayDistance(date, item.date) <= 1
    && state.mentalPublic?.obligations.some((obligation) => obligation.id === `press-obligation:${state.season}`));
  if (fixture) return `Partida marcada para ${fixture.date}.`;
  if (event) return `Compromisso de mídia marcado para ${event.date}.`;
}

export function startOuting(state: CareerState, kind: OutingKind, late = false, warningAccepted = false): CareerState {
  const block = outingBlock(state, kind);
  if (block) throw Error(block);
  const date = walletDate(state);
  const warning = late && kind === 'nightclub' ? outingCommitment(state) : undefined;
  if (warning && !warningAccepted) throw Error(warning);
  const price = kind === 'nightclub' ? nightclubPrice(state) : 0;
  const id = `outing:${state.season}:${seasonOutings(state).length + 1}`;
  const next = price ? postWallet(state, { id, sourceId: id, date, kind: 'nightclub', amount: -price }) : state;
  return { ...next, outings: [...(state.outings ?? []),
    { id, date, season: state.season, kind, price, late: late && kind === 'nightclub', warning, status: 'pending' }] };
}

export function finishOuting(state: CareerState, id: string, hits: number): CareerState {
  const outing = state.outings?.find((item) => item.id === id);
  if (!outing || outing.status === 'complete') return state;
  if (!Number.isInteger(hits) || hits < 0 || hits > RHYTHM_BEATS) throw Error('Placar inválido.');
  const date = walletDate(state);
  const today = new Date(`${date}T00:00:00Z`);
  const monthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 2, 0)).getUTCDate();
  const expires = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, Math.min(today.getUTCDate(), monthEnd))).toISOString().slice(0, 10);
  const next = recordCareerMentalEvent(state, { id, date, cause: outing.kind === 'nightclub' ? 'Noite de música' : 'Encontro com amigos',
    happinessDelta: outingHappiness(state, outing, hits), mood: { id: 'happy', durationMonths: 1, endsAt: expires } });
  const fatigue = Math.min(100, (next.player.fatigue ?? 0) + (outing.late ? 8 : 0));
  const dated = next.datedSeason;
  return { ...next, player: { ...next.player, fatigue },
    ...(dated && { datedSeason: { ...dated, monthly: { ...dated.monthly, fatigue } } }),
    outings: next.outings!.map((item) => item.id === id ? { ...item, hits, status: 'complete' } : item) };
}
