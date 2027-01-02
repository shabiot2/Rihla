#!/usr/bin/env node
/* pack_map.js — the map's tiles and its two name books (osm_tiles.py and osm_land.py write them as JSON) packed small for the app.

     node build/pack_map.js JSON_DIR lite/map

   A file is: 2 | flags (1 = the tile knows its own coast) | how many names, how many bytes, the names (UTF-8, a line each, in the
   order they are first used) | the lines | the areas | the points. Each of the three is its count and then a row of numbers per
   property, every row with its length before it, so like stands next to like and the APK's own compression does far better:
     lines   class, name, sign, points, start, x moves, y moves — a class at a time, each piece near the end of the one before
     areas   class, name, rings, points, start, x moves, y moves
     points  class, name, place
   Numbers are varints, seven bits a byte; those that can be negative are folded (0, -1, 1, -2 …). A move is written as what it adds
   to half the move before it. A name is 0 for none, 1 for the next new one, or 1 + how many names back.
   Nothing is rounded: every point comes out where it was. lite/js/map.js reads them. */
'use strict';
const fs = require('fs'), path = require('path');
const [, , SRC, OUT] = process.argv;
if (!SRC || !OUT) { console.error('node build/pack_map.js JSON_DIR OUT_DIR'); process.exit(2); }

// names that only repeat what the sign already shows («مسجد» on a mosque, «قاع» over a flat): left out of the tiles
const PLAIN = new RegExp('^(?:قاع|محط[ةه](?: (?:ال)?(?:وقود|بنزين|محروقات))?|وقود|بنزين|مسجد(?: صغير)?|مصلى|جامع|صيدلي[ةه]|صراف(?: آلي| الي)?|بنك|مطعم|بقال[ةه]|تموينات|' +
    'شارع|طريق|درب|شعيب|وادي|جبل|نفود|رمل|تل|غار|كهف|بئر|بير|خزان(?: ماء)?|مخبز|قري[ةه]|مدرس[ةه]|ورش[ةه]|مزرع[ةه]|مقهى|كوفي|كافيه|مغسل[ةه]|سوق|فندق|استراح[ةه]|عياد[ةه]|' +
    '(?:my )?home|mosque|masjid|(?:gas |petrol |fuel )?station|well|pharmacy|coffee(?: shop)?|hotel|cafe|atm|wadi|supermarket|farm|clinic|street|road|service road|ramp|u|u-?turn|seasaend)$', 'i');
// on the map the names that matter most are placed first
const FIRST = { 73: 1, 86: 2, 76: 3, 74: 4, 85: 5, 96: 6, 82: 7, 90: 8, 95: 9, 93: 10, 83: 11, 80: 12, 78: 13, 84: 14, 81: 20, 87: 30, 88: 31, 89: 32, 91: 33, 94: 34, 97: 35, 92: 36 };

class Row {
  constructor() { this.b = Buffer.alloc(1024); this.n = 0; }
  byte(v) { if (this.n === this.b.length) { const c = Buffer.alloc(this.n * 2); this.b.copy(c); this.b = c; } this.b[this.n++] = v; }
  u(v) { if (!(v >= 0) || v > 0x0fffffff) throw new Error('number out of range: ' + v); while (v > 127) { this.byte(v & 127 | 128); v >>= 7; } this.byte(v); }
  s(v) { this.u(v < 0 ? -2 * v - 1 : 2 * v); }
  done() { return this.b.subarray(0, this.n); }
}
const half = (v) => (v / 2) | 0;

function pack(j, tile) {
  const names = [], seen = new Map(), no = (i) => i == null || i < 0 || !j.n[i] || (tile && PLAIN.test(j.n[i]));
  function name(row, i) {
    if (no(i)) { row.u(0); return; }
    const n = j.n[i].replace(/\s*\n\s*/g, ' ');
    if (!seen.has(n)) { seen.set(n, names.length); names.push(n); row.u(1); } else row.u(names.length - seen.get(n) + 1);
  }
  const out = new Row();
  const rows = (k) => Array.from({ length: k }, () => new Row());
  const put = (count, rs) => { out.u(count); rs.forEach((r) => { out.u(r.n); for (let i = 0; i < r.n; i++) out.byte(r.b[i]); }); };

  // ---- lines: from the end of a piece to the nearest start that is left, within a class and a sign ----
  const groups = new Map();
  (j.l || []).forEach((l) => { const k = l[0] * 4096 + l[2]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); });
  let px = 0, py = 0;
  const L = rows(7), end = (l) => { let x = l[3], y = l[4]; for (let i = 5; i < l.length; i += 2) { x += l[i]; y += l[i + 1]; } return [x, y]; };
  function line(l) {
    L[0].byte(l[0]); name(L[1], l[1]); L[2].u(l[2]); L[3].u((l.length - 3) / 2);
    L[4].s(l[3] - px); L[4].s(l[4] - py);
    for (let i = 5, a = 0, c = 0; i < l.length; i += 2) { L[5].s(l[i] - half(a)); L[6].s(l[i + 1] - half(c)); a = l[i]; c = l[i + 1]; }
    [px, py] = end(l);
  }
  [...groups.keys()].sort((a, b) => (b >> 12) - (a >> 12) || a - b).forEach((k) => {
    const ls = groups.get(k), S = 9, grid = new Map(), cell = (x, y) => (x >> S) * 65536 + (y >> S);
    ls.forEach((l, i) => { const c = cell(l[3], l[4]); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(i); });
    let left = ls.length;
    while (left) {
      const cx = px >> S, cy = py >> S;
      let best = null, bd = 1e18;
      for (let r = 0; r < 200 && (best === null || r <= 1 || (r - 1) * 512 < bd); r++) {
        for (let gx = cx - r; gx <= cx + r; gx++) {
          for (let gy = cy - r; gy <= cy + r; gy += Math.abs(gx - cx) === r ? 1 : Math.max(1, 2 * r)) {
            const c = grid.get(gx * 65536 + gy);
            if (c) c.forEach((i) => { const d = Math.abs(ls[i][3] - px) + Math.abs(ls[i][4] - py); if (d < bd) { bd = d; best = i; } });
          }
        }
      }
      if (best === null) best = [...grid.values()].find((c) => c.length)[0];
      const c = grid.get(cell(ls[best][3], ls[best][4])); c.splice(c.indexOf(best), 1); left--;
      line(ls[best]);
    }
  });

  // ---- areas, in their own order ----
  const A = rows(7); let ax = 0, ay = 0;
  (j.a || []).forEach((g) => {
    A[0].byte(g[0]); name(A[1], g[1]); A[2].u(g.length - 2);
    for (let q = 2; q < g.length; q++) {
      const r = g[q];
      A[3].u(r.length / 2); A[4].s(r[0] - ax); A[4].s(r[1] - ay); ax = r[0]; ay = r[1];
      for (let i = 2, a = 0, c = 0; i < r.length; i += 2) { A[5].s(r[i] - half(a)); A[6].s(r[i + 1] - half(c)); a = r[i]; c = r[i + 1]; }
    }
  });
  // ---- points ----
  const P = rows(3); let qx = 0, qy = 0;
  const ps = (j.p || []).map((p, i) => [p, i]);
  if (tile) ps.sort((a, b) => (FIRST[a[0][0]] || 50) - (FIRST[b[0][0]] || 50) || a[1] - b[1]);
  ps.forEach(([p]) => { P[0].byte(p[0]); name(P[1], p[1]); P[2].s(p[2] - qx); P[2].s(p[3] - qy); qx = p[2]; qy = p[3]; });

  put((j.l || []).length, L); put((j.a || []).length, A); put(ps.length, P);
  const head = new Row(), text = Buffer.from(names.join('\n'), 'utf8');
  head.byte(2); head.byte(j.w ? 1 : 0); head.u(names.length); head.u(text.length);
  return Buffer.concat([head.done(), text, out.done()]);
}
// a book of names: nearest neighbours together (Z order), so the places are small steps
function book(list, at) {
  const z = (x, y) => { let r = 0n; for (let b = 0n; b < 21n; b++) r |= ((BigInt(x) >> b) & 1n) << (2n * b) | ((BigInt(y) >> b) & 1n) << (2n * b + 1n); return r; };
  const all = list.map(at).map((p) => [p, z(p[1], p[2])]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).map((e) => e[0]), n = [], idx = new Map();
  return pack({ n: n, p: all.map(([c, x, y, t]) => { if (t && !idx.has(t)) { idx.set(t, n.length); n.push(t); } return [c, t ? idx.get(t) : -1, x, y]; }) }, false);
}

const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
let files = 0, before = 0, after = 0;
function write(rel, buf, was) { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); files++; before += was; after += buf.length; }
for (const lv of ['6', '8', '10']) {
  for (const x of fs.readdirSync(path.join(SRC, lv))) {
    for (const f of fs.readdirSync(path.join(SRC, lv, x))) {
      if (!f.endsWith('.json')) continue;
      const p = path.join(SRC, lv, x, f); write(path.join(lv, x, f.replace('.json', '.bin')), pack(read(p), true), fs.statSync(p).size);
    }
  }
}
// the districts of the cities (ksadis.js) are places to search for too, unless OpenStreetMap already has that name there
const names = read(path.join(SRC, 'search.json')), known = new Map();
names.forEach((e) => { if (e[1] >= 70 && e[1] <= 75) { if (!known.has(e[0])) known.set(e[0], []); known.get(e[0]).push(e); } });
const dis = new Function(fs.readFileSync(path.join(__dirname, '..', 'lite', 'js', 'ksadis.js'), 'utf8') + ';return KSADIS;')(), far = 4000 / (40075017 / 2 ** 21);
let more = 0;
dis.forEach(([n, x, y]) => {
  const at = [n, 75, Math.round(x / 16), Math.round(y / 16)], same = (known.get(n) || []).concat(known.get(n.replace(/^حي /, '')) || []);
  if (!same.some((e) => Math.hypot(e[2] - at[2], e[3] - at[3]) < far)) { names.push(at); more++; }
});
console.log('districts added to the names: %d of %d', more, dis.length);
write('search.bin', book(names, (e) => [e[1], e[2], e[3], e[0]]), fs.statSync(path.join(SRC, 'search.json')).size);
write('pois.bin', book(read(path.join(SRC, 'pois.json')), (e) => [e[0], e[1], e[2], e[3] || '']), fs.statSync(path.join(SRC, 'pois.json')).size);
console.log('%d files, %s MB of JSON -> %s MB', files, (before / 1e6).toFixed(1), (after / 1e6).toFixed(1));
