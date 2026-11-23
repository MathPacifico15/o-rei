import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const { clubs } = await server.ssrLoadModule('/game/catalog.ts');
  const { baseAttributes } = await server.ssrLoadModule('/game/engine.ts');
  const { SAVE_KEY, BACKUP_KEY, SaveConflictError, decodeSave, writeSave, writeSaveIfUnchanged } = await server.ssrLoadModule('/game/persistence.ts');
  const club = clubs[0];
  const player = { id: 'concurrent', name: 'Teste', nationality: 'Brasil', position: 'ATA', preferredFoot: 'Direito', heightCm: 180,
    shirtNumber: 9, age: 20, clubId: club.id, attributes: baseAttributes(), form: 70, fame: 5, salary: 1000,
    marketValue: 10000, games: 0, goals: 0, assists: 0, cleanSheets: 0, saves: 0, injuries: 0, titles: [], awards: [], judasAt: [], clubIdolatry: {} };
  const career = { seed: 123, season: 2026, saveVersion: 8, player, history: [], clubHistory: [{ clubId: club.id, titles: [] }],
    currentCompetition: 'Liga', mode: 'normal', balance: 0, contract: { clubId: club.id, monthlySalary: 1000, seasonsRemaining: 1,
      role: 'titular', expectedMinutes: 70 }, leagueAssignments: {}, leagueTables: {}, shop: { ownedPermanent: [], activeSeasonal: [], freeUses: [] },
    nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] }, originCountry: club.country, highestOvr: 50 };
  const entries = new Map();
  const storage = { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)) };
  const initial = { version: 8, career };
  writeSave(storage, initial);
  const tabA = storage.getItem(SAVE_KEY), tabB = tabA;
  const latest = { version: 8, career: { ...career, balance: 1000 } };
  const stale = { version: 8, career: { ...career, balance: 500 } };
  const afterA = await writeSaveIfUnchanged(storage, latest, tabA);
  await assert.rejects(() => writeSaveIfUnchanged(storage, stale, tabB), SaveConflictError);
  assert.equal(decodeSave(storage.getItem(SAVE_KEY)).career.balance, 1000, 'stale tab cannot replace the newer career');
  assert.equal(storage.getItem(BACKUP_KEY), tabA, 'previous backup remains intact');
  assert.equal(await writeSaveIfUnchanged(storage, latest, tabB), afterA, 'identical retry is harmless');
  assert.equal(decodeSave(await writeSaveIfUnchanged(storage, stale, afterA)).career.balance, 500, 'reload permits a new write');

  // Two tabs sharing a Web Lock cannot both commit from the same revision.
  let tail = Promise.resolve();
  const locks = { request: (_name, _options, callback) => { const result = tail.then(callback); tail = result.catch(() => {}); return result; } };
  const revision = storage.getItem(SAVE_KEY);
  const outcomes = await Promise.allSettled([
    writeSaveIfUnchanged(storage, latest, revision, locks),
    writeSaveIfUnchanged(storage, initial, revision, locks),
  ]);
  assert.equal(outcomes.filter((item) => item.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter((item) => item.status === 'rejected' && item.reason instanceof SaveConflictError).length, 1);
  assert.equal(decodeSave(storage.getItem(SAVE_KEY)).career.balance, 1000);
  const { writeCheckpointIfUnchanged } = await server.ssrLoadModule('/game/special3d-checkpoint-store.ts');
  const checkpointKey = 'o-rei:special3d:pending-final';
  const checkpointWrites = await Promise.allSettled([
    writeCheckpointIfUnchanged(storage, checkpointKey, 'first-gesture', null, locks),
    writeCheckpointIfUnchanged(storage, checkpointKey, 'other-gesture', null, locks),
  ]);
  assert.equal(checkpointWrites[0].status, 'fulfilled');
  assert.ok(checkpointWrites[1].reason instanceof SaveConflictError);
  assert.equal(storage.getItem(checkpointKey), 'first-gesture');
  console.log('Save concurrency: stale tab, idempotent retry, backup and serialized writes passed.');
} finally { await server.close(); }
