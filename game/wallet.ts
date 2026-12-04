import type { CareerState } from './types';
import type { MonthlyState } from './calendar-budget';

export const WALLET_CURRENCY = 'virtual' as const;
export interface WalletEntry {
  id: string;
  date: string;
  kind: string;
  amount: number;
  balanceAfter: number;
  sourceId: string;
  currency: typeof WALLET_CURRENCY;
}

export const walletRound = (amount: number) => Math.round(amount * 100) / 100;
export const walletDate = (state: CareerState) =>
  state.datedSeason?.calendar.currentDate ?? state.lastCalendarDate ?? `${state.season}-01-01`;
export const walletMoney = (amount: number) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(amount);
export const lastOfMonth = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

const monthlyEntry = (row: MonthlyState['ledger'][number]): WalletEntry => ({
  id: row.id, kind: row.kind, amount: row.amount, balanceAfter: row.balanceAfter,
  date: row.date ?? lastOfMonth(row.monthId), sourceId: row.sourceId ?? row.id, currency: WALLET_CURRENCY,
});

export function walletEntries(state: CareerState): WalletEntry[] {
  if (state.walletEntries) return state.walletEntries;
  const balance = state.balance;
  const unique = new Map<string, MonthlyState['ledger'][number]>();
  for (const row of [...(state.monthlyLedger ?? []), ...(state.datedSeason?.monthly.ledger ?? [])]) unique.set(row.id, row);
  const recovered: WalletEntry[] = [];
  let opening = balance;
  for (const row of Array.from(unique.values()).reverse()) {
    if (!Number.isFinite(row.amount) || walletRound(row.balanceAfter) !== walletRound(opening)) break;
    const before = walletRound(row.balanceAfter - row.amount);
    if (before < 0) break;
    recovered.push(monthlyEntry(row));
    opening = before;
  }
  recovered.reverse();
  if (opening || recovered.length < unique.size || (!recovered.length && (state.financialLedger?.length || state.history.length))) {
    recovered.unshift({
      id: 'opening-legacy', kind: 'opening-legacy', sourceId: 'opening-legacy',
      date: recovered[0]?.date ?? walletDate(state), amount: opening, balanceAfter: opening, currency: WALLET_CURRENCY,
    });
  }
  return recovered;
}

export function validateWallet(state: CareerState) {
  if (!Number.isFinite(state.balance) || state.balance < 0) throw Error('Saldo inválido.');
  if (!state.walletEntries) return;
  if (!Array.isArray(state.walletEntries)) throw Error('Extrato inválido.');
  let balance = 0;
  const ids = new Set<string>();
  for (const entry of state.walletEntries) {
    const timestamp = Date.parse(`${entry.date}T00:00:00Z`);
    if (!entry.id || !entry.sourceId || !entry.kind || ids.has(entry.id) || entry.currency !== WALLET_CURRENCY
      || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== entry.date
      || !Number.isFinite(entry.amount) || !Number.isFinite(entry.balanceAfter)) throw Error('Lançamento inválido.');
    balance = walletRound(balance + entry.amount);
    if (balance < 0 || balance !== walletRound(entry.balanceAfter)) throw Error('Extrato divergente.');
    ids.add(entry.id);
  }
  if (balance !== walletRound(state.balance) || (state.datedSeason && state.datedSeason.monthly.wallet !== state.balance))
    throw Error('Saldo divergente do extrato.');
}

export function openWallet(state: CareerState): CareerState {
  return state.walletEntries ? state : { ...state, walletEntries: walletEntries(state) };
}

export function postWallet(state: CareerState, entry: Omit<WalletEntry, 'balanceAfter' | 'currency'>, mirror = true): CareerState {
  const ledger = walletEntries(state);
  const existing = ledger.find((item) => item.id === entry.id);
  if (existing) {
    if (existing.kind !== entry.kind || existing.sourceId !== entry.sourceId || existing.amount !== entry.amount)
      throw Error('Lançamento com ID em conflito.');
    return state;
  }
  const balance = walletRound((ledger.at(-1)?.balanceAfter ?? 0) + entry.amount);
  if (!Number.isFinite(balance) || balance < 0) throw Error('Saldo insuficiente ou valor inválido.');
  const dated = state.datedSeason;
  const monthly = dated?.monthly;
  return { ...state, balance, walletEntries: [...ledger, { ...entry, amount: walletRound(entry.amount), balanceAfter: balance, currency: WALLET_CURRENCY }],
    ...(dated && monthly && { datedSeason: { ...dated, monthly: { ...monthly, wallet: balance,
      ledger: mirror ? [...monthly.ledger, { ...entry, monthId: entry.date.slice(0, 7), balanceAfter: balance }] : monthly.ledger } } }) };
}

/** The calendar computes the month in order; its money movements are posted once to the career wallet. */
export function postCalendarWallet(state: CareerState, rows: MonthlyState['ledger'], expected: number): CareerState {
  let next = openWallet(state);
  for (const row of rows) {
    next = postWallet(next, monthlyEntry(row), false);
    if (next.balance !== row.balanceAfter) throw Error('Fechamento mensal divergente.');
  }
  if (next.balance !== expected) throw Error('Saldo mensal divergente.');
  return next;
}

export function creditTrophy(state: CareerState, trophyId: string, amount: number, date = walletDate(state)): CareerState {
  if (amount <= 0) return state;
  return postWallet(state, { id: `prize:${trophyId}`, sourceId: trophyId, date, kind: 'trophy', amount });
}
