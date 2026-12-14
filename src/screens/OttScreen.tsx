import { useEffect, useRef, useState } from 'react';
import { CAL_LANGUAGES, RECENT_DAYS, calendarRange, groupByWeek, loadCalendar, mergeManual, withoutManual, type AwaitEntry, type CalEntry } from '../lib/ottCalendar';
import { webSearchUrl } from '../lib/links';
import { describeError } from '../lib/errors';
import { countryName } from '../lib/providers';
import { formatChecked, formatDate, todayISO } from '../lib/release';
import { href } from '../lib/router';
import { Icon, Poster, Spinner } from '../components/ui';

const LANG_KEY = 'ottspot.calLang';

export function OttScreen({ lang: routeLang }: { lang?: string }) {
  const stored = (() => {
    try {
      return localStorage.getItem(LANG_KEY) ?? '';
    } catch {
      return '';
    }
  })();
  const lang = CAL_LANGUAGES.some((l) => l.code === routeLang) ? routeLang! : CAL_LANGUAGES.some((l) => l.code === stored) ? stored : 'ta';
  const [entries, setEntries] = useState<CalEntry[] | null>(null);
  const [awaiting, setAwaiting] = useState<AwaitEntry[]>([]);
  const [checkedAt, setCheckedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const seq = useRef(0);
  const today = todayISO();
  const { from, to } = calendarRange(today);

  const load = async (force = false) => {
    const my = ++seq.current;
    setError(null);
    if (force || !entries) setEntries(null);
    try {
      const r = await loadCalendar(lang, today, {
        force,
        onProgress: (d, t) => my === seq.current && setProgress(t ? `Checking release dates… ${d} of ${t}` : null)
      });
      if (my !== seq.current) return;
      setEntries(r.entries);
      setAwaiting(r.awaiting ?? []);
      setCheckedAt(r.checkedAt);
      if (r.stale) setError('Could not refresh. Showing the last saved calendar.');
    } catch (e) {
      if (my === seq.current) {
        setError(describeError(e));
        setEntries(null);
      }
    } finally {
      if (my === seq.current) setProgress(null);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
    setEntries(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const weeks = entries ? groupByWeek(mergeManual(entries, lang, from, to), from, to, today) : [];
  const total = weeks.reduce((n, w) => n + w.entries.length, 0);
  const langName = CAL_LANGUAGES.find((l) => l.code === lang)?.name ?? lang;

  return (
    <>
      <div className="spread">
        <h1 className="screen-title">OTT calendar</h1>
        <button className="btn small" onClick={() => load(true)} disabled={!!progress}>
          <Icon.refresh /> {progress ? 'Checking…' : 'Refresh'}
        </button>
      </div>

      <div className="chips" role="group" aria-label="Language">
        {CAL_LANGUAGES.map((l) => (
          <a key={l.code} className={`chip ${l.code === lang ? 'on' : ''}`} href={href.ott(l.code)} style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
            {l.name}
          </a>
        ))}
      </div>
      <p className="faint" style={{ margin: '4px 6px 10px' }}>
        {langName} movies with an OTT (digital) release from {formatDate(from)} to {formatDate(to)}. India's date is shown first; if India has none, Germany's, then another country's.
      </p>

      {error && <div className="notice warn">{error}</div>}
      {!entries && !error && (
        <>
          <Spinner />
          {progress && <p className="faint" style={{ textAlign: 'center' }}>{progress}</p>}
        </>
      )}

      {entries && (
        <>
          <Awaiting list={withoutManual(awaiting)} />
          {weeks.map((w) => (
            <section key={w.start}>
              <div className="section-title spread" style={{ color: w.current ? 'var(--text)' : undefined }}>
                <span>{w.label}</span>
                <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>
                  {formatDate(w.start).replace(/ \d{4}$/, '')} – {formatDate(w.end).replace(/ \d{4}$/, '')}
                </span>
              </div>
              <div className={`glass list ${w.current ? 'highlight' : ''}`}>
                {w.entries.length === 0 ? (
                  <div className="faint" style={{ padding: '10px 12px' }}>No OTT release in our data this week.</div>
                ) : (
                  w.entries.map((e) => <CalRow key={`${e.id}-${e.country}-${e.mine}`} e={e} today={today} />)
                )}
              </div>
            </section>
          ))}
          <p className="faint" style={{ margin: '16px 6px 0' }}>
            {total} {total === 1 ? 'release' : 'releases'} · checked {checkedAt ? formatChecked(checkedAt) : 'Unknown'}. Dates come from TMDB's digital release data, which is often incomplete for Indian films. Missing movies may still be announced elsewhere; open a movie to add a date you found.
          </p>
        </>
      )}
    </>
  );
}

function CalRow({ e, today }: { e: CalEntry; today: string }) {
  const past = e.date < today;
  return (
    <a className="item" href={href.movie(e.id)}>
      <Poster path={e.poster} size="w92" className="thumb" alt="" />
      <div style={{ minWidth: 0 }}>
        <div className="title">{e.title}</div>
        <div className="sub">
          {new Date(e.date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · {countryName(e.country)}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
          {e.mine && <span className="pill">added by me</span>}
          {e.streamingIn.length > 0 ? (
            <span className="pill green">Streaming in India: {e.streamingIn.slice(0, 2).join(', ')}</span>
          ) : e.note ? (
            <span className={`pill ${past ? '' : 'amber'}`}>{e.note}</span>
          ) : (
            !e.mine && <span className="pill">Platform: Unknown</span>
          )}
        </div>
      </div>
      <Icon.chevron className="chev" />
    </a>
  );
}

function Awaiting({ list }: { list: AwaitEntry[] }) {
  if (!list.length) return null;
  return (
    <details className="glass card more" style={{ marginTop: 4 }}>
      <summary>
        <span>
          Waiting for an OTT date <span className="pill" style={{ marginLeft: 6 }}>{list.length}</span>
        </span>
        <Icon.down className="chev" />
      </summary>
      <p className="faint" style={{ margin: '6px 0 4px' }}>
        Released in the last {Math.round(RECENT_DAYS / 7)} weeks, not streaming in India yet, and no OTT date in our data. News sites often report dates first: search, then open the movie to add the date you found.
      </p>
      {list.map((a) => (
        <div key={a.id} className="offer">
          <a href={href.movie(a.id)} style={{ flex: 'none' }}>
            <Poster path={a.poster} size="w92" className="thumb" alt="" />
          </a>
          <a href={href.movie(a.id)} style={{ textDecoration: 'none', minWidth: 0 }}>
            <div className="name">{a.title}</div>
            <div className="faint">
              {a.releasedIn ? 'In theatres in India' : 'Released'} {formatDate(a.released)}
            </div>
          </a>
          <a className="btn small" href={webSearchUrl(a.title, a.released.slice(0, 4))} target="_blank" rel="noreferrer">
            Search
          </a>
        </div>
      ))}
    </details>
  );
}
