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

describe('news dates', () => {
  const base = { language: 'te', lang: 'te', status: 'reported' as const, sources: [{ name: 'Site', url: 'https://example.org/a' }], checkedAt: '2026-12-14', platform: 'Netflix' };
  const tm = (id: number, date: string): CalEntry => ({ id, title: `M${id}`, poster: null, date, country: 'IN', note: null, streamingIn: [], mine: false, tmdb: true });

  it('attaches a report to the TMDB entry with the same movie and date', async () => {
    const { mergeNews } = await import('./ottCalendar');
    const r = mergeNews([tm(1, '2026-12-18')], [], [{ ...base, id: 'a', title: 'M1', date: '2026-12-18', movieId: 1, poster: null }], '2026-11-30', '2027-02-12');
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].news?.[0].id).toBe('a');
  });

  it('keeps both when TMDB and the report disagree, and adds unmatched reports', async () => {
    const { mergeNews } = await import('./ottCalendar');
    const r = mergeNews(
      [tm(1, '2026-12-25')],
      [{ id: 2, title: 'Waiting', poster: null, released: '2026-11-20', releasedIn: 'IN' }],
      [
        { ...base, id: 'a', title: 'M1', date: '2026-12-18', movieId: 1, poster: null },
        { ...base, id: 'b', title: 'Waiting', date: '2026-12-18', movieId: 2, poster: null },
        { ...base, id: 'c', title: 'Unknown film', date: '2026-12-19', movieId: null, poster: null },
        { ...base, id: 'd', title: 'Too late', date: '2027-06-01', movieId: 9, poster: null }
      ],
      '2026-11-30',
      '2027-02-12'
    );
    expect(r.entries.map((e) => `${e.id}@${e.date}`).sort()).toEqual(['0@2026-12-19', '1@2026-12-18', '1@2026-12-25', '2@2026-12-18']);
    expect(r.awaiting).toEqual([]);
  });

  it('matches news to a movie by id, or by title and language', async () => {
    const { newsForMovie } = await import('./news');
    const file = {
      updatedAt: '2026-12-14T08:00:00Z',
      items: [
        { ...base, id: 'x', title: 'Aakasamlo Oka Tara', date: '2026-12-18' },
        { ...base, id: 'y', title: 'Other', date: '2026-12-20', tmdbId: 55 }
      ]
    };
    const m = { id: 1, title: 'Aakasam Lo Oka Tara', original_title: 'Aakasamlo Oka Tara', original_language: 'te' };
    expect(newsForMovie(file, m).map((n) => n.id)).toEqual(['x']);
    expect(newsForMovie(file, { ...m, id: 55, title: 'Z', original_title: 'Z' }).map((n) => n.id)).toEqual(['y']);
  });
});

describe('matching news to TMDB', () => {
  it('needs the same title and prefers the language and year', async () => {
    const { pickMovie } = await import('./news');
    const m = (id: number, title: string, lang: string, date: string) => ({ id, title, original_language: lang, release_date: date, poster_path: null });
    const movies = [m(1, 'John Doe', 'en', '2019-01-01'), m(2, 'John Doe', 'ta', '2026-10-01'), m(3, 'John Doe Returns', 'ta', '2026-10-01')];
    expect(pickMovie({ title: 'John Doe', language: 'ml', year: null }, movies)).toEqual({ movieId: 2, poster: null, lang: 'ta' });
    expect(pickMovie({ title: 'Once More', language: 'ta', year: null }, movies)).toEqual({ movieId: null, poster: null, lang: null });
  });
});

describe('title variants', () => {
  it('treats OM, O.M and O.M: Operation Mole as the same film', async () => {
    const { pickMovie, newsForMovie, titleVariants } = await import('./news');
    expect(titleVariants('O.M: Operation Mole')).toEqual(['omoperationmole', 'om']);
    const year = new Date().getFullYear();
    const om = { id: 9, title: 'O.M: Operation Mole', original_title: 'ஓ.எம்', original_language: 'ta', release_date: `${year}-11-20`, poster_path: null };
    const old = { id: 3, title: 'Om', original_language: 'hi', release_date: '2003-01-01', poster_path: null };
    expect(pickMovie({ title: 'OM', language: 'ta', year: null }, [old, om]).movieId).toBe(9);
    expect(pickMovie({ title: 'OM - Operation Mole', language: 'ta', year: null }, [old, om]).movieId).toBe(9);
    const file = { updatedAt: null, items: [{ id: 'a', title: 'OM', language: 'ta', date: '2026-12-18', platform: 'Netflix', status: 'reported' as const, sources: [], checkedAt: '' }] };
    expect(newsForMovie(file, { id: 9, title: 'O.M: Operation Mole', original_title: 'O.M', original_language: 'ta' })).toHaveLength(1);
  });
});
