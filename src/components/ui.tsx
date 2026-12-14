import { useEffect, useState, type ReactNode } from 'react';
import { img } from '../lib/tmdb';

const svg = (d: ReactNode) => (p: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={p.className}>
    {d}
  </svg>
);

export const Icon = {
  search: svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>),
  bookmark: svg(<path d="M6 4h12v17l-6-4-6 4z" />),
  bookmarkOn: svg(<path d="M6 4h12v17l-6-4-6 4z" fill="currentColor" />),
  settings: svg(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  calendar: svg(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
  back: svg(<path d="m15 18-6-6 6-6" />),
  chevron: svg(<path d="m9 18 6-6-6-6" />),
  down: svg(<path d="m6 9 6 6 6-6" />),
  close: svg(<path d="M18 6 6 18M6 6l12 12" />),
  refresh: svg(<><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>),
  external: svg(<><path d="M14 4h6v6" /><path d="M10 14 20 4" /><path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" /></>),
  star: svg(<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" fill="currentColor" stroke="none" />),
  trash: svg(<><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>)
};

export function Poster({ path, size = 'w185', className, alt }: { path: string | null | undefined; size?: 'w92' | 'w185' | 'w342' | 'w500'; className: string; alt: string }) {
  const src = img(path, size);
  if (!src)
    return (
      <div className={`${className} ph`} role="img" aria-label={alt || 'No image'}>
        <svg viewBox="0 0 24 24" width="40%" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 9h18M8 4v5M16 4v5" />
        </svg>
      </div>
    );
  return <img className={className} src={src} alt={alt} loading="lazy" />;
}

export function Spinner() {
  return <div className="spinner" role="status" aria-label="Loading" />;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function Credit() {
  return (
    <p className="credit">
      Movie data and images from{' '}
      <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">TMDB</a>. Streaming data from{' '}
      <a href="https://www.justwatch.com/" target="_blank" rel="noreferrer">JustWatch</a> via TMDB. IMDb ratings via{' '}
      <a href="https://www.omdbapi.com/" target="_blank" rel="noreferrer">OMDb</a>.
      <br />
      This app uses the TMDB API but is not endorsed or certified by TMDB.
    </p>
  );
}

let langNames: Intl.DisplayNames | undefined;
export function languageName(code: string | undefined): string {
  if (!code) return 'Unknown';
  try {
    langNames ??= new Intl.DisplayNames(['en'], { type: 'language' });
    return langNames.of(code) ?? code;
  } catch {
    return code;
  }
}
