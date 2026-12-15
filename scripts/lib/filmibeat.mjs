// Reads FilmiBeat's weekly "new OTT releases" lists. Each film there has a heading and a line like
// "OTT Release: Netflix - December 18, 2026". Rules only: platform and an exact day are required.
import { dateIn, platformOf } from './ottHeadlines.mjs';

export const FILMIBEAT_PAGES = [
  { language: 'ta', url: 'https://www.filmibeat.com/top-listing/new-ott-releases-this-week-in-tamil-2025-netflix-aha-prime-video-sunnxt-zee5-hotstar-and-sonyliv-5-1080.html' },
  { language: 'te', url: 'https://www.filmibeat.com/top-listing/new-ott-releases-this-week-in-telugu-2025-aha-prime-video-netflix-zee5-hotstar-sunnxt-and-sonyliv-6-1079.html' },
  { language: 'ml', url: 'https://www.filmibeat.com/top-listing/new-ott-release-movies-in-malayalam-this-week-4-1087.html' }
];

function decode(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#8217;|&rsquo;/g, '’')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** HTML to lines, keeping headings ("H: ...") and image alt texts ("ALT: ...") so titles survive. */
export function htmlToLines(html) {
  const body = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<img\b[^>]*\balt\s*=\s*"([^"]*)"[^>]*>/gi, (_, a) => `\nALT: ${a}\n`)
    .replace(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi, (_, h) => `\nH: ${h.replace(/<[^>]+>/g, ' ')}\n`)
    .replace(/<(?:br|\/p|\/div|\/li|\/section|\/article|p\b[^>]*|div\b[^>]*|li\b[^>]*)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decode(body)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const RELEASE_LINE = /^OTT\s+Release(?:\s+Date)?\s*[:\-–]\s*(.+)$/i;
const ALT_TITLE = /.*(?:this\s+week|sonyliv|2026|2025)\s*-\s*(.+)$/i;

function cleanTitle(t) {
  return t.replace(/\s*\((?:netflix|prime video|jiohotstar|zee5|sonyliv|sun nxt|aha|manorama ?max)\)\s*$/i, '').trim();
}

/** Entries { title, date, platform } from one list page. Lines without one platform and one exact day are skipped. */
export function parseFilmibeat(html, published = new Date()) {
  const lines = htmlToLines(html);
  const out = [];
  let lastHeading = null;
  let lastAlt = null;
  for (const line of lines) {
    if (line.startsWith('H: ')) {
      const h = line.slice(3).trim();
      if (h && h.length <= 60 && !/ott releases?|this week|faq|frequently|related|latest|trending/i.test(h)) lastHeading = h;
      continue;
    }
    if (line.startsWith('ALT: ')) {
      const m = line.slice(5).match(ALT_TITLE);
      if (m) lastAlt = m[1].trim();
      continue;
    }
    const r = line.match(RELEASE_LINE);
    if (!r) continue;
    const platform = platformOf(r[1]);
    const date = dateIn(r[1], published);
    const title = cleanTitle(lastHeading ?? lastAlt ?? '');
    if (platform && date && title && title.split(/\s+/).length <= 8) out.push({ title, date, platform });
    lastHeading = null;
    lastAlt = null;
  }
  return out;
}
