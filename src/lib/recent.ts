export interface RecentMovie {
  id: number;
  title: string;
  year: string;
  poster: string | null;
}

const KEY = 'ottspot.recent';

export function getRecent(): RecentMovie[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as RecentMovie[];
  } catch {
    return [];
  }
}

export function pushRecent(m: RecentMovie): void {
  const list = [m, ...getRecent().filter((r) => r.id !== m.id)].slice(0, 12);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function clearRecent(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
