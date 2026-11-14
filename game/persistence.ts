import type { CareerState, CareerEvent, SeasonResult } from './types';
import type { MiniGameDefinition } from './minigames';
import { z } from 'zod';
import { assertCareerVNext, migrateLegacyCareer, reduceCareerVNext, type CareerVNext, type VNextCommand } from './vnext';
import { parseAvatarIdentity, validateAthleteName } from './avatar';
import { parseTrialState, parseYouthRecord } from './onboarding';

const finite=z.number().finite();
const quality=z.number().int().min(0).max(100);
const avatarSchema=z.object({version:z.literal(1),skinTone:z.enum(['claro','medio','escuro','retinto']),face:z.enum(['oval','angular','redondo']),eyes:z.enum(['castanho','mel','verde','azul']),brows:z.enum(['suave','marcada']),hairStyle:z.enum(['curto','crespo','medio','raspado']),hairColor:z.enum(['preto','castanho','loiro','ruivo']),beard:z.enum(['nenhuma','rala','cheia']),accessory:z.enum(['nenhum','faixa','munhequeira']),uniform:z.enum(['verde','azul','vermelho','branco','dourado']).optional(),nickname:z.string().min(2).max(24).optional()}).strict();
const qualitiesSchema=z.object({pass:quality,shot:quality,control:quality});
const trialSchema=z.object({version:z.literal(1),seed:finite,position:z.enum(['GOL','MEI','ATA']),phase:z.enum(['tutorial','active','review','confirmed']),attempt:z.union([z.literal(1),z.literal(2)]),taskIndex:z.number().int().min(0).max(3),scores:qualitiesSchema.partial(),attempts:z.array(qualitiesSchema).max(2),processedActionIds:z.array(z.string().min(1).max(120)).max(6)}).strict();
const youthSchema=z.object({version:z.literal(1),id:z.string(),playerId:z.string(),clubId:z.string(),position:z.enum(['GOL','MEI','ATA']),qualities:qualitiesSchema,score:quality,promotionAge:z.number().int().min(16).max(19),technicalBonus:z.union([z.literal(0),z.literal(1),z.literal(3),z.literal(5)]),fameBonus:z.union([z.literal(0),z.literal(2),z.literal(4),z.literal(6)]),narrativeTier:z.string(),youthSeasons:z.number().int().min(2).max(5),youthGoals:z.number().int().min(0),trophies:z.array(z.object({id:z.string(),competitionId:z.string(),title:z.string()})).max(3),initialFame:z.number().int().min(0).max(14),clubPotential:quality}).strict();
const debutActionSchema=z.enum(['received','intercepted','goal','saved','blocked','post','wide','short','keeperCatch','keeperMiss']);
const debutResultSchema=z.object({version:z.literal(1),momentId:z.string(),fixtureId:z.string(),attemptsUsed:z.number().int().min(1).max(2),actionResults:z.array(debutActionSchema).min(1).max(4),scoreDelta:z.object({home:z.number().int().min(0).max(1),away:z.literal(0)}),scorerId:z.string().optional(),assisterId:z.string().optional(),outcome:debutActionSchema,completedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}T23:59:00\.000Z$/)}).passthrough();
const onboardingSchema=z.object({version:z.literal(1),stage:z.enum(['trial','debut','complete']),trial:trialSchema,profile:z.enum(['equilibrado','matador','arrancador','coletivo','armador','condutor','organizador','reflexos','antecipador','comandante']),youth:youthSchema.optional(),debut:debutResultSchema.optional(),debutMomentId:z.string().optional(),debutRating:z.number().min(0).max(10).optional(),sportsMomentsUsed:z.number().int().min(0).max(3).optional()}).strict();
const eventSchema=z.object({id:z.string(),title:z.string(),copy:z.string(),choices:z.array(z.object({label:z.string()}).passthrough()).min(1)}).passthrough();
const seasonSchema=z.object({season:finite,games:finite,goals:finite,assists:finite,cleanSheets:finite,events:z.array(eventSchema)}).passthrough();
const offerSchema=z.object({clubId:z.string(),monthlySalary:finite.nonnegative(),seasons:finite,role:z.enum(['promessa','rotacao','titular','estrela']),expectedMinutes:finite,idolatryChange:finite,kind:z.enum(['transfer','loan']).optional()}).passthrough();
const marketSchema=z.object({season:finite,offers:z.array(offerSchema),renewal:offerSchema,phase:z.enum(['preference','offers']).optional(),kind:z.enum(['transfer','loan']).optional(),preferredCountry:z.string().optional()}).passthrough();
const careerSchema=z.object({
 seed:finite,season:finite,balance:finite,history:z.array(seasonSchema),
 onboarding:onboardingSchema.optional(),
 renewalCount:z.number().int().min(0).optional(),
 evolutionRulesVersion:z.literal(2).optional(),initialClubId:z.string().optional(),
 cardEvolution:z.object({season:finite,gains:z.record(z.string(),finite),losses:z.record(z.string(),finite),ovrBefore:finite}).optional(),
 playStyle:z.enum(['skill','luck','mixed']).optional(),
 miniGameHistory:z.array(z.object({season:finite,decisionId:z.string(),gameId:z.string()})).optional(),
 cardRedraws:z.object({used:z.number().int().min(0).max(3),lastSeason:finite,nonce:z.number().int().min(0)}).optional(),
 marketWindow:marketSchema.optional(),marketAfterLoan:marketSchema.optional(),pendingTransfer:offerSchema.optional(),
 player:z.object({id:z.string(),name:z.string(),avatar:avatarSchema.optional(),clubId:z.string(),nationality:z.string(),age:finite,form:finite,fame:finite,salary:finite,marketValue:finite,games:finite,goals:finite,assists:finite,cleanSheets:finite,saves:finite,injuries:finite,titles:z.array(z.string()),awards:z.array(z.string()),judasAt:z.array(z.string()),clubIdolatry:z.record(z.string(),finite)}).passthrough(),
 contract:z.object({clubId:z.string(),monthlySalary:finite,seasonsRemaining:finite,role:z.enum(['promessa','rotacao','titular','estrela']),expectedMinutes:finite}).passthrough(),
 shop:z.object({ownedPermanent:z.array(z.string()),activeSeasonal:z.array(z.string()),freeUses:z.array(z.string())}).passthrough(),
 nationalTeam:z.object({games:finite,goals:finite,assists:finite,titles:z.array(z.string())}).passthrough(),
 clubHistory:z.array(z.object({clubId:z.string(),titles:z.array(z.string())})),
 leagueAssignments:z.record(z.string(),z.string()),leagueTables:z.record(z.string(),z.object({entries:z.array(z.object({clubId:z.string(),points:finite,position:finite}).passthrough())}).passthrough()),
}).passthrough();

export interface CareerFlow {
  screen: string; lastResult: SeasonResult | null; event: CareerEvent | null;
  eventQueue: CareerEvent[]; seasonSummary: boolean; seasonConsequences: string[];
  upgradeReady: boolean; activeGame: MiniGameDefinition | null; gameAttempt: number;
  finalQueue: NonNullable<SeasonResult['finals']>;
  celebration: { title: string; access?: string } | null;
}
export interface SaveEnvelope { version: 8; career: CareerState; flow?: CareerFlow }
export const SAVE_KEY = 'o-rei-career';
export const BACKUP_KEY = 'o-rei-career:backup';
// Translate legacy competition labels at read time without changing the stored original.
const oldCompetitionNames:Record<string,string>={'Κύπελλο Ελλάδας':'Copa da Grécia','كأس خادم الحرمين الشريفين':'Copa do Rei Saudita','كأس السوبر السعودي':'Supercopa Saudita','天皇杯':'Copa do Imperador'};
function translateCompetitionLabels(value:unknown,key=''):unknown {
  if(Array.isArray(value)) return value.map(item=>translateCompetitionLabels(item,key));
  if(value && typeof value==='object') return Object.fromEntries(Object.entries(value).map(([name,item])=>[name,translateCompetitionLabels(item,name)]));
  if(typeof value==='string') {
    if(oldCompetitionNames[value]&&!['name','id','clubId','playerId'].includes(key)) return oldCompetitionNames[value];
    if(['competitionName','currentCompetition','leagueName','competition','title','titles','label','source'].includes(key)) return Object.entries(oldCompetitionNames).reduce((text,[oldName,newName])=>text.replaceAll(oldName,newName),value);
  }
  return value;
}
export function decodeSave(raw: string): SaveEnvelope {
  const parsed = JSON.parse(raw);
  const career = parsed.version === 8 ? parsed.career : parsed;
  if (!careerSchema.safeParse(career).success || ![6, 7, 8].includes(career?.saveVersion) || !['GOL','MEI','ATA'].includes(career?.player?.position)
    || !Array.isArray(career.history) || !career.contract || !career.shop
    || !Number.isFinite(career.season) || !Number.isFinite(career.balance)
    || Object.values(career.player.attributes ?? {}).length !== 12
    || !Object.values(career.player.attributes).every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100)) {
    throw new Error('Save incompatível ou danificado. O arquivo original foi preservado.');
  }
  if (parsed.version === 8 && parsed.flow && (!Array.isArray(parsed.flow.eventQueue) || !Array.isArray(parsed.flow.finalQueue))) throw new Error('Etapa do save inválida.');
  if (career.player.avatar) parseAvatarIdentity(career.player.avatar, career.player.age);
  if (career.onboarding) {
    validateAthleteName(career.player.name);
    parseTrialState(JSON.stringify(career.onboarding.trial));
    if (career.onboarding.trial.seed !== career.seed || career.onboarding.trial.position !== career.player.position) throw new Error('Peneira não pertence a esta carreira.');
    if (career.onboarding.stage !== 'trial' && (!career.onboarding.youth || career.onboarding.trial.phase !== 'confirmed')) throw new Error('Promoção juvenil incompleta.');
    if (career.onboarding.youth) {
      const youth = parseYouthRecord(career.onboarding.youth);
      if (youth.playerId !== career.player.id || youth.clubId !== career.initialClubId || youth.position !== career.player.position) throw new Error('Base juvenil não pertence a esta carreira.');
    }
    if (career.onboarding.stage === 'complete') {
      const debut = career.onboarding.debut;
      if (!debut || debut.momentId !== career.onboarding.debutMomentId || !debut.momentId.startsWith(`debut:${career.player.id}:`) || career.onboarding.sportsMomentsUsed !== 1 || debut.actionResults.at(-1) !== debut.outcome || debut.scoreDelta.home !== (debut.outcome === 'goal' ? 1 : 0) || debut.scoreDelta.away !== 0) throw new Error('Estreia incompleta.');
      if (career.player.position === 'GOL' ? !['keeperCatch','keeperMiss','intercepted','short'].includes(debut.outcome) : !['goal','saved','blocked','post','wide','intercepted','short'].includes(debut.outcome)) throw new Error('Resultado de estreia incompatível com a posição.');
    }
  }
  return { version: 8, career: translateCompetitionLabels({ ...career, saveVersion: 8 }) as CareerState, flow: parsed.version === 8 ? translateCompetitionLabels(parsed.flow) as CareerFlow|undefined : undefined };
}
export function readSave(storage: Pick<Storage,'getItem'>): { save?: SaveEnvelope; warning?: string } {
  const raw = storage.getItem(SAVE_KEY);
  if (!raw) return {};
  try { return { save: decodeSave(raw) }; } catch {
    const backup = storage.getItem(BACKUP_KEY);
    if (backup) try { return { save: decodeSave(backup), warning: 'Backup recuperado. O save danificado continua preservado até você salvar novamente.' }; } catch { /* Keep both originals. */ }
    return { warning: 'Não foi possível abrir a carreira. Seus dados foram preservados. Importe um backup válido.' };
  }
}
export function writeSave(storage: Pick<Storage,'getItem'|'setItem'>, save: SaveEnvelope) {
  const next = JSON.stringify(save); decodeSave(next);
  const old = storage.getItem(SAVE_KEY);
  if (old && old !== next) { try { decodeSave(old); storage.setItem(BACKUP_KEY, old); } catch { storage.setItem('o-rei-career:damaged', old); } }
  storage.setItem(SAVE_KEY, next);
}

// Compatibility for future backend adapters; local saves use the validated envelope.
export interface CareerRepository {load():Promise<CareerState|null>;save(career:CareerState):Promise<void>;clear():Promise<void>}
export class LocalCareerRepository implements CareerRepository {
 async load(){return typeof window==='undefined'?null:readSave(localStorage).save?.career??null}
 async save(career:CareerState){if(typeof window!=='undefined')writeSave(localStorage,{version:8,career})}
 async clear(){if(typeof window!=='undefined'){const raw=localStorage.getItem(SAVE_KEY);if(raw)localStorage.setItem(BACKUP_KEY,raw);localStorage.removeItem(SAVE_KEY)}}
}
export interface CloudCareerGateway {read(userId:string):Promise<CareerState|null>;write(userId:string,career:CareerState):Promise<void>}
export async function syncCareer(local:CareerRepository,cloud:CloudCareerGateway,userId:string){const career=await local.load();if(career)await cloud.write(userId,career);return cloud.read(userId)}

/** V9 is a parallel checkpoint. The live v8 career, sync adapter, and import/export stay usable. */
export const VNEXT_SAVE_KEY = `${SAVE_KEY}:vnext`;
export const VNEXT_BACKUP_KEY = `${VNEXT_SAVE_KEY}:backup`;
function checksum(data: string): string {
  let value = 2166136261;
  for (let index = 0; index < data.length; index++) { value ^= data.charCodeAt(index); value = Math.imul(value, 16777619); }
  return (value >>> 0).toString(16).padStart(8, '0');
}
export function decodeVNext(raw: string): CareerVNext {
  const envelope: unknown = JSON.parse(raw);
  if (!envelope || typeof envelope !== 'object') throw new Error('Envelope vNext inválido');
  const fields = envelope as { version?: number; career?: unknown; checksum?: string };
  if (fields.version !== 9 || !fields.career || typeof fields.checksum !== 'string') throw new Error('Versão vNext incompatível');
  if (checksum(JSON.stringify(fields.career)) !== fields.checksum) throw new Error('Checksum do save vNext divergente');
  assertCareerVNext(fields.career);
  if (fields.career.legacy) decodeSave(JSON.stringify({ version: 8, career: fields.career.legacy.career, flow: fields.career.legacy.flow }));
  return fields.career;
}
export function encodeVNext(career: CareerVNext): string {
  assertCareerVNext(career);
  return JSON.stringify({ version: 9, career, checksum: checksum(JSON.stringify(career)) });
}
export function readVNext(storage: Pick<Storage, 'getItem'>): { career?: CareerVNext; warning?: string; source?: 'vnext' | 'backup' | 'legacy' } {
  const raw = storage.getItem(VNEXT_SAVE_KEY);
  if (raw) try { return { career: decodeVNext(raw), source: 'vnext' }; } catch { /* Preserve for diagnostic export. */ }
  const backup = storage.getItem(VNEXT_BACKUP_KEY);
  if (backup) try { return { career: decodeVNext(backup), source: 'backup', warning: 'Checkpoint anterior recuperado; o original foi preservado.' }; } catch { /* Preserve both. */ }
  if (raw) return { warning: 'Save vNext incompatível; exporte o diagnóstico antes de restaurar.' };
  const legacyRead = readSave(storage);
  if (legacyRead.save) try {
    const original = storage.getItem(legacyRead.warning ? BACKUP_KEY : SAVE_KEY);
    const parsedOriginal = original ? JSON.parse(original) : undefined;
    const sourceVersion = parsedOriginal?.version === 8 ? 8 : parsedOriginal?.saveVersion ?? 8;
    const save = legacyRead.save;
    return { career: migrateLegacyCareer(save.career, save.flow, sourceVersion), source: 'legacy' };
  } catch { /* The old read path handles backup and diagnostics. */ }
  return legacyRead.warning ? { warning: legacyRead.warning } : {};
}
export function writeVNext(storage: Pick<Storage, 'getItem' | 'setItem'>, career: CareerVNext): void {
  const next = encodeVNext(career);
  const old = storage.getItem(VNEXT_SAVE_KEY);
  if (old && old !== next) {
    try { decodeVNext(old); storage.setItem(VNEXT_BACKUP_KEY, old); }
    catch { storage.setItem(`${VNEXT_SAVE_KEY}:damaged`, old); }
  }
  storage.setItem(VNEXT_SAVE_KEY, next);
}
export function dispatchVNext(storage: Pick<Storage, 'getItem' | 'setItem'>, command: VNextCommand): CareerVNext {
  const loaded = readVNext(storage);
  if (!loaded.career) throw new Error(loaded.warning ?? 'Carreira não encontrada');
  const next = reduceCareerVNext(loaded.career, command);
  if (next !== loaded.career || loaded.source === 'legacy') writeVNext(storage, next);
  return next;
}
export function exportSaveDiagnostic(storage: Pick<Storage, 'getItem'>) {
  return JSON.stringify({ createdAt: new Date().toISOString(), rawLegacy: storage.getItem(SAVE_KEY), rawLegacyBackup: storage.getItem(BACKUP_KEY), rawVNext: storage.getItem(VNEXT_SAVE_KEY), rawVNextBackup: storage.getItem(VNEXT_BACKUP_KEY) });
}
