import { useEffect, useRef, useState } from 'react';
import { CAL_LANGUAGES, DAYS_AHEAD, DAYS_BACK, MAX_DAYS, RECENT_DAYS, STEP_DAYS, calendarRange, groupByWeek, loadCalendar, mergeManual, withoutManual, type AwaitEntry, type CalEntry } from '../lib/ottCalendar';
import { webSearchUrl } from '../lib/links';
import { describeError } from '../lib/errors';
import { countryName } from '../lib/providers';
import { formatChecked, formatDate, todayISO } from '../lib/release';
import { href } from '../lib/router';
import { Icon, Poster, Spinner } from '../components/ui';
import { WatchButton } from '../components/WatchButton';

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
  const [back, setBack] = useState(DAYS_BACK);
  const [ahead, setAhead] = useState(DAYS_AHEAD);
  const [extending, setExtending] = useState<'earlier' | 'later' | null>(null);
  const seq = useRef(0);
  const today = todayISO();
  const { from, to } = calendarRange(today, back, ahead);

  const load = async (force = false, range = { back, ahead }, keep = false) => {
    const my = ++seq.current;
    setError(null);
    if (!keep) setEntries(null);
    try {
      const r = await loadCalendar(lang, today, {
        force,
        back: range.back,
        ahead: range.ahead,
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
      if (my === seq.current) {
        setProgress(null);
        setExtending(null);
      }
    }
  };

  const extend = (dir: 'earlier' | 'later') => {
    const range = dir === 'earlier' ? { back: Math.min(MAX_DAYS, back + STEP_DAYS), ahead } : { back, ahead: Math.min(MAX_DAYS, ahead + STEP_DAYS) };
    setBack(range.back);
    setAhead(range.ahead);
    setExtending(dir);
    load(false, range, true);
  };

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
    setEntries(null);
    setBack(DAYS_BACK);
    setAhead(DAYS_AHEAD);
    load(false, { back: DAYS_BACK, ahead: DAYS_AHEAD });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const weeks = entries ? groupByWeek(mergeManual(entries, lang, from, to), from, to, today) : [];
  const total = weeks.reduce((n, w) => n + w.entries.length, 0);
  // Movies listed on more than one date (for example TMDB and a news report disagree).
  const differing = (() => {
    const dates = new Map<number, Set<string>>();
    for (const w of weeks) for (const e of w.entries) if (e.id > 0) dates.set(e.id, (dates.get(e.id) ?? new Set()).add(e.date));
    return new Set([...dates].filter(([, d]) => d.size > 1).map(([id]) => id));
  })();
  const langName = CAL_LANGUAGES.find((l) => l.code === lang)?.name ?? lang;

  return (
    <>
      <div className="spread">
        <h1 className="screen-title">OTT calendar</h1>
        <button className="btn small" onClick={() => load(true, { back, ahead }, true)} disabled={!!progress}>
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
          {back < MAX_DAYS && (
            <button className="btn block ghost" style={{ marginTop: 8 }} onClick={() => extend('earlier')} disabled={!!extending}>
              {extending === 'earlier' ? (progress ?? 'Loading…') : `Show ${STEP_DAYS / 7} earlier weeks`}
            </button>
          )}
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
                  w.entries.map((e) => <CalRow key={`${e.id}-${e.title}-${e.date}-${e.country}-${e.mine}`} e={e} today={today} differs={differing.has(e.id)} />)
                )}
              </div>
            </section>
          ))}
          {ahead < MAX_DAYS && (
            <button className="btn block ghost" style={{ marginTop: 14 }} onClick={() => extend('later')} disabled={!!extending}>
              {extending === 'later' ? (progress ?? 'Loading…') : `Show ${STEP_DAYS / 7} later weeks`}
            </button>
          )}
          <p className="faint" style={{ margin: '16px 6px 0' }}>
            {total} {total === 1 ? 'release' : 'releases'} · checked {checkedAt ? formatChecked(checkedAt) : 'Unknown'}. Dates come from TMDB, from platform announcements and news reports collected twice a week (labelled, with sources), and from dates you added. News dates can change; check the source.
          </p>
        </>
      )}
    </>
  );
}

function CalRow({ e, today, differs }: { e: CalEntry; today: string; differs: boolean }) {
  const past = e.date < today;
  const news = e.news ?? [];
  const official = news.some((n) => n.status === 'official');
  const platform = news[0]?.platform ?? e.note;
  const sources = news.flatMap((n) => n.sources).filter((s, i, all) => all.findIndex((x) => x.url === s.url) === i);
  const body = (
    <>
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
          ) : platform ? (
            <span className={`pill ${past ? '' : 'amber'}`}>{platform}</span>
          ) : (
            !e.mine && <span className="pill">Platform: Unknown</span>
          )}
          {news.length > 0 && <span className="pill">{official ? 'Officially announced' : 'From news'}{e.tmdb ? ' + TMDB' : ''}</span>}
          {news.length === 0 && e.tmdb && <span className="pill">TMDB</span>}
          {differs && <span className="pill red">Sources give different dates</span>}
        </div>
      </div>
    </>
  );
  return (
    <div>
      {e.id > 0 ? (
        <a className="item" href={href.movie(e.id)}>
          {body}
          <WatchButton id={e.id} title={e.title} />
        </a>
      ) : (
        <div className="item">{body}</div>
      )}
      {sources.length > 0 && (
        <div className="faint" style={{ padding: '0 10px 8px 74px', display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>
          {sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
              {s.name} ↗
            </a>
          ))}
        </div>
      )}
    </div>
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
          <WatchButton id={a.id} title={a.title} />
        </div>
      ))}
    </details>
  );
}
