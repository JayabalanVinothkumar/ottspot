import { describe, expect, it } from 'vitest';
import { baseName, buildAvailability, countryOffers, compareCountries, isNetflix, isStreamingIn } from './providers';
import { theatricalRelease, upcomingDigitalRelease } from './release';
import { diffSnapshots, snapshotOf } from './watchlist';
import { parseOmdb } from './omdb';
import { openUrl } from './links';
import type { CountryProviders, MovieDetails } from './tmdb';

// Test fixtures only: shaped like TMDB responses, never shown in the app.
const p = (id: number, name: string, prio = 1) => ({ provider_id: id, provider_name: name, logo_path: `/${id}.png`, display_priority: prio });

const results: Record<string, CountryProviders> = {
  US: { link: 'https://tmdb/us', flatrate: [p(8, 'Netflix'), p(1796, 'Netflix Standard with Ads', 2)], rent: [p(2, 'Apple TV')] },
  DE: { link: 'https://tmdb/de', flatrate: [p(9, 'Amazon Prime Video'), p(2100, 'Amazon Prime Video with Ads', 3)] },
  IN: { link: 'https://tmdb/in', flatrate: [p(8, 'Netflix'), p(122, 'JioHotstar', 4)], ads: [p(237, 'Sony Liv with Ads')] },
  AT: { link: 'https://tmdb/at', buy: [p(3, 'Google Play Movies')] },
  GB: { link: 'https://tmdb/gb', flatrate: [p(1796, 'Netflix Standard with Ads')] }
};

const movie = (over: Partial<MovieDetails> = {}): MovieDetails => ({
  id: 1,
  title: 'Test',
  original_title: 'Test',
  original_language: 'ta',
  release_date: '2024-06-14',
  poster_path: null,
  backdrop_path: null,
  overview: '',
  runtime: null,
  imdb_id: 'tt0000001',
  vote_average: 7,
  ...over
});

describe('country order', () => {
  it('puts India first, Germany second, then by name', () => {
    expect(['US', 'DE', 'AT', 'IN', 'GB'].sort(compareCountries)).toEqual(['IN', 'DE', 'AT', 'GB', 'US']);
  });
});

describe('provider merging', () => {
  it('strips ad-plan suffixes', () => {
    expect(baseName('Netflix Standard with Ads')).toBe('Netflix');
    expect(baseName('Amazon Prime Video with Ads')).toBe('Amazon Prime Video');
    expect(baseName('JioHotstar')).toBe('JioHotstar');
  });

  it('merges plans with and without ads and keeps the ad label', () => {
    const us = countryOffers('US', results.US);
    const nf = us.filter((o) => o.name === 'Netflix');
    expect(nf).toHaveLength(1);
    expect(nf[0].adPlan).toBe('also');
    expect(nf[0].providerIds.sort()).toEqual([1796, 8]);
    const de = countryOffers('DE', results.DE);
    expect(de).toHaveLength(1);
    expect(de[0].adPlan).toBe('also');
  });

  it('keeps an ad-only plan labelled as such', () => {
    const gb = countryOffers('GB', results.GB);
    expect(gb[0].name).toBe('Netflix');
    expect(gb[0].adPlan).toBe('only');
  });

  it('marks only countries outside India and Germany as VPN needed', () => {
    expect(countryOffers('IN', results.IN).every((o) => !o.vpn)).toBe(true);
    expect(countryOffers('US', results.US).every((o) => o.vpn)).toBe(true);
  });
});

describe('availability groups', () => {
  const a = buildAvailability(results);

  it('lists Netflix India, then Germany-less order, then others', () => {
    expect(a.netflix.map((g) => g.country)).toEqual(['IN', 'GB', 'US']);
  });

  it('keeps Netflix out of the other groups', () => {
    for (const g of a.groups) for (const c of [...g.home, ...g.others]) expect(c.offers.some((o) => isNetflix(o.name))).toBe(false);
  });

  it('orders categories and countries as specified', () => {
    expect(a.groups.map((g) => g.category)).toEqual(['ads', 'flatrate', 'rent', 'buy']);
    const sub = a.groups.find((g) => g.category === 'flatrate')!;
    expect(sub.home.map((g) => g.country)).toEqual(['IN', 'DE']);
  });

  it('treats rent or buy alone as not streaming', () => {
    expect(isStreamingIn(results, 'AT')).toBe(false);
    expect(isStreamingIn(results, 'IN')).toBe(true);
    expect(isStreamingIn(undefined, 'IN')).toBe(false);
  });
});

describe('release dates', () => {
  const m = movie({
    release_dates: {
      results: [
        {
          iso_3166_1: 'IN',
          release_dates: [
            { type: 3, release_date: '2024-06-14T00:00:00.000Z' },
            { type: 2, release_date: '2024-06-13T00:00:00.000Z' },
            { type: 4, release_date: '2024-07-12T00:00:00.000Z', note: 'Netflix' }
          ]
        },
        { iso_3166_1: 'DE', release_dates: [{ type: 4, release_date: '2025-01-10T00:00:00.000Z', note: '' }] }
      ]
    }
  });

  it('takes the earliest theatrical date (types 2 and 3)', () => {
    expect(theatricalRelease(m, 'IN')).toEqual({ date: '2024-06-13', limited: true });
    expect(theatricalRelease(m, 'DE')).toBeNull();
  });

  it('returns only upcoming digital releases with their note', () => {
    expect(upcomingDigitalRelease(m, 'IN', '2024-07-01')).toEqual({ date: '2024-07-12', note: 'Netflix' });
    expect(upcomingDigitalRelease(m, 'IN', '2024-08-01')).toBeNull();
    expect(upcomingDigitalRelease(m, 'DE', '2024-12-01')).toEqual({ date: '2025-01-10', note: null });
  });
});

describe('watchlist changes', () => {
  it('reports new services and new OTT dates', () => {
    const before = snapshotOf(movie({ 'watch/providers': { results: {} } }), '2024-01-01');
    const after = snapshotOf(
      movie({
        'watch/providers': { results: { IN: results.IN } },
        release_dates: { results: [{ iso_3166_1: 'DE', release_dates: [{ type: 4, release_date: '2024-03-01T00:00:00.000Z' }] }] }
      }),
      '2024-01-01'
    );
    const diff = diffSnapshots(before, after);
    expect(diff.some((d) => d.startsWith('Now on') && d.includes('India'))).toBe(true);
    expect(diff.some((d) => d.startsWith('New OTT date in Germany'))).toBe(true);
  });
});

describe('OMDb parsing', () => {
  it('turns N/A into unknown', () => {
    expect(parseOmdb({ imdbRating: 'N/A', imdbVotes: 'N/A' })).toEqual({ rating: null, votes: null });
    expect(parseOmdb({ imdbRating: '8.4', imdbVotes: '52,118' })).toEqual({ rating: '8.4', votes: '52,118' });
  });
});

describe('open links', () => {
  it('uses a service search page when known, otherwise the TMDB watch page', () => {
    const [nf] = countryOffers('IN', results.IN).filter((o) => o.name === 'Netflix');
    expect(openUrl(nf, 'Maharaja', 1)).toBe('https://www.netflix.com/search?q=Maharaja');
    const [jio] = countryOffers('IN', results.IN).filter((o) => o.name === 'JioHotstar');
    expect(openUrl(jio, 'Maharaja', 1)).toBe('https://tmdb/in');
  });
});

describe('adding by title', () => {
  it('splits an optional year off a title', async () => {
    const { splitTitleYear } = await import('./watchlist');
    expect(splitTitleYear('Thug Life 2025')).toEqual({ title: 'Thug Life', year: '2025' });
    expect(splitTitleYear('Manjummel Boys (2024)')).toEqual({ title: 'Manjummel Boys', year: '2024' });
    expect(splitTitleYear('1917')).toEqual({ title: '1917', year: '' });
    expect(splitTitleYear('Lucky Baskhar')).toEqual({ title: 'Lucky Baskhar', year: '' });
  });
});
