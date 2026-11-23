import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, watch: null } });
try {
  const { nextCalendarAdvanceId } = await vite.ssrLoadModule('/game/calendar-command.ts');
  const season = 'season:2026', date = '2026-04-30';
  const old = Array.from({ length: 128 }, (_, i) => `${season}:advance:${i + 1}:${date}`);
  const next = nextCalendarAdvanceId(season, date, old);
  assert.equal(next, `${season}:advance:129:${date}`, 'old truncated save resumes after its highest sequence');
  assert.equal(nextCalendarAdvanceId(season, date, old), next, 'same frozen state produces the same ID');
  const history = [...old];
  for (let i = 0; i < 500; i++) {
    const id = nextCalendarAdvanceId(season, date, history);
    assert.ok(!history.includes(id), 'successive commands on the same day never collide');
    history.push(id);
  }
  assert.equal(new Set(history).size, history.length);
  assert.equal(nextCalendarAdvanceId(season, date, ['legacy:unknown']), `${season}:advance:1:${date}`);
  console.log('Calendar command IDs: legacy capped history, retries and 500 same-date advances passed.');
} finally { await vite.close(); }
