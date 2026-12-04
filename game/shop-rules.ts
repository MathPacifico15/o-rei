import type { CareerState, ShopItemId } from './types';
import { postWallet, walletDate } from './wallet';

export type SubscriptionId = 'psicologo' | 'preparador' | 'publicista';
export interface ShopPurchase {
  id: string;
  itemId: ShopItemId;
  date: string;
  season: number;
  pricePaid: number | null;
  expiresOn?: string;
  usedOn?: string;
  soldOn?: string;
  replacedOn?: string;
  legacy?: boolean;
}
export interface ShopSubscription {
  id: SubscriptionId;
  openedOn: string;
  billedMonth: string;
  status: 'paid' | 'suspended' | 'canceled';
  paidThrough?: string;
}

export const subscriptionIds = ['psicologo', 'preparador', 'publicista'] as const;
export const isSubscription = (id: ShopItemId): id is SubscriptionId =>
  subscriptionIds.some((candidate) => candidate === id);
export const residences = ['apartamento', 'casa', 'mansao'] as const;
export const isResidence = (id: ShopItemId) => residences.some((candidate) => candidate === id);
export const nextShopMonth = (date: string) =>
  new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 1)).toISOString().slice(0, 10);
export const salaryAt = (state: CareerState, date: string) => {
  const segments = state.datedSeason?.monthly.salarySegments;
  return segments ? segments.findLast((item) => item.startsAt <= date && (!item.endsAt || item.endsAt >= date)
    && (!item.contractEndsAt || date < item.contractEndsAt))?.monthlySalary ?? 0
    : state.contract.seasonsRemaining > 0 ? state.contract.monthlySalary : 0;
};

const salaryPrices = {
  chuteiras: [.15, 500], fisio: [.5, 2000], psicologo: [.1, 200],
  preparador: [.12, 300], publicista: [.08, 150], ferias: [.1, 500],
} as const;
export function salaryShopPrice(state: CareerState, id: keyof typeof salaryPrices, date = walletDate(state)) {
  const [rate, minimum] = salaryPrices[id];
  return Math.max(minimum, Math.round(salaryAt(state, date) * rate));
}

export const activePurchase = (state: CareerState, id: ShopItemId, date = walletDate(state)) =>
  state.shop.purchases?.findLast((item) => !item.legacy && item.itemId === id && !item.soldOn && !item.replacedOn && !item.usedOn
    && item.date <= date && (!item.expiresOn || date < item.expiresOn));
export const activeSubscription = (state: CareerState, id: SubscriptionId, date = walletDate(state)) =>
  state.shop.subscriptions?.some((item) => item.id === id && item.openedOn <= date && item.paidThrough && date < item.paidThrough) ?? false;
export const injuryMultiplier = (state: CareerState, date = walletDate(state)) =>
  state.shop.ownedPermanent.includes('fisio') ? .65 : activePurchase(state, 'fisio', date) ? .8 : 1;
export const bootBonus = (state: CareerState, date = walletDate(state)) => activePurchase(state, 'chuteiras', date) ? 1 : 0;

export function usePressService(state: CareerState, date: string): CareerState {
  if (!state.shop.activeSeasonal.includes('imprensa')) return state;
  const item = activePurchase(state, 'imprensa', date);
  return { ...state, shop: { ...state.shop,
    activeSeasonal: state.shop.activeSeasonal.filter((id) => id !== 'imprensa'),
    purchases: state.shop.purchases?.map((record) => record.id === item?.id ? { ...record, usedOn: date } : record),
  } };
}

export function changeSubscription(state: CareerState, id: SubscriptionId, date: string, renewal: boolean): CareerState {
  const subscriptions = state.shop.subscriptions ?? [];
  const previous = subscriptions.find((item) => item.id === id);
  const month = date.slice(0, 7);
  if (previous?.billedMonth === month) {
    if (!renewal && previous.status === 'canceled' && activeSubscription(state, id, date)) {
      return { ...state, shop: { ...state.shop, subscriptions: subscriptions.map((item) => item.id === id ? { ...item, status: 'paid' } : item) } };
    }
    return state;
  }
  if (renewal && (!previous || previous.status === 'canceled')) return state;
  const amount = salaryShopPrice(state, id, date);
  const payable = state.balance >= amount;
  if (!payable && !renewal) throw Error('Saldo insuficiente.');
  const sourceId = `subscription:${id}:${month}`;
  const next = payable ? postWallet(state, { id: sourceId, date, sourceId, kind: 'subscription', amount: -amount }) : state;
  const record: ShopSubscription = {
    id, openedOn: previous && previous.status !== 'canceled' ? previous.openedOn : date,
    billedMonth: month, status: payable ? 'paid' : 'suspended',
    paidThrough: payable ? nextShopMonth(date) : previous?.paidThrough,
  };
  return { ...next, shop: { ...next.shop, subscriptions: [...subscriptions.filter((item) => item.id !== id), record] } };
}

export function renewShopSubscriptions(state: CareerState, date: string): CareerState {
  return subscriptionIds.reduce((next, id) => changeSubscription(next, id, date, true), state);
}

export function cancelSubscription(state: CareerState, id: SubscriptionId): CareerState {
  return { ...state, shop: { ...state.shop, subscriptions: state.shop.subscriptions?.map((item) =>
    item.id === id ? { ...item, status: 'canceled' } : item) } };
}

export function recoverShopFatigue(state: CareerState, date: string): CareerState {
  if (!activeSubscription(state, 'preparador', date)) return state;
  const fatigue = Math.max(0, (state.player.fatigue ?? 0) - 5);
  const dated = state.datedSeason;
  return { ...state, player: { ...state.player, fatigue },
    ...(dated && { datedSeason: { ...dated, monthly: { ...dated.monthly, fatigue } } }) };
}

export function validateShopWallet(state: CareerState) {
  const ledger = new Map((state.walletEntries ?? []).map((entry) => [entry.id, entry]));
  const purchases = state.shop.purchases ?? [];
  const subscriptions = state.shop.subscriptions ?? [];
  if (!Array.isArray(purchases) || !Array.isArray(subscriptions)) throw Error('Registros da loja inválidos.');
  if (new Set(purchases.map((item) => item.id)).size !== purchases.length
    || new Set(subscriptions.map((item) => item.id)).size !== subscriptions.length) throw Error('Registros da loja duplicados.');
  for (const record of purchases) {
    const debit = ledger.get(record.id);
    if (!record.legacy && (record.pricePaid === null || record.pricePaid < 0 || debit?.kind !== 'purchase'
      || debit.sourceId !== record.id || debit.amount !== -record.pricePaid || debit.date !== record.date))
      throw Error('Compra divergente do extrato.');
    if (record.soldOn) {
      const refund = ledger.get(`resale:${record.id}`);
      if (record.pricePaid === null || !isResidence(record.itemId) || refund?.kind !== 'resale'
        || refund.amount !== Math.round(record.pricePaid * 70) / 100 || refund.date !== record.soldOn
        || refund.sourceId !== record.id) throw Error('Revenda divergente do extrato.');
    }
  }
  for (const record of subscriptions) {
    if (!isSubscription(record.id) || !['paid', 'canceled', 'suspended'].includes(record.status)
      || !/^\d{4}-(0[1-9]|1[0-2])$/.test(record.billedMonth)) throw Error('Assinatura inválida.');
    const id = `subscription:${record.id}:${record.billedMonth}`;
    const debit = ledger.get(id);
    if ((record.status === 'paid' && (!debit || record.paidThrough !== nextShopMonth(debit.date)))
      || (record.status === 'suspended' && debit)
      || (debit && (debit.sourceId !== id || debit.kind !== 'subscription' || debit.amount >= 0)))
      throw Error('Assinatura divergente do extrato.');
  }
}
