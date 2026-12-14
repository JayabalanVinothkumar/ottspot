import { ApiError } from './errors';
import { loadSettings } from './settings';
import { readCache, writeCache } from './cache';

const API = 'https://api.themoviedb.org/3';
export const IMG = 'https://image.tmdb.org/t/p/';

// ---------- Types (only the fields the app uses) ----------

export interface ProviderEntry {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority?: number;
}

export interface CountryProviders {
  link?: string;
  flatrate?: ProviderEntry[];
  free?: ProviderEntry[];
  ads?: ProviderEntry[];
  rent?: ProviderEntry[];
  buy?: ProviderEntry[];
}

export interface ReleaseDateItem {
  type: number;
  release_date: string;
  note?: string;
  certification?: string;
}

export interface MovieDetails {
  id: number;
  title: string;
  original_title: string;
  original_language: string;
  release_date: string;
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  runtime: number | null;
  imdb_id: string | null;
  vote_average: number;
  credits?: {
    cast: { id: number; name: string; character: string; order: number }[];
    crew: { id: number; name: string; job: string }[];
  };
  release_dates?: { results: { iso_3166_1: string; release_dates: ReleaseDateItem[] }[] };
  'watch/providers'?: { results: Record<string, CountryProviders> };
}

export interface SearchMovie {
  media_type: 'movie';
  id: number;
  title: string;
  original_title?: string;
  release_date?: string;
  original_language: string;
  poster_path: string | null;
  vote_average: number;
}

export interface SearchPerson {
  media_type: 'person';
  id: number;
  name: string;
  known_for_department?: string;
  profile_path: string | null;
  known_for?: { title?: string; name?: string }[];
}

export type SearchHit = SearchMovie | SearchPerson;

export interface PersonCredit {
  id: number;
  title: string;
  release_date?: string;
  original_language: string;
  poster_path: string | null;
  vote_average: number;
  vote_count: number;
  character?: string;
  job?: string;
}

export interface PersonDetails {
  id: number;
  name: string;
  profile_path: string | null;
  known_for_department?: string;
  movie_credits: { cast: PersonCredit[]; crew: PersonCredit[] };
}

// ---------- Core fetch ----------

export async function tmdb<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const key = loadSettings().tmdbKey;
  if (!key) throw new ApiError('missing-key', 'TMDB');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ApiError('offline', 'TMDB');

  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: 'application/json' };
  // A v4 "API Read Access Token" is a long JWT; a v3 "API key" is 32 characters.
  if (key.length > 40) headers.Authorization = `Bearer ${key}`;
  else url.searchParams.set('api_key', key);

  let res: Response;
  try {
    res = await fetch(url.toString(), { headers });
  } catch {
    throw new ApiError(navigator.onLine === false ? 'offline' : 'network', 'TMDB');
  }
  if (res.status === 401) throw new ApiError('invalid-key', 'TMDB');
  if (res.status === 429) throw new ApiError('rate-limit', 'TMDB');
  if (res.status === 404) throw new ApiError('not-found', 'TMDB');
  if (!res.ok) throw new ApiError('network', 'TMDB', `HTTP ${res.status}`);
  return (await res.json()) as T;
}

// ---------- Endpoints ----------

export async function searchMulti(query: string, signal?: AbortSignal): Promise<SearchHit[]> {
  if (signal?.aborted) return [];
  const data = await tmdb<{ results: (SearchHit | { media_type: string })[] }>('/search/multi', {
    query,
    include_adult: 'false',
    language: 'en-US'
  });
  return data.results.filter(
    (r): r is SearchHit => r.media_type === 'movie' || r.media_type === 'person'
  );
}

export const MOVIE_TTL = 12 * 60 * 60 * 1000; // availability re-checked after 12 hours

export interface MovieResult {
  movie: MovieDetails;
  checkedAt: number;
  fromCache: boolean;
  stale: boolean;
}

/** Movie details with credits, release dates and watch providers, cached for 12 hours. */
export async function getMovie(id: number, opts: { force?: boolean } = {}): Promise<MovieResult> {
  const key = `movie:${id}`;
  const cached = await readCache<MovieDetails>(key, MOVIE_TTL);
  if (cached?.fresh && !opts.force) {
    return { movie: cached.value, checkedAt: cached.savedAt, fromCache: true, stale: false };
  }
  try {
    const movie = await tmdb<MovieDetails>(`/movie/${id}`, {
      language: 'en-US',
      append_to_response: 'credits,release_dates,watch/providers'
    });
    const checkedAt = await writeCache(key, movie);
    return { movie, checkedAt, fromCache: false, stale: false };
  } catch (e) {
    if (cached) return { movie: cached.value, checkedAt: cached.savedAt, fromCache: true, stale: true };
    throw e;
  }
}

export async function getPerson(id: number): Promise<PersonDetails> {
  const key = `person:${id}`;
  const cached = await readCache<PersonDetails>(key, 24 * 60 * 60 * 1000);
  if (cached?.fresh) return cached.value;
  try {
    const p = await tmdb<PersonDetails>(`/person/${id}`, {
      language: 'en-US',
      append_to_response: 'movie_credits'
    });
    await writeCache(key, p);
    return p;
  } catch (e) {
    if (cached) return cached.value;
    throw e;
  }
}

export function img(path: string | null | undefined, size: 'w92' | 'w185' | 'w342' | 'w500' | 'w780' | 'w1280'): string | undefined {
  return path ? `${IMG}${size}${path}` : undefined;
}

export interface DiscoverMovie {
  id: number;
  title: string;
  original_language: string;
  release_date?: string;
  poster_path: string | null;
}

/** Movies in one original language with a digital (type 4) release between two dates in any country. */
export async function discoverDigital(lang: string, from: string, to: string, maxPages = 5): Promise<DiscoverMovie[]> {
  const out: DiscoverMovie[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await tmdb<{ results: DiscoverMovie[]; total_pages: number }>('/discover/movie', {
      with_original_language: lang,
      with_release_type: '4',
      'release_date.gte': from,
      'release_date.lte': to,
      include_adult: 'false',
      sort_by: 'popularity.desc',
      language: 'en-US',
      page: String(page)
    });
    out.push(...data.results);
    if (page >= data.total_pages) break;
  }
  return out;
}

/** Movies in one original language first released between two dates (TMDB primary release date). */
export async function discoverRecent(lang: string, from: string, to: string, maxPages = 3): Promise<DiscoverMovie[]> {
  const out: DiscoverMovie[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await tmdb<{ results: DiscoverMovie[]; total_pages: number }>('/discover/movie', {
      with_original_language: lang,
      'primary_release_date.gte': from,
      'primary_release_date.lte': to,
      include_adult: 'false',
      sort_by: 'popularity.desc',
      language: 'en-US',
      page: String(page)
    });
    out.push(...data.results);
    if (page >= data.total_pages) break;
  }
  return out;
}
