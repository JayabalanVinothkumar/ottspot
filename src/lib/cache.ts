import { get, set, del } from 'idb-keyval';

interface Entry<T> {
  savedAt: number;
  value: T;
}

export interface Cached<T> {
  value: T;
  savedAt: number;
  fresh: boolean;
}

/** Read a cached value. Returns stale values too, flagged with fresh=false. */
export async function readCache<T>(key: string, maxAgeMs: number): Promise<Cached<T> | undefined> {
  try {
    const e = (await get(key)) as Entry<T> | undefined;
    if (!e) return undefined;
    return { value: e.value, savedAt: e.savedAt, fresh: Date.now() - e.savedAt < maxAgeMs };
  } catch {
    return undefined;
  }
}

export async function writeCache<T>(key: string, value: T): Promise<number> {
  const savedAt = Date.now();
  try {
    await set(key, { savedAt, value } satisfies Entry<T>);
  } catch {
    /* IndexedDB unavailable (private mode): carry on without cache */
  }
  return savedAt;
}

export async function dropCache(key: string): Promise<void> {
  try {
    await del(key);
  } catch {
    /* ignore */
  }
}
