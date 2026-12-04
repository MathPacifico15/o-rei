import { avatarUniformKit, toSceneAvatar } from './avatar';
import { decodeSave, SAVE_KEY, writeSave, type SaveEnvelope } from './persistence';
import { careerSceneTemplate, parseCheckpoint, sceneSeed, type FrozenMoment, type SpecialCheckpoint } from './special3d';
import { debutMomentDate } from './onboarding';
import { injuryUnavailableUntil } from './eligibility';
import type { CareerState } from './types';

const PREFIX = 'o-rei:special3d:';
export const PORTABLE_BACKUP_KEY = 'o-rei-career:portable-backup';
type SaveStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type PortableCareerSave = SaveEnvelope & { special3dCheckpoint?: SpecialCheckpoint };

/** Reconstruct the authoritative context rather than trusting the backup's context. */
export function pendingSpecialContext(career: CareerState): FrozenMoment | null {
  const player = career.player;
  const avatar = toSceneAvatar(player.avatar, avatarUniformKit(player.avatar), player.shirtNumber, player.name, player.age);
  if (career.onboarding?.stage === 'debut') {
    const date = debutMomentDate(career.season);
    if (injuryUnavailableUntil(career, date)) return null;
    const momentId = career.onboarding.debutMomentId ?? `debut:${player.id}:${career.season}`;
    const attributes = career.onboarding.debutAttributesSnapshot ?? player.attributes;
    return { version: 1, momentId, fixtureId: `debut-fixture:${player.id}:${career.season}`, date,
      seed: sceneSeed(career.seed, `season:${career.season}`, momentId), minute: 68, homeGoals: 0, awayGoals: 0,
      finishing: player.position === 'GOL' ? attributes.reflexo : attributes.finalizacao,
      speed: attributes.velocidade, power: attributes.forca, playerId: player.id,
      role: player.position === 'GOL' ? 'keeper' : 'outfield', maxAttempts: 2, assistedRetry: true, avatar };
  }
  const moment = career.datedSeason?.pendingMoment;
  if (moment?.mode !== 'special3d') return null;
  const fixture = career.datedSeason?.calendar.editions.flatMap((edition) => edition.fixtures).find((item) => item.id === moment.fixtureId);
  if (!fixture) return null;
  const home = fixture.homeId === moment.playerClubId;
  return { version: 1, momentId: moment.id, fixtureId: fixture.id, date: fixture.date, seed: moment.seed, minute: moment.minute, homeGoals: home ? moment.score.home : moment.score.away, awayGoals: home ? moment.score.away : moment.score.home, finishing: player.position === 'GOL' ? moment.effectiveAttributesSnapshot.reflexo : moment.effectiveAttributesSnapshot.finalizacao, heading: moment.effectiveAttributesSnapshot.cabecada, speed: moment.effectiveAttributesSnapshot.velocidade, power: moment.effectiveAttributesSnapshot.forca, playerId: player.id, role: player.position === 'GOL' ? 'keeper' : 'outfield', sceneTemplateId: careerSceneTemplate(moment.sceneTemplateId), maxAttempts: 2, avatar };
}

export function exportCareerBackup(storage: Pick<Storage, 'getItem'>): string {
  const raw = storage.getItem(SAVE_KEY);
  if (!raw) throw new Error('Não há carreira salva para exportar.');
  const save = decodeSave(raw);
  const context = pendingSpecialContext(save.career);
  const checkpoint = context && storage.getItem(PREFIX + context.momentId);
  if (!context || !checkpoint) return JSON.stringify(save);
  const checked = parseCheckpoint(checkpoint, context);
  return JSON.stringify({ ...save, special3dCheckpoint: checked });
}

/** Validate both the career and the checkpoint before accepting a local or remote snapshot. */
export function decodePortableCareer(raw: string): PortableCareerSave {
  const save = decodeSave(raw);
  let value: unknown;
  try { value = JSON.parse(raw); } catch { value = null; }
  const extra = value && typeof value === 'object' ? (value as { special3dCheckpoint?: unknown }).special3dCheckpoint : undefined;
  const context = pendingSpecialContext(save.career);
  if (extra !== undefined && !context) throw new Error('O backup contém uma jogada 3D sem partida correspondente.');
  const checkpoint = extra !== undefined && context ? parseCheckpoint(JSON.stringify(extra), context) : undefined;
  return { ...save, ...(checkpoint ? { special3dCheckpoint: checkpoint } : {}) };
}

export function importCareerBackup(storage: SaveStorage, raw: string): void {
  const { special3dCheckpoint, ...save } = decodePortableCareer(raw);
  const context = pendingSpecialContext(save.career);
  const checkpoint = special3dCheckpoint ? JSON.stringify(special3dCheckpoint) : null;
  const key = context ? PREFIX + context.momentId : null;
  const previous = key ? storage.getItem(key) : null;
  try {
    // The ordinary career backup does not include the separate 3D key. Preserve
    // the complete previous snapshot before replacing either part of it.
    if (storage.getItem(SAVE_KEY)) {
      let previousPortable: string | undefined;
      try { previousPortable = exportCareerBackup(storage); } catch { /* writeSave preserves an invalid primary separately. */ }
      if (previousPortable) storage.setItem(PORTABLE_BACKUP_KEY, previousPortable);
      else if (key && previous) storage.setItem(`${key}:backup`, previous);
    } else if (key && previous) storage.setItem(`${key}:backup`, previous);
    if (key && checkpoint) storage.setItem(key, checkpoint);
    writeSave(storage, save);
    if (key && !checkpoint) storage.removeItem(key);
  } catch (error) {
    if (key) { if (previous === null) storage.removeItem(key); else storage.setItem(key, previous); }
    throw error;
  }
}
