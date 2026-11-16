import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { ensureSocialLife, resolveSocialScene, socialScenePlan } = await vite.ssrLoadModule('/game/social-life.ts');
  const first = ensureSocialLife(undefined, 4507, 'season:2026', '2026-04-30');
  const person = first.people[0];
  const resolved = resolveSocialScene(first, 'social:season:2026', '2026-04-30', 'Encontrar os amigos', person.preference);
  assert.equal(resolved.success, true);
  assert.equal(resolved.life.people[0].history.length, 1);
  const reloaded = JSON.parse(JSON.stringify(resolved.life));
  const followingYear = ensureSocialLife(reloaded, 4507, 'season:2027', '2027-04-30');
  assert.equal(followingYear.people[0].id, person.id);
  assert.equal(followingYear.people[0].givenName, person.givenName);
  const expanded = ensureSocialLife(followingYear, 4507, 'season:2028', '2028-04-30');
  assert.equal(expanded.people.length, 4, 'new contact arrives after two seasons');
  assert.deepEqual(ensureSocialLife(expanded, 4507, 'season:2028', '2028-04-30'), expanded, 'new contact is not duplicated after reload');
  assert.throws(() => resolveSocialScene(followingYear, 'social:season:2026', '2026-04-30', 'Encontrar os amigos', person.preference), /já concluída/);
  const next = resolveSocialScene(followingYear, 'social:season:2027', '2027-04-30', 'Conversar com a família', 'musica');
  assert.equal(next.life.people[0].history.length, 2);
  assert.equal(next.life.people[0].trust >= person.trust, true);
  const solo = resolveSocialScene(next.life, 'social:season:2028', '2028-04-30', 'Ficar em casa', 'solo');
  assert.equal(solo.life.people[0].history.length, 2, 'vida reservada não inventa encontro');
  assert.equal(solo.life.resolvedEventIds.length, 3);
  const chosen = first.people[2];
  const social = resolveSocialScene(first, 'social:other', '2026-05-30', 'Passar a tarde juntos', chosen.preference, chosen.id);
  assert.equal(social.life.people[2].history.length, 1);
  assert.equal(social.life.people[0].history.length, 0, 'another contact must not gain history');
  assert.throws(() => resolveSocialScene(first, 'social:unknown', '2026-05-30', 'Teste', 'conversa', 'npc:missing'), /ausente/);
  const plan = socialScenePlan(4507, 'season:2026', 'social:season:2026');
  assert.deepEqual(socialScenePlan(4507, 'season:2026', 'social:season:2026'), plan, 'scene type remains stable after reload');
  const varieties = new Set(Array.from({length: 12}, (_, year) => socialScenePlan(4507, `season:${2026+year}`, `social:season:${2026+year}`).kind));
  assert.ok(varieties.size >= 2, 'several careers seasons should not always repeat the same activity');
  console.log('Social life: recurring person, reload and duplicate prevention passed.');
} finally { await vite.close(); }
