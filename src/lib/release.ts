// Release-date logic. Dates are only ever read from TMDB or entered by the user,
// never estimated or calculated.

import type { MovieDetails, ReleaseDateItem } from './tmdb';

export const TYPE_THEATRICAL_LIMITED = 2;
export const TYPE_THEATRICAL = 3;
export const TYPE_DIGITAL = 4;

function datesFor(movie: MovieDetails, country: string): ReleaseDateItem[] {
  return movie.release_dates?.results.find((r) => r.iso_3166_1 === country)?.release_dates ?? [];
}

/** Date part (YYYY-MM-DD) of a TMDB timestamp. */
export function day(iso: string): string {
  return iso.slice(0, 10);
}

export interface TheatricalRelease {
  date: string;
  limited: boolean;
}

/** Earliest theatrical release (TMDB types 2 and 3) in the country, or null when TMDB has none. */
export function theatricalRelease(movie: MovieDetails, country: string): TheatricalRelease | null {
  const items = datesFor(movie, country)
    .filter((d) => d.type === TYPE_THEATRICAL || d.type === TYPE_THEATRICAL_LIMITED)
    .sort((a, b) => a.release_date.localeCompare(b.release_date));
  if (!items.length) return null;
  return { date: day(items[0].release_date), limited: items[0].type === TYPE_THEATRICAL_LIMITED };
}

export interface DigitalRelease {
  date: string;
  note: string | null; // often names the platform, e.g. "Netflix"
}

/** Earliest digital release (TMDB type 4) dated today or later, or null. */
export function upcomingDigitalRelease(movie: MovieDetails, country: string, today: string): DigitalRelease | null {
  const items = datesFor(movie, country)
    .filter((d) => d.type === TYPE_DIGITAL && day(d.release_date) >= today)
    .sort((a, b) => a.release_date.localeCompare(b.release_date));
  if (!items.length) return null;
  const note = items[0].note?.trim();
  return { date: day(items[0].release_date), note: note ? note : null };
}

export function todayISO(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return 'Unknown';
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatChecked(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `today ${time}`;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
}

export function yearOf(iso: string | undefined | null): string {
  return iso && iso.length >= 4 ? iso.slice(0, 4) : '';
}
