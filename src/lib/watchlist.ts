import { pickMovie } from './news';
import { getMovie, searchMulti, type MovieDetails } from './tmdb';
import { HOME, countryName, offerSignature, isStreamingIn } from './providers';
import { formatDate, todayISO, upcomingDigitalRelease, yearOf } from './release';

// ---------- Your own OTT dates ("added by me") ----------

export interface ManualDate {
  date: string; // YYYY-MM-DD
  url: string;
  savedAt: number;
  // Stored so your own dates can also appear in the OTT calendar.
  title?: string;
  lang?: string;
  poster?: string | null;
}

/** Every date you saved yourself, with the movie and country it belongs to. */
export function allManualDates(): (ManualDate & { movieId: number; country: string })[] {
  return Object.entries(readJSON<ManualStore>(MANUAL_KEY, {})).map(([k, v]) => {
    const [id, country] = k.split(':');
    return { ...v, movieId: Number(id), country };
  });
}

const MANUAL_KEY = 'ottspot.manualDates';

type ManualStore = Record<string, ManualDate>; // key `${movieId}:${country}`

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full: ignore */
  }
}

export function getManualDate(movieId: number, country: string): ManualDate | undefined {
  return readJSON<ManualStore>(MANUAL_KEY, {})[`${movieId}:${country}`];
}

export function setManualDate(movieId: number, country: string, value: ManualDate | null): void {
  const all = readJSON<ManualStore>(MANUAL_KEY, {});
  const k = `${movieId}:${country}`;
  if (value) all[k] = value;
  else delete all[k];
  writeJSON(MANUAL_KEY, all);
}

// ---------- Watchlist ----------

export interface Snapshot {
  offers: Record<string, string[]>; // country -> offer signature
  ott: Record<string, string | null>; // country -> upcoming digital date from TMDB
}

export interface WatchItem {
  id: number;
  title: string;
  year: string;
  poster: string | null;
  addedAt: number;
  checkedAt: number | null;
  snapshot: Snapshot | null;
  changes: string[]; // highlighted until you open the movie
  error?: string;
  manual?: boolean; // added by title only: TMDB had no match yet (id is negative)
  language?: string; // for manual items, the language you picked, if any
}

const LIST_KEY = 'ottspot.watchlist';

export function getWatchlist(): WatchItem[] {
  return readJSON<WatchItem[]>(LIST_KEY, []);
}

function saveWatchlist(items: WatchItem[]): void {
  writeJSON(LIST_KEY, items);
  window.dispatchEvent(new Event('ottspot:watchlist'));
}

export function isWatched(id: number): boolean {
  return getWatchlist().some((w) => w.id === id);
}

export function snapshotOf(movie: MovieDetails, today = todayISO()): Snapshot {
  const results = movie['watch/providers']?.results;
  const offers: Record<string, string[]> = {};
  const ott: Record<string, string | null> = {};
  for (const c of HOME) {
    offers[c] = offerSignature(results, c);
    ott[c] = isStreamingIn(results, c) ? null : upcomingDigitalRelease(movie, c, today)?.date ?? null;
  }
  return { offers, ott };
}

/** Human-readable differences between two snapshots for India and Germany. */
export function diffSnapshots(before: Snapshot, after: Snapshot): string[] {
  const out: string[] = [];
  for (const c of HOME) {
    const was = new Set(before.offers[c] ?? []);
    const added = (after.offers[c] ?? []).filter((s) => !was.has(s));
    const names = [...new Set(added.map((s) => s.split('|')[0]))];
    if (names.length) out.push(`Now on ${names.join(', ')} in ${countryName(c)}`);
    const a = after.ott[c] ?? null;
    if (a && a !== (before.ott[c] ?? null)) out.push(`New OTT date in ${countryName(c)}: ${formatDate(a)}`);
  }
  return out;
}

export function addToWatchlist(movie: MovieDetails, checkedAt: number): void {
  const list = getWatchlist().filter((w) => w.id !== movie.id);
  list.unshift({
    id: movie.id,
    title: movie.title,
    year: yearOf(movie.release_date),
    poster: movie.poster_path,
    addedAt: Date.now(),
    checkedAt,
    snapshot: snapshotOf(movie),
    changes: []
  });
  saveWatchlist(list);
}

/** Saves a movie by title alone when TMDB has no match. Returns false if it is already on the list. */
export function addManualToWatchlist(title: string, year: string, language?: string): boolean {
  const t = title.trim();
  if (!t) return false;
  const list = getWatchlist();
  const key = t.toLowerCase();
  if (list.some((w) => w.title.toLowerCase() === key && (w.year || '') === (year || ''))) return false;
  list.unshift({ id: -Date.now(), title: t, year, poster: null, addedAt: Date.now(), checkedAt: null, snapshot: null, changes: [], manual: true, language: language || undefined });
  saveWatchlist(list);
  return true;
}

/** "Title (2024)" or "Title 2024" -> { title, year }. */
export function splitTitleYear(line: string): { title: string; year: string } {
  const m = line.trim().match(/^(.*?)[\s,]*\(?((?:19|20)\d\d)\)?$/);
  return m && m[1].trim() ? { title: m[1].trim(), year: m[2] } : { title: line.trim(), year: '' };
}

export function removeFromWatchlist(id: number): void {
  saveWatchlist(getWatchlist().filter((w) => w.id !== id));
}

/** Called when you open a movie: clears its highlight and stores the latest state. */
export function markSeen(movie: MovieDetails, checkedAt: number): void {
  const list = getWatchlist();
  const item = list.find((w) => w.id === movie.id);
  if (!item) return;
  item.changes = [];
  item.snapshot = snapshotOf(movie);
  item.checkedAt = checkedAt;
  saveWatchlist(list);
}

const RECHECK_AFTER = 60 * 60 * 1000; // don't re-query a title checked within the last hour

/** Re-check every saved movie, one at a time, and record what changed. */
export async function recheckWatchlist(onProgress?: (done: number, total: number) => void): Promise<number> {
  const items = getWatchlist();
  let changed = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    onProgress?.(i, items.length);
    if (it.checkedAt && Date.now() - it.checkedAt < RECHECK_AFTER) continue;
    if (it.manual) {
      try {
        const hits = await searchMulti(it.title);
        const movies = hits.filter((h): h is Extract<(typeof hits)[number], { media_type: 'movie' }> => h.media_type === 'movie');
        const pick = pickMovie({ title: it.title, language: it.language ?? '', year: it.year ? Number(it.year) : null }, movies);
        if (pick.movieId && !items.some((x) => x.id === pick.movieId)) {
          const { movie, checkedAt } = await getMovie(pick.movieId, { force: true });
          Object.assign(it, { id: movie.id, title: movie.title, year: yearOf(movie.release_date), poster: movie.poster_path, snapshot: snapshotOf(movie), checkedAt, manual: false, changes: [...it.changes, 'Found on TMDB'] });
          changed++;
        } else it.checkedAt = Date.now();
        delete it.error;
      } catch {
        it.error = 'Could not re-check. Showing the last saved result.';
        break;
      }
      continue;
    }
    try {
      const { movie, checkedAt, stale } = await getMovie(it.id, { force: true });
      if (stale) {
        it.error = 'Could not re-check. Showing the last saved result.';
        continue;
      }
      const snap = snapshotOf(movie);
      const diff = it.snapshot ? diffSnapshots(it.snapshot, snap) : [];
      if (diff.length) {
        changed++;
        it.changes = [...new Set([...it.changes, ...diff])];
      }
      it.snapshot = snap;
      it.checkedAt = checkedAt;
      it.poster = movie.poster_path;
      delete it.error;
    } catch {
      it.error = 'Could not re-check. Showing the last saved result.';
      break; // stop on key, limit or offline problems; the rest stays as it was
    }
  }
  // Merge back so items added or removed meanwhile are respected.
  const current = getWatchlist();
  const updated = current.map((c) => items.find((i) => i.addedAt === c.addedAt && i.title.toLowerCase() === c.title.toLowerCase()) ?? items.find((i) => i.id === c.id) ?? c);
  saveWatchlist(updated);
  onProgress?.(items.length, items.length);
  return changed;
}

/** Adds a movie by its TMDB id (looks it up first). */
export async function addToWatchlistById(id: number): Promise<void> {
  const { movie, checkedAt } = await getMovie(id);
  addToWatchlist(movie, checkedAt);
}
