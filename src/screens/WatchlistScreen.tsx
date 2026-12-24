import { useEffect, useRef, useState } from 'react';
import { addManualToWatchlist, addToWatchlistById, getManualDate, getWatchlist, isWatched, recheckWatchlist, removeFromWatchlist, splitTitleYear, type WatchItem } from '../lib/watchlist';
import { href } from '../lib/router';
import { countryName, HOME } from '../lib/providers';
import { formatChecked, formatDate, todayISO, yearOf } from '../lib/release';
import { searchMulti, type SearchMovie } from '../lib/tmdb';
import { loadNews, newsForMovie, pickMovie, type NewsFile } from '../lib/news';
import { describeError } from '../lib/errors';
import { webSearchUrl } from '../lib/links';
import { CAL_LANGUAGES } from '../lib/ottCalendar';
import { Icon, Poster, languageName } from '../components/ui';

function useNews(): NewsFile | null {
  const [f, setF] = useState<NewsFile | null>(null);
  useEffect(() => {
    loadNews().then(setF);
  }, []);
  return f;
}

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
  const news = useNews();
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

      <AddMovies />

      {items.length === 0 ? (
        <div className="glass card empty">
          <h2>Save movies to follow them</h2>
          <p className="muted" style={{ margin: 0 }}>
            Add them above, or tap the bookmark next to any movie in search, the OTT calendar or an actor's list. Each time you open the app, saved movies are checked again and anything new in India or Germany is highlighted.
          </p>
        </div>
      ) : (
        <>
          <div className="section-title">{items.length} saved</div>
          {sorted.map((w) => <WatchRow key={`${w.id}-${w.addedAt}`} item={w} news={news} />)}
        </>
      )}
    </>
  );
}

function WatchRow({ item, news }: { item: WatchItem; news: NewsFile | null }) {
  const isNew = item.changes.length > 0;
  const today = todayISO();
  const reported = news
    ? newsForMovie(news, { id: item.manual ? -1 : item.id, title: item.title, original_title: item.title, original_language: item.language ?? '' }).filter((n) => n.date >= today || (n.date >= addDaysISO(today, -14)))
    : [];
  const target = item.manual ? webSearchUrl(item.title, item.year) : href.movie(item.id);
  const ext = item.manual ? { target: '_blank', rel: 'noreferrer' } : {};
  return (
    <div className={`glass card ${isNew ? 'highlight' : ''}`} style={{ padding: 10 }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <a href={target} {...ext} style={{ flex: 'none' }}>
          <Poster path={item.poster} size="w92" className="thumb" alt="" />
        </a>
        <a href={target} {...ext} style={{ textDecoration: 'none', minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 600 }}>{item.title}</div>
          <div className="faint">
            {[item.year || 'Year unknown', item.language ? languageName(item.language) : null].filter(Boolean).join(' · ')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
            {item.changes.map((c) => (
              <span key={c} className="pill green">{c}</span>
            ))}
            {item.manual ? (
              <>
                <span className="pill">Added by me · not found on TMDB yet</span>
                {!reported.length && <span className="pill">Where to watch: Unknown · tap to search the web</span>}
              </>
            ) : (
              !isNew && <Summary item={item} />
            )}
            {reported.map((n) => (
              <span key={n.id} className="pill amber">
                {n.status === 'official' ? 'Announced' : 'From news'}: {n.platform} {formatDate(n.date)}
              </span>
            ))}
          </div>
        </a>
        <button className="iconbtn" aria-label={`Remove ${item.title}`} onClick={() => removeFromWatchlist(item.id)}>
          <Icon.trash />
        </button>
      </div>
      <div className="faint" style={{ marginTop: 6, paddingLeft: 4 }}>
        {item.error ??
          (item.manual
            ? `Looked for on TMDB ${item.checkedAt ? formatChecked(item.checkedAt) : 'not yet'}; checked again each time the app opens.`
            : `Checked ${item.checkedAt ? formatChecked(item.checkedAt) : 'Unknown'}`)}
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
        const paid = [...new Set(offers.filter((o) => /\|(rent|buy)$/.test(o)).map((o) => o.split('|')[0]))];
        const ott = item.snapshot!.ott[c];
        const mine = getManualDate(item.id, c);
        const label = streaming.length
          ? `${countryName(c)}: ${[...new Set(streaming)].slice(0, 2).join(', ')}`
          : ott
            ? `${countryName(c)}: OTT ${formatDate(ott)}`
            : mine
              ? `${countryName(c)}: ${formatDate(mine.date)} (added by me)`
              : paid.length
                ? `${countryName(c)}: rent or buy on ${paid.slice(0, 2).join(', ')}`
                : `${countryName(c)}: no OTT date in our data`;
        return (
          <span key={c} className={`pill ${streaming.length ? '' : ott ? 'amber' : ''}`}>{label}</span>
        );
      })}
    </>
  );
}

function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

// ---------- Adding movies by hand ----------

function AddMovies() {
  const [mode, setMode] = useState<'one' | 'list'>('one');
  return (
    <div className="glass card addbox">
      <div className="spread" style={{ marginBottom: 8 }}>
        <strong>Add movies</strong>
        <div className="chips" style={{ padding: 0 }}>
          <button className={`chip ${mode === 'one' ? 'on' : ''}`} onClick={() => setMode('one')}>Search</button>
          <button className={`chip ${mode === 'list' ? 'on' : ''}`} onClick={() => setMode('list')}>Paste a list</button>
        </div>
      </div>
      {mode === 'one' ? <AddOne /> : <AddList />}
    </div>
  );
}

function AddOne() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchMovie[]>([]);
  const [searched, setSearched] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [lang, setLang] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setHits([]);
      setSearched('');
      return;
    }
    const my = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const { title } = splitTitleYear(query);
        const r = await searchMulti(title);
        if (my !== seq.current) return;
        setHits(r.filter((h): h is SearchMovie => h.media_type === 'movie').slice(0, 6));
        setSearched(query);
        setError(null);
      } catch (e) {
        if (my === seq.current) setError(describeError(e));
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const add = async (m: SearchMovie) => {
    setBusyId(m.id);
    try {
      if (!isWatched(m.id)) await addToWatchlistById(m.id);
      setMsg(`${m.title} is on your watchlist.`);
      setQ('');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusyId(null);
    }
  };

  const addByTitle = () => {
    const { title, year } = splitTitleYear(q);
    const ok = addManualToWatchlist(title, year, lang);
    setMsg(ok ? `${title} saved by title. The app keeps looking for it on TMDB.` : `${title} is already on your watchlist.`);
    setQ('');
  };

  return (
    <div className="stack">
      <input className="field" type="search" placeholder="Movie title, e.g. Thug Life 2025" value={q} onChange={(e) => { setQ(e.target.value); setMsg(null); }} aria-label="Movie to add" />
      {error && <div className="notice err" style={{ margin: 0 }}>{error}</div>}
      {msg && <div className="notice ok" style={{ margin: 0 }}>{msg}</div>}
      {hits.length > 0 && (
        <div className="list" style={{ padding: 0 }}>
          {hits.map((m) => {
            const saved = isWatched(m.id);
            return (
              <div key={m.id} className="item" style={{ cursor: 'default' }}>
                <Poster path={m.poster_path} size="w92" className="thumb" alt="" />
                <div style={{ minWidth: 0 }}>
                  <div className="title">{m.title}</div>
                  <div className="sub">{[yearOf(m.release_date) || 'Year unknown', languageName(m.original_language)].join(' · ')}</div>
                </div>
                <button className={`btn small ${saved ? 'ghost' : 'primary'}`} style={{ marginLeft: 'auto', flex: 'none' }} onClick={() => add(m)} disabled={saved || busyId === m.id}>
                  {saved ? 'Saved' : busyId === m.id ? 'Adding…' : 'Add'}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {searched && q.trim() && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="faint" style={{ flex: '1 1 100%' }}>{hits.length ? 'Not the right one?' : 'TMDB has no movie with this title.'} Save it by title:</span>
          <select className="field" style={{ flex: 1, minWidth: 120 }} aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="">Language</option>
            {CAL_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            <option value="en">English</option>
            <option value="de">German</option>
          </select>
          <button className="btn small" onClick={addByTitle}>Save “{splitTitleYear(q).title}”</button>
        </div>
      )}
    </div>
  );
}

interface ListResult {
  line: string;
  status: 'added' | 'manual' | 'exists' | 'error';
  title: string;
}

function AddList() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<ListResult[]>([]);

  const run = async () => {
    const lines = [...new Set(text.split(/\n|;/).map((l) => l.trim()).filter(Boolean))].slice(0, 50);
    const out: ListResult[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      setBusy(`Adding ${i + 1} of ${lines.length}…`);
      const { title, year } = splitTitleYear(line);
      try {
        const hits = await searchMulti(title);
        const movies = hits.filter((h): h is SearchMovie => h.media_type === 'movie');
        const exact = pickMovie({ title, language: '', year: year ? Number(year) : null }, year ? movies.filter((m) => m.release_date?.startsWith(year)) : movies);
        if (exact.movieId) {
          const m = movies.find((x) => x.id === exact.movieId)!;
          if (isWatched(m.id)) out.push({ line, status: 'exists', title: m.title });
          else {
            await addToWatchlistById(m.id);
            out.push({ line, status: 'added', title: `${m.title} (${yearOf(m.release_date) || 'year unknown'}, ${languageName(m.original_language)})` });
          }
        } else {
          const ok = addManualToWatchlist(title, year);
          out.push({ line, status: ok ? 'manual' : 'exists', title });
        }
      } catch {
        out.push({ line, status: 'error', title });
        break; // key, limit or offline problem: stop and keep the rest
      }
      setResults([...out]);
    }
    setBusy(null);
    if (out.every((r) => r.status !== 'error')) setText('');
  };

  const label: Record<ListResult['status'], string> = {
    added: 'Added',
    manual: 'Saved by title (not found on TMDB)',
    exists: 'Already on your list',
    error: 'Stopped here: check your connection or TMDB key'
  };

  return (
    <div className="stack">
      <textarea placeholder={'One movie per line, year optional:\nThug Life 2025\nLucky Baskhar\nManjummel Boys (2024)'} value={text} onChange={(e) => setText(e.target.value)} aria-label="Movies to add, one per line" />
      <button className="btn primary block" onClick={run} disabled={!!busy || !text.trim()}>{busy ?? 'Add all'}</button>
      <p className="faint" style={{ margin: 0 }}>Each line is matched to the TMDB movie with the same title (the year picks between remakes). Lines with no match are saved by title. Open a saved movie to check it's the right one.</p>
      {results.map((r) => (
        <div key={r.line} className="kv">
          <span style={{ minWidth: 0 }}>{r.title}</span>
          <span className={`pill ${r.status === 'added' ? 'green' : r.status === 'error' ? 'red' : ''}`}>{label[r.status]}</span>
        </div>
      ))}
    </div>
  );
}
