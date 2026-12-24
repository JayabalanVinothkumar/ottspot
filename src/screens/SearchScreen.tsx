import { useEffect, useRef, useState } from 'react';
import { searchMulti, type SearchHit } from '../lib/tmdb';
import { describeError } from '../lib/errors';
import { href } from '../lib/router';
import { getRecent } from '../lib/recent';
import { yearOf } from '../lib/release';
import { Icon, Poster, Spinner, languageName } from '../components/ui';
import { WatchButton } from '../components/WatchButton';

const LAST_QUERY = 'ottspot.lastQuery';

export function SearchScreen({ hasKey }: { hasKey: boolean }) {
  const [q, setQ] = useState(() => sessionStorage.getItem(LAST_QUERY) ?? '');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState('');
  const seq = useRef(0);
  const recent = getRecent();

  useEffect(() => {
    sessionStorage.setItem(LAST_QUERY, q);
    const query = q.trim();
    if (query.length < 2 || !hasKey) {
      setHits([]);
      setError(null);
      setSearched('');
      return;
    }
    const my = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await searchMulti(query);
        if (my !== seq.current) return;
        setHits(r);
        setError(null);
        setSearched(query);
      } catch (e) {
        if (my === seq.current) setError(describeError(e));
      } finally {
        if (my === seq.current) setLoading(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [q, hasKey]);

  const movies = hits.filter((h): h is Extract<SearchHit, { media_type: 'movie' }> => h.media_type === 'movie');
  const people = hits.filter((h): h is Extract<SearchHit, { media_type: 'person' }> => h.media_type === 'person');

  return (
    <>
      <h1 className="screen-title">Where to watch</h1>
      <div className="search-box glass">
        <Icon.search />
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Movie, actor or director"
          aria-label="Search movies, actors or directors"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        {q && (
          <button className="iconbtn" style={{ width: 36, height: 36, border: 0 }} aria-label="Clear search" onClick={() => setQ('')}>
            <Icon.close />
          </button>
        )}
      </div>

      {!hasKey && (
        <div className="glass card" style={{ marginTop: 16 }}>
          <div className="empty" style={{ padding: '18px 6px' }}>
            <h2>Add your TMDB key to start</h2>
            <p className="muted" style={{ margin: '0 0 16px' }}>Keys stay on this device. You'll find the steps in Settings.</p>
            <a className="btn primary" href={href.settings}>Open settings</a>
          </div>
        </div>
      )}

      {error && <div className="notice err" style={{ marginTop: 14 }}>{error}</div>}
      {loading && !hits.length && <Spinner />}

      {movies.length > 0 && (
        <>
          <div className="section-title">Movies</div>
          <div className="glass list">
            {movies.slice(0, 12).map((m) => (
              <a key={m.id} className="item" href={href.movie(m.id)}>
                <Poster path={m.poster_path} size="w92" className="thumb" alt="" />
                <div>
                  <div className="title">{m.title}</div>
                  <div className="sub">{[yearOf(m.release_date) || 'Year unknown', languageName(m.original_language)].join(' · ')}</div>
                </div>
                <WatchButton id={m.id} title={m.title} />
              </a>
            ))}
          </div>
        </>
      )}

      {people.length > 0 && (
        <>
          <div className="section-title">People</div>
          <div className="glass list">
            {people.slice(0, 6).map((p) => (
              <a key={p.id} className="item" href={href.person(p.id)}>
                <Poster path={p.profile_path} size="w92" className="avatar" alt="" />
                <div>
                  <div className="title">{p.name}</div>
                  <div className="sub">
                    {p.known_for_department === 'Directing' ? 'Director' : p.known_for_department === 'Acting' ? 'Actor' : p.known_for_department ?? ''}
                    {p.known_for?.length ? ` · ${p.known_for.map((k) => k.title ?? k.name).filter(Boolean).slice(0, 2).join(', ')}` : ''}
                  </div>
                </div>
                <Icon.chevron className="chev" />
              </a>
            ))}
          </div>
        </>
      )}

      {searched && !loading && !error && hits.length === 0 && (
        <div className="empty muted">No movies or people match “{searched}”.</div>
      )}

      {!q.trim() && hasKey && recent.length > 0 && (
        <>
          <div className="section-title">Recently viewed</div>
          <div className="glass list">
            {recent.map((m) => (
              <a key={m.id} className="item" href={href.movie(m.id)}>
                <Poster path={m.poster} size="w92" className="thumb" alt="" />
                <div>
                  <div className="title">{m.title}</div>
                  <div className="sub">{m.year || 'Year unknown'}</div>
                </div>
                <WatchButton id={m.id} title={m.title} />
              </a>
            ))}
          </div>
        </>
      )}
    </>
  );
}
