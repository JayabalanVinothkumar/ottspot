import type { Offer } from './providers';

// Search-page addresses for services whose site has a public search URL.
// This is not a list of which services exist: which services are shown always comes from TMDB.
// Any service not matched here opens the TMDB watch page for the title instead.
const SEARCH_PAGES: { match: RegExp; url: (q: string) => string }[] = [
  { match: /^netflix\b/i, url: (q) => `https://www.netflix.com/search?q=${q}` },
  { match: /^(amazon prime video|prime video|amazon video)$/i, url: (q) => `https://www.primevideo.com/search/?phrase=${q}` },
  { match: /^apple tv/i, url: (q) => `https://tv.apple.com/search?term=${q}` },
  { match: /^youtube( premium| free)?$/i, url: (q) => `https://www.youtube.com/results?search_query=${q}` },
  { match: /^google play movies/i, url: (q) => `https://play.google.com/store/search?q=${q}&c=movies` },
  { match: /^mubi$/i, url: (q) => `https://mubi.com/en/search/films?query=${q}` },
  { match: /^zee5$/i, url: (q) => `https://www.zee5.com/search?q=${q}` },
  { match: /^disney plus$|^disney\+$/i, url: (q) => `https://www.disneyplus.com/search?q=${q}` }
];

export function tmdbWatchPage(movieId: number, country: string): string {
  return `https://www.themoviedb.org/movie/${movieId}/watch?locale=${country}`;
}

export function openUrl(offer: Offer, title: string, movieId: number): string {
  const q = encodeURIComponent(title);
  const hit = SEARCH_PAGES.find((s) => s.match.test(offer.name));
  if (hit) return hit.url(q);
  return offer.tmdbLink ?? tmdbWatchPage(movieId, offer.country);
}

export function webSearchUrl(title: string, year: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${title} ${year} OTT release date`.trim())}`;
}
