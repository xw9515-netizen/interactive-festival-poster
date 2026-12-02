// Looks up each artist on the poster in the iTunes Search API and saves their songs
// (30-second preview URL, title, cover art, Apple Music link) to <poster>/songs.json,
// so the page doesn't have to call Apple's search service from the visitor's browser.
import { readFileSync, writeFileSync } from 'node:fs';

const poster = process.argv[2] || 'coachella-2027';
const html = readFileSync(`${poster}/index.html`, 'utf8');
const days = Function(`return ${html.match(/const DAYS=(\[[\s\S]*?\n\]);/)[1]}`)();
const specials = [...html.matchAll(/<button class="act" data-n="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));
const names = [...new Set([...days.flatMap(d => [d.head, ...d.a, ...d.b, ...d.c]), ...specials])];

const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'interactive-festival-poster' } });
    if (r.ok) return r.json();
    await sleep(5000 * (i + 1));
  }
  throw new Error('failed ' + url);
}

const out = {};
for (const n of names) {
  const term = n.split(/ x | and | — /)[0].replace(/^the /i, '');
  const want = norm(term);
  try {
    const s = await get(`https://itunes.apple.com/search?media=music&entity=musicArtist&limit=10&country=US&term=${encodeURIComponent(term)}`);
    await sleep(3200);
    const a = (s.results || []).find(r => norm(r.artistName || '') === want) || (s.results || []).find(r => norm(r.artistName || '').includes(want));
    if (!a) { console.log('no artist:', n); continue; }
    const l = await get(`https://itunes.apple.com/lookup?entity=song&limit=40&country=US&id=${a.artistId}`);
    await sleep(3200);
    const seen = new Set();
    out[n] = (l.results || [])
      .filter(r => r.wrapperType === 'track' && r.previewUrl)
      .filter(r => { const k = norm((r.trackName || '').replace(/\s*[\(\[].*$/, '')); if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, 12)
      .map(r => ({ url: r.previewUrl, track: r.trackName, art: (r.artworkUrl100 || '').replace('100x100bb', '300x300bb'), link: r.trackViewUrl, album: r.collectionName }));
    console.log(n, out[n].length);
  } catch (e) { console.log('error:', n, e.message); }
}
writeFileSync(`${poster}/songs.json`, JSON.stringify({ updated: new Date().toISOString(), songs: out }));
console.log('saved', Object.keys(out).length, 'of', names.length);
