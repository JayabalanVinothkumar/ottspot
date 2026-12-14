// Fails the build if anything that looks like an API key is in the source or the built files.
// Your keys belong in the app's Settings screen only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const roots = ['src', 'public', 'index.html', 'vite.config.ts', 'dist'];
const skip = /(^|\/)(node_modules|\.git)(\/|$)|\.test\.ts$/;
const text = new Set(['.ts', '.tsx', '.js', '.mjs', '.html', '.css', '.json', '.webmanifest', '.md']);
const patterns = [
  { name: 'TMDB v4 read token', re: /eyJhbGciOiJIUzI1NiJ9\.[A-Za-z0-9_-]{20,}/ },
  { name: 'TMDB v3 key in a URL', re: /api_key=[0-9a-f]{32}/i },
  { name: 'OMDb key in a URL', re: /apikey=[0-9a-f]{8}\b/i },
  { name: 'hard-coded key value', re: /(tmdbKey|omdbKey|api_?key)\s*[:=]\s*['"][0-9a-zA-Z]{8,}['"]/i }
];

function* walk(p) {
  let st;
  try { st = statSync(p); } catch { return; }
  if (st.isDirectory()) for (const f of readdirSync(p)) yield* walk(join(p, f));
  else yield p;
}

let bad = 0;
for (const r of roots) {
  for (const f of walk(r)) {
    if (skip.test(f) || !text.has(extname(f))) continue;
    const s = readFileSync(f, 'utf8');
    for (const { name, re } of patterns) {
      if (re.test(s)) { console.error(`✗ ${name} found in ${f}`); bad++; }
    }
  }
}
if (bad) { console.error(`\n${bad} possible key(s) found. Remove them; keys go in the app's Settings screen.`); process.exit(1); }
console.log('✓ No API keys found in source or build output.');
