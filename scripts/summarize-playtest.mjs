import { readFile } from 'node:fs/promises';

const paths = process.argv.slice(2);
if (!paths.length) throw new Error('Informe um ou mais arquivos JSON exportados pela medição de sessões.');

const sessions = [];
for (const path of paths) {
  const exported = JSON.parse(await readFile(path, 'utf8'));
  if (exported.version !== 1 || !Array.isArray(exported.sessions)) throw new Error(`Formato desconhecido: ${path}`);
  sessions.push(...exported.sessions);
}
const keep = new Map();
for (const record of sessions) {
  if (typeof record.startedAt !== 'number' || typeof record.updatedAt !== 'number' || !record.ms) throw new Error('Sessão inválida.');
  const previous = keep.get(record.startedAt);
  if (!previous || record.updatedAt > previous.updatedAt) keep.set(record.startedAt, record);
}
const unique = [...keep.values()];
const completed = unique.filter((session) => session.completed);
const completeCareers = completed.filter((session) => session.fromCreation === true);
const mainMs = completeCareers.map(({ ms }) => ['opening', 'calendar', 'reading', 'minigame', 'worldCup', 'ending']
  .reduce((total, key) => total + (ms[key] ?? 0), 0)).sort((a, b) => a - b);

function median(values) {
  const middle = Math.floor(values.length / 2);
  return !values.length ? null : values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

function total(key) {
  return unique.reduce((sum, session) => sum + (Number(session[key]) || 0), 0);
}

const successAttempts = total('attempts');
const report = {
  sessions: unique.length, completed: completed.length, completeCareers: completeCareers.length,
  unfinishedAtExport: unique.length - completed.length,
  exitedWithoutRetiring: unique.filter((session) => !session.completed && session.endReason === 'left').length,
  medianMainMinutes: median(mainMs) === null ? null : median(mainMs) / 60000,
  p90MainMinutes: mainMs.length ? mainMs[Math.ceil(mainMs.length * .9) - 1] / 60000 : null,
  phaseMs: Object.fromEntries(['opening', 'calendar', 'reading', 'minigame', 'worldCup', 'optional', 'ending']
    .map((key) => [key, unique.reduce((sum, session) => sum + (session.ms[key] ?? 0), 0)])),
  years: total('years'), pauses: total('pauses'), errors: total('errors'),
  loadMedianMs: median(unique.map(({ loadMs }) => loadMs).filter(Number.isFinite).sort((a, b) => a - b)),
  minigameSuccessRate: successAttempts ? total('wins') / successAttempts : null,
  repeatedDecisions: unique.reduce((sum, session) => sum + Object.values(session.decisions ?? {})
    .reduce((repeats, count) => repeats + Math.max(0, count - 1), 0), 0),
};
console.log(JSON.stringify(report, null, 2));
