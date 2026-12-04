import { calendarSeed } from './calendar-budget';
import type { SocialPerson } from './social-life';

export type RelationshipStage = 'conhecidos'|'ficantes'|'namoro'|'noivado'|'casamento'|'pausa'|'ex';
export type RelationshipAction = 'encontro'|'ficar'|'namorar'|'noivar'|'casar'|'pausar'|'retomar'|'terminar'|'acordo-exclusivo'|'acordo-aberto';
export interface Relationship {
  id: string; npcId: string; stage: RelationshipStage; previousStage?: Exclude<RelationshipStage,'pausa'|'ex'>;
  since: string; stageSince: string; exclusive: boolean; affinity: number; trust: number;
  encounterMonths: string[]; history: Array<{ id: string; date: string; action: RelationshipAction|'incidente'|'descoberta'; note: string }>;
  incidents: Array<{ id: string; otherNpcId: string; createdAt: string; discoveryDate?: string; discovered: boolean }>;
}
export interface RelationshipState { version: 1; items: Relationship[]; processedActionIds: string[] }
export interface RelationshipContext { date: string; playerBorn: string; person: SocialPerson; actionId: string; ceremonyCost?: number; wallet?: number }
const clamp = (n: number) => Math.min(100, Math.max(0, n));
const msDay = 86_400_000;
const day = (date: string) => {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) || new Date(time).toISOString().slice(0,10)!==date) throw new Error('Data civil inválida');
  return time / msDay;
};
export function ageOnDate(born: string, date: string): number {
  day(born); day(date);
  const years = Number(date.slice(0,4)) - Number(born.slice(0,4));
  return years - (date.slice(5) < born.slice(5) ? 1 : 0);
}
function monthsBetween(start: string, end: string): number {
  day(start); day(end);
  return (Number(end.slice(0,4))-Number(start.slice(0,4)))*12 + Number(end.slice(5,7))-Number(start.slice(5,7))
    - (Number(end.slice(8))<Number(start.slice(8)) ? 1 : 0);
}
function addMonths(date: string, months: number): string {
  const [year, month, d] = date.split('-').map(Number);
  const first = new Date(Date.UTC(year,month-1+months,1));
  const last = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  return `${first.getUTCFullYear()}-${String(first.getUTCMonth()+1).padStart(2,'0')}-${String(Math.min(d,last)).padStart(2,'0')}`;
}
export function createRelationshipState(): RelationshipState { return { version: 1, items: [], processedActionIds: [] }; }
export function recordSocialExchange(state: RelationshipState, npcId: string, success: boolean): RelationshipState {
  return { ...state, items: state.items.map((item) => item.npcId === npcId && item.stage !== 'ex'
    ? { ...item, affinity: clamp(item.affinity + (success ? 7 : 2)), trust: clamp(item.trust + (success ? 3 : 1)) } : item) };
}

export const relationshipActionLabels: Record<RelationshipAction, string> = {
  encontro: 'Registrar encontro', ficar: 'Começar a ficar', namorar: 'Começar a namorar', noivar: 'Pedir em noivado',
  casar: 'Casar · cerimônia simples 5.000 do saldo virtual', pausar: 'Pausar vínculo', retomar: 'Retomar vínculo', terminar: 'Encerrar vínculo',
  'acordo-exclusivo': 'Combinar exclusividade', 'acordo-aberto': 'Abrir o acordo',
};

export function relationshipProgressHint(state: RelationshipState, person: SocialPerson, date: string, playerBorn: string) {
  const item = state.items.find((entry) => entry.npcId === person.id && entry.stage !== 'ex');
  if (item && item.stageSince > date) return 'Este vínculo foi atualizado após a data da cena. O vínculo atual será mantido.';
  if (ageOnDate(playerBorn, date) < 18 || ageOnDate(person.born, date) < 18) return 'Encontros de amizade estão disponíveis. Romance requer que os dois tenham pelo menos 18 anos.';
  if (item?.stage === 'pausa') return 'Retome o vínculo para voltar a registrar encontros.';
  if (item?.stage === 'ficantes' && !relationshipActions(state, person, date, playerBorn).includes('namorar'))
    return `Para namorar: dois meses com encontros (${item.encounterMonths.length}/2), afinidade 60 e confiança 50.`;
  if (item?.stage === 'namoro' && !relationshipActions(state, person, date, playerBorn).includes('noivar'))
    return 'Para noivar: 12 meses de namoro, afinidade 75 e confiança 65.';
  if (item?.stage === 'noivado' && !relationshipActions(state, person, date, playerBorn).includes('casar'))
    return 'Para casar: três meses de noivado, afinidade 70 e 5.000 do saldo virtual para a cerimônia.';
  if (item?.encounterMonths.includes(date.slice(0,7))) return 'O encontro deste mês já foi registrado.';
  return null;
}

export function relationshipActionBlock(state: RelationshipState, action: RelationshipAction, personId: string, wallet: number, cost: number) {
  if (action !== 'casar') return null;
  if (state.items.some((item) => item.npcId !== personId && item.stage === 'casamento' && item.exclusive)) return 'Há um acordo de casamento exclusivo vigente.';
  if (cost > wallet) return 'Saldo insuficiente para a cerimônia.';
  return null;
}
export function relationshipActions(state: RelationshipState, person: SocialPerson, date: string, playerBorn: string): RelationshipAction[] {
  const item = state.items.find((entry)=>entry.npcId===person.id && entry.stage!=='ex');
  const adult = ageOnDate(playerBorn,date)>=18 && ageOnDate(person.born,date)>=18;
  if (!item) return adult ? ['encontro','ficar'] : ['encontro'];
  if (item.stageSince > date) return [];
  if (item.stage==='pausa') return ['retomar','terminar'];
  const actions: RelationshipAction[] = [...(item.encounterMonths.includes(date.slice(0,7)) ? [] : ['encontro' as const]),
    'pausar','terminar'];
  if (!adult) return actions;
  actions.push(item.exclusive?'acordo-aberto':'acordo-exclusivo');
  if (item.stage==='conhecidos') actions.push('ficar');
  if (item.stage==='ficantes' && item.affinity>=60 && item.trust>=50 && item.encounterMonths.length>=2) actions.push('namorar');
  if (item.stage==='namoro' && monthsBetween(item.stageSince,date)>=12 && item.affinity>=75 && item.trust>=65) actions.push('noivar');
  if (item.stage==='noivado' && monthsBetween(item.stageSince,date)>=3 && item.affinity>=70) actions.push('casar');
  return actions;
}
export function applyRelationshipAction(state: RelationshipState, action: RelationshipAction, context: RelationshipContext): { state: RelationshipState; cost: number } {
  const { person, date, actionId } = context;
  if (!actionId || state.processedActionIds.includes(actionId)) throw new Error('Ação já registrada');
  if (state.items.some((entry)=>entry.npcId===person.id && entry.stage!=='ex' && entry.stageSince>date)) throw new Error('Ação anterior ao vínculo atual');
  if (!relationshipActions(state,person,date,context.playerBorn).includes(action)) throw new Error('Transição indisponível');
  const cost = action==='casar' ? Math.max(0,Math.round(context.ceremonyCost??0)) : 0;
  const block = relationshipActionBlock(state, action, person.id, context.wallet ?? 0, cost);
  if (block) throw new Error(block);
  const existing = state.items.find((item)=>item.npcId===person.id && item.stage!=='ex');
  const baseId = `relationship:${person.id}:${date}`;
  const archivedOnDate = state.items.filter((item) => item.id === baseId || item.id.startsWith(`${baseId}:`)).length;
  const base: Relationship = existing ?? { id: archivedOnDate ? `${baseId}:${archivedOnDate + 1}` : baseId,npcId:person.id,stage:'conhecidos',since:date,stageSince:date,
    exclusive:false,affinity:person.affinity,trust:person.trust,encounterMonths:[],history:[],incidents:[] };
  let stage = base.stage, previousStage = base.previousStage, exclusive=base.exclusive;
  if (action==='ficar') stage='ficantes';
  if (action==='namorar') stage='namoro';
  if (action==='noivar') stage='noivado';
  if (action==='casar') stage='casamento';
  if (action==='pausar') { previousStage=base.stage as Relationship['previousStage']; stage='pausa'; }
  if (action==='retomar') stage=base.previousStage??'conhecidos';
  if (action==='terminar') { previousStage=base.stage==='pausa'?base.previousStage:base.stage as Relationship['previousStage'];stage='ex';exclusive=false; }
  if (action==='acordo-exclusivo') exclusive=true;
  if (action==='acordo-aberto') exclusive=false;
  const encounterMonths = action==='encontro' && !base.encounterMonths.includes(date.slice(0,7))
    ? [...base.encounterMonths,date.slice(0,7)] : base.encounterMonths;
  const item:Relationship = { ...base,stage,previousStage,exclusive,stageSince:stage!==base.stage?date:base.stageSince,encounterMonths,
    affinity:clamp(base.affinity+(action==='encontro'?5:0)),trust:clamp(base.trust+(action==='encontro'?3:0)),
    history:[...base.history,{id:actionId,date,action,note:action==='casar'?`Cerimônia escolhida; custo de ${cost} no saldo virtual`:action}] };
  return { cost,state:{version:1,items:existing?state.items.map((entry)=>entry===existing?item:entry):[...state.items,item],
    processedActionIds:[...state.processedActionIds,actionId]} };
}

export function wouldBreakAgreement(state: RelationshipState, action: RelationshipAction, personId: string) {
  return (action === 'ficar' || action === 'namorar') &&
    state.items.some((item) => item.npcId !== personId && item.exclusive && item.stage !== 'ex');
}

export function applySocialRelationshipAction(state: RelationshipState, action: RelationshipAction,
  context: RelationshipContext & { seed: number; seasonId: string; gentle?: boolean }) {
  if (context.gentle && wouldBreakAgreement(state, action, context.person.id))
    throw new Error('Esta ação quebra um acordo vigente e está desativada nas suas preferências.');
  const result = applyRelationshipAction(state, action, context);
  if (action !== 'ficar' && action !== 'namorar') return result;
  let next = result.state;
  for (const partner of state.items.filter((item) => item.npcId !== context.person.id && item.exclusive && item.stage !== 'ex')) {
    next = registerAgreementIncident(next, { id: `agreement:${context.actionId}:${partner.npcId}`, partnerId: partner.npcId,
      otherNpcId: context.person.id, date: context.date, seed: context.seed, seasonId: context.seasonId,
      exposure: context.person.exposure, publicIncidents: partner.incidents.filter((incident) => incident.discovered).length });
  }
  return { ...result, state: next };
}
export function registerAgreementIncident(state: RelationshipState, input:{id:string;partnerId:string;otherNpcId:string;date:string;seed:number;exposure:number;publicIncidents:number;seasonId:string}):RelationshipState {
  const partner=state.items.find((item)=>item.npcId===input.partnerId && item.stage!=='ex');
  if (!partner?.exclusive || input.partnerId===input.otherNpcId) throw new Error('Nenhum acordo exclusivo quebrado');
  if (partner.incidents.some((item)=>item.id===input.id)) return state;
  const chance=Math.max(.05,Math.min(.55,.05+Math.max(0,Math.min(1,input.exposure))*.20+Math.max(0,Math.min(2,input.publicIncidents))*.10));
  let discoveryDate:string|undefined;
  for(let month=1;month<=3;month++) if(calendarSeed(input.seed,input.seasonId,'agreement-discovery',input.id,month)/0x1_0000_0000<chance){discoveryDate=addMonths(input.date,month);break;}
  return {...state,items:state.items.map((item)=>item!==partner?item:{...item,incidents:[...item.incidents,{id:input.id,otherNpcId:input.otherNpcId,createdAt:input.date,discoveryDate,discovered:false}],
    history:[...item.history,{id:input.id,date:input.date,action:'incidente',note:'Quebra de acordo registrada, ainda privada'}]})};
}
export function resolveScheduledDiscovery(state:RelationshipState,date:string):RelationshipState {
  day(date);
  return {...state,items:state.items.map((item)=>{
    const due=item.incidents.filter((incident)=>!incident.discovered && incident.discoveryDate && incident.discoveryDate<=date);
    if(!due.length)return item;
    const trust = clamp(item.trust-20*due.length);
    const choosesToLeave = trust < 25 && ['namoro','noivado','casamento'].includes(item.stage);
    return {...item,trust,stage:choosesToLeave?'ex' as const:item.stage,
      previousStage:choosesToLeave?item.stage as Relationship['previousStage']:item.previousStage,
      stageSince:choosesToLeave?date:item.stageSince,exclusive:choosesToLeave?false:item.exclusive,
      incidents:item.incidents.map((incident)=>due.includes(incident)?{...incident,discovered:true}:incident),
      history:[...item.history,...due.map((incident)=>({id:`discovery:${incident.id}`,date:incident.discoveryDate!,action:'descoberta' as const,note:'Quebra de acordo conhecida'})),
        ...(choosesToLeave?[{id:`npc-breakup:${item.id}:${date}`,date,action:'terminar' as const,note:'A outra pessoa decidiu encerrar o vínculo após a quebra de confiança'}]:[])]};
  })};
}
