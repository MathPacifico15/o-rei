/** Produce the same command for the same saved state, including old saves whose
 * command history was previously truncated to 128 entries. */
export function nextCalendarAdvanceId(seasonId: string, date: string, processedIds: readonly string[]): string {
  const prefix = `${seasonId}:advance:`;
  let highest = processedIds.length - 1;
  for (const id of processedIds) {
    if (!id.startsWith(prefix)) continue;
    const suffix = id.slice(prefix.length);
    const match = /^(\d+):\d{4}-\d{2}-\d{2}$/.exec(suffix);
    if (!match) continue;
    const number = Number(match[1]);
    if (Number.isSafeInteger(number)) highest = Math.max(highest, number);
  }
  if (!Number.isSafeInteger(highest + 1)) throw new Error('Histórico de comandos inválido.');
  return `${prefix}${highest + 1}:${date}`;
}
