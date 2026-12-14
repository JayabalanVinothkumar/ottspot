// Checks public/data/ott-news.json, the OTT dates collected from platform announcements and news.
// Run in CI and by the scheduled update task before every push.
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'public/data/ott-news.json';
const LANGS = new Set(['ta', 'ml', 'te', 'hi']);
const errors = [];
let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`✗ ${file} is not valid JSON: ${e.message}`);
  process.exit(1);
}

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
if (data.updatedAt !== null && (typeof data.updatedAt !== 'string' || Number.isNaN(Date.parse(data.updatedAt)))) errors.push('updatedAt must be an ISO timestamp or null');
if (!Array.isArray(data.items)) errors.push('items must be an array');

const ids = new Set();
for (const [i, it] of (data.items ?? []).entries()) {
  const at = `items[${i}] (${it?.title ?? '?'})`;
  if (typeof it.id !== 'string' || !/^[a-z0-9-]+$/.test(it.id)) errors.push(`${at}: id must be lowercase letters, digits and dashes`);
  else if (ids.has(it.id)) errors.push(`${at}: duplicate id ${it.id}`);
  ids.add(it.id);
  if (typeof it.title !== 'string' || !it.title.trim()) errors.push(`${at}: title is required`);
  if (!LANGS.has(it.language)) errors.push(`${at}: language must be one of ta, ml, te, hi`);
  if (!isDate(it.date)) errors.push(`${at}: date must be YYYY-MM-DD`);
  if (typeof it.platform !== 'string' || !it.platform.trim()) errors.push(`${at}: platform is required`);
  if (!['official', 'reported'].includes(it.status)) errors.push(`${at}: status must be "official" or "reported"`);
  if (it.country !== undefined && !/^[A-Z]{2}$/.test(it.country)) errors.push(`${at}: country must be a 2-letter code`);
  if (it.year !== undefined && it.year !== null && !Number.isInteger(it.year)) errors.push(`${at}: year must be a whole number or null`);
  if (it.tmdbId !== undefined && it.tmdbId !== null && !Number.isInteger(it.tmdbId)) errors.push(`${at}: tmdbId must be a whole number or null`);
  if (!Array.isArray(it.sources) || it.sources.length === 0) errors.push(`${at}: at least one source is required`);
  else for (const s of it.sources) {
    if (typeof s.url !== 'string' || !/^https:\/\//.test(s.url)) errors.push(`${at}: every source needs an https url`);
    if (typeof s.name !== 'string' || !s.name.trim()) errors.push(`${at}: every source needs a name`);
  }
  if (!isDate(it.checkedAt)) errors.push(`${at}: checkedAt must be YYYY-MM-DD`);
}

if (errors.length) {
  console.error(errors.map((e) => `✗ ${e}`).join('\n'));
  process.exit(1);
}
console.log(`✓ ${file}: ${data.items.length} item(s) valid`);
