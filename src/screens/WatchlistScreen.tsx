import { useEffect, useState } from 'react';
import { getManualDate, getWatchlist, recheckWatchlist, removeFromWatchlist, type WatchItem } from '../lib/watchlist';
import { href } from '../lib/router';
import { countryName, HOME } from '../lib/providers';
import { formatChecked, formatDate } from '../lib/release';
import { Icon, Poster } from '../components/ui';

export function useWatchlist(): WatchItem[] {
  const [items, setItems] = useState(getWatchlist);
  useEffect(() => {
    const on = () => setItems(getWatchlist());
    window.addEventListener('ottspot:watchlist', on);
    return () => window.removeEventListener('ottspot:watchlist', on);
  }, []);
  return items;
}

export function WatchlistScreen({ checking }: { checking: string | null }) {
  const items = useWatchlist();
  const [busy, setBusy] = useState(false);

  const recheck = async () => {
    setBusy(true);
    // Force a fresh check by clearing the "checked within the hour" guard.
    const list = getWatchlist().map((w) => ({ ...w, checkedAt: 0 }));
    localStorage.setItem('ottspot.watchlist', JSON.stringify(list));
    await recheckWatchlist();
    setBusy(false);
  };

  const sorted = [...items].sort((a, b) => Number(b.changes.length > 0) - Number(a.changes.length > 0));

  return (
    <>
      <div className="spread">
        <h1 className="screen-title">Watchlist</h1>
        {items.length > 0 && (
          <button className="btn small" onClick={recheck} disabled={busy || !!checking}>
            <Icon.refresh /> {busy || checking ? 'Checking…' : 'Check all'}
          </button>
        )}
      </div>
      {checking && <div className="notice info">{checking}</div>}

      {items.length === 0 ? (
        <div className="glass card empty">
          <h2>Save movies to follow them</h2>
          <p className="muted" style={{ margin: 0 }}>
            Tap the bookmark on a movie. Each time you open the app, saved movies are checked again and anything new in India or Germany is highlighted.
          </p>
        </div>
      ) : (
        sorted.map((w) => <WatchRow key={w.id} item={w} />)
      )}
    </>
  );
}

function WatchRow({ item }: { item: WatchItem }) {
  const isNew = item.changes.length > 0;
  return (
    <div className={`glass card ${isNew ? 'highlight' : ''}`} style={{ padding: 10 }}>
      <div className="row">
        <a href={href.movie(item.id)} style={{ flex: 'none' }}>
          <Poster path={item.poster} size="w92" className="thumb" alt="" />
        </a>
        <a href={href.movie(item.id)} style={{ textDecoration: 'none', minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 600 }}>{item.title}</div>
          <div className="faint">{item.year || 'Year unknown'}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
            {item.changes.map((c) => (
              <span key={c} className="pill green">{c}</span>
            ))}
            {!isNew && <Summary item={item} />}
          </div>
        </a>
        <button className="iconbtn" aria-label={`Remove ${item.title}`} onClick={() => removeFromWatchlist(item.id)}>
          <Icon.trash />
        </button>
      </div>
      <div className="faint" style={{ marginTop: 6, paddingLeft: 4 }}>
        {item.error ?? `Checked ${item.checkedAt ? formatChecked(item.checkedAt) : 'Unknown'}`}
      </div>
    </div>
  );
}

function Summary({ item }: { item: WatchItem }) {
  if (!item.snapshot) return <span className="pill">Status unknown</span>;
  return (
    <>
      {HOME.map((c) => {
        const offers = item.snapshot!.offers[c] ?? [];
        const streaming = offers.filter((o) => /\|(flatrate|free|ads)$/.test(o)).map((o) => o.split('|')[0]);
        const ott = item.snapshot!.ott[c];
        const mine = getManualDate(item.id, c);
        const label = streaming.length
          ? `${countryName(c)}: ${[...new Set(streaming)].slice(0, 2).join(', ')}`
          : ott
            ? `${countryName(c)}: OTT ${formatDate(ott)}`
            : mine
              ? `${countryName(c)}: ${formatDate(mine.date)} (added by me)`
              : `${countryName(c)}: no OTT date in our data`;
        return (
          <span key={c} className={`pill ${streaming.length ? '' : ott ? 'amber' : ''}`}>{label}</span>
        );
      })}
    </>
  );
}
