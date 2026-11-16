import { calendarSeed } from './calendar-budget';

export interface ChildMemory { id: string; date: string; label: string; presenceDelta: number }
export interface FamilyChild {
  id: string; name: string; born: string; responsibleIds: string[];
  residence: 'withPlayer' | 'withOther' | 'shared'; presence: number; memories: ChildMemory[];
}
export interface FamilyPlan {
  id: string; kind: 'gestation' | 'adoption'; startedAt: string; dueAt: string;
  responsibleIds: string[]; status: 'pending' | 'arrived'; childId?: string;
}
export interface FamilyLife { version: 1; children: FamilyChild[]; plans: FamilyPlan[]; processedActionIds: string[] }
export const emptyFamilyLife = (): FamilyLife => ({ version: 1, children: [], plans: [], processedActionIds: [] });

function parseDate(date: string): Date {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date)
    throw new Error('Data civil inválida');
  return parsed;
}
function plusMonths(date: string, months: number): string {
  const value = parseDate(date);
  const day = value.getUTCDate();
  value.setUTCDate(1);
  value.setUTCMonth(value.getUTCMonth() + months);
  const last = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate();
  value.setUTCDate(Math.min(day, last));
  return value.toISOString().slice(0, 10);
}
export function childAge(born: string, onDate: string): number {
  const birth = parseDate(born), now = parseDate(onDate);
  if (birth > now) throw new Error('Nascimento futuro');
  return now.getUTCFullYear() - birth.getUTCFullYear() - (
    now.getUTCMonth() < birth.getUTCMonth() || now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate() ? 1 : 0);
}
export function validateChildName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length < 1 || clean.length > 24 || !/[\p{L}]/u.test(clean) || /[<>\u0000-\u001f\u007f]/u.test(clean))
    throw new Error('Nome deve ter de 1 a 24 caracteres úteis');
  return clean;
}

export function planChild(life: FamilyLife, input: { actionId: string; careerSeed: number; seasonId: string;
  date: string; kind: FamilyPlan['kind']; playerId: string; playerAge: number; partnerId?: string; partnerAge?: number }): FamilyLife {
  parseDate(input.date);
  if (!input.actionId || !input.playerId || life.processedActionIds.includes(input.actionId)) throw new Error('Planejamento duplicado ou inválido');
  if (input.playerAge < 18 || (input.partnerId && (input.partnerAge ?? 0) < 18)) throw new Error('Planejamento requer responsáveis adultos');
  const months = input.kind === 'gestation' ? 9
    : 6 + calendarSeed(input.careerSeed, input.seasonId, 'adoption-duration', input.actionId, 0) % 7;
  const id = `family-plan:${input.actionId}`;
  return { ...life, processedActionIds: [...life.processedActionIds, input.actionId], plans: [...life.plans, {
    id, kind: input.kind, startedAt: input.date, dueAt: plusMonths(input.date, months),
    responsibleIds: [...new Set([input.playerId, ...(input.partnerId ? [input.partnerId] : [])])], status: 'pending' }] };
}
export function dueFamilyPlans(life: FamilyLife, onDate: string): FamilyPlan[] {
  parseDate(onDate);
  return life.plans.filter((plan) => plan.status === 'pending' && plan.dueAt <= onDate);
}
export function arriveChild(life: FamilyLife, input: { actionId: string; planId: string; date: string; name: string;
  residence?: FamilyChild['residence'] }): FamilyLife {
  parseDate(input.date);
  const plan = life.plans.find((item) => item.id === input.planId);
  if (!input.actionId || life.processedActionIds.includes(input.actionId) || !plan || plan.status !== 'pending')
    throw new Error('Chegada duplicada ou plano inexistente');
  if (input.date < plan.dueAt) throw new Error('Chegada anterior à data anunciada');
  const name = validateChildName(input.name);
  const childId = `child:${plan.id}`;
  return { ...life, processedActionIds: [...life.processedActionIds, input.actionId],
    plans: life.plans.map((item) => item.id === plan.id ? { ...item, status: 'arrived' as const, childId } : item),
    children: [...life.children, { id: childId, name, born: input.date, responsibleIds: [...plan.responsibleIds],
      residence: input.residence ?? 'shared', presence: 50, memories: [] }] };
}
export function recordChildMemory(life: FamilyLife, input: { actionId: string; childId: string;
  date: string; label: string; presenceDelta: number }): FamilyLife {
  parseDate(input.date);
  if (!input.actionId || life.processedActionIds.includes(input.actionId)) throw new Error('Memória duplicada');
  const child = life.children.find((item) => item.id === input.childId);
  if (!child || input.date < child.born || !input.label.trim() || !Number.isFinite(input.presenceDelta)) throw new Error('Memória inválida');
  return { ...life, processedActionIds: [...life.processedActionIds, input.actionId], children: life.children.map((item) => item.id === child.id
    ? { ...item, presence: Math.max(0, Math.min(100, item.presence + input.presenceDelta)),
      memories: [...item.memories, { id: input.actionId, date: input.date, label: input.label.trim(), presenceDelta: input.presenceDelta }] } : item) };
}
export function familyMonthlyCost(life: FamilyLife, monthlySalary: number): number {
  if (!Number.isFinite(monthlySalary) || monthlySalary < 0) throw new Error('Salário inválido');
  return Math.round(Math.min(monthlySalary * .15, monthlySalary * .02 * life.children.length));
}
export function familyRecurringCosts(life: FamilyLife, monthlySalary: number, onDate: string) {
  parseDate(onDate);
  const children = life.children.filter((child) => child.born <= onDate);
  const total = familyMonthlyCost({ ...life, children }, monthlySalary);
  const base = children.length ? Math.floor(total / children.length) : 0;
  const remainder = total - base * children.length;
  return children.map((child, index) => ({
    id: `family:child:${child.id}:${child.residence}`,
    amount: base + (index < remainder ? 1 : 0), active: true,
  }));
}
export function familyLegacy(life: FamilyLife): { children: FamilyChild[]; pending: FamilyPlan[] } {
  return { children: life.children, pending: life.plans.filter((plan) => plan.status === 'pending') };
}
