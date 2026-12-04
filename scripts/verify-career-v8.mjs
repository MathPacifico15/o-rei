import assert from 'node:assert/strict';
import {createServer} from 'vite';
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null}});
let checks=0;const check=(value,message)=>{assert.ok(value,message);checks++};
try{
 const engine=await server.ssrLoadModule('/game/engine.ts'),{clubs,competitions}=await server.ssrLoadModule('/game/catalog.ts');
 const persistence=await server.ssrLoadModule('/game/persistence.ts'),games=await server.ssrLoadModule('/game/minigame-engine.ts'),{minigames}=await server.ssrLoadModule('/game/minigames.ts');
 const events=await server.ssrLoadModule('/game/career-events.ts'),economy=await server.ssrLoadModule('/game/economy.ts'),history=await server.ssrLoadModule('/game/career-history.ts'),context=await server.ssrLoadModule('/game/minigame-context.ts');
 const salary=await server.ssrLoadModule('/game/salary.ts');
 function fixture(position='ATA') {const club=clubs.find(c=>c.id==='santos')??clubs[0];const player={id:'test',name:'Teste',nationality:'Brasil',position,preferredFoot:'Direito',heightCm:180,shirtNumber:9,age:16,clubId:club.id,attributes:engine.baseAttributes(),form:68,fame:3,salary:16700,marketValue:400000,games:0,goals:0,assists:0,cleanSheets:0,saves:0,titles:[],awards:[],clubIdolatry:{[club.id]:12},judasAt:[],injuries:0};return {seed:187,season:2026,player,history:[],clubHistory:[{clubId:club.id,titles:[]}],currentCompetition:'Liga',mode:'normal',balance:2000000,contract:{clubId:club.id,monthlySalary:16700,seasonsRemaining:3,role:'titular',expectedMinutes:72},leagueAssignments:Object.fromEntries(clubs.map(c=>[c.id,c.leagueId])),leagueTables:{},shop:{ownedPermanent:[],activeSeasonal:[],freeUses:[]},nationalTeam:{games:0,goals:0,assists:0,titles:[]},originCountry:club.country,highestOvr:56,saveVersion:7};}
 const initial=fixture(),raw=JSON.stringify(initial);check(persistence.decodeSave(raw).career.saveVersion===8,'migration v7');
 check(persistence.decodeSave(JSON.stringify({...initial,saveVersion:6})).career.saveVersion===8,'migration v6');
 const onboarding=await server.ssrLoadModule('/game/onboarding.ts'),avatar=await server.ssrLoadModule('/game/avatar.ts');
 function promotedTrial(position){
   let trial=onboarding.startTrial(onboarding.newTrialState(initial.seed,position));
   for (const task of ['pass','shot','control']) {
     const challenge=onboarding.trialChallenge(trial);
     const input={actionId:challenge.id,task,timing:challenge.target};
     if (task==='pass') input.lane=challenge.lane;
     if (task==='shot') Object.assign(input,{sector:challenge.lane,power:challenge.power});
     trial=onboarding.submitTrialAction(trial,input);
   }
   return onboarding.confirmTrial(trial);
 }
 function youthRecord(position,trial){
   return onboarding.buildYouthRecord({careerSeed:initial.seed,playerId:initial.player.id,clubId:initial.player.clubId,position,qualities:onboarding.bestCompletedTrial(trial).qualities,clubPotential:70,youthTrophies:[{id:"base-liga",title:"Liga Sub-20",eligible:true}]});
 }
 const trial=promotedTrial('ATA'),youth=youthRecord('ATA',trial);
 const v2={...initial,saveVersion:8,initialClubId:initial.player.clubId,player:{...initial.player,age:youth.promotionAge,avatar:avatar.defaultAvatarIdentity()},onboarding:{version:1,stage:'debut',trial,profile:'equilibrado',youth,debutMomentId:'debut:test:2026',sportsMomentsUsed:0}};
 check(persistence.decodeSave(JSON.stringify({version:8,career:v2})).career.onboarding.youth.id===youth.id,'new onboarding save resumes debut');
 const mental=await server.ssrLoadModule('/game/career-mental.ts');
 const portable=await server.ssrLoadModule('/game/special3d-backup.ts');
 const scene=await server.ssrLoadModule('/game/special3d.ts');
 const debutDate=onboarding.debutMomentDate(v2.season);
 check(portable.pendingSpecialContext(v2).finishing===v2.player.attributes.finalizacao,'legacy debut retains original attribute');
 for (const position of ['ATA','MEI','GOL']) {
   const positionTrial=promotedTrial(position),positionYouth=youthRecord(position,positionTrial);
   const player={...v2.player,position,age:positionYouth.promotionAge,happiness:84};
   const prospect={...v2,player,onboarding:{...v2.onboarding,trial:positionTrial,youth:positionYouth}};
   const snapshot=mental.technicalMomentAttributes(prospect,debutDate);
   const key=position==='GOL'?'reflexo':'finalizacao';
   assert.equal(snapshot[key],v2.player.attributes[key]+2);
   assert.equal(snapshot.fisico,v2.player.attributes.fisico);
   const resumed={...prospect,player:{...player,happiness:20},onboarding:{...prospect.onboarding,debutAttributesSnapshot:snapshot}};
   const saved=JSON.stringify({version:8,career:resumed});
   const decoded=persistence.decodeSave(saved).career;
   assert.deepEqual(decoded.onboarding.debutAttributesSnapshot,snapshot);
   const context=portable.pendingSpecialContext(decoded);
   const checkpoint=scene.startScene(scene.newCheckpoint(context));
   assert.equal(context.date,debutDate);
   assert.equal(context.finishing,snapshot[key]);
   const storage=new Map([[persistence.SAVE_KEY,saved],[`o-rei:special3d:${context.momentId}`,JSON.stringify(checkpoint)]]);
   const backup=portable.exportCareerBackup({getItem:key=>storage.get(key)??null});
   const imported=new Map();
   const target={getItem:key=>imported.get(key)??null,setItem:(key,value)=>imported.set(key,value),removeItem:key=>imported.delete(key)};
   portable.importCareerBackup(target,backup);
   const restored=portable.decodePortableCareer(portable.exportCareerBackup(target));
   assert.deepEqual(restored.career.onboarding.debutAttributesSnapshot,snapshot);
   assert.deepEqual(restored.special3dCheckpoint,checkpoint);
   checks+=7;
 }
 const malformed={...v2,onboarding:{...v2.onboarding,debutAttributesSnapshot:{...v2.player.attributes,finalizacao:100}}};
 assert.throws(()=>persistence.decodeSave(JSON.stringify({version:8,career:malformed})));checks++;
 const debut={version:1,momentId:'debut:test:2026',fixtureId:'debut-fixture:test:2026',attemptsUsed:1,actionResults:['received','goal'],scoreDelta:{home:1,away:0},scorerId:'test',outcome:'goal',completedAt:'2026-03-01T23:59:00.000Z'};
 const completed={...v2,onboarding:{...v2.onboarding,stage:'complete',debut,debutRating:7.1,sportsMomentsUsed:1}};
 check(persistence.decodeSave(JSON.stringify({version:8,career:completed})).career.onboarding.debut.momentId===debut.momentId,'completed debut remains unique after reload');
 assert.throws(()=>persistence.decodeSave(JSON.stringify({version:8,career:{...v2,onboarding:{...v2.onboarding,youth:{...youth,score:0}}}})));checks++;
 assert.throws(()=>persistence.decodeSave(JSON.stringify({version:8,career:{...v2,player:{...v2.player,avatar:{...v2.player.avatar,skinTone:'invalid'}}}})));checks++;
 const leagueList=competitions.filter(c=>c.kind==='league');check(leagueList.every(c=>salary.LEAGUE_SALARY_CAPS[c.id]),'all leagues have salary policy');
 for(const [id,cap] of Object.entries({'jpn-j1':850000,'eng-c':300000,'eng-l1':120000,'eng-l2':100000,'arg-lp':750000,'bra-a':750000,'sau-pro':5000000,'usa-mls':1500000}))check(salary.LEAGUE_SALARY_CAPS[id]===cap,'chosen league cap '+id);
 for(const c of clubs){const bounds=salary.salaryBounds(initial,c);check(bounds.minimum>=1000&&bounds.maximum>=bounds.minimum&&bounds.maximum<=bounds.leagueCap,'valid bounds '+c.id);for(const ovr of [55,75,90,99]){const amount=salary.salaryOffer(initial,c,initial.player,ovr,'estrela',()=>.5);check(amount>=bounds.minimum&&amount<=bounds.maximum&&amount%1000===0,'offer in range '+c.id);}}
 for(const [name,cap] of [['Flamengo',750000],['Palmeiras',750000],['Mirassol',300000],['Remo',300000],['Vitória',300000],['Chapecoense',300000],['Santos',500000]]){const c=clubs.find(x=>x.name===name&&x.country==='Brasil');check(Boolean(c),'Brazilian cap club '+name);const state={...initial,leagueAssignments:{...initial.leagueAssignments,[c.id]:'bra-a'},clubDynamics:{[c.id]:{budget:c.budget*10}}};check(salary.salaryBounds(state,c).maximum===cap,'Brazilian individual ceiling '+name);}
 const saudi=clubs.filter(c=>c.leagueId==='sau-pro');check(saudi.filter(c=>salary.salaryBounds(initial,c).maximum===5000000).length===4,'only four top Saudi clubs reach five million');
 const nonSaudi=clubs.find(c=>c.name==='Real Madrid'&&c.country==='Espanha'), richSaudiClub=saudi.find(c=>salary.salaryBounds(initial,c).maximum===5000000), smallSaudi=saudi.find(c=>salary.salaryBounds(initial,c).maximum<5000000);
 for(const [ovr,normal,arabia] of [[1,100000,200000],[69,100000,200000],[70,250000,500000],[79,250000,500000],[80,600000,1200000],[85,600000,1200000],[86,1000000,2000000],[89,1000000,2000000],[90,2000000,4000000],[94,2000000,4000000],[95,5000000,5000000],[99,5000000,5000000]]){check(salary.playerSalaryCap(ovr,nonSaudi)===normal,'normal OVR ceiling '+ovr);check(salary.playerSalaryCap(ovr,richSaudiClub)===arabia,'Saudi OVR ceiling '+ovr);for(const club of clubs){const amount=salary.salaryOffer({...initial,shop:{...initial.shop,ownedPermanent:['empresario','academia']}},club,initial.player,ovr,'estrela',()=>1);check(amount<=salary.effectiveSalaryBounds(initial,club,ovr).maximum&&amount%1000===0,'offer and bonuses respect both limits '+club.id+' '+ovr);}}
 check(salary.salaryOffer(initial,richSaudiClub,initial.player,80,'estrela',()=>.5)>salary.salaryOffer(initial,nonSaudi,initial.player,80,'estrela',()=>.5),'Saudi premium yields higher elite offer');
 check(salary.effectiveSalaryBounds(initial,smallSaudi,99).maximum<salary.effectiveSalaryBounds(initial,richSaudiClub,99).maximum,'small Saudi club retains smaller budget');
 for(const ovr of [69,70,79,80,85,86,89,90,94,95,99]){const player={...initial.player,attributes:Object.fromEntries(Object.keys(initial.player.attributes).map(k=>[k,ovr]))};const state={...initial,player,highestOvr:99};for(const kind of ['transfer','loan']){const window=engine.createMarketWindow(state,engine.mulberry32(42),kind);for(const offer of window.offers){const club=clubs.find(c=>c.id===offer.clubId);check(offer.monthlySalary<=salary.effectiveSalaryBounds(state,club,ovr).maximum,'market and loan use current OVR '+ovr+' '+kind);}check(window.renewal.monthlySalary<=salary.effectiveSalaryBounds(state,originalClubForSalary(state),ovr).maximum,'market renewal uses current OVR '+ovr);}}
 function originalClubForSalary(state){return clubs.find(c=>c.id===state.player.clubId)}
 const lowClub=clubs.find(c=>c.name==='Mirassol'&&c.country==='Brasil'),oldOffer={clubId:lowClub.id,monthlySalary:900000,seasons:2,role:'titular',expectedMinutes:72,idolatryChange:0};const legacyMarket={...initial,marketWindow:{season:initial.season,offers:[oldOffer],renewal:oldOffer}};check(history.negotiateOffer(legacyMarket,lowClub.id,()=>0).state===legacyMarket,'grandfathered offer not reduced or increased');check(persistence.decodeSave(JSON.stringify({version:8,career:legacyMarket})).career.marketWindow.offers[0].monthlySalary===900000,'old offers preserved on save');
 const legacyContract={...initial,contract:{...initial.contract,monthlySalary:2000000},balance:1234567,financialLedger:[{season:2025,label:'Salário',amount:1234567}]};const restoredLegacy=persistence.decodeSave(JSON.stringify({version:8,career:legacyContract})).career;check(restoredLegacy.contract.monthlySalary===2000000&&restoredLegacy.balance===1234567&&restoredLegacy.financialLedger[0].amount===1234567,'existing contract and financial history preserved');
 const variedOffers=Array.from({length:100},(_,i)=>salary.salaryOffer(initial,nonSaudi,initial.player,80,'estrela',engine.mulberry32(i+1)));check(new Set(variedOffers).size>20,'salary variation remains after reaching OVR ceiling');check(variedOffers.filter(n=>n%10000!==0).length>70,'most offers use broken thousands');check(variedOffers.every(n=>n<=600000&&n%1000===0),'varied offers obey OVR ceiling and thousand increments');
 const olderPlayer={...initial.player,age:34,attributes:Object.fromEntries(Object.keys(initial.player.attributes).map(k=>[k,75]))};
 const veteran={...initial,player:olderPlayer,highestOvr:99,contract:{...initial.contract,monthlySalary:900000}};
 check(salary.renewalSalary(veteran,nonSaudi,1.15)<=250000,'renewal after decline uses current OVR');check(veteran.contract.monthlySalary===900000,'existing contract untouched by OVR decline');
 const aboveOvrOffer={clubId:nonSaudi.id,monthlySalary:300000,seasons:2,role:'titular',expectedMinutes:72,idolatryChange:0};const oldOvrMarket={...veteran,marketWindow:{season:veteran.season,offers:[aboveOvrOffer],renewal:aboveOvrOffer}};check(history.negotiateOffer(oldOvrMarket,nonSaudi.id,()=>0).state===oldOvrMarket,'old offer above OVR ceiling remains available without a raise');check(persistence.decodeSave(JSON.stringify({version:8,career:oldOvrMarket})).career.marketWindow.offers[0].monthlySalary===300000,'grandfathered OVR offer survives reload');
 const originalClub=clubs.find(c=>c.id===initial.player.clubId), newCareer={...initial,evolutionRulesVersion:2,initialClubId:originalClub.id,renewalCount:0,contract:{...initial.contract,monthlySalary:10000}};
 let renew=newCareer;for(const expected of [20000,40000]){const amount=salary.renewalSalary(renew,originalClub,1.15);check(amount===expected,'initial club renewal doubles');renew=history.acceptRenewal(renew,{...renew.contract,seasons:3,monthlySalary:amount,idolatryChange:0});check(persistence.decodeSave(JSON.stringify({version:8,career:renew})).career.renewalCount===renew.renewalCount,'renewals survive reload');}
 check(salary.renewalSalary({...newCareer,contract:{...newCareer.contract,monthlySalary:400000}},originalClub,1.15)===salary.effectiveSalaryBounds(newCareer,originalClub,engine.computeOvr(newCareer.player)).maximum,'double renewal respects club and OVR ceilings');
 check(salary.renewalSalary(renew,originalClub,1.15)===46000,'third renewal follows usual rule');
 const otherClub=clubs.find(c=>c.id!==originalClub.id),moved={...newCareer,player:{...newCareer.player,clubId:otherClub.id},contract:{...newCareer.contract,clubId:otherClub.id}};check(salary.renewalSalary(moved,otherClub,1.15)!==20000,'other club does not double');check(history.acceptRenewal(moved,{...moved.contract,seasons:3,idolatryChange:0}).renewalCount===0,'other club does not consume bonuses');
 check(salary.renewalSalary({...initial,contract:{...initial.contract,monthlySalary:10000}},originalClub,1.15)!==20000,'legacy career keeps renewal rules');
 const rareCard=engine.upgradeCards.find(c=>c.eligible.includes('ATA')&&c.rarity==='lendario');const aged={...newCareer,player:{...newCareer.player,age:32}};const agedCard=engine.applyCareerCard(aged,rareCard);check(engine.computeOvr(agedCard.player)<=engine.computeOvr(aged.player),'age 32 card cannot raise overall');check(Object.values(agedCard.cardEvolution.losses).some(n=>n<0),'age 32 attributes decline');check(persistence.decodeSave(JSON.stringify({version:8,career:agedCard})).career.cardEvolution.season===aged.season,'card age decline survives reload');
 const thirtyOne={...newCareer,player:{...newCareer.player,age:31}};check(engine.applyCareerSeasonEvolution(thirtyOne,thirtyOne.player,2026,5).evolution.points===0,'age 31 natural growth stops');const thirtyTwo={...agedCard,history:[{season:2025,games:40,goals:20,assists:10,cleanSheets:0,events:[],rating:9,titles:['Copa do Mundo']}]};check(engine.applyCareerSeasonEvolution(thirtyTwo,thirtyTwo.player,2026,8).evolution.points===0,'age 32 titles do not increase natural growth');
 const legacy31={...initial,player:{...initial.player,age:31}};const legacySeason=engine.simulateSeason(legacy31);check(!legacySeason.state.evolutionRulesVersion&&Object.values(legacySeason.result.evolution.gains).some(n=>n<0),'legacy career retains old age 31 decline');const fresh31=engine.simulateSeason(thirtyOne);check(Object.values(fresh31.result.evolution.gains).every(n=>n===0),'new career no natural change at age 31');
 const noCardVeteran=engine.simulateSeason(aged);check(Object.values(noCardVeteran.result.evolution.ageLosses).some(n=>n<0)&&noCardVeteran.result.evolution.ovrAfter<=noCardVeteran.result.evolution.ovrBefore,'veteran declines even when no card was selected');
 check(engine.applyCareerCard(agedCard,rareCard)===agedCard,'card and decline cannot be applied twice in a season');
 const strongHistory={season:2025,games:40,goals:20,assists:10,cleanSheets:0,events:[],rating:8};const withoutTitles={...newCareer,history:[{...strongHistory,titles:[]}]},withTitles={...newCareer,history:[{...strongHistory,titles:['Copa do Mundo','CONMEBOL Libertadores']}]};const ordinaryGrowth=engine.applyCareerSeasonEvolution(withoutTitles,withoutTitles.player,2026,7);const titledGrowth=engine.applyCareerSeasonEvolution(withTitles,withTitles.player,2026,7);check(titledGrowth.evolution.points>ordinaryGrowth.evolution.points,'previous titles accelerate next cycle');check(engine.applyCareerSeasonEvolution(newCareer,newCareer.player,2026,7,{games:0,rating:5}).evolution.points===0,'poor season can yield no natural growth');
 const singleTitle={...newCareer,history:[{...strongHistory,title:'CONMEBOL Libertadores',titles:[]}]},duplicateTitle={...newCareer,history:[{...strongHistory,title:'CONMEBOL Libertadores',titles:['CONMEBOL Libertadores']}]};check(engine.applyCareerSeasonEvolution(singleTitle,singleTitle.player,2026,7).evolution.titlePoints===engine.applyCareerSeasonEvolution(duplicateTitle,duplicateTitle.player,2026,7).evolution.titlePoints,'final title counts once across old and new history fields');
 check(engine.applyCareerSeasonEvolution(newCareer,newCareer.player,2026,7,{games:40,rating:7}).evolution.points>engine.applyCareerSeasonEvolution(newCareer,newCareer.player,2026,7,{games:0,rating:7}).evolution.points,'playing time affects natural growth');
 const talented={...newCareer.player,attributes:Object.fromEntries(Object.keys(newCareer.player.attributes).map(key=>[key,92]))};check(engine.applyCareerSeasonEvolution(withTitles,talented,2026,7,{games:45,rating:9}).evolution.points<engine.applyCareerSeasonEvolution(withTitles,withTitles.player,2026,7,{games:45,rating:9}).evolution.points,'high overall has diminishing natural gains');
 const season31=engine.applyCareerCard(thirtyOne,rareCard);check(Object.keys(season31.cardEvolution.losses).length===0,'age 31 card has no natural decline');const highPhysical={...aged,player:{...aged.player,attributes:{...aged.player.attributes,fisico:95}}},lowPhysical={...aged,player:{...aged.player,attributes:{...aged.player.attributes,fisico:60}}},emptyCard={id:'age-only',name:'Test',rarity:'raro',changes:{},eligible:['ATA']};const highLoss=Object.values(engine.applyCareerCard(highPhysical,emptyCard).cardEvolution.losses).reduce((a,b)=>a-b,0),lowLoss=Object.values(engine.applyCareerCard(lowPhysical,emptyCard).cardEvolution.losses).reduce((a,b)=>a-b,0);check(highLoss>0&&highLoss<lowLoss,'physical fitness softens but does not cancel decline');
 let attained99=0;for(let seed=1;seed<=200;seed++){let sim={...newCareer,seed,player:{...newCareer.player,attributes:{...newCareer.player.attributes}},history:[]};let peak=0;for(let age=16;age<=31;age++){sim.player={...sim.player,age};const cards=engine.chooseUpgradeCards('ATA',seed*100+age);sim=engine.applyCareerCard(sim,cards[Math.floor(engine.mulberry32(seed+age)()*cards.length)]);const evo=engine.applyCareerSeasonEvolution(sim,sim.player,sim.season,seed*13+age);sim.player=evo.player;peak=Math.max(peak,engine.computeOvr(sim.player));sim.history=[{season:sim.season,games:20+seed%20,goals:5,assists:5,cleanSheets:0,events:[],rating:6+(seed%25)/10,titles:seed%3===0?['Copa do Mundo']:[]}];sim.season++;}if(peak>=99)attained99++;}check(attained99<=10,'OVR 99 reached by at most five percent of mixed normal careers');
 {const seed=8;let sim={...newCareer,seed,player:{...newCareer.player,attributes:engine.baseAttributes()},history:[],recentCardIds:[]};for(let age=16;age<=31;age++){sim.player={...sim.player,age};const cards=engine.chooseUpgradeCards('ATA',seed+sim.season,sim.recentCardIds);const weighted=c=>Object.entries(c.changes).reduce((n,[k,x])=>n+x*({finalizacao:.28,cabecada:.17,velocidade:.18,forca:.07,fisico:.16,lideranca:.07}[k]??0),0);cards.sort((a,b)=>weighted(b)-weighted(a));sim=engine.applyCareerCard(sim,cards[0]);const ovrStart=engine.computeOvr(sim.player);sim.recentCardIds=[...sim.recentCardIds,cards[0].id].slice(-10);sim.player=engine.applyCareerSeasonEvolution(sim,sim.player,sim.season,seed+sim.season*193,{games:45,rating:9}).player;sim.history=[{season:sim.season,games:45,rating:9,events:[],titles:['CONMEBOL Libertadores','Brasileirão Série A','Copa do Brasil',...(sim.season%4===2&&ovrStart>=82?['Copa do Mundo']:[])]}];sim.season++;}check(engine.computeOvr(sim.player)===99,'exceptional normal career can reach 99');}
 let normalAt23=0,generationalAt23=0;for(let seed=1;seed<=50;seed++){for(const mode of ['normal','generational']){let sim={...newCareer,mode,seed,player:{...newCareer.player,attributes:mode==='generational'?engine.generationalAttributes('ATA',seed):engine.baseAttributes()},history:[]};for(let age=16;age<=31;age++){sim.player={...sim.player,age};const card=engine.chooseUpgradeCards('ATA',seed+sim.season)[0];sim=engine.applyCareerCard(sim,card);sim.player=engine.applyCareerSeasonEvolution(sim,sim.player,sim.season,seed+age,{games:30,rating:7.5}).player;if(age===23){if(mode==='normal')normalAt23+=engine.computeOvr(sim.player);else generationalAt23+=engine.computeOvr(sim.player);}sim.season++;}}}check(generationalAt23>normalAt23,'generational careers retain an early lead');
 for(const position of ['GOL','MEI','ATA']){
  const eligible=engine.upgradeCards.filter(card=>card.eligible.includes(position));
  const exhausted=eligible.map(card=>card.id);
  const available=eligible.slice(-2).map(card=>card.id);
  for(const recent of [[],exhausted,exhausted.slice(0,-2)])for(const seed of [1,42,187,2026]){
   const before=fixture(position).player, snapshot=structuredClone(before);
   const hand=engine.chooseUpgradeCards(position,seed,recent);
   check(hand.length===3&&new Set(hand.map(card=>card.id)).size===3,`three unique cards after cooldown exhaustion: ${position}`);
   check(hand.every(card=>card.eligible.includes(position)),`cards remain eligible: ${position}`);
   check(JSON.stringify(hand)===JSON.stringify(engine.chooseUpgradeCards(position,seed,recent)),`deterministic card hand: ${position}`);
   if(recent.length===exhausted.length-2)check(available.every(id=>hand.some(card=>card.id===id)),`use remaining fresh cards before relaxing cooldown: ${position}`);
   for(const card of hand){
    const total=Object.values(card.changes).reduce((sum,gain)=>sum+gain,0);
    check(card.rarity==='raro'?total===3:card.rarity==='epico'?total>=4&&total<=5:card.rarity==='lendario'&&total>=7&&total<=8,`existing rarity gain range: ${card.id}`);
    const after=engine.applyCard(before,card);
    check(Object.entries(before.attributes).every(([key,value])=>after.attributes[key]===Math.min(99,value+(card.changes[key]??0))),`offered card applies its declared gains: ${card.id}`);
    check(after.games===before.games&&after.clubId===before.clubId&&JSON.stringify(after.titles)===JSON.stringify(before.titles),`card only changes attributes: ${card.id}`);
   }
   check(JSON.stringify(before)===JSON.stringify(snapshot),`card effects preserve input: ${position}`);
  }
 }
 const storage=new Map();const adapter={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 const legacyNames={...initial,currentCompetition:'Κύπελλο Ελλάδας',player:{...initial.player,name:'天皇杯',titles:['天皇杯']},clubHistory:[{clubId:initial.player.clubId,titles:['كأس السوبر السعودي']}]};const translated=persistence.decodeSave(JSON.stringify({version:8,career:legacyNames})).career;check(translated.currentCompetition==='Copa da Grécia'&&translated.player.titles[0]==='Copa do Imperador'&&translated.clubHistory[0].titles[0]==='Supercopa Saudita','legacy competition names translated');check(translated.player.name==='天皇杯','translation preserves athlete name');
 persistence.writeSave(adapter,{version:8,career:initial});persistence.writeSave(adapter,{version:8,career:{...initial,balance:25}});storage.set(persistence.SAVE_KEY,'broken');check(persistence.readSave(adapter).save.career.balance===initial.balance,'backup recovery');check(storage.get(persistence.SAVE_KEY)==='broken','do not destroy damaged save');
 const limited=new Map();const quota={getItem:key=>limited.get(key)??null,setItem:(key,value)=>{const bytes=[...limited.entries()].filter(([name])=>name!==key).reduce((total,[,text])=>total+text.length,0)+value.length;if(bytes>400_000)throw new Error('quota');limited.set(key,value)}};
 const largeCareer={...initial,recentEventIds:Array.from({length:18_000},(_,index)=>`event:${index}`)};
 persistence.writeSave(quota,{version:8,career:largeCareer});persistence.writeSave(quota,{version:8,career:{...largeCareer,balance:25}});
 check(limited.get(persistence.BACKUP_KEY).startsWith('o-rei-backup:gzip:1:'),'large previous save uses compressed backup');
 check(persistence.readSave(quota).save.career.balance===25,'large save remains readable under storage quota');
 limited.set(persistence.SAVE_KEY,'broken');check(persistence.readSave(quota).save.career.balance===initial.balance,'compressed backup recovers original large save');
 check(events.everydayEvents.length>=80,'80 original events');
 assert.throws(()=>persistence.decodeSave(JSON.stringify({...initial,shop:{activeSeasonal:null}})));checks++;
 assert.throws(()=>persistence.decodeSave(JSON.stringify({...initial,player:{...initial.player,form:null}})));checks++;
 let state=initial;for(let season=0;season<25;season++){
  const before=structuredClone(state),out=engine.simulateSeason(state);check(JSON.stringify(state)===JSON.stringify(before),'simulation immutable');state=out.state;
  check(out.result.events.length>=2&&out.result.events.length<=4,'2–4 events');
  const blocked=new Set(before.history.slice(-3).flatMap(s=>s.events.map(e=>e.id)));check(out.result.events.every(e=>!blocked.has(e.id)),'3 season cooldown');
  const table=state.leagueTables[out.result.leagueId];check(table.entries.every(e=>e.points===3*e.wins+e.draws),'points explained');
  check(table.entries.reduce((n,e)=>n+e.goalsFor,0)===table.entries.reduce((n,e)=>n+e.goalsAgainst,0),'league scores balance');
  check(out.result.leaguePosition!==1||out.result.titles.includes(out.result.leagueName),'league title from table');
  check(!out.result.finals.some(f=>f.stakes==='titleAndPromotion'),'no invented league final');
  check(state.player.games===state.history.reduce((n,s)=>n+s.games,0),'career totals');
  check(persistence.decodeSave(JSON.stringify({version:8,career:state})).career.season===state.season,'career migration at every year');
 }
 check(engine.shouldRetire(state.player,state.seed),'career reaches retirement');
 const bought=economy.purchaseProduct({...initial,balance:10000000},'psicologo');check(bought.shop.subscriptions[0].status==='paid','psychologist subscription');check(bought.walletEntries.at(-1).amount===-Math.max(200,Math.round(initial.contract.monthlySalary*.1)),'audit first subscription charge');assert.throws(()=>economy.purchaseProduct(bought,'psicologo'));checks++;
 const {enterDatedSeason}=await server.ssrLoadModule('/game/calendar-career.ts');
 const datedPurchase=economy.purchaseProduct(enterDatedSeason({...initial,balance:5000000,saveVersion:8}),'carro');
 const savedPurchase=persistence.decodeSave(JSON.stringify({version:8,career:datedPurchase})).career;
 check(savedPurchase.datedSeason.monthly.wallet===savedPurchase.balance && savedPurchase.datedSeason.monthly.fame===savedPurchase.player.fame,'dated purchase keeps wallet and fame consistent after reload');
 const purchaseEntries=savedPurchase.datedSeason.monthly.ledger.filter(entry=>entry.kind==='purchase');
 check(purchaseEntries.length===1 && purchaseEntries[0].amount===-500000 && purchaseEntries[0].balanceAfter===savedPurchase.balance,'dated purchase debited exactly once');
 assert.throws(()=>economy.purchaseProduct(savedPurchase,'carro'),/já está ativo/);checks++;
 const oldShopPrices={chef:3360000,fisio:4960000,psicologo:3840000,preparador:5600000,empresario:4400000,chuteiras:105000,ferias:84000,suplementacao:96000,analista:132000,familia:90000,imprensa:114000,carro:1800000,casa:3000000,mansao:18000000,ilha:28000000,bairro:15000000,academia:36000000};check(economy.legacyShopProducts.every(item=>item.price===oldShopPrices[item.id]*2),'historic scaled catalog preserved');
 const supplement=economy.purchaseProduct(initial,'suplementacao');const first=engine.simulateSeason(supplement).state;check(first.shop.activeSeasonal.includes('suplementacao'),'two-season item retained');check(!engine.simulateSeason(first).state.shop.activeSeasonal.includes('suplementacao'),'two-season item expires');
 const a=engine.simulateSeason(initial),b=engine.simulateSeason(bought);check(b.state.player.form>=a.state.player.form,'psychologist boosts form');
 const offer={clubId:clubs[1].id,monthlySalary:10000,seasons:2,role:'titular',expectedMinutes:70,idolatryChange:-2},market={...initial,marketWindow:{season:2026,offers:[offer],renewal:offer}};
 const negotiated=history.negotiateOffer(market,offer.clubId,()=>0).state;check(negotiated.marketWindow.offers[0].monthlySalary===11000,'negotiation in whole thousands');check(history.negotiateOffer(negotiated,offer.clubId,()=>0).state===negotiated,'negotiation once');
 const rejected=history.negotiateOffer(market,offer.clubId,()=>.99).state;check(rejected.marketWindow.offers.length===0,'rejected negotiation removes the offer');check(rejected.marketWindow.renewal===offer,'rejected negotiation preserves renewal');
 const starting={...initial,contract:{...initial.contract,monthlySalary:4000}};const window=engine.createMarketWindow(starting,engine.mulberry32(29));check(window.renewal.monthlySalary>0,'initial salary renewal never rounds to zero');check(window.offers.length>=5&&window.offers.length<=6&&new Set(window.offers.map(o=>o.clubId)).size===window.offers.length,'five or six distinct offers');check(window.offers.every(o=>o.monthlySalary>0&&o.clubId!==starting.player.clubId),'offers have positive salaries and another club');check(JSON.stringify(window)===JSON.stringify(engine.createMarketWindow(starting,engine.mulberry32(29))),'market generation is deterministic');
 const refused=history.negotiateOffer(market,offer.clubId,()=>.7).state;check(refused.marketWindow.offers[0].monthlySalary===offer.monthlySalary,'refusal keeps original');check(history.negotiateOffer(refused,offer.clubId,()=>0).state===refused,'refusal consumes attempt');
 check(history.negotiateOffer(market,offer.clubId,()=>0,'role').state.marketWindow.offers[0].role==='estrela','negotiate role');check(history.negotiateOffer(market,offer.clubId,()=>0,'duration').state.marketWindow.offers[0].seasons===3,'negotiate duration');
 const preference={...initial,marketWindow:engine.prepareMarketWindow(initial)};check(persistence.decodeSave(JSON.stringify({version:8,career:preference})).career.marketWindow.phase==='preference','preference stage survives save');
 const countriesSeen=new Set();let greekOffers=0,panathinaikosOffers=0,preferred=0,world=0;for(let seed=1;seed<=250;seed++){const w=engine.createMarketWindow(initial,engine.mulberry32(seed)),g=engine.createMarketWindow(initial,engine.mulberry32(seed),'Grécia');for(const o of w.offers){const c=clubs.find(x=>x.id===o.clubId);countriesSeen.add(c.country);if(c.country==='Grécia')greekOffers++;if(c.name==='Panathinaikos')panathinaikosOffers++;}world+=w.offers.filter(o=>clubs.find(c=>c.id===o.clubId)?.country==='Grécia').length;preferred+=g.offers.filter(o=>clubs.find(c=>c.id===o.clubId)?.country==='Grécia').length;}
 check(countriesSeen.size>=10,'worldwide market diversity');check(greekOffers>0&&panathinaikosOffers>0,'median athlete can receive Greek and Panathinaikos offers');check(preferred>world,'preference increases offers from chosen country');
 let countryHits=0;for(let seed=1;seed<=500;seed++){const w=engine.createMarketWindow(initial,engine.mulberry32(seed),'Grécia');if(w.offers.some(o=>clubs.find(c=>c.id===o.clubId)?.country==='Grécia'))countryHits++;}check(countryHits>=290&&countryHits<=360,'country preference near 65 percent');
 const netherlands=clubs.find(c=>c.name==='Sparta Rotterdam');check(Boolean(netherlands),'Sparta exists');const abroad={...initial,originCountry:'Brasil',player:{...initial.player,clubId:netherlands.id}};for(let seed=1;seed<=30;seed++){const w=engine.createMarketWindow(abroad,engine.mulberry32(seed));check(w.offers.every(o=>competitions.find(c=>c.id===(abroad.leagueAssignments[o.clubId]??clubs.find(x=>x.id===o.clubId).leagueId))?.tier===1),'after leaving continent only top division offers');}
 const elite={...initial,player:{...initial.player,attributes:Object.fromEntries(Object.keys(initial.player.attributes).map(k=>[k,90]))},highestOvr:90};const eliteNames=new Set(['barcelona','real madrid','liverpool','manchester city','manchester united','bayern münchen','bayern munich','paris saint-germain','arsenal','chelsea','juventus','inter','milan']);for(let seed=1;seed<=30;seed++){const w=engine.createMarketWindow(elite,engine.mulberry32(seed));check(w.offers.some(o=>{const c=clubs.find(c=>c.id===o.clubId);return eliteNames.has(c?.name.toLowerCase())&&['eng-pl','esp-ll','ger-bl','fra-l1','ita-sa'].includes(c?.leagueId)}),'elite players receive relevant clubs from the correct league');}
 const loanOffer=engine.createMarketWindow(initial,engine.mulberry32(9),undefined,'loan').offers[0];check(loanOffer?.kind==='loan'&&loanOffer.seasons===1,'loan proposals');const loanStarted=engine.simulateSeason({...initial,pendingTransfer:loanOffer}).state;check(loanStarted.player.clubId===loanOffer.clubId&&loanStarted.loan?.parentClubId===initial.player.clubId,'loan starts at next season');const loanReturned=engine.simulateSeason(loanStarted).state;check(loanReturned.player.clubId===initial.player.clubId&&!loanReturned.loan,'loan returns to parent');check(loanReturned.contract.clubId===initial.player.clubId&&loanReturned.contract.monthlySalary===initial.contract.monthlySalary,'parent contract restored after loan');
 for(const size of [7,8])for(let seed=1;seed<=100;seed++){const route=games.mazeRoute(seed,1,size);const axes=new Set(route.slice(1).map((v,i)=>Math.abs(v-route[i])===size?'vertical':'horizontal'));check(axes.size===2,'maze includes turns');check(new Set(route).size===route.length,'maze path has no repeated cells');}
 const base={season:2026,clubId:'a',games:10,goals:2,assists:3,cleanSheets:0,titles:[]};const stints=history.careerStints([base,{...base,season:2027,clubId:'b'},{...base,season:2028}]);check(stints.length===3,'return creates new stint');
 for(const game of minigames)for(const difficulty of ['easy','standard','hard'])for(const seed of [1,42,187]){
   let round=games.createRound(game.mode,seed,difficulty);check(JSON.stringify(round)===JSON.stringify(games.createRound(game.mode,seed,difficulty)),'deterministic '+game.id);
   check(games.actRound({...round,done:true},0).done,'finished guard');
   check(games.tickRound(games.revealRound(round),round.limit+1).done,'timeout '+game.id);
   if(game.mode==='puzzle'){const board=round.board.filter(Boolean);let inversions=0;for(let i=0;i<board.length;i++)for(let j=i+1;j<board.length;j++)if(board[i]>board[j])inversions++;check(inversions%2===0,'solvable puzzle');}
   if(game.mode==='pairs')check(new Set(round.board).size===8,'8 pairs');
   const result=games.roundResult({...round,done:true,won:true},'id','test');check(result.won===true&&!('score' in result),'binary minigame result');
 }
 let code=games.createRound('code',44);for(let i=0;i<3;i++){code=games.revealRound(code);code=games.tickRound(code,code.preview+1);for(const n of [...code.sequence])code=games.actRound(code,n)}check(code.done&&code.won,'three code phases');check(games.actRound(code,1)===code,'victory cannot restart a round');
 for(const mode of ['timing','goldZone']){const r=games.createRound(mode,42);let elapsed=0;while(elapsed<10000&&Math.abs(games.markerAt({...r,elapsed})-games.targetCenter(r))>games.targetWidth(r)/2)elapsed+=5;const atTarget={...r,elapsed};check(games.actRound(atTarget,0).won,'timing hit');check(!games.actRound(r,0).won,'timing miss');}
 for(const mode of ['maze','pressureMap','ballTrack','cups','pairs','puzzle','ticTacToe']){
  let r=games.createRound(mode,42);r=games.tickRound(r,r.preview+1);
  if(mode==='maze')for(const cell of r.sequence.slice(1))r=games.actRound(r,cell);
  if(mode==='pressureMap')for(const cell of r.sequence)r=games.actRound(r,cell);
  if(mode==='ballTrack')r=games.actRound(r,r.sequence.at(-1));
  if(mode==='cups')r=games.actRound(r,r.target);
  if(mode==='pairs')for(let symbol=0;symbol<8;symbol++)for(const cell of r.board.flatMap((v,i)=>v===symbol?[i]:[]))r=games.actRound(r,cell);
  if(mode==='puzzle')r=games.actRound({...r,board:[1,2,3,4,5,6,7,0,8]},8);
  if(mode==='ticTacToe')r=games.actRound({...r,board:[1,1,1,...Array(22).fill(0)]},3);
  check(r.done&&r.won,'winning path '+mode);
 }
 check(context.difficultyForFinal({clubStrength:88,opponentStrength:74,competitionPrestige:50})==='easy','strong club gets favorable decision');
 check(context.difficultyForFinal({clubStrength:70,opponentStrength:88,competitionPrestige:90,phaseIndex:6})==='hard','strong rival and final raise pressure');
 const { sportingRankingScore, legacyHonours } = await server.ssrLoadModule('/game/legacy-record.ts');
 const cappedAttributes = Object.fromEntries(Object.keys(initial.player.attributes).map(key => [key, 99]));
 assert.deepEqual(engine.chooseUpgradeCards('ATA', initial.seed, [], cappedAttributes), []);
 const legacyCard = engine.applyCareerCard(initial, rareCard);
 assert.strictEqual(engine.applyCareerCard(legacyCard, rareCard), legacyCard);
 let fullCareer = { ...initial, saveVersion: 8 };
 for (let index = 0; index < 26; index++) fullCareer = engine.simulateSeason(fullCareer).state;
 assert.equal(fullCareer.history.length, 26);
 const retired = { ...fullCareer, retirement: { date: '2051-12-31', age: fullCareer.player.age } };
 const reopened = persistence.decodeSave(JSON.stringify({ version: 8, career: retired })).career;
 assert.deepEqual(reopened.retirement, retired.retirement);
 assert.strictEqual(engine.simulateSeason(reopened).state, reopened);
 const cup = { id: 'trophy:league', editionId: 'league', competitionId: 'bra-a', winnerId: 'santos',
   name: 'Brasileirão Série A', scope: 'club', seasonId: 'season:2026', date: '2026-11-30' };
 const season = { ...reopened.history[0], trophies: [cup, cup], award: undefined, access: undefined };
 const ranked = { ...reopened, history: [season] };
 assert.equal(legacyHonours(ranked).length, 1);
 assert.equal(sportingRankingScore(ranked) - sportingRankingScore({ ...ranked, history: [] }), 200);
 console.log(`${checks} checks passed: career, saves, shop, events, league, transfers, history and minigame mechanics. Normal careers reaching 99: ${attained99}/200.`);
}finally{await server.close()}
