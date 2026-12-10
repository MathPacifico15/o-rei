import type { CareerState, CareerEvent, SeasonResult } from './types';
import type { MiniGameDefinition } from './minigames';
import { z } from 'zod';
import { gzipSync, gunzipSync, strFromU8, strToU8 } from 'fflate';
import { assertCareerVNext, migrateLegacyCareer, reduceCareerVNext, type CareerVNext, type VNextCommand } from './vnext';
import { parseAvatarIdentity, validateAthleteName } from './avatar';
import { parseTrialState, parseYouthRecord } from './onboarding';
import { countries } from './countries';
import { mentalPublicSchema } from './mental-public';
import { validateLeisure } from './leisure';
import { validateShopWallet } from './shop-rules';
import { validateEligibility } from './eligibility';
import { validContractDate, validateCareerContracts } from './contracts';

const finite=z.number().finite();
const civilDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value)=>{
  const parsed=Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===value;
},'Data civil inválida');
const quality=z.number().int().min(0).max(100);
const avatarSchema=z.object({version:z.literal(1),skinTone:z.enum(['claro','medio','escuro','retinto']),face:z.enum(['oval','angular','redondo']),eyes:z.enum(['castanho','mel','verde','azul']),brows:z.enum(['suave','marcada']),hairStyle:z.enum(['curto','crespo','medio','raspado']),hairColor:z.enum(['preto','castanho','loiro','ruivo']),beard:z.enum(['nenhuma','rala','cheia']),accessory:z.enum(['nenhum','faixa','munhequeira']),uniform:z.enum(['verde','azul','vermelho','branco','dourado']).optional(),nickname:z.string().min(2).max(24).optional()}).strict();
const qualitiesSchema=z.object({pass:quality,shot:quality,control:quality});
const trialSchema=z.object({version:z.literal(1),seed:finite,position:z.enum(['GOL','MEI','ATA']),phase:z.enum(['tutorial','active','review','confirmed']),attempt:z.union([z.literal(1),z.literal(2)]),taskIndex:z.number().int().min(0).max(3),scores:qualitiesSchema.partial(),attempts:z.array(qualitiesSchema).max(2),processedActionIds:z.array(z.string().min(1).max(120)).max(6)}).strict();
const youthSchema=z.object({version:z.literal(1),id:z.string(),playerId:z.string(),clubId:z.string(),position:z.enum(['GOL','MEI','ATA']),qualities:qualitiesSchema,score:quality,promotionAge:z.number().int().min(16).max(19),technicalBonus:z.union([z.literal(0),z.literal(1),z.literal(3),z.literal(5)]),fameBonus:z.union([z.literal(0),z.literal(2),z.literal(4),z.literal(6)]),narrativeTier:z.string(),youthSeasons:z.number().int().min(2).max(5),youthGoals:z.number().int().min(0),trophies:z.array(z.object({id:z.string(),competitionId:z.string(),title:z.string()})).max(3),initialFame:z.number().int().min(0).max(14),clubPotential:quality}).strict();
const physicalActionSchema=z.enum(['received','returned','intercepted','goal','saved','blocked','post','wide','short','keeperCatch','keeperMiss']);
const physicalResultSchema=z.object({version:z.literal(1),momentId:z.string().min(1),fixtureId:z.string().min(1),attemptsUsed:z.number().int().min(1).max(2),actionResults:z.array(physicalActionSchema).min(1).max(6),scoreDelta:z.object({home:z.number().int().min(0).max(1),away:z.literal(0)}).strict(),scorerId:z.string().optional(),assisterId:z.string().optional(),outcome:physicalActionSchema,completedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}T23:59:00\.000Z$/)}).strict();
const debutResultSchema = physicalResultSchema.passthrough();
const debutAttributeValue = z.number().int().min(1).max(99);
const debutAttributesSchema = z.object({
  reflexo: debutAttributeValue, elasticidade: debutAttributeValue, posicionamento: debutAttributeValue,
  saida: debutAttributeValue, lideranca: debutAttributeValue, fisico: debutAttributeValue,
  velocidade: debutAttributeValue, passe: debutAttributeValue, finalizacao: debutAttributeValue,
  drible: debutAttributeValue, cabecada: debutAttributeValue, forca: debutAttributeValue,
}).strict();
const onboardingSchema=z.object({version:z.literal(1),stage:z.enum(['trial','debut','complete']),trial:trialSchema,profile:z.enum(['equilibrado','matador','arrancador','coletivo','armador','condutor','organizador','reflexos','antecipador','comandante']),youth:youthSchema.optional(),debut:debutResultSchema.optional(),debutMomentId:z.string().optional(),debutAttributesSnapshot:debutAttributesSchema.optional(),debutRating:z.number().min(0).max(10).optional(),sportsMomentsUsed:z.number().int().min(0).max(3).optional(),debutMissedForInjury:z.object({date:civilDate,availableOn:civilDate}).strict().optional()}).strict();
const eventSchema=z.object({id:z.string(),title:z.string(),copy:z.string(),mentalTemplate:z.enum(['press-rumor','press-publication','press-contract','press-obligation']).optional(),choices:z.array(z.object({label:z.string()}).passthrough()).min(1)}).passthrough();
const seasonSchema=z.object({season:finite,games:finite,goals:finite,assists:finite,cleanSheets:finite,events:z.array(eventSchema)}).passthrough();
const offerSchema=z.object({expiresAt:z.string().refine(validContractDate).optional(),clubId:z.string(),monthlySalary:finite.nonnegative(),seasons:finite,role:z.enum(['promessa','rotacao','titular','estrela']),expectedMinutes:finite,idolatryChange:finite,kind:z.enum(['transfer','loan']).optional()}).passthrough();
const marketSchema=z.object({season:finite,offers:z.array(offerSchema),renewal:offerSchema,phase:z.enum(['preference','offers']).optional(),kind:z.enum(['transfer','loan']).optional(),preferredCountry:z.string().optional()}).passthrough();

const momentScoreSchema=z.object({home:z.number().int().nonnegative(),away:z.number().int().nonnegative()}).strict();
const fixtureSchema=z.object({id:z.string().min(1),date:civilDate,homeId:z.string().min(1),awayId:z.string().min(1),editionId:z.string().min(1),phase:z.string().min(1),status:z.enum(['scheduled','complete']),decisive:z.boolean(),score:z.object({home:z.number().int().nonnegative(),away:z.number().int().nonnegative(),aggregate:momentScoreSchema.optional(),extraTime:z.object({home:z.number().int().nonnegative(),away:z.number().int().nonnegative()}).optional(),penalties:z.object({home:z.number().int().nonnegative(),away:z.number().int().nonnegative()}).optional()}).optional()}).strict();
const editionSchema=z.object({id:z.string().min(1),competitionId:z.string().min(1),seasonId:z.string().min(1),start:civilDate,end:civilDate,participants:z.array(z.string().min(1)).min(2),fixtures:z.array(fixtureSchema),standings:z.array(z.object({clubId:z.string(),position:finite,points:finite}).passthrough()),status:z.enum(['scheduled','active','complete']),winnerId:z.string().optional(),format:z.enum(['league','knockout','external']),seed:finite,pointsForWin:finite,tiePolicy:z.enum(['extraTimeAndPenalties','penalties']).optional(),scoringModel:z.literal('knockout-v2').optional(),eliminated:z.record(z.string(),z.object({date:civilDate,fixtureId:z.string()})),currentRound:z.number().int().nonnegative(),roundByes:z.array(z.string())}).strict();
const stintSchema=z.object({id:z.string().min(1),clubId:z.string().min(1),contractId:z.string().min(1),start:civilDate,end:civilDate.optional()}).strict();
const momentStatsSchema=z.object({goals:z.number().int().nonnegative(),assists:z.number().int().nonnegative(),saves:z.number().int().nonnegative()}).strict();
const momentResultSchema=z.object({version:z.literal(1),momentId:z.string().min(1),fixtureId:z.string().min(1),gameId:z.string().min(1),won:z.boolean(),attemptsUsed:z.number().int().min(1).max(3),outcome:z.enum(['goal','assist','save','pass','miss']),scoreAtMoment:momentScoreSchema,scoreDelta:momentScoreSchema,finalScore:z.object({home:z.number().int().nonnegative(),away:z.number().int().nonnegative(),aggregate:momentScoreSchema.optional(),extraTime:momentScoreSchema.optional(),penalties:momentScoreSchema.optional()}),playerStats:momentStatsSchema,scorerId:z.string().optional(),assisterId:z.string().optional(),completedAt:z.string(),physicalResult:physicalResultSchema.optional()}).strict().superRefine((result,ctx)=>{
  const p=result.physicalResult;
  if(!p)return;
  const won=p.outcome==='goal'||p.outcome==='keeperCatch';
  if(p.momentId!==result.momentId||p.fixtureId!==result.fixtureId||p.attemptsUsed!==result.attemptsUsed||p.completedAt!==result.completedAt
    ||!['intercepted','goal','saved','blocked','post','wide','short','keeperCatch','keeperMiss'].includes(p.outcome)
    ||p.actionResults.at(-1)!==p.outcome||result.gameId!==`special3d:${p.outcome}`||result.won!==won
    ||p.scoreDelta.home!==(p.outcome==='goal'?1:0)||result.scoreDelta.home+result.scoreDelta.away!==p.scoreDelta.home
    ||result.outcome!==(p.outcome==='goal'?'goal':p.outcome==='keeperCatch'?'save':'miss')
    ||(p.scorerId!==undefined&&(p.outcome!=='goal'||p.scorerId!==result.scorerId))||p.assisterId!==undefined)
    ctx.addIssue({code:'custom',message:'Resultado físico 3D incompatível'});
});
const momentSchema=z.object({version:z.literal(1),id:z.string().min(1),fixtureId:z.string().min(1),editionId:z.string().min(1),seasonId:z.string().min(1),playerId:z.string().min(1),playerClubId:z.string().min(1),position:z.enum(['ATA','MEI','GOL']),minute:z.number().int().min(1).max(90),score:momentScoreSchema,aggregate:momentScoreSchema.optional(),objective:z.enum(['scoreToEqualize','scoreToWin','score','assist','createChance','protectLead']),sceneTemplateId:z.string().min(1),effectiveAttributesSnapshot:z.record(z.string(),finite),attemptsUsed:z.number().int().min(0).max(3),phase:z.enum(['pending','resolved']),mode:z.enum(['normal','special3d']),seed:finite,resolved:momentResultSchema.optional()}).strict();
const appearanceSchema=z.object({clubId:z.string().min(1),played:z.boolean(),role:z.enum(['promessa','rotacao','titular','estrela']),expectedMinutes:finite,injured:z.boolean(),contractId:z.string().min(1).optional(),reason:z.enum(['injury','suspension','bench']).optional()}).strict();
const socialPersonSchema=z.object({id:z.string().min(1),givenName:z.string().min(1).max(40),surname:z.string().min(1).max(40),born:civilDate,
 avatar:z.object({skin:z.string(),hair:z.string(),shirt:z.string()}).strict(),occupation:z.string().max(80),
 preference:z.enum(['conversa','futebol','musica']),limits:z.array(z.string().max(100)),affinity:finite.min(0).max(100),
 trust:finite.min(0).max(100),exposure:finite.min(0).max(1),history:z.array(z.object({eventId:z.string(),date:civilDate,
 choice:z.string().max(120),success:z.boolean()}).strict())}).strict();
const familyChildSchema=z.object({id:z.string(),name:z.string().min(1).max(24),born:civilDate,responsibleIds:z.array(z.string()),
 residence:z.enum(['withPlayer','withOther','shared']),presence:finite.min(0).max(100),memories:z.array(z.object({id:z.string(),date:civilDate,label:z.string(),presenceDelta:finite}).strict())}).strict();
const familyPlanSchema=z.object({id:z.string(),kind:z.enum(['gestation','adoption']),startedAt:civilDate,dueAt:civilDate,
 responsibleIds:z.array(z.string()),status:z.enum(['pending','arrived']),childId:z.string().optional()}).strict();
const familySchema=z.object({version:z.literal(1),children:z.array(familyChildSchema),plans:z.array(familyPlanSchema),processedActionIds:z.array(z.string())}).strict();
const relationshipSchema=z.object({id:z.string(),npcId:z.string(),stage:z.enum(['conhecidos','ficantes','namoro','noivado','casamento','pausa','ex']),
 previousStage:z.enum(['conhecidos','ficantes','namoro','noivado','casamento']).optional(),since:civilDate,stageSince:civilDate,
 exclusive:z.boolean(),affinity:finite.min(0).max(100),trust:finite.min(0).max(100),encounterMonths:z.array(z.string()),
 history:z.array(z.object({id:z.string(),date:civilDate,action:z.enum(['encontro','ficar','namorar','noivar','casar','pausar','retomar','terminar','acordo-exclusivo','acordo-aberto','incidente','descoberta']),note:z.string()}).strict()),
 incidents:z.array(z.object({id:z.string(),otherNpcId:z.string(),createdAt:civilDate,discoveryDate:civilDate.optional(),discovered:z.boolean()}).strict())}).strict();
const relationshipsSchema=z.object({version:z.literal(1),items:z.array(relationshipSchema),processedActionIds:z.array(z.string())}).strict();
const socialLifeSchema=z.object({version:z.literal(1),people:z.array(socialPersonSchema),resolvedEventIds:z.array(z.string()),
 family:familySchema.optional(),relationships:relationshipsSchema.optional()}).strict()
 .refine((life)=>new Set(life.people.map((person)=>person.id)).size===life.people.length,'Pessoa social duplicada')
 .refine((life)=>new Set(life.resolvedEventIds).size===life.resolvedEventIds.length,'Cena social duplicada')
 .refine((life)=>life.relationships?.items.every((item)=>life.people.some((person)=>person.id===item.npcId))??true,'Vínculo sem pessoa')
 .refine((life)=>new Set(life.relationships?.items.map((item)=>item.id)).size===(life.relationships?.items.length??0),'Vínculo duplicado')
 .refine((life)=>new Set(life.relationships?.processedActionIds).size===(life.relationships?.processedActionIds.length??0),'Ação social duplicada')
 .refine((life)=>new Set(life.family?.children.map((child)=>child.id)).size===(life.family?.children.length??0),'Criança duplicada')
 .refine((life)=>new Set(life.family?.plans.map((plan)=>plan.id)).size===(life.family?.plans.length??0),'Plano familiar duplicado');
const attentionHistorySchema=z.array(z.object({seasonId:z.string().min(1),worldCupCalled:z.boolean(),worldCupPending:z.boolean().optional(),used:z.object({card:z.array(z.string()),social:z.array(z.string()),dilemma:z.array(z.string()),sport:z.array(z.string()),retrospective:z.array(z.string())})}).passthrough());
const datedSeasonSchema=z.object({version:z.literal(1),annualCardUnavailable:z.boolean().optional(),worldCupSelection:z.object({date:civilDate,status:z.enum(['called','not-called']),score:finite,threshold:finite,effectiveOvr:finite,rating:finite,minutes:finite,reason:z.enum(['selected','ovr','score','injury','legacy'])}).strict().optional(),calendar:z.object({season:z.object({id:z.string().min(1),startDate:civilDate,endDate:civilDate,competitionSeason:z.enum(['calendar','european'])}),currentDate:civilDate,editions:z.array(editionSchema)}),attention:z.object({seasonId:z.string(),worldCupPending:z.boolean().optional(),worldCupCalled:z.boolean(),used:z.object({card:z.array(z.string()),social:z.array(z.string()),dilemma:z.array(z.string()),sport:z.array(z.string()),retrospective:z.array(z.string())})}).passthrough(),monthly:z.object({wallet:finite,happiness:finite,fatigue:finite,fame:finite,followers:finite,monthlySalary:finite,recurringCosts:z.array(z.object({id:z.string(),amount:finite,active:z.boolean()})),effects:z.array(z.object({id:z.string(),startsAt:civilDate,endsAt:civilDate,mood:z.string()})),processedMonths:z.array(z.string()),processedActionIds:z.array(z.string()),ledger:z.array(z.object({id:z.string(),monthId:z.string(),kind:z.string(),amount:finite,balanceAfter:finite}))}).passthrough(),clubStints:z.array(stintSchema),startingAge:finite,birthday:z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/),eventActions:z.array(z.object({id:z.string(),date:civilDate,kind:z.enum(['fixture','event','birthday']),happinessDelta:finite.optional(),fatigueDelta:finite.optional(),fameDelta:finite.optional(),followerDelta:finite.optional(),walletDelta:finite.optional()})),pendingFixtureId:z.string().optional(),pendingMoment:momentSchema.optional(),momentResults:z.array(momentResultSchema).optional(),fixtureAppearances:z.record(z.string(),appearanceSchema).optional(),simulatedDecisions:z.array(z.string()).optional(),pendingEventId:z.string().optional(),eventPlan:z.array(z.object({id:z.string(),date:civilDate,kind:z.enum(['social','dilemma']),event:eventSchema,shown:z.boolean()})),processedCommandIds:z.array(z.string()),lastMonthReport:z.object({month:z.string(),matches:finite,salary:finite,delayMs:finite}).optional()}).strict().superRefine((dated,ctx)=>{
  const editionIds=new Set<string>(),fixtureIds=new Set<string>();
  if(dated.calendar.currentDate<dated.calendar.season.startDate||dated.calendar.currentDate>dated.calendar.season.endDate)ctx.addIssue({code:'custom',message:'Data do calendário fora da temporada'});
  if(dated.attention.seasonId!==dated.calendar.season.id)ctx.addIssue({code:'custom',message:'Orçamento pertence a outra temporada'});
  for(const edition of dated.calendar.editions){
    if(editionIds.has(edition.id))ctx.addIssue({code:'custom',message:'Edição duplicada'});editionIds.add(edition.id);
    if(edition.seasonId!==dated.calendar.season.id||new Set(edition.participants).size!==edition.participants.length||edition.end<edition.start)ctx.addIssue({code:'custom',message:'Edição inválida'});
    if(edition.winnerId&&(!edition.participants.includes(edition.winnerId)||edition.status!=='complete'))ctx.addIssue({code:'custom',message:'Campeão inválido'});
    if(edition.status==='complete'&&edition.fixtures.some((fixture)=>fixture.status!=='complete'))ctx.addIssue({code:'custom',message:'Edição encerrada com jogo pendente'});
    if(edition.format==='league'&&edition.status==='complete'&&edition.winnerId!==edition.standings[0]?.clubId)ctx.addIssue({code:'custom',message:'Campeão da liga difere da tabela'});
    for(const fixture of edition.fixtures){
      if(fixtureIds.has(fixture.id)||fixture.editionId!==edition.id||fixture.homeId===fixture.awayId||!edition.participants.includes(fixture.homeId)||!edition.participants.includes(fixture.awayId)||fixture.date<edition.start||fixture.date>edition.end||((fixture.status==='complete')!==!!fixture.score)||fixture.status==='complete'&&fixture.date>dated.calendar.currentDate)ctx.addIssue({code:'custom',message:'Partida inválida'});
      if(fixture.score){
        const afterExtraHome=(fixture.score.aggregate?.home??fixture.score.home)+(fixture.score.extraTime?.home??0),afterExtraAway=(fixture.score.aggregate?.away??fixture.score.away)+(fixture.score.extraTime?.away??0);
        if(edition.format==='league'&&(fixture.score.extraTime||fixture.score.penalties))ctx.addIssue({code:'custom',message:'Liga com desempate indevido'});
        if(fixture.decisive&&afterExtraHome===afterExtraAway&&!fixture.score.penalties)ctx.addIssue({code:'custom',message:'Mata-mata sem vencedor'});
        if(fixture.score.penalties&&fixture.score.penalties.home===fixture.score.penalties.away)ctx.addIssue({code:'custom',message:'Pênaltis empatados'});
      }
      fixtureIds.add(fixture.id);
    }
  }
  if(dated.pendingFixtureId&&!dated.calendar.editions.some((edition)=>edition.fixtures.some((fixture)=>fixture.id===dated.pendingFixtureId&&fixture.status==='scheduled')))ctx.addIssue({code:'custom',message:'Decisão sem partida'});
  if(dated.pendingMoment && (dated.pendingMoment.fixtureId!==dated.pendingFixtureId || dated.pendingMoment.phase!=='pending'
    || !dated.calendar.editions.some((edition)=>edition.id===dated.pendingMoment?.editionId
      && edition.fixtures.some((fixture)=>fixture.id===dated.pendingMoment?.fixtureId))))ctx.addIssue({code:'custom',message:'Momento pendente incompatível'});
  if(new Set((dated.momentResults??[]).map((item)=>item.fixtureId)).size!==(dated.momentResults??[]).length)ctx.addIssue({code:'custom',message:'Momento concluído duplicado'});
  for(const result of dated.momentResults??[]){
    const fixture=dated.calendar.editions.flatMap((edition)=>edition.fixtures).find((item)=>item.id===result.fixtureId);
    if(!fixture||fixture.status!=='complete'||fixture.score?.home!==result.finalScore.home||fixture.score?.away!==result.finalScore.away
      || result.playerStats.goals>result.scoreDelta.home+result.scoreDelta.away
      || result.playerStats.goals>0&&result.playerStats.assists>0)ctx.addIssue({code:'custom',message:'Resultado de momento incompatível'});
  }
  for(const [fixtureId,appearance] of Object.entries(dated.fixtureAppearances??{})){
    const fixture=dated.calendar.editions.flatMap((edition)=>edition.fixtures).find((item)=>item.id===fixtureId);
    const nationalFixture=dated.calendar.editions.some((edition)=>edition.competitionId==='wc'
      && edition.fixtures.some((item)=>item.id===fixtureId) && appearance.clubId.startsWith('national-'));
    if(!fixture||(!nationalFixture&&!dated.clubStints.some((stint)=>stint.clubId===appearance.clubId
      && fixture.date>=stint.start&&(!stint.end||fixture.date<stint.end)))
      ||fixture.homeId!==appearance.clubId&&fixture.awayId!==appearance.clubId)
      ctx.addIssue({code:'custom',message:'Participação não pertence à partida'});
  }
  if(dated.pendingEventId&&!dated.eventPlan.some((item)=>item.id===dated.pendingEventId&&!item.shown))ctx.addIssue({code:'custom',message:'Evento pendente inválido'});
  if(new Set(dated.eventPlan.map((item)=>item.id)).size!==dated.eventPlan.length)ctx.addIssue({code:'custom',message:'Evento de calendário duplicado'});
  if(new Set(dated.monthly.ledger.map((item)=>item.id)).size!==dated.monthly.ledger.length)ctx.addIssue({code:'custom',message:'Crédito mensal duplicado'});
  if(new Set(dated.monthly.processedMonths).size!==dated.monthly.processedMonths.length||new Set(dated.processedCommandIds).size!==dated.processedCommandIds.length)ctx.addIssue({code:'custom',message:'Fechamento duplicado'});
});
const careerSchema=z.object({
 mentalPublic:mentalPublicSchema.optional(),
 contentIntensity:z.enum(['standard','gentle']).optional(),
 contentHistory:z.array(z.object({eventId:z.string().min(1),templateId:z.string().min(1),version:z.number().int().positive(),
   season:z.number().int(),date:civilDate,choice:z.number().int().nonnegative(),npcId:z.string().min(1).optional()}).strict()).optional(),
 seed:finite,season:finite,balance:finite,history:z.array(seasonSchema),
 lastCalendarDate:civilDate.optional(),
 datedSeason:datedSeasonSchema.optional(),clubStints:z.array(stintSchema).optional(),attentionHistory:attentionHistorySchema.optional(),
 socialLife:socialLifeSchema.optional(),
 monthlyLedger:z.array(z.object({id:z.string(),monthId:z.string(),kind:z.string(),amount:finite,balanceAfter:finite})).optional(),
 onboarding:onboardingSchema.optional(),
 renewalCount:z.number().int().min(0).optional(),
 evolutionRulesVersion:z.literal(2).optional(),initialClubId:z.string().optional(),
 cardEvolution:z.object({season:finite,gains:z.record(z.string(),finite),losses:z.record(z.string(),finite),ovrBefore:finite}).optional(),
 playStyle:z.enum(['skill','luck','mixed']).optional(),
 miniGameHistory:z.array(z.object({season:finite,decisionId:z.string(),gameId:z.string()})).optional(),
 cardRedraws:z.object({used:z.number().int().min(0).max(3),lastSeason:finite,nonce:z.number().int().min(0)}).optional(),
 marketWindow:marketSchema.optional(),marketAfterLoan:marketSchema.optional(),pendingTransfer:offerSchema.optional(),
 player:z.object({id:z.string(),name:z.string(),avatar:avatarSchema.optional(),happiness:finite.min(0).max(100).optional(),fatigue:finite.min(0).max(100).optional(),followers:finite.nonnegative().optional(),clubId:z.string(),nationality:z.string(),age:finite,form:finite,fame:finite,salary:finite,marketValue:finite,games:finite,goals:finite,assists:finite,cleanSheets:finite,saves:finite,injuries:finite,titles:z.array(z.string()),awards:z.array(z.string()),judasAt:z.array(z.string()),clubIdolatry:z.record(z.string(),finite)}).passthrough(),
 contract:z.object({clubId:z.string(),monthlySalary:finite,seasonsRemaining:finite,role:z.enum(['promessa','rotacao','titular','estrela']),expectedMinutes:finite}).passthrough(),
 shop:z.object({ownedPermanent:z.array(z.string()),activeSeasonal:z.array(z.string()),freeUses:z.array(z.string())}).passthrough(),
 nationalTeam:z.object({games:finite,goals:finite,assists:finite,titles:z.array(z.string())}).passthrough(),
 clubHistory:z.array(z.object({clubId:z.string(),titles:z.array(z.string())})),
 leagueAssignments:z.record(z.string(),z.string()),leagueTables:z.record(z.string(),z.object({entries:z.array(z.object({clubId:z.string(),points:finite,position:finite}).passthrough())}).passthrough()),
 divisionMovements:z.array(z.object({season:z.number().int().min(1900).max(9999),clubId:z.string().min(1),from:z.string().min(1),to:z.string().min(1)}).strict()).optional(),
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
const COMPRESSED_BACKUP_PREFIX = 'o-rei-backup:gzip:1:';
function compressedBackup(raw: string): string {
  const bytes = gzipSync(strToU8(raw));
  let binary = '';
  for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return `${COMPRESSED_BACKUP_PREFIX}${btoa(binary)}`;
}
function backupPayload(raw: string): string {
  if (!raw.startsWith(COMPRESSED_BACKUP_PREFIX)) return raw;
  const binary = atob(raw.slice(COMPRESSED_BACKUP_PREFIX.length));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return strFromU8(gunzipSync(bytes));
}
export function decodeSave(raw: string): SaveEnvelope {
  const parsed = JSON.parse(backupPayload(raw));
  const career = parsed.version === 8 ? parsed.career : parsed;
  if (!careerSchema.safeParse(career).success || ![6, 7, 8].includes(career?.saveVersion) || !['GOL','MEI','ATA'].includes(career?.player?.position)
    || !Array.isArray(career.history) || !career.contract || !career.shop
    || !Number.isFinite(career.season) || !Number.isFinite(career.balance)
    || Object.values(career.player.attributes ?? {}).length !== 12
    || !Object.values(career.player.attributes).every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100)) {
    throw new Error('Save incompatível ou danificado. O arquivo original foi preservado.');
  }
  if (parsed.version === 8 && parsed.flow && (!Array.isArray(parsed.flow.eventQueue) || !Array.isArray(parsed.flow.finalQueue))) throw new Error('Etapa do save inválida.');
  if (career.retirement && (!civilDate.safeParse(career.retirement.date).success
    || !Number.isInteger(career.retirement.age) || career.retirement.age !== career.player.age))
    throw new Error('Registro de aposentadoria inválido.');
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
    const missed = career.onboarding.debutMissedForInjury;
    if (missed && (career.onboarding.stage !== 'complete' || career.onboarding.debut || career.onboarding.sportsMomentsUsed !== 0 || missed.availableOn <= missed.date)) throw new Error('Registro da estreia inválido.');
    if (career.onboarding.stage === 'complete' && !missed) {
      const debut = career.onboarding.debut;
      if (!debut || debut.momentId !== career.onboarding.debutMomentId || !debut.momentId.startsWith(`debut:${career.player.id}:`) || career.onboarding.sportsMomentsUsed !== 1 || debut.actionResults.at(-1) !== debut.outcome || debut.scoreDelta.home !== (debut.outcome === 'goal' ? 1 : 0) || debut.scoreDelta.away !== 0) throw new Error('Estreia incompleta.');
      if (career.player.position === 'GOL' ? !['keeperCatch','keeperMiss','intercepted','short'].includes(debut.outcome) : !['goal','saved','blocked','post','wide','intercepted','short'].includes(debut.outcome)) throw new Error('Resultado de estreia incompatível com a posição.');
    }
  }
  if (career.datedSeason) {
    const dated = career.datedSeason;
    const nationalId=`national-${countries.find((country)=>country.name===career.player.nationality)?.code??'PLAYER'}`;
    if(Object.values(dated.fixtureAppearances??{}).some((value)=>{
      const clubId=(value as {clubId?:unknown})?.clubId;
      return typeof clubId==='string'&&clubId.startsWith('national-')&&clubId!==nationalId;
    }))
      throw new Error('Participação da seleção não pertence ao atleta.');
    const birthdayCount = dated.monthly.processedMonths.filter((month:string)=>month.slice(5)===dated.birthday.slice(0,2)).length;
    if (dated.calendar.season.id !== `season:${career.season}` || career.balance !== dated.monthly.wallet
      || (career.lastCalendarDate && career.lastCalendarDate >= dated.calendar.currentDate)
      || career.player.age !== dated.startingAge + birthdayCount
      || (career.attentionHistory ?? []).some((item:{seasonId:string})=>item.seasonId===dated.calendar.season.id))
      throw new Error('Calendário do save incompatível. O arquivo original foi preservado.');
    const segments = dated.monthly.salarySegments;
    if (segments !== undefined) {
      const nextCivilDay = (day:string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0,10);
      if (!Array.isArray(segments) || !segments.length
        || segments[0].startsAt !== dated.calendar.season.startDate && !dated.clubStints.some((stint: {start:string}) => stint.start === segments[0].startsAt)
        || new Set(segments.map((item:{id:string})=>item.id)).size !== segments.length
        || segments.some((item:{id:string;startsAt:string;endsAt?:string;contractEndsAt?:string;monthlySalary:number},index:number)=>
          !item.id || !civilDate.safeParse(item.startsAt).success || (item.endsAt && !civilDate.safeParse(item.endsAt).success)
          || (item.contractEndsAt !== undefined && !civilDate.safeParse(item.contractEndsAt).success)
          || !Number.isFinite(item.monthlySalary) || item.monthlySalary < 0
          || (item.endsAt && item.endsAt < item.startsAt)
          || item.startsAt < dated.calendar.season.startDate || item.startsAt > dated.calendar.season.endDate
          || (index < segments.length - 1 && (!item.endsAt || nextCivilDay(item.endsAt) !== segments[index + 1].startsAt))
          || (index === segments.length - 1 && item.endsAt)))
        throw new Error('Histórico salarial do save inválido. O arquivo original foi preservado.');
    }
  }
  if (career.monthlyLedger && new Set(career.monthlyLedger.map((item:{id:string})=>item.id)).size !== career.monthlyLedger.length)
    throw new Error('Extrato mensal duplicado. O arquivo original foi preservado.');
  const restored = translateCompetitionLabels({ ...career, saveVersion: 8 }) as CareerState;
  validateLeisure(restored);
  validateShopWallet(restored);
  validateEligibility(restored);
  validateCareerContracts(restored);
  return { version: 8, career: restored, flow: parsed.version === 8 ? translateCompetitionLabels(parsed.flow) as CareerFlow|undefined : undefined };
}
export function readSave(storage: Pick<Storage,'getItem'>): { save?: SaveEnvelope; warning?: string } {
  const raw = storage.getItem(SAVE_KEY);
  if (raw) try { return { save: decodeSave(raw) }; } catch { /* Keep the original intact. */ }
  const backup = storage.getItem(BACKUP_KEY);
  if (backup) try { return { save: decodeSave(backup), warning: 'Backup recuperado. O save danificado continua preservado até você salvar novamente.' }; } catch { /* Keep both originals. */ }
  // A migrated vNext checkpoint may be the only surviving copy of an old career.
  // Never substitute its embedded legacy snapshot after vNext commands changed it.
  for (const key of [VNEXT_SAVE_KEY, VNEXT_BACKUP_KEY]) {
    const checkpoint = storage.getItem(key);
    if (!checkpoint) continue;
    try {
      const next = decodeVNext(checkpoint);
      if (!next.legacy || next.processedCommandIds.length) continue;
      const save = decodeSave(JSON.stringify({ version: 8, career: next.legacy.career, flow: next.legacy.flow }));
      return { save, warning: 'Carreira recuperada do checkpoint vNext. Exporte um backup antes de continuar.' };
    } catch { /* An invalid checkpoint is preserved for diagnostic export. */ }
  }
  if (!raw && !backup && !storage.getItem(VNEXT_SAVE_KEY) && !storage.getItem(VNEXT_BACKUP_KEY)) return {};
  return { warning: 'Não foi possível abrir a carreira. Seus dados foram preservados. Importe um backup válido.' };
}
export function writeSave(storage: Pick<Storage,'getItem'|'setItem'>, save: SaveEnvelope) {
  const next = JSON.stringify(save); decodeSave(next);
  const old = storage.getItem(SAVE_KEY);
  if (old && old !== next) {
    let validOld = true;
    try { decodeSave(old); }
    catch {
      validOld = false;
      // Do not replace the only damaged original until its exact bytes are safe.
      storage.setItem('o-rei-career:damaged', old);
    }
    if (validOld) storage.setItem(BACKUP_KEY, old.length > 100_000 ? compressedBackup(old) : old);
  }
  storage.setItem(SAVE_KEY, next);
}

/** A stale tab must not silently replace a career saved by another tab. */
export class SaveConflictError extends Error {
  constructor() {
    super('A carreira foi alterada em outra aba. Recarregue para continuar com a versão mais recente.');
    this.name = 'SaveConflictError';
  }
}

type SaveLocks = Pick<LockManager, 'request'>;

/**
 * Compare the exact primary bytes last observed by this tab before writing.
 * Web Locks serializes participating tabs where supported. Without it, the
 * synchronous comparison remains useful but cannot guarantee cross-process
 * atomicity; callers should also react to browser storage events.
 */
export async function writeSaveIfUnchanged(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  save: SaveEnvelope,
  expectedRaw: string | null,
  locks?: SaveLocks,
): Promise<string> {
  const commit = () => {
    const observed = storage.getItem(SAVE_KEY);
    const next = JSON.stringify(save);
    if (observed !== expectedRaw && observed !== next) throw new SaveConflictError();
    if (observed !== next) writeSave(storage, save);
    return next;
  };
  return locks ? locks.request('o-rei-career:write', { mode: 'exclusive' }, commit) : commit();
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
  const envelope: unknown = JSON.parse(backupPayload(raw));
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
    // A large previous v8/v7 save may be kept as a compressed backup.
    const parsedOriginal = original ? JSON.parse(backupPayload(original)) : undefined;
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
    // Invalid or future-version data must never be replaced implicitly. A quota
    // error is not a validation error, and must leave the primary untouched.
    try { decodeVNext(old); }
    catch { throw new Error('Save vNext incompatível ou danificado; exporte o diagnóstico antes de restaurar.'); }
    storage.setItem(VNEXT_BACKUP_KEY, old.length > 100_000 ? compressedBackup(old) : old);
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
