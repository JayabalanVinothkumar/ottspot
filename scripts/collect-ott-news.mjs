// Collects Indian OTT release dates from Google News RSS headlines and updates public/data/ott-news.json.
// Run by .github/workflows/ott-news.yml twice a week. No AI and no API keys: rules in scripts/lib/ottHeadlines.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseHeadline, slug, titleKey, LANGUAGES } from './lib/ottHeadlines.mjs';
import { FILMIBEAT_PAGES, parseFilmibeat } from './lib/filmibeat.mjs';

const FILE = 'public/data/ott-news.json';
const DAY = 864e5;
const now = new Date();
const today = now.toISOString().slice(0, 10);
const shift = (n) => new Date(now.getTime() + n * DAY).toISOString().slice(0, 10);
const FROM = shift(-14);
const TO = shift(60);
const KEEP_AFTER = shift(-120);

const queries = (name) => [
  `${name} OTT release date when:14d`,
  `${name} movie stream Netflix OR "Prime Video" OR JioHotstar OR ZEE5 OR SonyLIV OR "Sun NXT" OR Aha when:14d`,
  `${name} film digital premiere OTT when:14d`
];

function decode(s) {
  return s
    .replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();
}

export function parseRss(xml) {
  const items = [];
  for (const block of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const get = (tag) => decode(block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] ?? '');
    const title = get('title');
    const link = get('link');
    const pub = new Date(get('pubDate'));
    const source = get('source') || 'News';
    if (title && link.startsWith('https://') && !Number.isNaN(pub.getTime())) items.push({ title, link, pub, source });
  }
  return items;
}

async function fetchRss(q) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'ottspot-news-collector (github.com/JayabalanVinothkumar/ottspot)' } });
      if (res.ok) return parseRss(await res.text());
      console.warn(`  ${q}: HTTP ${res.status}`);
    } catch (e) {
      console.warn(`  ${q}: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 10000));
  }
  return [];
}

/**
 * One entry per movie title: the most-reported date and platform win (ties go to the newest headline).
 * Language: one a headline names beats the language of the search that found it.
 * The app checks every entry against TMDB, which has the final say on the movie and its language.
 */
export function combine(hits) {
  const groups = new Map();
  for (const h of hits) {
    const k = titleKey('x', h.title);
    groups.set(k, [...(groups.get(k) ?? []), h]);
  }
  const out = [];
  for (const list of groups.values()) {
    list.sort((a, b) => b.pub - a.pub);
    const vote = (field) => {
      const count = new Map();
      for (const h of list) count.set(h[field], (count.get(h[field]) ?? 0) + 1);
      const best = Math.max(...count.values());
      return list.find((h) => count.get(h[field]) === best)[field];
    };
    const named = list.filter((h) => h.languageNamed);
    const language = (named.length ? named : list).reduce((acc, h) => ((acc[h.language] = (acc[h.language] ?? 0) + 1), acc), {});
    const lang = Object.entries(language).sort((a, b) => b[1] - a[1])[0][0];
    const date = vote('date');
    const platform = vote('platform');
    const agree = list.filter((h) => h.date === date && h.platform === platform);
    const sources = [];
    for (const h of agree) {
      if (sources.some((s) => s.name === h.source)) continue;
      sources.push({ name: h.source, url: h.link });
      if (sources.length === 3) break;
    }
    const dates = [...new Set(list.map((h) => h.date))];
    out.push({ title: agree[0].title, language: lang, date, platform, sources, disagree: dates.length > 1 ? dates : null });
  }
  return out;
}

export function mergeIntoFile(file, found, checkedAt, keepAfter) {
  const items = file.items.filter((i) => i.date >= keepAfter).map((i) => ({ ...i }));
  const stats = { added: 0, updated: 0, removed: file.items.length - items.length };
  for (const f of found) {
    const existing = items.find((i) => titleKey('x', i.title) === titleKey('x', f.title));
    if (existing) {
      const changed = existing.date !== f.date || existing.platform !== f.platform;
      const urls = new Set(existing.sources.map((s) => s.url));
      const sources = [...existing.sources, ...f.sources.filter((s) => !urls.has(s.url))].slice(-3);
      Object.assign(existing, { date: f.date, platform: f.platform, sources, checkedAt });
      if (changed) stats.updated++;
      continue;
    }
    items.push({
      id: `${f.language}-${slug(f.title)}-${slug(f.platform)}`,
      title: f.title,
      language: f.language,
      year: null,
      tmdbId: null,
      date: f.date,
      platform: f.platform,
      country: 'IN',
      status: 'reported',
      sources: f.sources,
      checkedAt
    });
    stats.added++;
  }
  // ids must stay unique
  const seen = new Set();
  for (const i of items) {
    let id = i.id;
    for (let n = 2; seen.has(id); n++) id = `${i.id}-${n}`;
    i.id = id;
    seen.add(id);
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return { items, stats };
}

async function main() {
  const file = JSON.parse(readFileSync(FILE, 'utf8'));
  const hits = [];
  let fetched = 0;
  for (const [code, name] of Object.entries(LANGUAGES)) {
    for (const q of queries(name)) {
      const items = await fetchRss(q);
      fetched += items.length;
      for (const it of items) {
        const p = parseHeadline(it.title, it.pub, code);
        if (p && p.date >= FROM && p.date <= TO) hits.push({ ...p, pub: it.pub, link: it.link, source: it.source });
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  console.log(`Read ${fetched} headlines, ${hits.length} usable.`);

  // FilmiBeat's weekly lists: one structured "OTT Release: platform - date" line per film.
  let listed = 0;
  for (const page of FILMIBEAT_PAGES) {
    try {
      const res = await fetch(page.url, { headers: { 'user-agent': 'Mozilla/5.0 (ottspot news collector; personal use)' } });
      if (!res.ok) {
        console.warn(`  FilmiBeat ${page.language}: HTTP ${res.status}`);
        continue;
      }
      const html = await res.text();
      const entries = parseFilmibeat(html, now);
      const inWindow = entries.filter((e) => e.date >= FROM && e.date <= TO);
      console.log(`  FilmiBeat ${LANGUAGES[page.language]}: ${entries.length} entries, ${inWindow.length} in the window`);
      if (entries.length === 0) {
        const at = html.search(/OTT\s+Release/i);
        console.log(`  (no entries parsed; page excerpt for checking the rules: ${JSON.stringify(html.slice(Math.max(0, at - 1200), at + 300))})`);
      }
      for (const e of inWindow) {
        hits.push({ ...e, language: page.language, languageNamed: false, pub: now, link: page.url, source: 'FilmiBeat' });
        listed++;
      }
    } catch (e) {
      console.warn(`  FilmiBeat ${page.language}: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  fetched += listed;
  if (fetched === 0) {
    console.error('No headlines could be read; leaving the file unchanged.');
    process.exit(1);
  }
  const found = combine(hits);
  for (const f of found) {
    console.log(`  ${LANGUAGES[f.language]}: ${f.title} — ${f.date} — ${f.platform}${f.disagree ? ` (headlines disagree: ${f.disagree.join(', ')})` : ''}`);
  }
  const { items, stats } = mergeIntoFile(file, found, today, KEEP_AFTER);
  const changed = JSON.stringify(items) !== JSON.stringify(file.items);
  console.log(`${stats.added} added, ${stats.updated} updated, ${stats.removed} removed.`);
  if (!changed) {
    console.log('No changes.');
    return;
  }
  writeFileSync(FILE, JSON.stringify({ updatedAt: now.toISOString().replace(/\.\d+Z$/, 'Z'), items }, null, 2) + '\n');
  if (process.env.GITHUB_OUTPUT) {
    writeFileSync(process.env.GITHUB_OUTPUT, `summary=${stats.added} added, ${stats.updated} updated, ${stats.removed} removed\n`, { flag: 'a' });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
