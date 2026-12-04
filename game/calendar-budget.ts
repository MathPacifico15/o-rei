/** Pure calendar policies. The career reducer owns persistence and calls these helpers once per command. */
export type AttentionKind = 'card' | 'social' | 'dilemma' | 'sport' | 'retrospective';
export type CalendarKind = AttentionKind | 'match' | 'family' | 'notice' | 'market';
export interface AttentionBudget {
  seasonId: string;
  worldCupCalled: boolean;
  worldCupPending: boolean;
  used: Record<AttentionKind, string[]>;
}
export interface CalendarEntry {
  id: string;
  date: string;
  kind: CalendarKind;
  fixed?: boolean;
  urgent?: boolean;
  interactive?: boolean;
  shown?: boolean;
}
export interface MonthlyBatch {
  monthId: string;
  agenda: CalendarEntry[];
  notices: CalendarEntry[];
  deferred: CalendarEntry[];
  conflicts: CalendarEntry[];
}

const isoDate = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isoMonth = /^\d{4}-(0[1-9]|1[0-2])$/;
const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));

function civilDay(date: string): number {
  if (!isoDate.test(date)) throw new Error(`Data inválida: ${date}`);
  const [year, month, day] = date.split('-').map(Number);
  const epoch = Date.UTC(year, month - 1, day) / 86_400_000;
  if (new Date(epoch * 86_400_000).toISOString().slice(0, 10) !== date) throw new Error(`Data inválida: ${date}`);
  return epoch;
}

function dateFromDay(day: number): string { return new Date(day * 86_400_000).toISOString().slice(0, 10); }
function nextMonth(monthId: string): string {
  if (!isoMonth.test(monthId)) throw new Error(`Mês inválido: ${monthId}`);
  const [year, month] = monthId.split('-').map(Number);
  return `${year + (month === 12 ? 1 : 0)}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}`;
}

export function createAttentionBudget(seasonId: string, options: { worldCupCalled?: boolean; worldCupPending?: boolean; debutId?: string } = {}): AttentionBudget {
  if (!seasonId) throw new Error('seasonId obrigatório');
  const used: Record<AttentionKind, string[]> = { card: [], social: [], dilemma: [], sport: [], retrospective: [] };
  if (options.debutId) used.sport.push(options.debutId);
  return { seasonId, worldCupCalled: !!options.worldCupCalled, worldCupPending: !!options.worldCupPending, used };
}

export function attentionLimit(budget: AttentionBudget, kind: AttentionKind): number {
  if (kind === 'dilemma') return budget.worldCupCalled || budget.worldCupPending ? 1 : 2;
  if (kind === 'sport') return budget.worldCupCalled || budget.worldCupPending ? 1 : 3;
  return 1;
}

/** A transfer changes the club stint, never this season-scoped budget. */
export function consumeAttention(budget: AttentionBudget, kind: AttentionKind, eventId: string): AttentionBudget {
  if (!eventId) throw new Error('ID do evento obrigatório');
  if (budget.used[kind].includes(eventId)) return budget;
  if (budget.used[kind].length >= attentionLimit(budget, kind)) throw new Error(`Orçamento de ${kind} esgotado`);
  return { ...budget, used: { ...budget.used, [kind]: [...budget.used[kind], eventId] } };
}

/** Call only after national-team selection is known. Existing consumed slots remain intact. */
export function setWorldCupCall(budget: AttentionBudget, called: boolean): AttentionBudget {
  if (called && (budget.used.sport.length > 1 || budget.used.dilemma.length > 1)) throw new Error('Convocação incompatível com orçamento já usado');
  return { ...budget, worldCupCalled: called, worldCupPending: false };
}

export function missingRequiredAttention(budget: AttentionBudget): AttentionKind[] {
  return (['card', 'social', 'retrospective'] as AttentionKind[]).filter((kind) => budget.used[kind].length !== 1);
}

/** Stable identity and isolated entropy for a calendar entity. */
export function calendarEntityId(seasonId: string, domain: string, sourceId: string): string {
  if (!seasonId || !domain || !sourceId) throw new Error('Identidade de calendário incompleta');
  return `calendar:${seasonId}:${domain}:${sourceId}`;
}
export function calendarSeed(careerSeed: number, seasonId: string, domain: string, entityId: string, drawIndex = 0): number {
  let value = 2166136261;
  for (const character of `${careerSeed}|${seasonId}|${domain}|${entityId}|${drawIndex}`) {
    value ^= character.charCodeAt(0);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/** Urgent continuations get a dilemma slot, replacing only an unshown plan if needed. */
export function scheduleUrgentContinuation(budget: AttentionBudget, planned: CalendarEntry[], urgent: CalendarEntry) {
  if (urgent.kind !== 'dilemma' || !urgent.urgent || !urgent.id) throw new Error('Continuação urgente inválida');
  if (planned.some((entry) => entry.id === urgent.id)) return { budget, planned, displaced: undefined as CalendarEntry | undefined };
  const dilemmaCount = planned.filter((entry) => entry.kind === 'dilemma').length;
  if (dilemmaCount < attentionLimit(budget, 'dilemma')) return { budget, planned: [...planned, urgent], displaced: undefined as CalendarEntry | undefined };
  const displaced = [...planned].reverse().find((entry) => entry.kind === 'dilemma' && !entry.shown && !entry.urgent);
  if (!displaced) throw new Error('Nenhum dilema ainda não exibido disponível para substituir');
  return { budget, planned: planned.map((entry) => entry.id === displaced.id ? urgent : entry), displaced };
}

function priority(entry: CalendarEntry): number {
  if (entry.kind === 'match' && entry.fixed) return 0;
  if (entry.kind === 'family' && entry.fixed) return 1;
  if (entry.urgent) return 2;
  if (entry.fixed) return 3;
  return 4;
}

/** Fixed events keep their civil date. Flexible events may move at most 30 days. */
export function arrangeMonthlyAgenda(entries: CalendarEntry[]): { arranged: CalendarEntry[]; conflicts: CalendarEntry[] } {
  const ids = new Set<string>();
  for (const entry of entries) {
    civilDay(entry.date);
    if (!entry.id || ids.has(entry.id)) throw new Error(`ID de evento duplicado ou vazio: ${entry.id}`);
    ids.add(entry.id);
  }
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || priority(a) - priority(b) || a.id.localeCompare(b.id));
  const occupied = new Set(sorted.filter((entry) => entry.fixed && entry.interactive !== false).map((entry) => entry.date.slice(0, 7)));
  const arranged: CalendarEntry[] = [];
  const conflicts: CalendarEntry[] = [];
  for (const entry of sorted) {
    if (entry.fixed || entry.interactive === false || entry.kind === 'notice') { arranged.push(entry); continue; }
    const original = civilDay(entry.date);
    let chosen: string | undefined;
    for (let distance = 0; distance <= 30 && !chosen; distance++) {
      const candidate = dateFromDay(original + distance);
      const month = candidate.slice(0, 7);
      if (!occupied.has(month)) { chosen = candidate; occupied.add(month); }
    }
    if (chosen) arranged.push({ ...entry, date: chosen }); else conflicts.push(entry);
  }
  arranged.sort((a, b) => a.date.localeCompare(b.date) || priority(a) - priority(b) || a.id.localeCompare(b.id));
  return { arranged, conflicts };
}

/** One interactive agenda per month; fixed events are resolved sequentially inside it. Simulated fixtures must set interactive:false. */
export function monthlyBatch(monthId: string, arranged: CalendarEntry[]): MonthlyBatch {
  if (!isoMonth.test(monthId)) throw new Error(`Mês inválido: ${monthId}`);
  const current = arranged.filter((entry) => entry.date.slice(0, 7) === monthId);
  const notices = current.filter((entry) => entry.interactive === false || entry.kind === 'notice');
  const interactive = current.filter((entry) => entry.interactive !== false && entry.kind !== 'notice').sort((a, b) => a.date.localeCompare(b.date) || priority(a) - priority(b) || a.id.localeCompare(b.id));
  const fixed = interactive.filter((entry) => entry.fixed);
  const agenda = fixed.length ? fixed : interactive.slice(0, 1);
  const deferred = interactive.filter((entry) => !agenda.some((chosen) => chosen.id === entry.id));
  return { monthId, agenda, notices, deferred, conflicts: deferred.filter((entry) => entry.fixed) };
}

export interface MonthlyEffect { id: string; startsAt: string; endsAt: string; mood: string; }
export interface MonthlyAction { id: string; date: string; kind: 'fixture' | 'event' | 'birthday'; happinessDelta?: number; fatigueDelta?: number; fameDelta?: number; followerDelta?: number; walletDelta?: number; }
export interface SalarySegment { id: string; startsAt: string; endsAt?: string; contractEndsAt?: string; monthlySalary: number; }
export interface MonthlyState {
  monthId?: string; wallet: number; happiness: number; fatigue: number; fame: number; followers: number;
  monthlySalary: number; recurringCosts: Array<{ id: string; amount: number; active: boolean }>;
  salarySegments?: SalarySegment[];
  effects: MonthlyEffect[]; processedMonths: string[]; processedActionIds: string[];
  ledger: Array<{ id: string; monthId: string; kind: string; amount: number; balanceAfter: number; date?: string; sourceId?: string }>;
}
export interface MonthCloseResult { state: MonthlyState; stages: string[]; appliedActionIds: string[]; unpaidCosts: string[]; suggestedDelayMs: number; }

/** A transfer on day 15 gives days 1–14 to the old club and days 15–end to the new club. */
export function proratedMonthlySalary(monthId: string, segments: SalarySegment[]): number {
  const after = nextMonth(monthId);
  const first = civilDay(`${monthId}-01`);
  const last = civilDay(`${after}-01`) - 1;
  const valid = [...segments].map((segment) => {
    const start = civilDay(segment.startsAt);
    const recordedEnd = segment.endsAt ? civilDay(segment.endsAt) : Number.POSITIVE_INFINITY;
    const contractEnd = segment.contractEndsAt ? civilDay(segment.contractEndsAt) - 1 : Number.POSITIVE_INFINITY;
    if (!segment.id || !Number.isFinite(segment.monthlySalary) || segment.monthlySalary < 0 || recordedEnd < start) throw new Error('Segmento salarial inválido');
    const end = Math.min(recordedEnd, contractEnd);
    return { ...segment, start, end };
  }).sort((a, b) => b.start - a.start || a.id.localeCompare(b.id));
  let salary = 0;
  for (let day = first; day <= last; day++) {
    const active = valid.find((segment) => segment.start <= day && day <= segment.end);
    if (active) salary += active.monthlySalary / (last - first + 1);
  }
  return Math.round(salary * 100) / 100;
}

/** The caller persists the returned state and report together in one transaction. */
export function closeCalendarMonth(current: MonthlyState, monthId: string, actions: MonthlyAction[], fast = false,
  mentalManaged = false): MonthCloseResult {
  const nextId = nextMonth(monthId);
  if (current.processedMonths.includes(monthId)) return { state: current, stages: [], appliedActionIds: [], unpaidCosts: [], suggestedDelayMs: 0 };
  const monthStart = `${monthId}-01`;
  const monthEnd = dateFromDay(civilDay(`${nextId}-01`) - 1);
  if (current.processedMonths.length && monthId <= current.processedMonths.at(-1)!) throw new Error('Fechamento mensal fora de ordem');
  if ([current.wallet, current.happiness, current.fatigue, current.fame, current.followers, current.monthlySalary].some((value) => !Number.isFinite(value))) throw new Error('Estado mensal inválido');
  const next: MonthlyState = structuredClone(current);
  const stages: string[] = [];
  const unpaidCosts: string[] = [];
  const appliedActionIds: string[] = [];
  const openingFame = next.fame;
  // An effect created during this month remains visible through this month's closure.
  next.effects = next.effects.filter((effect) => !(effect.startsAt < monthStart && effect.endsAt < monthStart));
  stages.push('expireEffects');
  if (!mentalManaged) next.happiness = Math.round(clamp(next.happiness + 0.15 * (65 - next.happiness), 0, 100) * 10) / 10;
  next.fatigue = clamp(next.fatigue - 12, 0, 100);
  stages.push('recover');
  const credit = (kind: string, id: string, amount: number, date = monthEnd) => {
    next.wallet = Math.round((next.wallet + amount) * 100) / 100;
    const entryId = `monthly:${monthId}:${kind}:${id}`;
    next.ledger.push({ id: entryId, monthId, kind, amount, balanceAfter: next.wallet, date, sourceId: kind === 'salary' ? `salary:${monthId}` : id });
  };
  const salary = next.salarySegments ? proratedMonthlySalary(monthId, next.salarySegments) : next.monthlySalary;
  if (salary) credit('salary', 'contract', salary);
  for (const cost of next.recurringCosts.filter((item) => item.active).sort((a, b) => a.id.localeCompare(b.id))) {
    if (cost.amount < 0 || !Number.isFinite(cost.amount)) throw new Error('Cobrança inválida');
    if (next.wallet >= cost.amount) credit('recurring', cost.id, -cost.amount);
    else unpaidCosts.push(cost.id);
  }
  stages.push('salaryAndBills');
  const audienceTarget = Math.round(500 + 200 * openingFame ** 2);
  if (!mentalManaged) next.followers = Math.max(0, Math.round(next.followers + 0.20 * (audienceTarget - next.followers)));
  stages.push('organicFollowers');
  const ordered = [...actions].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'fixture' ? -1 : b.kind === 'fixture' ? 1 : 0) || a.id.localeCompare(b.id));
  const actionIds = new Set<string>();
  const applyAction = (action: MonthlyAction) => {
    civilDay(action.date);
    if (action.date < monthStart || action.date > monthEnd) throw new Error(`Ação fora do mês: ${action.id}`);
    if (actionIds.has(action.id)) throw new Error(`Ação duplicada: ${action.id}`);
    actionIds.add(action.id);
    if (next.processedActionIds.includes(action.id)) return;
    if (!mentalManaged) next.happiness = Math.round(clamp(next.happiness + (action.happinessDelta ?? 0), 0, 100) * 10) / 10;
    next.fatigue = clamp(next.fatigue + (action.fatigueDelta ?? 0), 0, 100);
    next.fame = clamp(next.fame + (action.fameDelta ?? 0), 0, 100);
    next.followers = Math.max(0, Math.round(next.followers + (action.followerDelta ?? 0)));
    if (action.walletDelta) {
      if (next.wallet + action.walletDelta < 0) throw new Error(`Saldo insuficiente: ${action.id}`);
      credit('event', action.id, action.walletDelta, action.date);
    }
    next.processedActionIds.push(action.id);
    appliedActionIds.push(action.id);
  };
  for (const action of ordered.filter((item) => item.kind !== 'birthday')) applyAction(action);
  stages.push('datedFixturesAndEvents');
  for (const action of ordered.filter((item) => item.kind === 'birthday')) applyAction(action);
  stages.push('birthdayMoodAttributes');
  next.processedMonths.push(monthId);
  next.monthId = monthId;
  stages.push('summaryAndSave');
  return { state: next, stages, appliedActionIds, unpaidCosts, suggestedDelayMs: fast || actions.length ? 0 : 750 };
}
