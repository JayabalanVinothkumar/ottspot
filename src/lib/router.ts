import { useEffect, useState } from 'react';

export type Route =
  | { name: 'search' }
  | { name: 'movie'; id: number }
  | { name: 'person'; id: number }
  | { name: 'watchlist' }
  | { name: 'ott'; lang?: string }
  | { name: 'settings' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/');
  const id = Number(parts[1]);
  if (parts[0] === 'movie' && id) return { name: 'movie', id };
  if (parts[0] === 'person' && id) return { name: 'person', id };
  if (parts[0] === 'watchlist') return { name: 'watchlist' };
  if (parts[0] === 'ott') return { name: 'ott', lang: parts[1] || undefined };
  if (parts[0] === 'settings') return { name: 'settings' };
  return { name: 'search' };
}

export const href = {
  search: '#/',
  movie: (id: number) => `#/movie/${id}`,
  person: (id: number) => `#/person/${id}`,
  watchlist: '#/watchlist',
  ott: (lang?: string) => (lang ? `#/ott/${lang}` : '#/ott'),
  settings: '#/settings'
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function goBack(): void {
  if (history.length > 1) history.back();
  else location.hash = href.search;
}
