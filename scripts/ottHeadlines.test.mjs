import { describe, expect, it } from 'vitest';
import { parseHeadline, dateIn } from './lib/ottHeadlines.mjs';
import { combine, mergeIntoFile, parseRss } from './collect-ott-news.mjs';

const pub = new Date('2026-12-13T10:00:00Z');

describe('headline rules', () => {
  const cases = [
    ['OTT Buzz: Aakasamlo Oka Tara to Stream on Netflix from December 18 - 123telugu', 'te', { title: 'Aakasamlo Oka Tara', date: '2026-12-18', platform: 'Netflix', language: 'te' }],
    ["Malayalam Comedy 'Melcow Pondicherry' to premiere on JioHotstar on December 18 - MediaNews4U", 'ml', { title: 'Melcow Pondicherry', date: '2026-12-18', platform: 'JioHotstar', language: 'ml' }],
    ['Summer Holidays OTT Release Date: Sony LIV to Premiere Telugu Children’s Film on December 4 - Kerala TV', 'te', { title: 'Summer Holidays', date: '2026-12-04', platform: 'SonyLIV', language: 'te' }],
    ['Aakasamlo Oka Tara Set to Stream on Netflix from December 18, 2026 - Telugu Now', 'te', { title: 'Aakasamlo Oka Tara', date: '2026-12-18', platform: 'Netflix', language: 'te' }],
    ["Dulquer Salmaan's Aakasamlo Oka Tara to stream on Netflix from 18th December - X", 'te', { title: 'Aakasamlo Oka Tara', date: '2026-12-18', platform: 'Netflix', language: 'te' }],
    ['Raathiri OTT Release Date Confirmed – Horror Anthology Premieres on Aha on 27 November - Kerala TV', 'ta', { title: 'Raathiri', date: '2026-11-27', platform: 'Aha', language: 'ta' }],
    ['Sarvam Maya OTT release: Nivin Pauly film streams on JioHotstar from January 30 - X', 'ml', { title: 'Sarvam Maya', date: '2027-01-30', platform: 'JioHotstar', language: 'ml' }],
    ['Dhanush’s OM Eyes December 18 OTT Premiere on Netflix - X', 'ta', { title: 'OM', date: '2026-12-18', platform: 'Netflix' }],
    ["Dhanush, Mammootty's O.M: Operation Mole expected to stream on Netflix from December 18 - X", 'ta', { title: 'O.M: Operation Mole', date: '2026-12-18', platform: 'Netflix' }],
    ['Aakasamlo Oka Tara is expected to stream on Netflix from 18 December 2026 - EkSukoon', 'te', { title: 'Aakasamlo Oka Tara', date: '2026-12-18', platform: 'Netflix' }],
    ['Thudarum to premiere on JioHotstar on May 30 - X', 'ml', { title: 'Thudarum', date: '2027-05-30', platform: 'JioHotstar' }]
  ];
  for (const [h, lang, want] of cases) {
    it(h, () => expect(parseHeadline(h, pub, lang)).toMatchObject(want));
  }

  const rejected = [
    'New OTT Releases This Week in Tamil, Telugu, Hindi, Malayalam In Dec 4th Week - Full List - OneIndia',
    'Panchayat Season 5 to stream on Prime Video from December 3 - X',
    'Donga Naa Koduku OTT Release Date: When And Where To Watch Mouli Tanuj Prashanth And Sushmitha Shetty’s Film - FilmiBeat',
    'Aakasamlo Oka Tara box office collection day 20 - X',
    '6 Tamil, Telugu and Kannada OTT Releases to Watch This Week - Pinkvilla',
    'Film X to stream on Netflix and Prime Video on December 20 - X',
    'FACT CHECK: Ramayanas to stream on JioHotstar from December 17 - X'
  ];
  it('cuts trailing verbs and dates from titles', () => {
    expect(parseHeadline('Sathyavan Savithiri Premieres December 18 on ZEE5 - X', pub, 'ta')?.title).toBe('Sathyavan Savithiri');
  });
  for (const h of rejected) it(`rejects: ${h}`, () => expect(parseHeadline(h, pub, 'te')).toBeNull());

  it('only accepts one exact day', () => {
    expect(dateIn('streams from December 18 or December 25', pub)).toBeNull();
    expect(dateIn('in December', pub)).toBeNull();
    expect(dateIn('on February 30', pub)).toBeNull();
  });
});

describe('collecting', () => {
  it('reads Google News RSS items', () => {
    const xml = `<rss><channel><item><title>Aakasamlo Oka Tara to Stream on Netflix from December 18 - 123telugu.com</title><link>https://news.google.com/rss/articles/abc</link><pubDate>Sun, 13 Dec 2026 08:00:00 GMT</pubDate><source url="https://www.123telugu.com">123telugu.com</source></item></channel></rss>`;
    const [it] = parseRss(xml);
    expect(it.title).toContain('Aakasamlo');
    expect(it.source).toBe('123telugu.com');
  });

  it('votes on the date and keeps matching sources', () => {
    const h = (date, source, day) => ({ title: 'Aakasamlo Oka Tara', language: source === 'C' ? 'ml' : 'te', languageNamed: false, date, platform: 'Netflix', source, link: `https://x/${source}`, pub: new Date(`2026-12-${day}`) });
    const [c] = combine([h('2026-12-18', 'A', 10), h('2026-12-18', 'B', 11), h('2026-12-25', 'C', 12)]);
    expect(c.date).toBe('2026-12-18');
    expect(c.sources.map((s) => s.name)).toEqual(['B', 'A']);
    expect(c.disagree).toEqual(['2026-12-25', '2026-12-18']);
    expect(c.language).toBe('te');
  });

  it('updates existing items by title, adds new ones and drops old ones', () => {
    const file = {
      items: [
        { id: 'te-aakasamlo-oka-tara-netflix', title: 'Aakasamlo Oka Tara', language: 'te', year: 2026, tmdbId: null, date: '2026-12-18', platform: 'Netflix', country: 'IN', status: 'reported', sources: [{ name: 'A', url: 'https://a' }], checkedAt: '2026-12-01' },
        { id: 'ta-old-aha', title: 'Old', language: 'ta', date: '2026-07-01', platform: 'Aha', status: 'reported', sources: [{ name: 'A', url: 'https://a' }], checkedAt: '2026-07-01' }
      ]
    };
    const r = mergeIntoFile(file, [
      { title: 'Aakasamlo Oka Tara', language: 'te', date: '2026-12-19', platform: 'Netflix', sources: [{ name: 'B', url: 'https://b' }] },
      { title: 'New Film', language: 'ml', date: '2026-12-20', platform: 'Sun NXT', sources: [{ name: 'C', url: 'https://c' }] }
    ], '2026-12-14', '2026-08-16');
    expect(r.stats).toEqual({ added: 1, updated: 1, removed: 1 });
    expect(r.items.map((i) => `${i.id}@${i.date}`)).toEqual(['te-aakasamlo-oka-tara-netflix@2026-12-19', 'ml-new-film-sun-nxt@2026-12-20']);
    expect(r.items[0].sources).toHaveLength(2);
  });
});
