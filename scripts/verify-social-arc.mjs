import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { ensureSocialLife, resolveSocialScene } = await vite.ssrLoadModule('/game/social-life.ts');
  const { createRelationshipState, applyRelationshipAction } = await vite.ssrLoadModule('/game/relationships.ts');
  const { emptyFamilyLife, planChild, arriveChild, recordChildMemory, familyLegacy } = await vite.ssrLoadModule('/game/family-life.ts');
  let social = ensureSocialLife(undefined, 91, 'season:2026', '2026-01-01');
  const person = social.people[0];
  let relation = createRelationshipState();
  const action = (kind, date) => { relation = applyRelationshipAction(relation, kind, { person,
    date, playerBorn: '2000-01-01', actionId: `${kind}:${date}`, wallet: 50000 }).state; };
  action('ficar','2026-01-01');
  for (const month of ['02','03','04','05','06']) action('encontro',`2026-${month}-10`);
  action('namorar','2026-06-11');
  social = { ...resolveSocialScene(social,'social:season:2026','2026-06-30','Amigos',person.preference).life, relationships: relation };
  assert.equal(social.people[0].id,person.id);
  let family = emptyFamilyLife();
  for (const [id,date] of [['first','2026-07-01'],['second','2027-05-01']]) {
    family = planChild(family,{actionId:id,careerSeed:91,seasonId:`season:${date.slice(0,4)}`,
      date,kind:'gestation',playerId:'athlete',playerAge:26,partnerId:person.id,partnerAge:26});
    const plan=family.plans.at(-1);
    family = arriveChild(family,{actionId:`arrival:${id}`,planId:plan.id,date:plan.dueAt,name:id==='first'?'Lia':'Davi'});
  }
  action('terminar','2028-05-01');
  family = recordChildMemory(family,{actionId:'birthday:2028:first',childId:family.children[0].id,
    date:'2028-05-02',label:'Comemorou depois da semifinal',presenceDelta:4});
  const reloaded=JSON.parse(JSON.stringify({social,family,relation}));
  assert.equal(reloaded.relation.items.at(-1).stage,'ex');
  assert.equal(reloaded.family.children.length,2);
  assert.equal(reloaded.family.children[0].responsibleIds.includes(person.id),true);
  assert.equal(familyLegacy(reloaded.family).children.length,2);
  console.log('Social arc: recurring NPC, relationship, breakup, two children and legacy across three years passed.');
} finally { await vite.close(); }
