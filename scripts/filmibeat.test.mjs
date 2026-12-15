import { describe, expect, it } from 'vitest';
import { parseFilmibeat } from './lib/filmibeat.mjs';

// Shaped like FilmiBeat list entries (structure only; test fixture).
const html = `
<h1>New Ott Releases This Week In Tamil 2026 - Netflix, Aha, Prime Video, SunNxt, Zee5, JioHotstar, &amp; SonyLIV</h1>
<div class="slide"><img src="a.jpg" alt="New Ott Releases This Week In Tamil 2026 - Netflix, Aha, Prime Video, SunNxt, Zee5, JioHotstar, &amp; SonyLIV-OM - Operation Mole">
<h2>OM - Operation Mole</h2><p>Spy thriller with Dhanush and Mammootty.</p>
<p><strong>OTT Release:</strong> Netflix - December 18, 2026</p><p>Verdict: Too early.</p></div>
<div class="slide"><img alt="New Ott Releases This Week In Tamil 2026 - Netflix, Aha, Prime Video, SunNxt, Zee5, JioHotstar, &amp; SonyLIV-Black Gold">
<p>OTT Release: Sun NXT (Tamil), December 4, 2026</p></div>
<div class="slide"><h3>The Dark Heaven</h3><p>OTT Release: Prime Video, Simply South and Aha Tamil, October 30th</p></div>
<div class="slide"><h3>Mr &amp; Mrs Office</h3><p>OTT Release: JioHotstar, soon</p></div>`;

describe('FilmiBeat lists', () => {
  it('pairs each release line with its film and skips unclear ones', () => {
    expect(parseFilmibeat(html, new Date('2026-12-14T06:00:00Z'))).toEqual([
      { title: 'OM - Operation Mole', date: '2026-12-18', platform: 'Netflix' },
      { title: 'Black Gold', date: '2026-12-04', platform: 'Sun NXT' }
    ]);
  });
});
