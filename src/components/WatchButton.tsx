import { useEffect, useState } from 'react';
import { addToWatchlistById, isWatched, removeFromWatchlist } from '../lib/watchlist';
import { describeError } from '../lib/errors';
import { Icon } from './ui';

/** Bookmark button for any movie list: adds or removes the movie without opening it. */
export function WatchButton({ id, title }: { id: number; title: string }) {
  const [on, setOn] = useState(() => isWatched(id));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setOn(isWatched(id));
    window.addEventListener('ottspot:watchlist', sync);
    return () => window.removeEventListener('ottspot:watchlist', sync);
  }, [id]);
  if (id <= 0) return null;
  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setErr(null);
    if (on) {
      removeFromWatchlist(id);
      return;
    }
    setBusy(true);
    try {
      await addToWatchlistById(id);
    } catch (x) {
      setErr(describeError(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      className={`iconbtn watchbtn ${on ? 'on' : ''}`}
      aria-label={on ? `Remove ${title} from watchlist` : `Add ${title} to watchlist`}
      title={err ?? (on ? 'On your watchlist' : 'Add to watchlist')}
      onClick={toggle}
      disabled={busy}
    >
      {busy ? <span className="mini-spin" /> : on ? <Icon.bookmarkOn /> : <Icon.bookmark />}
    </button>
  );
}
