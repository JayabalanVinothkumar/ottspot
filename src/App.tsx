import { useCallback, useEffect, useState } from 'react';
import { useRoute, href } from './lib/router';
import { loadSettings } from './lib/settings';
import { getWatchlist, recheckWatchlist } from './lib/watchlist';
import { Icon, useOnline } from './components/ui';
import { SearchScreen } from './screens/SearchScreen';
import { MovieScreen } from './screens/MovieScreen';
import { PersonScreen } from './screens/PersonScreen';
import { WatchlistScreen, useWatchlist } from './screens/WatchlistScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { OttScreen } from './screens/OttScreen';

function useSettings() {
  const [s, setS] = useState(loadSettings);
  useEffect(() => {
    const on = () => setS(loadSettings());
    window.addEventListener('ottspot:settings', on);
    return () => window.removeEventListener('ottspot:settings', on);
  }, []);
  return s;
}

export default function App() {
  const route = useRoute();
  const settings = useSettings();
  const online = useOnline();
  const watchlist = useWatchlist();
  const [backdrop, setBackdrop] = useState<string | undefined>();
  const [checking, setChecking] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const setBd = useCallback((u: string | undefined) => setBackdrop(u), []);

  useEffect(() => {
    document.documentElement.classList.toggle('theme-solid', settings.theme === 'solid');
  }, [settings.theme]);

  // Re-check the watchlist once each time the app opens.
  useEffect(() => {
    if (!loadSettings().tmdbKey || !navigator.onLine || getWatchlist().length === 0) return;
    let alive = true;
    recheckWatchlist((done, total) => alive && setChecking(done < total ? `Checking your watchlist… ${done + 1} of ${total}` : null))
      .then((n) => {
        if (!alive) return;
        setChecking(null);
        if (n > 0) {
          setToast(`${n} watchlist ${n === 1 ? 'movie has' : 'movies have'} news`);
          setTimeout(() => setToast(null), 4500);
        }
      })
      .catch(() => alive && setChecking(null));
    return () => {
      alive = false;
    };
  }, []);

  const hasNews = watchlist.some((w) => w.changes.length > 0);
  const hasKey = !!settings.tmdbKey;

  return (
    <>
      <div className="ambient" />
      {backdrop && route.name === 'movie' && <div className="backdrop" style={{ backgroundImage: `url(${backdrop})` }} />}
      <main className="app">
        {!online && <div className="notice warn">You're offline. Saved movies and your watchlist still open; new searches need a connection.</div>}
        {route.name === 'search' && <SearchScreen hasKey={hasKey} />}
        {route.name === 'movie' && <MovieScreen id={route.id} setBackdrop={setBd} />}
        {route.name === 'person' && <PersonScreen id={route.id} />}
        {route.name === 'watchlist' && <WatchlistScreen checking={checking} />}
        {route.name === 'ott' && <OttScreen lang={route.lang} />}
        {route.name === 'settings' && <SettingsScreen />}
      </main>

      {toast && (
        <a className="toast glass" href={href.watchlist} onClick={() => setToast(null)} style={{ textDecoration: 'none' }}>
          {toast}
        </a>
      )}

      <nav className="tabbar glass" aria-label="Main">
        <a className={`tab ${route.name === 'search' || route.name === 'movie' || route.name === 'person' ? 'active' : ''}`} href={href.search}>
          <Icon.search /> Search
        </a>
        <a className={`tab ${route.name === 'ott' ? 'active' : ''}`} href={href.ott()}>
          <Icon.calendar /> OTT
        </a>
        <a className={`tab ${route.name === 'watchlist' ? 'active' : ''}`} href={href.watchlist}>
          <Icon.bookmark /> Watchlist
          {hasNews && <span className="dot" aria-label="New updates" />}
        </a>
        <a className={`tab ${route.name === 'settings' ? 'active' : ''}`} href={href.settings}>
          <Icon.settings /> Settings
        </a>
      </nav>
    </>
  );
}
