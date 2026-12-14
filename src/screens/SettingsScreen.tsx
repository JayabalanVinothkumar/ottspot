import { useEffect, useState } from 'react';
import { clear } from 'idb-keyval';
import { loadSettings, saveSettings, type Theme } from '../lib/settings';
import { searchMulti } from '../lib/tmdb';
import { getImdbRating } from '../lib/omdb';
import { describeError } from '../lib/errors';
import { dropCache } from '../lib/cache';
import { clearRecent } from '../lib/recent';
import { Credit } from '../components/ui';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

let deferredInstall: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e as InstallEvent;
});

export function SettingsScreen() {
  const initial = loadSettings();
  const [tmdbKey, setTmdbKey] = useState(initial.tmdbKey);
  const [omdbKey, setOmdbKey] = useState(initial.omdbKey);
  const [theme, setTheme] = useState<Theme>(initial.theme);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err' | 'warn'; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [canInstall, setCanInstall] = useState(!!deferredInstall);

  useEffect(() => {
    const on = () => setCanInstall(true);
    window.addEventListener('beforeinstallprompt', on);
    return () => window.removeEventListener('beforeinstallprompt', on);
  }, []);

  const save = async () => {
    saveSettings({ tmdbKey: tmdbKey.trim(), omdbKey: omdbKey.trim(), theme });
    setBusy(true);
    const out: typeof msg = [];
    if (tmdbKey.trim()) {
      try {
        await searchMulti('Inception');
        out.push({ kind: 'ok', text: 'TMDB key works.' });
      } catch (e) {
        out.push({ kind: 'err', text: describeError(e) });
      }
    } else out.push({ kind: 'warn', text: 'Add a TMDB key. The app needs it to search.' });
    if (omdbKey.trim()) {
      try {
        await dropCache('omdb:tt1375666');
        await getImdbRating('tt1375666');
        out.push({ kind: 'ok', text: 'OMDb key works.' });
      } catch (e) {
        out.push({ kind: 'err', text: describeError(e) });
      }
    } else out.push({ kind: 'warn', text: 'No OMDb key: IMDb ratings will show as Unknown.' });
    setMsg(out);
    setBusy(false);
  };

  const changeTheme = (t: Theme) => {
    setTheme(t);
    saveSettings({ ...loadSettings(), theme: t });
  };

  const clearData = async () => {
    await clear();
    clearRecent();
    setMsg([{ kind: 'ok', text: 'Saved movie data cleared. Your keys, watchlist and own dates were kept.' }]);
  };

  return (
    <>
      <h1 className="screen-title">Settings</h1>

      <div className="section-title">API keys</div>
      <div className="glass card stack">
        <p className="faint" style={{ margin: 0 }}>
          Keys are stored only in this browser on this device. They are never part of the app's code or the GitHub repository.
        </p>
        <div>
          <label className="lbl" htmlFor="tmdb">TMDB API key or read access token</label>
          <input id="tmdb" className="field" type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={tmdbKey} onChange={(e) => setTmdbKey(e.target.value)} placeholder="Paste your TMDB key" />
        </div>
        <div>
          <label className="lbl" htmlFor="omdb">OMDb API key</label>
          <input id="omdb" className="field" type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={omdbKey} onChange={(e) => setOmdbKey(e.target.value)} placeholder="Paste your OMDb key" />
        </div>
        <label className="row faint" style={{ gap: 8 }}>
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show keys
        </label>
        <button className="btn primary block" onClick={save} disabled={busy}>{busy ? 'Checking keys…' : 'Save and check keys'}</button>
        {msg.map((m) => (
          <div key={m.text} className={`notice ${m.kind}`} style={{ margin: 0 }}>{m.text}</div>
        ))}
      </div>

      <div className="section-title">Get free keys</div>
      <div className="glass card stack" style={{ fontSize: 14 }}>
        <div>
          <strong>TMDB:</strong> create an account at themoviedb.org, then open Settings › API and request a developer key. Copy the "API Key" (or the longer "API Read Access Token").{' '}
          <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">Open TMDB API settings</a>
        </div>
        <div>
          <strong>OMDb:</strong> choose the free plan, enter your e-mail and click the activation link it sends you. The key arrives in the same e-mail.{' '}
          <a href="https://www.omdbapi.com/apikey.aspx" target="_blank" rel="noreferrer">Get an OMDb key</a>
        </div>
      </div>

      <div className="section-title">Look</div>
      <div className="glass card">
        <div className="chips">
          <button className={`chip ${theme === 'glass' ? 'on' : ''}`} onClick={() => changeTheme('glass')}>Glass</button>
          <button className={`chip ${theme === 'solid' ? 'on' : ''}`} onClick={() => changeTheme('solid')}>Solid dark</button>
        </div>
        <p className="faint" style={{ margin: '6px 0 0' }}>Solid dark turns off blur, which can help on older phones.</p>
      </div>

      <div className="section-title">App</div>
      <div className="glass card stack">
        {canInstall && (
          <button
            className="btn block"
            onClick={async () => {
              await deferredInstall?.prompt();
              deferredInstall = null;
              setCanInstall(false);
            }}
          >
            Install app
          </button>
        )}
        <button className="btn block ghost" onClick={clearData}>Clear saved movie data</button>
      </div>

      <Credit />
    </>
  );
}
