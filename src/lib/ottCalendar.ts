// Weekly OTT release calendar for one language.
// Dates come only from TMDB digital releases (type 4) or from dates you saved yourself.

import { discoverDigital, discoverRecent, getMovie, type MovieDetails } from './tmdb';
import { readCache, writeCache } from './cache';
import { compareCountries, buildAvailability, isStreamingIn } from './providers';
import { day, theatricalRelease, TYPE_DIGITAL } from './release';
import { allManualDates, getManualDate } from './watchlist';
import { loadNews, resolveNews, type NewsItem, type ResolvedNews } from './news';

export const CAL_LANGUAGES = [
  { code: 'ta', name: 'Tamil' },
  { code: 'ml', name: 'Malayalam' },
  { code: 'te', name: 'Telugu' },
  { code: 'hi', name: 'Hindi' }
] as const;

export const DAYS_BACK = 14;
export const DAYS_AHEAD = 60;
export const RECENT_DAYS = 70; // theatrical releases this recent can still be waiting for OTT

export interface CalEntry {
  id: number;
  title: string;
  poster: string | null;
  date: string; // YYYY-MM-DD
  country: string; // country of the date shown
  note: string | null; // platform as written in TMDB's note
  streamingIn: string[]; // services streaming it in India now (free, ads or subscription)
  mine: boolean; // date added by you
  sourceUrl?: string;
  tmdb?: boolean; // date comes from TMDB
  news?: NewsItem[]; // reports of this date from platforms or news sites
}

export interface CalWeek {
  start: string; // Monday, YYYY-MM-DD
  end: string; // Sunday
  label: string;
  current: boolean;
  entries: CalEntry[];
}

// ---------- Date helpers (local dates, no time zones) ----------

function parse(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(isoDate: string, n: number): string {
  const d = parse(isoDate);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export function weekStart(isoDate: string): string {
  const d = parse(isoDate);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return iso(d);
}

export const STEP_DAYS = 28; // each "earlier" / "later" tap adds four weeks
export const MAX_DAYS = 365; // furthest the calendar goes in either direction

export function calendarRange(today: string, back = DAYS_BACK, ahead = DAYS_AHEAD): { from: string; to: string } {
  return { from: addDays(today, -back), to: addDays(today, ahead) };
}

// ---------- Picking the date to show for one movie ----------

/** The digital release in the window, preferring India, then Germany, then other countries. */
export function pickDigitalDate(movie: MovieDetails, from: string, to: string): { date: string; country: string; note: string | null } | null {
  const hits: { date: string; country: string; note: string | null }[] = [];
  for (const r of movie.release_dates?.results ?? []) {
    for (const d of r.release_dates) {
      const dd = day(d.release_date);
      if (d.type === TYPE_DIGITAL && dd >= from && dd <= to) {
        hits.push({ date: dd, country: r.iso_3166_1, note: d.note?.trim() || null });
      }
    }
  }
  hits.sort((a, b) => compareCountries(a.country, b.country) || a.date.localeCompare(b.date));
  return hits[0] ?? null;
}

function streamingInIndia(movie: MovieDetails): string[] {
  const a = buildAvailability(movie['watch/providers']?.results);
  const names = new Set<string>();
  for (const g of a.netflix) if (g.country === 'IN') g.offers.forEach((o) => names.add(o.name));
  for (const grp of a.groups) {
    if (!['free', 'ads', 'flatrate'].includes(grp.category)) continue;
    for (const cg of grp.home) if (cg.country === 'IN') cg.offers.forEach((o) => names.add(o.name));
  }
  return [...names];
}

export function entryFromMovie(movie: MovieDetails, from: string, to: string): CalEntry | null {
  const pick = pickDigitalDate(movie, from, to);
  if (!pick) return null;
  return {
    id: movie.id,
    title: movie.title,
    poster: movie.poster_path,
    date: pick.date,
    country: pick.country,
    note: pick.note,
    streamingIn: streamingInIndia(movie),
    mine: false,
    tmdb: true
  };
}

/**
 * Adds news-reported dates. A report with the same movie and date as a TMDB entry is attached to it;
 * any other report becomes its own entry, so differing dates are shown side by side.
 * Movies with a report leave the "waiting" list.
 */
export function mergeNews(entries: CalEntry[], awaiting: AwaitEntry[], news: ResolvedNews[], from: string, to: string): { entries: CalEntry[]; awaiting: AwaitEntry[] } {
  const out = entries.map((e) => ({ ...e }));
  const reported = new Set<number>();
  for (const n of news) {
    if (n.date < from || n.date > to) continue;
    const country = n.country ?? 'IN';
    if (n.movieId) reported.add(n.movieId);
    const same = out.find(
      (e) => !e.mine && e.date === n.date && (n.movieId ? e.id === n.movieId : e.id <= 0 && e.title === n.title)
    );
    if (same) {
      same.news = [...(same.news ?? []), n];
      continue;
    }
    out.push({
      id: n.movieId ?? 0,
      title: n.title,
      poster: n.poster,
      date: n.date,
      country,
      note: null,
      streamingIn: [],
      mine: false,
      tmdb: false,
      news: [n]
    });
  }
  return { entries: out, awaiting: awaiting.filter((a) => !reported.has(a.id)) };
}

/** Group entries into Monday-to-Sunday weeks covering the whole range, oldest first. */
export function groupByWeek(entries: CalEntry[], from: string, to: string, today: string): CalWeek[] {
  const weeks: CalWeek[] = [];
  const thisWeek = weekStart(today);
  for (let s = weekStart(from); s <= to; s = addDays(s, 7)) {
    const e = addDays(s, 6);
    const diff = Math.round((parse(s).getTime() - parse(thisWeek).getTime()) / (7 * 864e5));
    const label =
      diff === 0 ? 'This week' : diff === -1 ? 'Last week' : diff === 1 ? 'Next week' : diff < 0 ? `${-diff} weeks ago` : `In ${diff} weeks`;
    weeks.push({
      start: s,
      end: e,
      label,
      current: diff === 0,
      entries: entries
        .filter((x) => x.date >= s && x.date <= e && x.date >= from && x.date <= to)
        .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
    });
  }
  return weeks;
}

/** Your own dates for this language, unless TMDB already lists that movie in the window. */
export function mergeManual(entries: CalEntry[], lang: string, from: string, to: string): CalEntry[] {
  const out = [...entries];
  for (const m of allManualDates()) {
    if (m.lang !== lang || m.date < from || m.date > to) continue;
    if (out.some((e) => e.id === m.movieId && !e.mine && e.country === m.country)) continue;
    out.push({
      id: m.movieId,
      title: m.title ?? 'Saved movie',
      poster: m.poster ?? null,
      date: m.date,
      country: m.country,
      note: null,
      streamingIn: [],
      mine: true,
      sourceUrl: m.url || undefined
    });
  }
  return out;
}

// ---------- Waiting for an OTT date ----------

export interface AwaitEntry {
  id: number;
  title: string;
  poster: string | null;
  released: string; // India's theatrical date, else TMDB's first release date
  releasedIn: string | null; // 'IN' when it is India's theatrical date
}

/** A recent release that is not streaming in India and has no digital date in the window. */
export function awaitingFromMovie(movie: MovieDetails, from: string, to: string, today: string): AwaitEntry | null {
  const results = movie['watch/providers']?.results;
  if (isStreamingIn(results, 'IN')) return null;
  if (pickDigitalDate(movie, from, to)) return null;
  const t = theatricalRelease(movie, 'IN');
  const released = t?.date ?? movie.release_date;
  if (!released || released > today) return null; // not out yet
  return { id: movie.id, title: movie.title, poster: movie.poster_path, released, releasedIn: t ? 'IN' : null };
}

// ---------- Loading ----------

const CAL_TTL = 6 * 60 * 60 * 1000;

export interface CalendarResult {
  entries: CalEntry[]; // TMDB entries only; your own dates are merged when shown
  awaiting: AwaitEntry[];
  checkedAt: number;
  stale: boolean;
}

export async function loadCalendar(
  lang: string,
  today: string,
  opts: { force?: boolean; back?: number; ahead?: number; onProgress?: (done: number, total: number) => void } = {}
): Promise<CalendarResult> {
  const back = opts.back ?? DAYS_BACK;
  const ahead = opts.ahead ?? DAYS_AHEAD;
  const { from, to } = calendarRange(today, back, ahead);
  const newsFile = await loadNews();
  const key = `ottcal3:${lang}:${today}:${back}:${ahead}:${newsFile.updatedAt ?? 'none'}`;
  // Wider ranges have more results, so read more pages (20 movies each), up to 10.
  const pages = Math.min(10, 3 + Math.ceil((back + ahead) / 30));
  const cached = await readCache<{ entries: CalEntry[]; awaiting: AwaitEntry[] }>(key, CAL_TTL);
  if (cached?.fresh && !opts.force) return { ...cached.value, checkedAt: cached.savedAt, stale: false };

  try {
    const [dated, recent] = await Promise.all([
      discoverDigital(lang, from, to, pages),
      discoverRecent(lang, addDays(today, -RECENT_DAYS), today)
    ]);
    const recentIds = new Set(recent.map((m) => m.id));
    const unique = [...new Map([...dated, ...recent].map((m) => [m.id, m])).values()];
    const entries: CalEntry[] = [];
    const awaiting: AwaitEntry[] = [];
    let done = 0;
    opts.onProgress?.(0, unique.length);
    // Look up each movie's release dates (4 at a time, reusing the movie cache).
    const queue = [...unique];
    const worker = async () => {
      while (queue.length) {
        const m = queue.shift()!;
        try {
          const { movie } = await getMovie(m.id);
          const e = entryFromMovie(movie, from, to);
          if (e) entries.push(e);
          else if (recentIds.has(movie.id)) {
            const a = awaitingFromMovie(movie, from, to, today);
            if (a) awaiting.push(a);
          }
        } catch {
          /* skip a movie that fails; the rest still load */
        }
        opts.onProgress?.(++done, unique.length);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    awaiting.sort((a, b) => b.released.localeCompare(a.released));
    // Check every report in the window against TMDB: it must be a movie TMDB knows, in this language.
    const inWindow = newsFile.items.filter((n) => n.date >= from && n.date <= to);
    const resolved: ResolvedNews[] = [];
    const q = [...inWindow];
    await Promise.all(
      [0, 1, 2, 3].map(async () => {
        while (q.length) {
          const r = await resolveNews(q.shift()!);
          if (r.movieId && (r.lang ?? r.language) === lang) resolved.push(r);
        }
      })
    );
    const merged = mergeNews(entries, awaiting, resolved, from, to);
    const checkedAt = await writeCache(key, merged);
    return { ...merged, checkedAt, stale: false };
  } catch (e) {
    if (cached) return { ...cached.value, checkedAt: cached.savedAt, stale: true };
    throw e;
  }
}

/** Waiting list without movies you've already given a date in India or Germany. */
export function withoutManual(list: AwaitEntry[]): AwaitEntry[] {
  return list.filter((a) => !getManualDate(a.id, 'IN') && !getManualDate(a.id, 'DE'));
}
