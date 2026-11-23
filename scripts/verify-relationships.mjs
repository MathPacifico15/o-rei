import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite=await createServer({root:process.cwd(),configFile:false,server:{middlewareMode:true,watch:null}});
try{
 const {createRelationshipState,ageOnDate,relationshipActions,applyRelationshipAction,registerAgreementIncident,resolveScheduledDiscovery}=await vite.ssrLoadModule('/game/relationships.ts');
 const person={id:'npc:a',born:'2000-06-15',affinity:40,trust:45};
 const born='2000-01-01';
 assert.equal(ageOnDate('2008-06-15','2025-06-14'),16);
 assert.ok(!relationshipActions(createRelationshipState(),person,'2017-01-01',born).includes('ficar'));
 let state=createRelationshipState();
 const apply=(action,date,cost)=>{const result=applyRelationshipAction(state,action,{person,date,playerBorn:born,actionId:`${action}:${date}`,ceremonyCost:cost,wallet:1000});state=result.state;return result};
 apply('ficar','2025-01-01');
 assert.ok(!relationshipActions(state,person,'2025-01-02',born).includes('namorar'));
 apply('encontro','2025-01-03');apply('encontro','2025-02-03');apply('encontro','2025-03-03');apply('encontro','2025-04-03');
 assert.ok(relationshipActions(state,person,'2025-04-04',born).includes('namorar'));
 apply('namorar','2025-04-04');
 assert.ok(!relationshipActions(state,person,'2026-03-31',born).includes('noivar'));
 for(const date of ['2025-05-01','2025-06-01','2025-07-01'])apply('encontro',date);
 apply('noivar','2026-04-04');
 assert.ok(!relationshipActions(state,person,'2026-07-03',born).includes('casar'));
 assert.equal(apply('casar','2026-07-04',400).cost,400);
 assert.throws(()=>applyRelationshipAction(state,'casar',{person,date:'2026-07-04',playerBorn:born,actionId:'casar:2026-07-04'}),/já registrada/);
 apply('acordo-exclusivo','2026-07-31');
 const open=apply('acordo-aberto','2026-08-01').state;
 assert.throws(()=>registerAgreementIncident(open,{id:'incident:1',partnerId:person.id,otherNpcId:'npc:b',date:'2026-08-02',seed:7,exposure:1,publicIncidents:2,seasonId:'season:2026'}),/Nenhum acordo/);
 apply('acordo-exclusivo','2026-08-03');
 const incident={id:'incident:1',partnerId:person.id,otherNpcId:'npc:b',date:'2026-08-04',seed:7,exposure:1,publicIncidents:2,seasonId:'season:2026'};
 state=registerAgreementIncident(state,incident);
 assert.deepEqual(registerAgreementIncident(state,incident),state);
 const loaded=JSON.parse(JSON.stringify(state));
 assert.deepEqual(registerAgreementIncident(loaded,incident),loaded);
 const due=loaded.items[0].incidents[0].discoveryDate;
 if(due){const discovered=resolveScheduledDiscovery(loaded,due);assert.equal(discovered.items[0].trust,loaded.items[0].trust-20);assert.deepEqual(resolveScheduledDiscovery(discovered,due),discovered);}
 if(due){const fragile={...loaded,items:loaded.items.map(item=>({...item,trust:30}))};
  const ended=resolveScheduledDiscovery(fragile,due);assert.equal(ended.items[0].stage,'ex','NPC may end a low-trust relationship');
  assert.match(ended.items[0].history.at(-1).note,/outra pessoa/);}
 apply('terminar','2026-09-01');assert.equal(state.items[0].stage,'ex');assert.equal(state.items[0].incidents.length,1);
 apply('ficar','2027-01-01');assert.equal(state.items.length,2);assert.notEqual(state.items[0].id,state.items[1].id);
 const context={person,date:'2027-01-01',playerBorn:born};
 state=applyRelationshipAction(state,'terminar',{...context,actionId:'same-day-end'}).state;
 state=applyRelationshipAction(state,'ficar',{...context,actionId:'same-day-reopen'}).state;
 assert.equal(new Set(state.items.map((item)=>item.id)).size,3,'preserves a distinct ID when reopening a relationship on the same day');
 console.log('Relationships: age, transitions, agreements, discovery, idempotency, separation passed.');
}finally{await vite.close();}
