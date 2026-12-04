import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false } });
try {
  const { eventTemplates, eventFromTemplate, selectEventTemplate } = await vite.ssrLoadModule('/game/event-templates.ts');
  const { everydayEvents } = await vite.ssrLoadModule('/game/career-events.ts');
  const { startCareerCalendar, resolveCalendarCareerEvent } = await vite.ssrLoadModule('/game/calendar-career.ts');
  const { baseAttributes } = await vite.ssrLoadModule('/game/engine.ts');
  const { clubs } = await vite.ssrLoadModule('/game/catalog.ts');
  const { ensureSocialLife } = await vite.ssrLoadModule('/game/social-life.ts');
  const { applySocialRelationshipAction, createRelationshipState } = await vite.ssrLoadModule('/game/relationships.ts');

  assert.equal(everydayEvents.length, 80);
  assert.equal(new Set(everydayEvents.map((entry) => JSON.stringify(entry.choices.map(({ label, ...effects }) => effects)))).size, 1);
  assert.equal(new Set(eventTemplates.map((entry) => entry.id)).size, eventTemplates.length);
  for (const entry of eventTemplates) {
    assert.equal(entry.requiresPlayable, entry.interactionId === 'social-conversation');
    for (const next of entry.followups) assert.ok(eventTemplates.some((candidate) => candidate.id === next.id));
    assert.ok(entry.choices.every((item) => Object.keys(item.effects).every((key) => ['fame', 'form', 'idolatry', 'injuryWeeks'].includes(key))));
  }

  const state = { seed: 7231, season: 2027, player: { id: 'test', age: 22, position: 'ATA', nationality: 'Brasil',
    clubId: 'flamengo', form: 50, fame: 20, attributes: baseAttributes(), clubIdolatry: { flamengo: 20 }, injuries: 0, titles: [], awards: [] },
    history: [], balance: 0, contract: { clubId: 'flamengo', monthlySalary: 10000, seasonsRemaining: 2, role: 'titular', expectedMinutes: 70 },
    leagueAssignments: Object.fromEntries(clubs.map((club) => [club.id, club.leagueId])),
    shop: { activeSeasonal: [], ownedPermanent: [], freeUses: [] }, nationalTeam: { games: 0, goals: 0, assists: 0, titles: [] } };
  const life = ensureSocialLife(undefined, state.seed, 'season:2026', '2026-04-30');
  const npc = life.people[0];
  npc.history.push({ eventId: 'social:season:2026', date: '2026-04-30', choice: 'aniversário', success: true });
  const withHistory = { ...state, socialLife: life, contentHistory: [{ eventId: 'social:season:2026', season: 2026,
    date: '2026-04-30', templateId: 'birthday-invite', version: 1, npcId: npc.id, choice: 0 }] };
  const chosen = selectEventTemplate(withHistory, 'social', 'season:2027', 'social:season:2027');
  assert.equal(chosen.id, 'birthday-thanks');
  const dated = startCareerCalendar(withHistory);
  const planned = dated.eventPlan.find((item) => item.kind === 'social');
  assert.equal(planned.event.npcId, npc.id);
  const pending = { ...withHistory, datedSeason: { ...dated, pendingEventId: planned.id } };
  assert.throws(() => resolveCalendarCareerEvent(pending, planned.id, 0), /interação social/);
  assert.throws(() => resolveCalendarCareerEvent(pending, planned.id, 0, npc.preference, 'ficar', undefined, npc.id), /atividade de amizade/);
  const settled = resolveCalendarCareerEvent(pending, planned.id, 0, npc.preference, undefined, undefined, npc.id);
  assert.equal(settled.player.form, state.player.form + planned.event.choices[0].form);
  assert.equal(settled.contentHistory.at(-1).npcId, npc.id);
  assert.equal(settled.socialLife.people.find((person) => person.id === npc.id).history.at(-1).eventId, planned.id);
  assert.equal(settled.datedSeason.calendar.currentDate, pending.datedSeason.calendar.currentDate);
  assert.equal(settled.datedSeason.attention.used.social.length, 1);
  assert.throws(() => resolveCalendarCareerEvent(settled, planned.id, 0, npc.preference), /não está pendente/);
  assert.equal(eventFromTemplate(eventTemplates.find((item) => item.id === 'unverified-message'), 'rumor').contentFlags[0], 'fictional-press');
  assert.equal(startCareerCalendar({ ...state, player: { ...state.player, age: 16 } }).eventPlan.some((item) => item.event.templateId === 'separation-support'), false);
  const context = { date: '2027-04-30', playerBorn: '2005-01-01', person: npc, seed: 1, seasonId: 'season:2027' };
  const started = applySocialRelationshipAction(createRelationshipState(), 'encontro', { ...context, actionId: 'first' });
  const exclusive = applySocialRelationshipAction(started.state, 'acordo-exclusivo', { ...context, actionId: 'exclusive' });
  const other = { ...context, person: life.people[1], actionId: 'other', gentle: true };
  assert.throws(() => applySocialRelationshipAction(exclusive.state, 'ficar', other), /desativada/);
  assert.equal(applySocialRelationshipAction(exclusive.state, 'encontro', other).state.items.length, 2);
  assert.equal(applySocialRelationshipAction(exclusive.state, 'ficar', { ...other, gentle: false }).state.items[0].incidents.length, 1);
  console.log(`Content catalog: audited 80 legacy events, ${eventTemplates.length} production templates, persistent NPC, age gate and resolved effects passed.`);
} finally {
  await vite.close();
}
