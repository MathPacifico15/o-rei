import { SaveConflictError } from './persistence';

/** Checkpoint and career writes share the same lock to serialize active tabs. */
export async function writeCheckpointIfUnchanged(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key: string,
  raw: string,
  expected: string | null,
  locks?: Pick<LockManager, 'request'>,
): Promise<string> {
  if (!key.startsWith('o-rei:special3d:')) throw new Error('Chave de lance inválida');
  const commit = () => {
    const observed = storage.getItem(key);
    if (observed !== expected && observed !== raw) throw new SaveConflictError();
    if (observed !== raw) storage.setItem(key, raw);
    return raw;
  };
  return locks ? locks.request('o-rei-career:write', { mode: 'exclusive' }, commit) : commit();
}
