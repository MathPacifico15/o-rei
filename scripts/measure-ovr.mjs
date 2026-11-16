import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null } });
try {
  const engine = await server.ssrLoadModule('/game/engine.ts');
  const ages = [16, 19, 23, 27, 30, 31];
  const buckets = new Map();
  for (const mode of ['normal', 'generational']) {
    for (const position of ['GOL', 'MEI', 'ATA']) {
      const key = `${mode}/${position}`;
      buckets.set(key, Object.fromEntries(ages.map(age => [age, []])));
      for (let seed = 1; seed <= 120; seed++) {
        const random = engine.mulberry32(seed * 187 + position.charCodeAt(0));
        let state = {
          evolutionRulesVersion: 2, mode, seed, season: 2026, history: [], recentCardIds: [],
          player: { position, age: 16, attributes: mode === 'generational'
            ? engine.generationalAttributes(position, seed) : engine.baseAttributes() },
        };
        for (let age = 16; age <= 31; age++) {
          state.player.age = age;
          const cards = engine.chooseUpgradeCards(position, seed * 991 + age, state.recentCardIds);
          const card = cards[Math.floor(random() * cards.length)];
          state = engine.applyCareerCard(state, card);
          state.recentCardIds = [...state.recentCardIds, card.id].slice(-10);
          const games = Math.round(22 + random() * 17 + (mode === 'generational' ? 3 : 0));
          const rating = Math.round((6.5 + random() * 1.25 + (mode === 'generational' ? .1 : 0)) * 10) / 10;
          const evolved = engine.applyCareerSeasonEvolution(state, state.player, state.season,
            seed * 1009 + age, { games, rating });
          state.player = evolved.player;
          if (ages.includes(age)) buckets.get(key)[age].push(engine.computeOvr(state.player));
          const title = random() < .2 ? 'Copa do Brasil' : undefined;
          state.history = [{ season: state.season, games, rating, titles: title ? [title] : [] }];
          state.season++;
        }
      }
    }
  }
  for (const [key, records] of buckets) {
    console.log(key, ages.map(age => {
      const values = records[age].sort((a, b) => a - b);
      const avg = Math.round(values.reduce((sum, v) => sum + v, 0) / values.length * 10) / 10;
      return `${age}: ${avg} [${values[12]}–${values[107]}]`;
    }).join(' | '), `99: ${records[31].filter(v => v === 99).length}/120`);
  }
  for (const position of ['GOL', 'MEI', 'ATA']) {
    const normal = buckets.get(`normal/${position}`);
    const generational = buckets.get(`generational/${position}`);
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const normalPeak = average(normal[31]);
    const generationalPeak = average(generational[31]);
    assert.ok(average(normal[23]) >= 76, `${position}: normal career must grow visibly by 23`);
    assert.ok(normalPeak >= 88 && normalPeak <= 91, `${position}: normal peak should be attainable but not automatic`);
    assert.ok(average(generational[23]) - average(normal[23]) >= 2,
      `${position}: generational career must retain its early advantage`);
    assert.ok(generationalPeak - normalPeak >= .5 && generationalPeak - normalPeak <= 4,
      `${position}: generational advantage should taper without disappearing`);
    assert.ok(normal[31].filter(value => value === 99).length <= 6,
      `${position}: no more than 5% of varied normal careers should reach 99`);
  }
  console.log('OVR balance verified across 720 seeded trajectories.');
} finally { await server.close(); }
