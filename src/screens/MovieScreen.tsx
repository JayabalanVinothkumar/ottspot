import { useEffect, useMemo, useState } from 'react';
import { getMovie, img, type MovieDetails } from '../lib/tmdb';
import { getImdbRating, type ImdbRating } from '../lib/omdb';
import { describeError } from '../lib/errors';
import { buildAvailability, countryName, HOME, isStreamingIn, type CountryGroup, type Offer } from '../lib/providers';
import { formatChecked, formatDate, theatricalRelease, todayISO, upcomingDigitalRelease, yearOf } from '../lib/release';
import { openUrl, tmdbWatchPage, webSearchUrl } from '../lib/links';
import { addToWatchlist, getManualDate, isWatched, markSeen, removeFromWatchlist, setManualDate } from '../lib/watchlist';
import { pushRecent } from '../lib/recent';
import { loadNews, newsForMovie, type NewsItem } from '../lib/news';
import { goBack, href } from '../lib/router';
import { Credit, Icon, Poster, Spinner, languageName } from '../components/ui';

export function MovieScreen({ id, setBackdrop }: { id: number; setBackdrop: (u: string | undefined) => void }) {
  const [movie, setMovie] = useState<MovieDetails | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [watched, setWatched] = useState(() => isWatched(id));

  const load = async (force = false) => {
    setRefreshing(true);
    try {
      const r = await getMovie(id, { force });
      setMovie(r.movie);
      setCheckedAt(r.checkedAt);
      setStale(r.stale);
      setError(r.stale ? 'Could not refresh. Showing the last saved result.' : null);
      markSeen(r.movie, r.checkedAt);
      pushRecent({ id: r.movie.id, title: r.movie.title, year: yearOf(r.movie.release_date), poster: r.movie.poster_path });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setMovie(null);
    setError(null);
    setWatched(isWatched(id));
    load();
    return () => setBackdrop(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (movie) setBackdrop(img(movie.backdrop_path ?? movie.poster_path, 'w780'));
  }, [movie, setBackdrop]);

  if (!movie) {
    return (
      <>
        <TopBar />
        {error ? <div className="notice err">{error}</div> : <Spinner />}
      </>
    );
  }

  const year = yearOf(movie.release_date);
  const director = movie.credits?.crew.filter((c) => c.job === 'Director') ?? [];
  const cast = [...(movie.credits?.cast ?? [])].sort((a, b) => a.order - b.order).slice(0, 10);
  const results = movie['watch/providers']?.results;

  const toggleWatch = () => {
    if (watched) removeFromWatchlist(movie.id);
    else addToWatchlist(movie, checkedAt);
    setWatched(!watched);
  };

  return (
    <>
      <TopBar
        right={
          <button className="iconbtn" aria-label={watched ? 'Remove from watchlist' : 'Add to watchlist'} onClick={toggleWatch}>
            {watched ? <Icon.bookmarkOn /> : <Icon.bookmark />}
          </button>
        }
      />

      <div className="hero">
        <Poster path={movie.poster_path} size="w342" className="poster" alt={`${movie.title} poster`} />
        <div style={{ minWidth: 0 }}>
          <h1>{movie.title}</h1>
          <div className="meta">{[year || 'Year unknown', languageName(movie.original_language), movie.runtime ? `${movie.runtime} min` : null].filter(Boolean).join(' · ')}</div>
          {movie.original_title !== movie.title && <div className="meta" style={{ marginTop: 2 }}>{movie.original_title}</div>}
          <div className="meta" style={{ marginTop: 8 }}>
            Director:{' '}
            {director.length
              ? director.map((d, i) => (
                  <span key={d.id}>
                    {i > 0 && ', '}
                    <a href={href.person(d.id)} style={{ color: 'var(--text)' }}>{d.name}</a>
                  </span>
                ))
              : 'Unknown'}
          </div>
          <ImdbBadge imdbId={movie.imdb_id} />
        </div>
      </div>

      {cast.length > 0 && (
        <div className="cast" aria-label="Main cast">
          {cast.map((c) => (
            <a key={c.id} href={href.person(c.id)} className="glass" style={{ borderRadius: 999 }}>{c.name}</a>
          ))}
        </div>
      )}

      {error && <div className="notice warn" style={{ marginTop: 12 }}>{error}</div>}

      <div className="section-title">In theatres</div>
      <div className="glass card">
        {HOME.map((c) => {
          const t = theatricalRelease(movie, c);
          return (
            <div key={c} className="kv">
              <span>{countryName(c)}</span>
              <span className={t ? '' : 'muted'}>
                {t ? formatDate(t.date) : 'Unknown'}
                {t?.limited && <span className="faint"> · limited</span>}
              </span>
            </div>
          );
        })}
      </div>

      <OttStatus movie={movie} year={year} />

      <Availability movie={movie} />

      <div className="spread" style={{ marginTop: 14, padding: '0 6px' }}>
        <span className="faint">
          Availability checked {checkedAt ? formatChecked(checkedAt) : 'Unknown'}
          {stale ? ' (saved copy)' : ''}
        </span>
        <button className="btn small ghost" onClick={() => load(true)} disabled={refreshing}>
          <Icon.refresh className="" />
          {refreshing ? 'Checking…' : 'Check again'}
        </button>
      </div>
      {!results || Object.keys(results).length === 0 ? null : (
        <a className="btn block ghost" style={{ marginTop: 10 }} href={tmdbWatchPage(movie.id, 'IN')} target="_blank" rel="noreferrer">
          See it on TMDB <Icon.external className="" />
        </a>
      )}
      <Credit />
    </>
  );
}

function TopBar({ right }: { right?: React.ReactNode }) {
  return (
    <div className="topbar">
      <button className="iconbtn glass" aria-label="Back" onClick={goBack}>
        <Icon.back />
      </button>
      {right}
    </div>
  );
}

function ImdbBadge({ imdbId }: { imdbId: string | null }) {
  const [r, setR] = useState<ImdbRating | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setR(null);
    setErr(null);
    if (!imdbId) return;
    getImdbRating(imdbId).then(setR, (e) => setErr(describeError(e)));
  }, [imdbId]);

  return (
    <div style={{ marginTop: 12 }}>
      <div className="faint">IMDb</div>
      <div className="row" style={{ gap: 8, alignItems: 'baseline' }}>
        <span className="big-rating" style={{ color: r?.rating ? 'var(--amber)' : 'var(--text-2)', fontSize: r?.rating ? 34 : 20 }}>
          {imdbId && !r && !err ? '…' : r?.rating ?? 'Unknown'}
        </span>
        {r?.rating && <span className="faint">/10 · {r.votes ? `${r.votes} votes` : 'votes unknown'}</span>}
      </div>
      {err && <div className="faint" style={{ color: 'var(--amber)' }}>{err}</div>}
    </div>
  );
}

// ---------- Announced OTT date ----------

function OttStatus({ movie, year }: { movie: MovieDetails; year: string }) {
  const results = movie['watch/providers']?.results;
  const today = todayISO();
  const [news, setNews] = useState<NewsItem[]>([]);
  useEffect(() => {
    let alive = true;
    loadNews().then((f) => alive && setNews(newsForMovie(f, movie)));
    return () => {
      alive = false;
    };
  }, [movie]);
  const pending = HOME.filter((c) => !isStreamingIn(results, c));
  if (!pending.length) return null;
  return (
    <>
      <div className="section-title">OTT release</div>
      {pending.map((c) => (
        <OttCountry key={c} movie={movie} country={c} today={today} year={year} news={news.filter((n) => (n.country ?? 'IN') === c && n.date >= today)} />
      ))}
    </>
  );
}

function NewsReports({ items }: { items: NewsItem[] }) {
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      {items.map((n) => (
        <div key={n.id} className="kv" style={{ borderTop: 0, alignItems: 'flex-start' }}>
          <span className="muted">{n.status === 'official' ? 'Officially announced' : 'Reported in news'}</span>
          <span style={{ textAlign: 'right' }}>
            <span className="pill amber">{formatDate(n.date)}</span>
            <div className="faint" style={{ marginTop: 4 }}>Platform: {n.platform}</div>
            <div className="faint">
              {n.sources.map((s, i) => (
                <span key={s.url}>
                  {i > 0 && ' · '}
                  <a href={s.url} target="_blank" rel="noreferrer">{s.name} ↗</a>
                </span>
              ))}
            </div>
          </span>
        </div>
      ))}
    </div>
  );
}

function OttCountry({ movie, country, today, year, news }: { movie: MovieDetails; country: string; today: string; year: string; news: NewsItem[] }) {
  const digital = upcomingDigitalRelease(movie, country, today);
  const [manual, setManual] = useState(() => getManualDate(movie.id, country));
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(manual?.date ?? '');
  const [url, setUrl] = useState(manual?.url ?? '');
  const [formErr, setFormErr] = useState<string | null>(null);

  const save = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setFormErr('Pick a date.');
    if (url && !/^https?:\/\//i.test(url)) return setFormErr('The source link should start with https://');
    const v = { date, url: url.trim(), savedAt: Date.now(), title: movie.title, lang: movie.original_language, poster: movie.poster_path };
    setManualDate(movie.id, country, v);
    setManual(v);
    setEditing(false);
    setFormErr(null);
  };
  const remove = () => {
    setManualDate(movie.id, country, null);
    setManual(undefined);
    setDate('');
    setUrl('');
  };

  return (
    <div className="glass card">
      <div className="spread">
        <strong>{countryName(country)}</strong>
        <span className="pill">Not streaming yet</span>
      </div>
      {news.length > 0 && <NewsReports items={news} />}
      {digital ? (
        <div className="kv" style={{ borderTop: 0 }}>
          <span className="muted">Announced OTT date (TMDB)</span>
          <span style={{ textAlign: 'right' }}>
            <span className="pill amber">{formatDate(digital.date)}</span>
            <div className="faint" style={{ marginTop: 4 }}>{digital.note ? `Platform: ${digital.note}` : 'Platform: Unknown'}</div>
          </span>
        </div>
      ) : news.length > 0 ? null : (
        <>
          <p className="muted" style={{ margin: '8px 0 10px' }}>No OTT date announced in our data.</p>
          <a className="btn small" href={webSearchUrl(movie.title, year)} target="_blank" rel="noreferrer">
            Search the web <Icon.external className="" />
          </a>
        </>
      )}

      <div className="divider" />
      {manual && !editing ? (
        <div className="spread">
          <div>
            <div>
              {formatDate(manual.date)} <span className="pill">added by me</span>
            </div>
            {manual.url && (
              <a className="faint" href={manual.url} target="_blank" rel="noreferrer" style={{ wordBreak: 'break-all' }}>
                {manual.url}
              </a>
            )}
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn small ghost" onClick={() => setEditing(true)}>Edit</button>
            <button className="iconbtn" aria-label="Remove my date" onClick={remove}><Icon.trash /></button>
          </div>
        </div>
      ) : editing ? (
        <div className="stack">
          <div>
            <label className="lbl" htmlFor={`d-${country}`}>OTT date</label>
            <input id={`d-${country}`} className="field" type="date" value={date} onChange={(e) => { setDate(e.target.value); setFormErr(null); }} />
          </div>
          <div>
            <label className="lbl" htmlFor={`u-${country}`}>Source link</label>
            <input id={`u-${country}`} className="field" type="url" inputMode="url" placeholder="https://news-site.com/article" value={url} onChange={(e) => { setUrl(e.target.value); setFormErr(null); }} />
          </div>
          {formErr && <div className="faint" style={{ color: 'var(--red)' }}>{formErr}</div>}
          <div className="row">
            <button className="btn small primary" onClick={save}>Save date</button>
            <button className="btn small ghost" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="btn small ghost" onClick={() => setEditing(true)}>Add a date I found</button>
      )}
    </div>
  );
}

// ---------- Where to watch ----------

function Availability({ movie }: { movie: MovieDetails }) {
  const a = useMemo(() => buildAvailability(movie['watch/providers']?.results), [movie]);
  const nfHome = a.netflix.filter((g) => HOME.includes(g.country as (typeof HOME)[number]));
  const nfOthers = a.netflix.filter((g) => !HOME.includes(g.country as (typeof HOME)[number]));

  if (!a.countries.length) {
    return (
      <>
        <div className="section-title">Where to watch</div>
        <div className="notice info">Streaming availability: Unknown. TMDB and JustWatch have no services listed for this movie in any country.</div>
      </>
    );
  }

  return (
    <>
      <div className="section-title">Netflix</div>
      <div className="glass card">
        {HOME.map((c) => {
          const g = nfHome.find((x) => x.country === c);
          return g ? (
            <CountryBlock key={c} group={g} movie={movie} />
          ) : (
            <div key={c} className="kv">
              <span>{countryName(c)}</span>
              <span className="muted">Not listed in our data</span>
            </div>
          );
        })}
        {nfOthers.length > 0 && <Others groups={nfOthers} movie={movie} />}
      </div>

      {a.groups.map((g) => (
        <div key={g.category}>
          <div className="section-title">{g.label}</div>
          <div className="glass card">
            {g.home.length === 0 && <div className="faint" style={{ padding: '4px 0' }}>Not listed in our data for India or Germany.</div>}
            {g.home.map((cg) => (
              <CountryBlock key={cg.country} group={cg} movie={movie} />
            ))}
            {g.others.length > 0 && <Others groups={g.others} movie={movie} />}
          </div>
        </div>
      ))}
    </>
  );
}

function CountryBlock({ group, movie }: { group: CountryGroup; movie: MovieDetails }) {
  return (
    <div>
      <div className="country">{countryName(group.country)}</div>
      {group.offers.map((o) => (
        <OfferRow key={`${o.category}-${o.name}`} offer={o} movie={movie} />
      ))}
    </div>
  );
}

function OfferRow({ offer, movie }: { offer: Offer; movie: MovieDetails }) {
  return (
    <div className="offer">
      <Poster path={offer.logo} size="w92" className="logo" alt="" />
      <div style={{ minWidth: 0 }}>
        <div className="name">{offer.name}</div>
        <div className="tags">
          {offer.adPlan === 'only' && offer.category !== 'ads' && <span className="pill">with ads</span>}
          {offer.adPlan === 'also' && <span className="pill">also with ads</span>}
          {offer.vpn && <span className="pill amber">VPN needed</span>}
        </div>
      </div>
      <a className="btn small" href={openUrl(offer, movie.title, movie.id)} target="_blank" rel="noreferrer">
        Open
      </a>
    </div>
  );
}

function Others({ groups, movie }: { groups: CountryGroup[]; movie: MovieDetails }) {
  const [filter, setFilter] = useState('');
  const f = filter.trim().toLowerCase();
  const shown = f
    ? groups.filter((g) => countryName(g.country).toLowerCase().includes(f) || g.country.toLowerCase() === f || g.offers.some((o) => o.name.toLowerCase().includes(f)))
    : groups;
  return (
    <details className="more" style={{ marginTop: 10, borderTop: '1px solid var(--glass-border)', paddingTop: 8 }}>
      <summary>
        <span>
          Other countries ({groups.length}) <span className="pill amber" style={{ marginLeft: 6 }}>VPN needed</span>
        </span>
        <Icon.down className="chev" />
      </summary>
      <p className="faint" style={{ margin: '6px 0 10px' }}>
        Watching from India or Germany needs a VPN set to that country. Using a VPN may break the service's terms of use.
      </p>
      <input className="field" style={{ minHeight: 40, marginBottom: 6 }} placeholder="Filter by country or service" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {shown.map((g) => (
        <CountryBlock key={g.country} group={g} movie={movie} />
      ))}
      {!shown.length && <div className="faint">Nothing matches “{filter}”.</div>}
    </details>
  );
}
