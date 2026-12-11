import { z } from 'zod';
import type { AttributeKey, Attributes, Position } from './types';

export const moodDefinitions = {
  neutral: { label: 'Neutro', priority: 0, bonus: 0 },
  happy: { label: 'Feliz', priority: 30, bonus: 0 },
  confident: { label: 'Confiante', priority: 40, bonus: 1 },
  motivated: { label: 'Motivado', priority: 45, bonus: 1 },
  euphoric: { label: 'Eufórico', priority: 50, bonus: 1 },
  frustrated: { label: 'Frustrado', priority: 60, bonus: -1 },
  irritated: { label: 'Irritado', priority: 60, bonus: -1 },
  sad: { label: 'Triste', priority: 70, bonus: -1 },
  exhausted: { label: 'Desgastado', priority: 80, bonus: -1 },
  family_crisis: { label: 'Crise familiar', priority: 85, bonus: -1 },
  under_pressure: { label: 'Sob pressão', priority: 90, bonus: -1 },
} as const;
export type MoodId = keyof typeof moodDefinitions;
const moodIds = Object.keys(moodDefinitions) as [MoodId, ...MoodId[]];

export const personalityAxes = ['exposure', 'discipline', 'bond', 'communication'] as const;
type PersonalityAxis = typeof personalityAxes[number];
const labels = {
  exposure: { low: 'Reservado', high: 'Holofotes' },
  discipline: { low: 'Espontâneo', high: 'Disciplinado' },
  bond: { low: 'Independente', high: 'Agregador' },
  communication: { low: 'Diplomático', high: 'Provocador' },
};

const clamp = (value: number, lower: number, upper: number) => Math.max(lower, Math.min(upper, value));
const roundHappiness = (value: number) => Math.round(clamp(value, 0, 100) * 10) / 10;
const followerCount = (value: number) => clamp(Math.round(value), 0, Number.MAX_SAFE_INTEGER);
const identifier = z.string().trim().min(1).max(300);
const description = z.string().trim().min(1).max(300);
const monthSchema = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const civilDate = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    && monthSchema.safeParse(value.slice(0, 7)).success;
}, 'Data civil inválida');
const index = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const range100 = z.number().finite().min(0).max(100);
const sideSchema = z.enum(['low', 'high']);
const emptyAxes = () => ({ exposure: 50, discipline: 50, bond: 50, communication: 50 });
const effectSchema = z.object({
  id: identifier, mood: z.enum(moodIds), cause: description, startsAt: civilDate, endsAt: civilDate,
}).strict().refine((effect) => effect.endsAt > effect.startsAt, 'Validade de humor inválida');
export type EmotionalEffect = z.infer<typeof effectSchema>;

const obligationSchema = z.object({
  id: identifier, establishedAt: civilDate, maxCost: z.number().finite().min(0).max(Number.MAX_SAFE_INTEGER), cause: description,
}).strict();
const incidentSourceSchema = z.object({
  id: identifier,
  cause: description,
  evidence: z.enum(['unverified', 'recorded']),
  evidenceRef: identifier.optional(),
  severity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  reach: z.enum(['private', 'local', 'national']),
  date: civilDate,
  personIds: z.array(z.string().regex(/^(npc|fictional):[\w:-]{1,200}$/u)).max(12).default([]),
  obligationId: identifier.optional(),
}).strict();
type IncidentDetails = z.input<typeof incidentSourceSchema>;
const incidentSchema = incidentSourceSchema.extend({
  phase: z.enum(['rumor', 'publication', 'response', 'consequence', 'closed']),
  lastActionAt: civilDate,
  actionIds: z.array(identifier),
  response: z.enum(['explain', 'apologize', 'no_comment', 'deny']).optional(),
  outcome: z.enum(['contested', 'confirmed', 'withdrawn']).optional(),
  cost: z.number().finite().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
}).strict();
export type PublicIncident = z.infer<typeof incidentSchema>;

const metricChangesSchema = z.object({
  happiness: metricChangeSchema(range100).optional(), fame: metricChangeSchema(range100).optional(),
  followers: metricChangeSchema(index).optional(), publicTrust: metricChangeSchema(range100).optional(),
}).strict();

function metricChangeSchema(value: typeof range100) {
  return z.object({
    sourceId: identifier, cause: description, date: civilDate, from: value, to: value,
  }).strict().refine(change => change.from !== change.to, 'Variação sem mudança');
}

export const mentalPublicSchema = z.object({
  version: z.literal(1),
  happiness: range100.refine((value) => Math.round(value * 10) === value * 10, 'Felicidade precisa ter uma casa decimal'),
  fame: range100,
  followers: index,
  publicTrust: range100,
  metricChanges: metricChangesSchema.optional(),
  effects: z.array(effectSchema),
  personality: z.object({
    axes: z.object({ exposure: range100, discipline: range100, bond: range100, communication: range100 }).strict(),
    decisionCount: index,
    labels: z.object({ exposure: sideSchema.optional(), discipline: sideSchema.optional(), bond: sideSchema.optional(),
      communication: sideSchema.optional() }).strict(),
    lastLabels: z.object({ exposure: sideSchema.optional(), discipline: sideSchema.optional(), bond: sideSchema.optional(),
      communication: sideSchema.optional() }).strict(),
  }).strict(),
  incidents: z.array(incidentSchema),
  obligations: z.array(obligationSchema),
  appliedEventIds: z.array(identifier),
  appliedTrophyIds: z.array(identifier),
  month: z.object({ id: monthSchema, openingFollowers: index, professionalHappinessApplied: z.number().min(0).max(16) }).strict().nullable(),
}).strict().superRefine((state, context) => {
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (![state.incidents.map((incident) => incident.id), state.obligations.map((obligation) => obligation.id),
    state.effects.map((effect) => effect.id), state.appliedEventIds, state.appliedTrophyIds].every(unique)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Histórico psicológico ou público duplicado' });
  }
  const obligations = new Map(state.obligations.map((item) => [item.id, item]));
  const chargedObligations = new Set<string>();
  const phaseSteps = { rumor: 0, publication: 1, response: 2, consequence: 3, closed: 4 };
  for (const incident of state.incidents) {
    const obligation = incident.obligationId && obligations.get(incident.obligationId);
    const responded = ['response', 'consequence', 'closed'].includes(incident.phase);
    const decided = incident.phase === 'consequence' || incident.phase === 'closed';
    const cost = incident.cost ?? 0;
    if (incident.lastActionAt < incident.date || incident.actionIds.length !== phaseSteps[incident.phase]
      || !unique(incident.actionIds) || responded !== Boolean(incident.response)
      || decided !== Boolean(incident.outcome) || (incident.outcome === 'confirmed' && incident.evidence !== 'recorded')
      || (incident.obligationId && (!obligation || obligation.establishedAt >= incident.date))
      || (cost > 0 && (incident.outcome !== 'confirmed' || !obligation || cost > obligation.maxCost
        || chargedObligations.has(obligation.id)))) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Incidente público inválido' });
    }
    if (cost > 0 && obligation) chargedObligations.add(obligation.id);
  }
});
export type MentalPublicState = z.infer<typeof mentalPublicSchema>;

export function createMentalPublicState(initial: { happiness?: number; fame?: number; followers?: number; publicTrust?: number } = {}): MentalPublicState {
  return { version: 1, happiness: roundHappiness(initial.happiness ?? 65),
    fame: clamp(initial.fame ?? 0, 0, 100), followers: followerCount(initial.followers ?? 500),
    publicTrust: clamp(initial.publicTrust ?? 50, 0, 100),
    effects: [], personality: { axes: emptyAxes(), decisionCount: 0, labels: {}, lastLabels: {} },
    incidents: [], obligations: [], appliedEventIds: [], appliedTrophyIds: [], month: null };
}

const trackedMetrics = ['happiness', 'fame', 'followers', 'publicTrust'] as const;
type TrackedMetrics = Pick<MentalPublicState, typeof trackedMetrics[number]>;
type MetricSource = Pick<NonNullable<NonNullable<MentalPublicState['metricChanges']>['fame']>, 'sourceId' | 'cause' | 'date'>;

function updateMetrics(state: MentalPublicState, next: Partial<TrackedMetrics>, source: MetricSource): MentalPublicState {
  const metricChanges = { ...state.metricChanges };
  let changed = false;
  for (const metric of trackedMetrics) {
    const value = next[metric];
    if (value === undefined || value === state[metric]) continue;
    changed = true;
    metricChanges[metric] = { ...source, from: state[metric], to: value };
  }
  return changed ? { ...state, ...next, metricChanges } : state;
}

function shiftMonth(month: string, offset: number): string {
  const [year, index] = month.split('-').map(Number);
  const result = new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 7);
  if (!monthSchema.safeParse(result).success) throw new Error('Mês fora do calendário da carreira');
  return result;
}

export function openMentalPublicMonth(source: MentalPublicState, monthId: string): MentalPublicState {
  const target = monthSchema.parse(monthId);
  if (source.month && source.month.id >= target) return source;
  let state = source;
  let cursor = state.month ? shiftMonth(state.month.id, 1) : target;
  for (;;) {
    const audienceTarget = Math.round(500 + 200 * state.fame ** 2);
    const followers = followerCount(state.followers + .20 * (audienceTarget - state.followers));
    const recovered = updateMetrics(state, {
      happiness: roundHappiness(state.happiness + .15 * (65 - state.happiness)), followers,
    }, { sourceId: 'mental-month:' + cursor, cause: 'Atualização mensal da carreira', date: cursor + '-01' });
    state = { ...recovered, month: { id: cursor, openingFollowers: followers, professionalHappinessApplied: 0 } };
    if (cursor === target) return state;
    cursor = shiftMonth(cursor, 1);
  }
}

const defaults = {
  continental_title: [12, 'euphoric', 2],
  league_title: [8, 'confident', 2],
  national_cup_title: [6, 'confident', 1],
  big_win: [3, 'confident', 1],
  final_loss: [-8, 'frustrated', 1],
  early_exit: [-4, 'frustrated', 1],
  marriage: [10, 'happy', 2],
  child_arrival: [10, 'happy', 2],
  good_encounter: [5, 'happy', 1],
  breakup: [-10, 'sad', 2],
  exposed_agreement: [-8, 'under_pressure', 2],
  injury: [-6, 'frustrated', 1],
} as const satisfies Record<string, readonly [number, MoodId, number]>;
export type MentalPublicEventKind = keyof typeof defaults;
const eventKinds = Object.keys(defaults) as [MentalPublicEventKind, ...MentalPublicEventKind[]];
const titleKinds = new Set<MentalPublicEventKind>(['continental_title', 'league_title', 'national_cup_title']);
const axisDelta = z.number().finite().min(-6).max(6).optional();
const eventSchema = z.object({
  id: identifier, date: civilDate, cause: description, kind: z.enum(eventKinds).optional(),
  trophyId: identifier.optional(), happinessDelta: z.number().finite().min(-100).max(100).optional(),
  fameDelta: z.number().finite().min(-100).max(100).optional(), publicTrustDelta: z.number().finite().min(-100).max(100).optional(),
  followerPercent: z.number().finite().refine((value) => value === 0 || (value >= .02 && value <= .06)
    || (value >= -.15 && value <= -.05), 'Variação de seguidores fora do limite por evento').optional(),
  personality: z.object({ exposure: axisDelta, discipline: axisDelta, bond: axisDelta, communication: axisDelta }).strict()
    .refine((deltas) => Object.values(deltas).filter(Boolean).length <= 2, 'Uma escolha pode mudar até dois eixos').optional(),
  mood: z.object({ id: z.enum(moodIds), durationMonths: z.number().int().min(1).max(24), endsAt: civilDate.optional() }).strict().optional(),
}).strict().refine((event) => !event.mood?.endsAt || event.mood.endsAt > event.date, 'Validade de humor inválida');
export type MentalPublicEvent = z.input<typeof eventSchema>;

function applyPersonality(personality: MentalPublicState['personality'], deltas?: MentalPublicEvent['personality']): MentalPublicState['personality'] {
  const changed = personalityAxes.filter((axis) => Boolean(deltas?.[axis]));
  if (!changed.length) return personality;
  const axes = { ...personality.axes };
  const active = { ...personality.labels };
  const last = { ...personality.lastLabels };
  const decisionCount = personality.decisionCount + 1;
  for (const axis of changed) axes[axis] = clamp(axes[axis] + deltas![axis]!, 0, 100);
  if (decisionCount >= 5) {
    for (const axis of personalityAxes) {
      const value = axes[axis];
      const low = last[axis] === 'high' ? 30 : 35;
      const high = last[axis] === 'low' ? 70 : 65;
      if (value >= 40 && value <= 60) delete active[axis];
      else if (value <= low) active[axis] = last[axis] = 'low';
      else if (value >= high) active[axis] = last[axis] = 'high';
    }
  }
  return { axes, decisionCount, labels: active, lastLabels: last };
}

export function personalityTraits(state: MentalPublicState): string[] {
  const { axes, decisionCount, labels: active } = state.personality;
  if (decisionCount < 5) return [];
  return personalityAxes.filter((axis) => active[axis])
    .sort((left, right) => Math.abs(axes[right] - 50) - Math.abs(axes[left] - 50))
    .slice(0, 2).map((axis) => labels[axis][active[axis]!]);
}

export function applyMentalPublicEvent(source: MentalPublicState, input: MentalPublicEvent): MentalPublicState {
  const event = eventSchema.parse(input);
  const isTitle = event.kind !== undefined && titleKinds.has(event.kind);
  if (isTitle && !event.trophyId) throw new Error('Título sem identificador do troféu');
  if (source.appliedEventIds.includes(event.id) || (event.trophyId && source.appliedTrophyIds.includes(event.trophyId))) return source;
  const monthId = event.date.slice(0, 7);
  const state = openMentalPublicMonth(source, monthId);
  const month = state.month!;
  if (month.id !== monthId) throw new Error('Evento anterior ao mês aberto');
  const rule = event.kind && defaults[event.kind];
  const mood = event.mood ?? (rule ? { id: rule[1], durationMonths: rule[2] } : undefined);
  const requestedHappiness = event.happinessDelta ?? (rule ? rule[0] : 0);
  const capped = requestedHappiness > 0 && (isTitle || event.kind === 'big_win');
  const happinessDelta = capped ? Math.min(requestedHappiness, 16 - month.professionalHappinessApplied) : requestedHappiness;
  const effects = mood ? [...state.effects, { id: event.id, mood: mood.id, cause: event.cause, startsAt: event.date,
    endsAt: event.mood?.endsAt ?? `${shiftMonth(monthId, mood.durationMonths)}-01` }] : state.effects;
  const followers = event.followerPercent ? followerCount(clamp(
    state.followers + Math.round(state.followers * event.followerPercent),
    Math.ceil(month.openingFollowers * .75), Math.min(Number.MAX_SAFE_INTEGER, Math.floor(month.openingFollowers * 1.25)),
  )) : state.followers;
  const updated = updateMetrics(state, {
    happiness: roundHappiness(state.happiness + happinessDelta),
    fame: clamp(state.fame + (event.fameDelta ?? 0), 0, 100), followers,
    publicTrust: clamp(state.publicTrust + (event.publicTrustDelta ?? 0), 0, 100),
  }, { sourceId: event.id, cause: event.cause, date: event.date });
  return { ...updated, effects,
    personality: applyPersonality(state.personality, event.kind === 'marriage' || event.kind === 'child_arrival' ? undefined : event.personality),
    appliedEventIds: [...state.appliedEventIds, event.id],
    appliedTrophyIds: event.trophyId ? [...state.appliedTrophyIds, event.trophyId] : state.appliedTrophyIds,
    month: capped ? { ...month, professionalHappinessApplied: month.professionalHappinessApplied + happinessDelta } : month,
  };
}

type MoodOptions = { psychologist?: boolean };
function effectiveEnd(effect: EmotionalEffect, options: MoodOptions) {
  if (!options.psychologist || moodDefinitions[effect.mood].bonus >= 0) return effect.endsAt;
  const minimum = `${shiftMonth(effect.startsAt.slice(0, 7), 1)}-01`;
  return minimum < effect.endsAt ? `${shiftMonth(effect.endsAt.slice(0, 7), -1)}-01` : effect.endsAt;
}

export function activeEmotionalEffects(state: MentalPublicState, date: string, options: MoodOptions = {}) {
  const day = civilDate.parse(date);
  return state.effects.filter((effect) => effect.startsAt <= day)
    .map((effect) => ({ ...effect, effectiveEndsAt: effectiveEnd(effect, options) }))
    .filter((effect) => day < effect.effectiveEndsAt)
    .sort((left, right) => moodDefinitions[right.mood].priority - moodDefinitions[left.mood].priority
      || right.startsAt.localeCompare(left.startsAt) || left.id.localeCompare(right.id));
}

export function visibleMood(state: MentalPublicState, date: string, options: MoodOptions = {}) {
  const effect = activeEmotionalEffects(state, date, options)[0];
  const id = effect?.mood ?? 'neutral';
  return { id, ...moodDefinitions[id], effect };
}

export const technicalAttributesByPosition: Record<Position, readonly AttributeKey[]> = {
  ATA: ['finalizacao', 'cabecada', 'velocidade', 'forca'],
  MEI: ['passe', 'drible', 'finalizacao', 'velocidade'],
  GOL: ['reflexo', 'elasticidade', 'posicionamento', 'saida'],
};
export function mentalAttributeSnapshot(attributes: Attributes, position: Position, state: MentalPublicState, date: string,
  options: MoodOptions & { technicalItems?: Partial<Attributes> } = {}): Attributes {
  const happiness = state.happiness;
  const bonusH = happiness >= 81 ? 2 : happiness >= 61 ? 1 : happiness >= 40 ? 0 : happiness >= 20 ? -1 : -2;
  const mood = visibleMood(state, date, options);
  const bonusMood = options.psychologist && mood.bonus < 0 ? 0 : mood.bonus;
  const mental = clamp(bonusH + bonusMood, -3, 3);
  const snapshot = { ...attributes };
  for (const key of technicalAttributesByPosition[position]) {
    const itemBonus = clamp(options.technicalItems?.[key] ?? 0, 0, 2);
    snapshot[key] = clamp(attributes[key] + clamp(mental + itemBonus, -5, 5), 1, 99);
  }
  return snapshot;
}

export function registerPublicObligation(state: MentalPublicState, value: z.input<typeof obligationSchema>): MentalPublicState {
  const obligation = obligationSchema.parse(value);
  if (state.obligations.some((item) => item.id === obligation.id)) return state;
  return { ...state, obligations: [...state.obligations, obligation] };
}

export function openPublicIncident(state: MentalPublicState, value: IncidentDetails): MentalPublicState {
  const input = incidentSourceSchema.parse(value);
  if (state.incidents.some((item) => item.id === input.id)) return state;
  if (input.obligationId && !state.obligations.some((item) => item.id === input.obligationId && item.establishedAt < input.date)) {
    throw new Error('Obrigação prévia ausente');
  }
  return { ...state, incidents: [...state.incidents, { ...input, phase: 'rumor', lastActionAt: input.date, actionIds: [] }] };
}

export type PublicIncidentAction = {
  id: string; date: string;
} & ({ type: 'publish' } | { type: 'respond'; response: NonNullable<PublicIncident['response']> }
  | { type: 'apply_consequence'; outcome: NonNullable<PublicIncident['outcome']>; cost?: number } | { type: 'close' });

const incidentActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('publish'), id: identifier, date: civilDate }).strict(),
  z.object({ type: z.literal('respond'), id: identifier, date: civilDate, response: z.enum(['explain', 'apologize', 'no_comment', 'deny']) }).strict(),
  z.object({ type: z.literal('apply_consequence'), id: identifier, date: civilDate,
    outcome: z.enum(['contested', 'confirmed', 'withdrawn']), cost: z.number().finite().min(0).max(Number.MAX_SAFE_INTEGER).optional() }).strict(),
  z.object({ type: z.literal('close'), id: identifier, date: civilDate }).strict(),
]);

export function advancePublicIncident(source: MentalPublicState, incidentId: string, input: PublicIncidentAction): MentalPublicState {
  const action = incidentActionSchema.parse(input);
  const incident = source.incidents.find((item) => item.id === incidentId);
  if (!incident) throw new Error('Incidente público não encontrado');
  if (incident.actionIds.includes(action.id)) return source;
  if (action.date < incident.lastActionAt) throw new Error('Data anterior à última etapa do incidente');
  const expected = { publish: 'rumor', respond: 'publication', apply_consequence: 'response', close: 'consequence' } as const;
  if (incident.phase !== expected[action.type]) throw new Error('Etapa do incidente indisponível');
  const next = { ...incident, lastActionAt: action.date, actionIds: [...incident.actionIds, action.id] };
  let state = source;
  switch (action.type) {
    case 'publish': next.phase = 'publication'; break;
    case 'respond': next.phase = 'response'; next.response = action.response; break;
    case 'close': next.phase = 'closed'; break;
    case 'apply_consequence': {
      const confirmed = action.outcome === 'confirmed';
      const cost = action.cost ?? 0;
      if (confirmed && incident.evidence !== 'recorded') throw new Error('Alegação sem evidência registrada');
      if (cost > 0) {
        const obligation = state.obligations.find((item) => item.id === incident.obligationId);
        if (!confirmed || !obligation || obligation.establishedAt >= incident.date || cost > obligation.maxCost
          || state.incidents.some((item) => item.obligationId === obligation.id && (item.cost ?? 0) > 0)) {
          throw new Error('Penalidade fora da obrigação informada previamente');
        }
      }
      next.phase = 'consequence';
      next.outcome = action.outcome;
      if (cost) next.cost = cost;
      if (confirmed && incident.reach !== 'private') {
        state = applyMentalPublicEvent(state, { id: `media-consequence:${incident.id}`, date: action.date, cause: incident.cause,
          fameDelta: incident.severity + 1, followerPercent: -incident.severity / 20, publicTrustDelta: -4 * incident.severity,
          mood: { id: incident.severity === 3 ? 'under_pressure' : 'irritated', durationMonths: incident.severity === 3 ? 2 : 1 } });
      }
      break;
    }
  }
  return { ...state, incidents: state.incidents.map((item) => item.id === incidentId ? next : item) };
}
