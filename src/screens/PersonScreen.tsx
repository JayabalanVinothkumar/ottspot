import { useEffect, useMemo, useState } from 'react';
import { getPerson, type PersonDetails } from '../lib/tmdb';
import { describeError } from '../lib/errors';
import { goBack, href } from '../lib/router';
import { yearOf } from '../lib/release';
import { Icon, Poster, Spinner, languageName } from '../components/ui';
import { WatchButton } from '../components/WatchButton';

interface Row {
  id: number;
  title: string;
  date: string;
  year: string;
  lang: string;
  poster: string | null;
  rating: number | null; // TMDB rating, null when too few votes
  actor: boolean;
  director: boolean;
  character?: string;
}

type Role = 'all' | 'actor' | 'director';

function rowsOf(p: PersonDetails): Row[] {
  const map = new Map<number, Row>();
  const base = (c: PersonDetails['movie_credits']['cast'][number]): Row => ({
    id: c.id,
    title: c.title,
    date: c.release_date ?? '',
    year: yearOf(c.release_date),
    lang: c.original_language,
    poster: c.poster_path,
    rating: c.vote_count >= 10 ? Math.round(c.vote_average * 10) / 10 : null,
    actor: false,
    director: false
  });
  for (const c of p.movie_credits.cast) {
    const r = map.get(c.id) ?? base(c);
    r.actor = true;
    r.character ??= c.character || undefined;
    map.set(c.id, r);
  }
  for (const c of p.movie_credits.crew) {
    if (c.job !== 'Director') continue;
    const r = map.get(c.id) ?? base(c);
    r.director = true;
    map.set(c.id, r);
  }
  return [...map.values()].sort((a, b) => (b.date || '0').localeCompare(a.date || '0'));
}

export function PersonScreen({ id }: { id: number }) {
  const [person, setPerson] = useState<PersonDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Role>('all');
  const [lang, setLang] = useState('');
  const [decade, setDecade] = useState('');
  const [minRating, setMinRating] = useState(0);

  useEffect(() => {
    setPerson(null);
    setError(null);
    getPerson(id).then(
      (p) => {
        setPerson(p);
        const r = rowsOf(p);
        if (r.some((x) => x.director) && !r.some((x) => x.actor)) setRole('director');
      },
      (e) => setError(describeError(e))
    );
  }, [id]);

  const rows = useMemo(() => (person ? rowsOf(person) : []), [person]);
  const langs = useMemo(() => {
    const count = new Map<string, number>();
    rows.forEach((r) => count.set(r.lang, (count.get(r.lang) ?? 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);
  }, [rows]);
  const decades = useMemo(() => [...new Set(rows.filter((r) => r.year).map((r) => `${r.year.slice(0, 3)}0`))].sort().reverse(), [rows]);

  const shown = rows.filter(
    (r) =>
      (role === 'all' || (role === 'actor' ? r.actor : r.director)) &&
      (!lang || r.lang === lang) &&
      (!decade || (r.year && r.year.slice(0, 3) === decade.slice(0, 3))) &&
      (!minRating || (r.rating !== null && r.rating >= minRating))
  );

  return (
    <>
      <div className="topbar">
        <button className="iconbtn glass" aria-label="Back" onClick={goBack}><Icon.back /></button>
      </div>
      {error && <div className="notice err">{error}</div>}
      {!person && !error && <Spinner />}
      {person && (
        <>
          <div className="row" style={{ margin: '4px 4px 16px' }}>
            <Poster path={person.profile_path} size="w185" className="person-photo" alt="" />
            <div>
              <h1 style={{ fontSize: 26, margin: 0 }}>{person.name}</h1>
              <div className="muted">
                {rows.filter((r) => r.actor).length} as actor · {rows.filter((r) => r.director).length} as director
              </div>
            </div>
          </div>

          <div className="chips" role="group" aria-label="Role">
            {(['all', 'actor', 'director'] as Role[]).map((r) => (
              <button key={r} className={`chip ${role === r ? 'on' : ''}`} onClick={() => setRole(r)}>
                {r === 'all' ? 'All' : r === 'actor' ? 'Actor' : 'Director'}
              </button>
            ))}
          </div>
          <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr', marginTop: 6 }}>
            <select className="field" aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="">Language</option>
              {langs.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
            </select>
            <select className="field" aria-label="Years" value={decade} onChange={(e) => setDecade(e.target.value)}>
              <option value="">Year</option>
              {decades.map((d) => <option key={d} value={d}>{d}s</option>)}
            </select>
            <select className="field" aria-label="Minimum rating" value={minRating} onChange={(e) => setMinRating(Number(e.target.value))}>
              <option value={0}>Rating</option>
              {[5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}+ TMDB</option>)}
            </select>
          </div>

          <div className="section-title">{shown.length} movies</div>
          {shown.length > 0 ? (
            <div className="glass list">
              {shown.map((r) => (
                <a key={r.id} className="item" href={href.movie(r.id)}>
                  <Poster path={r.poster} size="w92" className="thumb" alt="" />
                  <div style={{ minWidth: 0 }}>
                    <div className="title">{r.title}</div>
                    <div className="sub">{[r.year || 'Year unknown', languageName(r.lang)].join(' · ')}</div>
                    <div className="sub">
                      {[r.director ? 'Director' : null, r.actor ? (r.character ? `as ${r.character}` : 'Actor') : null].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <span className="faint" style={{ marginLeft: 'auto', textAlign: 'right', flex: 'none' }}>
                    {r.rating !== null ? <><Icon.star className="inline-icon" /> {r.rating.toFixed(1)}</> : 'Unknown'}
                    <div style={{ fontSize: 11 }}>TMDB</div>
                  </span>
                  <WatchButton id={r.id} title={r.title} />
                </a>
              ))}
            </div>
          ) : (
            <div className="empty muted">No movies match these filters.</div>
          )}
          <p className="faint" style={{ margin: '12px 6px' }}>Ratings on this list are TMDB user ratings. Each movie's own page shows its IMDb rating.</p>
        </>
      )}
    </>
  );
}
