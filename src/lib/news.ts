// OTT dates collected from platform announcements and news reports.
// A scheduled task updates public/data/ott-news.json in the repository twice a week;
// the app only reads it. These dates are reports, not TMDB data, and are always labelled with their sources.

import { readCache, writeCache } from './cache';
import { getMovie, searchMulti } from './tmdb';

export interface NewsSource {
  name: string;
  url: string;
}

export interface NewsItem {
  id: string;
  title: string;
  language: string; // ta, ml, te, hi
  year?: number | null; // theatrical release year, helps find the right movie
  tmdbId?: number | null;
  date: string; // YYYY-MM-DD
  platform: string;
  country?: string; // default IN
  status: 'official' | 'reported';
  sources: NewsSource[];
  checkedAt: string;
}

export interface NewsFile {
  updatedAt: string | null;
  items: NewsItem[];
}

const EMPTY: NewsFile = { updatedAt: null, items: [] };
let memo: Promise<NewsFile> | null = null;

function fileUrl(): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return `${base}data/ott-news.json`;
}

/** The latest news file; falls back to the last saved copy when offline. */
export function loadNews(): Promise<NewsFile> {
  memo ??= (async () => {
    try {
      const res = await fetch(fileUrl(), { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as NewsFile;
      if (!Array.isArray(data.items)) throw new Error('bad file');
      await writeCache('news:file', data);
      return data;
    } catch {
      const cached = await readCache<NewsFile>('news:file', Infinity);
      return cached?.value ?? EMPTY;
    }
  })();
  return memo;
}

export function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

export interface ResolvedNews extends NewsItem {
  movieId: number | null; // null when TMDB has no movie with this title (then the item is not shown)
  poster: string | null;
  lang: string | null; // the movie's original language according to TMDB
}

type Match = { movieId: number | null; poster: string | null; lang: string | null };

/** Pure choice of the TMDB movie for a news item: same title required, then language and year break ties. */
export function pickMovie(
  item: Pick<NewsItem, 'title' | 'language' | 'year'>,
  movies: { id: number; title: string; original_title?: string; original_language: string; release_date?: string; poster_path: string | null }[]
): Match {
  const want = normalizeTitle(item.title);
  const same = movies.filter((m) => normalizeTitle(m.title) === want || normalizeTitle(m.original_title ?? '') === want);
  const score = (m: (typeof movies)[number]) =>
    (m.original_language === item.language ? 10 : 0) +
    (['ta', 'ml', 'te', 'hi', 'kn'].includes(m.original_language) ? 5 : 0) +
    (item.year && m.release_date?.startsWith(String(item.year)) ? 3 : 0) +
    (m.release_date && m.release_date >= String(new Date().getFullYear() - 1) ? 2 : 0);
  const best = same.sort((a, b) => score(b) - score(a))[0];
  return best ? { movieId: best.id, poster: best.poster_path, lang: best.original_language } : { movieId: null, poster: null, lang: null };
}

/** Finds the TMDB movie for a news item (by id, else by exact title), cached on the device for a week. */
export async function resolveNews(item: NewsItem): Promise<ResolvedNews> {
  if (item.tmdbId) {
    try {
      const { movie } = await getMovie(item.tmdbId);
      return { ...item, movieId: item.tmdbId, poster: movie.poster_path, lang: movie.original_language };
    } catch {
      return { ...item, movieId: item.tmdbId, poster: null, lang: item.language };
    }
  }
  const key = `news:match2:${normalizeTitle(item.title)}:${item.year ?? ''}`;
  const cached = await readCache<Match>(key, 7 * 864e5);
  if (cached?.fresh) return { ...item, ...cached.value };
  try {
    const hits = await searchMulti(item.title);
    const movies = hits.filter((h): h is Extract<(typeof hits)[number], { media_type: 'movie' }> => h.media_type === 'movie');
    const value = pickMovie(item, movies);
    await writeCache(key, value);
    return { ...item, ...value };
  } catch {
    return { ...item, movieId: null, poster: null, lang: null };
  }
}

/** News items for one movie (matched by TMDB id, or by title and language when the file has no id). */
export function newsForMovie(file: NewsFile, movie: { id: number; title: string; original_title: string; original_language: string }): NewsItem[] {
  const titles = new Set([normalizeTitle(movie.title), normalizeTitle(movie.original_title)]);
  return file.items
    .filter((n) => (n.tmdbId ? n.tmdbId === movie.id : titles.has(normalizeTitle(n.title))))
    .sort((a, b) => a.date.localeCompare(b.date));
}
