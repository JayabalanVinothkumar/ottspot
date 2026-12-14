import { describe, expect, it } from 'vitest';
import { addDays, calendarRange, entryFromMovie, groupByWeek, pickDigitalDate, weekStart, type CalEntry } from './ottCalendar';
import type { MovieDetails } from './tmdb';

// Test fixtures only, shaped like TMDB responses.
const movie = (dates: { c: string; type: number; d: string; note?: string }[], providers = {}): MovieDetails => ({
  id: 7,
  title: 'Fixture',
  original_title: 'Fixture',
  original_language: 'ml',
  release_date: '2026-10-01',
  poster_path: null,
  backdrop_path: null,
  overview: '',
  runtime: null,
  imdb_id: null,
  vote_average: 0,
  release_dates: {
    results: [...new Set(dates.map((x) => x.c))].map((c) => ({
      iso_3166_1: c,
      release_dates: dates.filter((x) => x.c === c).map((x) => ({ type: x.type, release_date: `${x.d}T00:00:00.000Z`, note: x.note }))
    }))
  },
  'watch/providers': { results: providers }
});

describe('calendar range and weeks', () => {
  it('covers two weeks back and two months ahead', () => {
    expect(calendarRange('2026-12-14')).toEqual({ from: '2026-11-30', to: '2027-02-12' });
  });

  it('starts weeks on Monday', () => {
    expect(weekStart('2026-12-14')).toBe('2026-12-14'); // Monday
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Sunday
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('builds every week in the range with labels and sorted entries', () => {
    const e = (id: number, date: string): CalEntry => ({ id, title: `M${id}`, poster: null, date, country: 'IN', note: null, streamingIn: [], mine: false });
    const { from, to } = calendarRange('2026-12-14');
    const weeks = groupByWeek([e(1, '2026-12-19'), e(2, '2026-12-15'), e(3, '2026-12-03')], from, to, '2026-12-14');
    expect(weeks[0].start).toBe('2026-11-30');
    expect(weeks[0].label).toBe('2 weeks ago');
    const cur = weeks.find((w) => w.current)!;
    expect(cur.label).toBe('This week');
    expect(cur.entries.map((x) => x.id)).toEqual([2, 1]);
    expect(weeks.find((w) => w.label === 'Next week')).toBeTruthy();
    expect(weeks[weeks.length - 1].start <= to).toBe(true);
  });
});

describe('picking the date to show', () => {
  it('prefers India, then Germany, then others, inside the window only', () => {
    const m = movie([
      { c: 'US', type: 4, d: '2026-12-10', note: 'Prime Video' },
      { c: 'DE', type: 4, d: '2026-12-20' },
      { c: 'IN', type: 4, d: '2026-12-24', note: 'Netflix' },
      { c: 'IN', type: 3, d: '2026-11-01' }
    ]);
    expect(pickDigitalDate(m, '2026-11-30', '2027-02-12')).toEqual({ date: '2026-12-24', country: 'IN', note: 'Netflix' });
    expect(pickDigitalDate(m, '2026-12-01', '2026-12-22')).toEqual({ date: '2026-12-20', country: 'DE', note: null });
    expect(pickDigitalDate(m, '2027-01-01', '2027-02-01')).toBeNull();
  });

  it('notes services already streaming in India', () => {
    const m = movie([{ c: 'IN', type: 4, d: '2026-12-05' }], {
      IN: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }], rent: [{ provider_id: 2, provider_name: 'Apple TV', logo_path: null }] }
    });
    expect(entryFromMovie(m, '2026-11-30', '2027-02-12')?.streamingIn).toEqual(['Netflix']);
  });
});

describe('waiting for an OTT date', () => {
  it('lists a recent theatrical release with no digital date and no Indian streaming', async () => {
    const { awaitingFromMovie } = await import('./ottCalendar');
    const m = movie([{ c: 'IN', type: 3, d: '2026-11-20' }]);
    expect(awaitingFromMovie(m, '2026-11-30', '2027-02-12', '2026-12-14')).toEqual({ id: 7, title: 'Fixture', poster: null, released: '2026-11-20', releasedIn: 'IN' });
    const dated = movie([{ c: 'IN', type: 3, d: '2026-11-20' }, { c: 'IN', type: 4, d: '2026-12-18' }]);
    expect(awaitingFromMovie(dated, '2026-11-30', '2027-02-12', '2026-12-14')).toBeNull();
    const streaming = movie([{ c: 'IN', type: 3, d: '2026-11-20' }], { IN: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: null }] } });
    expect(awaitingFromMovie(streaming, '2026-11-30', '2027-02-12', '2026-12-14')).toBeNull();
    const future = movie([{ c: 'IN', type: 3, d: '2027-01-10' }]);
    expect(awaitingFromMovie(future, '2026-11-30', '2027-02-12', '2026-12-14')).toBeNull();
  });
});
