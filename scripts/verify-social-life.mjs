import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { ensureSocialLife, resolveSocialScene } = await vite.ssrLoadModule('/game/social-life.ts');
  const first = ensureSocialLife(undefined, 4507, 'season:2026', '2026-04-30');
  const person = first.people[0];
  const resolved = resolveSocialScene(first, 'social:season:2026', '2026-04-30', 'Encontrar os amigos', person.preference);
  assert.equal(resolved.success, true);
  assert.equal(resolved.life.people[0].history.length, 1);
  const reloaded = JSON.parse(JSON.stringify(resolved.life));
  const followingYear = ensureSocialLife(reloaded, 4507, 'season:2027', '2027-04-30');
  assert.equal(followingYear.people[0].id, person.id);
  assert.equal(followingYear.people[0].givenName, person.givenName);
  assert.throws(() => resolveSocialScene(followingYear, 'social:season:2026', '2026-04-30', 'Encontrar os amigos', person.preference), /já concluída/);
  const next = resolveSocialScene(followingYear, 'social:season:2027', '2027-04-30', 'Conversar com a família', 'musica');
  assert.equal(next.life.people[0].history.length, 2);
  assert.equal(next.life.people[0].trust >= person.trust, true);
  const solo = resolveSocialScene(next.life, 'social:season:2028', '2028-04-30', 'Ficar em casa', 'solo');
  assert.equal(solo.life.people[0].history.length, 2, 'vida reservada não inventa encontro');
  assert.equal(solo.life.resolvedEventIds.length, 3);
  console.log('Social life: recurring person, reload and duplicate prevention passed.');
} finally { await vite.close(); }
