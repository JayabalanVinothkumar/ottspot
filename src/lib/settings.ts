// API keys and preferences live only in this browser's localStorage.
// Nothing here is ever bundled into the code or sent anywhere except to TMDB / OMDb.

export type Theme = 'glass' | 'solid';

export interface Settings {
  tmdbKey: string;
  omdbKey: string;
  theme: Theme;
}

const KEY = 'ottspot.settings';

function safeGet(): Partial<Settings> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Partial<Settings>) : {};
  } catch {
    return {};
  }
}

export function loadSettings(): Settings {
  const s = safeGet();
  return {
    tmdbKey: (s.tmdbKey ?? '').trim(),
    omdbKey: (s.omdbKey ?? '').trim(),
    theme: s.theme === 'solid' ? 'solid' : 'glass'
  };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: settings stay in memory for this session */
  }
  window.dispatchEvent(new Event('ottspot:settings'));
}
