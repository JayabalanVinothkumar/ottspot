// Rules for reading OTT release dates out of news headlines. No AI: plain pattern matching.
// A headline counts only when it names one movie, one streaming platform and an exact day.

// Streaming platforms as Indian headlines write them, mapped to one display name.
// This is a parsing vocabulary, not a list of where films are available: availability always comes from TMDB.
const PLATFORMS = [
  ['Netflix', /\bnetflix\b/i],
  ['Prime Video', /\b(?:amazon\s+)?prime\s*video\b|\bamazon\s+prime\b/i],
  ['JioHotstar', /\bjio\s*hotstar\b|\bdisney\+?\s*hotstar\b|\bhotstar\b/i],
  ['ZEE5', /\bzee\s*5\b/i],
  ['SonyLIV', /\bsony\s*liv\b/i],
  ['Sun NXT', /\bsun\s*nxt\b/i],
  ['Aha', /\baha(?:\s+video)?\b(?!\s*moment)/i],
  ['ETV Win', /\betv\s*win\b/i],
  ['Manorama Max', /\bmanorama\s*max\b/i],
  ['Lionsgate Play', /\blionsgate\s*play\b/i],
  ['Simply South', /\bsimply\s*south\b/i],
  ['Tentkotta', /\btentkotta\b/i],
  ['Chaupal', /\bchaupal\b/i],
  ['MX Player', /\bmx\s*player\b/i],
  ['Saina Play', /\bsaina\s*play\b/i],
  ['Apple TV', /\bapple\s*tv\b/i]
];

const LANGUAGES = { ta: 'Tamil', ml: 'Malayalam', te: 'Telugu', hi: 'Hindi' };
const LANG_WORDS = [
  ['ta', /\btamil\b/i],
  ['ml', /\bmalayalam\b/i],
  ['te', /\btelugu\b/i],
  ['hi', /\bhindi\b|\bbollywood\b/i]
];

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const DATE_MD = new RegExp(`\\b${MON}\\.?\\s+${DAY}\\b(?:,?\\s+(20\\d\\d))?`, 'i');
const DATE_DM = new RegExp(`\\b${DAY}\\s+${MON}\\b\\.?(?:,?\\s+(20\\d\\d))?`, 'i');

// Headlines about lists, series or shows, or that give no fixed day, are ignored.
const REJECT = [
  /\bott releases\b/i,
  /\breleases? this (?:week|weekend|month)\b/i,
  /\bnew (?:movies|films|releases)\b/i,
  /\b(?:top|best)\s+\d+\b|\b\d+\s+(?:new\s+)?(?:movies|films|titles|shows)\b/i,
  /\bseason\s*\d|\bseries\b|\bepisode|\bweb ?show\b|\breality show\b|\bbigg boss\b|\bdocu-?series\b/i,
  /\bfact[\s-]*check\b|\bexplained\b|\bvs\.?\b/i,
  /\bbox office\b|\bcollection\b|\breview\b|\btrailer\b|\bteaser\b/i,
];

export function platformOf(text) {
  const hits = PLATFORMS.filter(([, re]) => re.test(text)).map(([name]) => name);
  const unique = [...new Set(hits)];
  return unique.length === 1 ? unique[0] : null; // several platforms: can't tell which one is meant
}

export function languageIn(text) {
  const hits = LANG_WORDS.filter(([, re]) => re.test(text)).map(([code]) => code);
  return hits.length === 1 ? hits[0] : null;
}

function monthIndex(m) {
  const i = MONTHS.findIndex((full) => full.startsWith(m.toLowerCase().slice(0, 3)));
  return i;
}

function iso(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** The single exact day a headline names, resolved against the date it was published. */
export function dateIn(text, published) {
  const found = [];
  for (const re of [DATE_MD, DATE_DM]) {
    const g = new RegExp(re.source, 'gi');
    let m;
    while ((m = g.exec(text))) {
      const [month, day] = re === DATE_MD ? [m[1], m[2]] : [m[2], m[1]];
      const mi = monthIndex(month);
      const d = Number(day);
      if (mi < 0 || d < 1 || d > 31) continue;
      let year = m[3] ? Number(m[3]) : published.getUTCFullYear();
      if (!m[3]) {
        // "January 9" in a December headline means next year.
        const candidate = Date.UTC(year, mi, d);
        if (candidate < published.getTime() - 60 * 864e5) year += 1;
      }
      const date = new Date(Date.UTC(year, mi, d));
      if (date.getUTCMonth() !== mi) continue; // e.g. February 30
      found.push(iso(year, mi, d));
    }
  }
  const unique = [...new Set(found)];
  return unique.length === 1 ? unique[0] : null;
}

const NAME = "[A-Z][\\w.\\-]*(?:\\s+[A-Z][\\w.\\-]*){0,2}";
const POSSESSIVE = new RegExp(`^(?:${NAME}(?:,\\s*|\\s+(?:and|&)\\s+)){0,3}${NAME}['’]s\\s+(?=\\S)`);
const DESCRIPTOR = /^(?:(?:tamil|telugu|malayalam|hindi|kannada|bollywood|tollywood|kollywood|mollywood)\s+)?(?:(?:romantic|action|crime|horror|family|comedy|thriller|drama|mystery|period|sports|political|police|psychological|children['’]s|courtroom|spy|survival|investigative|fantasy)\s+){0,3}(?:comedy|drama|thriller|film|movie|flick|entertainer|actioner|blockbuster|hit)\s+/i;

function cleanTitle(raw) {
  let t = raw.trim().replace(/^(?:ott\s+(?:buzz|update|news)|exclusive|breaking|confirmed)\s*[:\-–|]\s*/i, '');
  const quoted = t.match(/['‘’"“”]([^'‘’"“”]{2,60})['‘’"“”]/);
  if (quoted) return quoted[1].trim();
  t = t.replace(POSSESSIVE, '');
  t = t.replace(DESCRIPTOR, '');
  t = t.replace(/\s+(?:premieres?|streams?|streaming|arrives?|releases?|lands?|debuts?|drops?)\b.*$/i, '');
  t = t.replace(/\s+(?:is|are|now|reportedly|likely|expected|tentatively|finally|officially)(?:\s+(?:is|are|now|reportedly|likely|expected|tentatively|finally|officially))*$/i, '');
  t = t.replace(/\s+(?:movie|film)$/i, '');
  return t.replace(/^[\s'"‘’“”]+|[\s'"‘’“”,:.\-–]+$/g, '').trim();
}

const TITLE_PATTERNS = [
  /^(.+?)\s+ott\s+(?:release\s+)?(?:date|release|premiere|debut|streaming|update)\b/i,
  /^(.+?)\s+(?:is\s+)?(?:all\s+)?(?:set|ready|gearing up)\s+(?:to|for)\s+(?:stream|premiere|release|its|digital|ott|arrive|land)\b/i,
  /^(.+?)\s+(?:to|will)\s+(?:stream|premiere|arrive|land|release|debut|drop|hit)\b/i,
  /^(.+?)\s+(?:eyes|gets|locks|fixes|confirms|bags|finalises|finalizes|lands|heads to|set for|gearing up for)\s+(?:an?\s+|its\s+)?(?:\w+\s+\d|\d|ott|digital|netflix|prime|jio|zee|sony|sun|aha|streaming|premiere|release)/i,
  /^(.+?)\s+(?:streams|premieres|arrives|lands|drops|debuts)\s+(?:on|from)\b/i,
  /^(.+?)\s+(?:now\s+)?(?:streaming|premiering)\s+(?:on|from)\b/i,
  /^(.+?)\s+(?:on|lands on|heads to|coming to)\s+(?:netflix|prime video|amazon prime|jio\s*hotstar|zee\s*5|sony\s*liv|sun\s*nxt|aha|etv win|manorama max)\b/i
];

export function titleIn(headline) {
  const h = headline.replace(/\s+-\s+[^-]+$/, ''); // Google News adds " - Source name"
  for (const re of TITLE_PATTERNS) {
    const m = h.match(re);
    if (!m) continue;
    const t = cleanTitle(m[1]);
    const words = t.split(/\s+/).filter(Boolean);
    if (!t || words.length > 7 || t.length < 2) continue;
    if (/\b(?:ott|releases|this week|movies|films|list|watch)\b/i.test(t)) continue;
    if (DATE_MD.test(t) || DATE_DM.test(t) || /\b20\d\d\b/.test(t)) continue;
    if (/^(?:netflix|prime video|jiohotstar|zee5|sonyliv|sun nxt|aha)$/i.test(t)) continue;
    return t;
  }
  return null;
}

/**
 * Reads one headline. Returns { title, date, platform, language } or null when any part is missing or ambiguous.
 * `queryLang` is the language the search was for; a different language named in the headline wins.
 */
export function parseHeadline(headline, published, queryLang) {
  const h = headline.replace(/\s+-\s+[^-]+$/, '');
  if (REJECT.some((re) => re.test(h))) return null;
  const platform = platformOf(h);
  if (!platform) return null;
  const date = dateIn(h, published);
  if (!date) return null;
  const title = titleIn(headline);
  if (!title) return null;
  const named = languageIn(h);
  const language = named ?? queryLang;
  if (!LANGUAGES[language]) return null;
  return { title, date, platform, language, languageNamed: !!named };
}

export function slug(s) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function titleKey(language, title) {
  return `${language}:${slug(title).replace(/-/g, '')}`;
}

export { LANGUAGES };
