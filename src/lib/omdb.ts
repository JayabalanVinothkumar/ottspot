import { ApiError } from './errors';
import { loadSettings } from './settings';
import { readCache, writeCache } from './cache';

export interface ImdbRating {
  rating: string | null; // e.g. "8.4", null when unknown
  votes: string | null; // e.g. "52,118", null when unknown
}

const TTL = 7 * 24 * 60 * 60 * 1000; // ratings move slowly: re-check weekly to save the daily quota

export function parseOmdb(json: Record<string, unknown>): ImdbRating {
  const clean = (v: unknown) => (typeof v === 'string' && v && v !== 'N/A' ? v : null);
  return { rating: clean(json.imdbRating), votes: clean(json.imdbVotes) };
}

/** IMDb rating via OMDb, looked up by IMDb ID and cached on the device. */
export async function getImdbRating(imdbId: string): Promise<ImdbRating> {
  const key = `omdb:${imdbId}`;
  const cached = await readCache<ImdbRating>(key, TTL);
  if (cached?.fresh) return cached.value;

  const apikey = loadSettings().omdbKey;
  if (!apikey) {
    if (cached) return cached.value;
    throw new ApiError('missing-key', 'OMDb');
  }
  if (navigator.onLine === false) {
    if (cached) return cached.value;
    throw new ApiError('offline', 'OMDb');
  }
  let json: Record<string, unknown>;
  try {
    const res = await fetch(
      `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(apikey)}`
    );
    if (res.status === 401) {
      json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const msg = String(json.Error ?? '');
      throw new ApiError(/limit/i.test(msg) ? 'daily-limit' : 'invalid-key', 'OMDb');
    }
    if (!res.ok) throw new ApiError('network', 'OMDb');
    json = (await res.json()) as Record<string, unknown>;
  } catch (e) {
    if (cached) return cached.value;
    if (e instanceof ApiError) throw e;
    throw new ApiError('network', 'OMDb');
  }
  if (json.Response === 'False') {
    const msg = String(json.Error ?? '');
    if (/limit/i.test(msg)) {
      if (cached) return cached.value;
      throw new ApiError('daily-limit', 'OMDb');
    }
    if (/invalid api key|no api key/i.test(msg)) throw new ApiError('invalid-key', 'OMDb');
    const unknown = { rating: null, votes: null };
    await writeCache(key, unknown);
    return unknown;
  }
  const r = parseOmdb(json);
  await writeCache(key, r);
  return r;
}
