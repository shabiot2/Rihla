/* map.js — خريطة البر of رحلة لايت: a map of Saudi Arabia that needs no internet: the Kingdom with its deserts,
   regions, highways, railways, airports, 4,580 cities and villages (js/ksamap.js) and, zoomed into a city, its
   districts (js/ksadis.js, loaded on demand); with the car, the recorded track, marked places and the way back.
   Canvas 2D, ES5, drawn only when something changes (weak head units). */
(function () {
  'use strict';
  var L = window.L, $ = L.$, each = L.each, on = L.on;
  var RAD = Math.PI / 180, Q = 131072, WORLD = 256 * Q;
  var M = L.map = {};
  var cv = $('mapCv'), cx = cv.getContext('2d'), box = $('mapBox');
  var W = 0, H = 0, PR = 1, D = null, isOpen = false, queued = false, disState = 0, mode = 'full', paused = false;
  var V = { x: 0, y: 0, z: 12, follow: true, rot: 0, up: L.load('mapUp', 0), fast: false, layer: L.load('mapLayer', 'map') };
  var wp = L.load('wp', []);

  function wx(lon) { return (lon + 180) / 360 * WORLD; }
  function wy(lat) {
    var s = Math.max(-0.9999, Math.min(0.9999, Math.sin(lat * RAD)));
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * WORLD;
  }
  function ilon(x) { return x / WORLD * 360 - 180; }
  function ilat(y) { var n = Math.PI - 2 * Math.PI * y / WORLD; return Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))) / RAD; }

  // ---------- data ----------
  function dec(a) {
    var n = a.length, p = new Int32Array(n), x = 0, y = 0, x0 = 2e9, y0 = 2e9, x1 = -2e9, y1 = -2e9;
    for (var i = 0; i < n; i += 2) {
      x += a[i]; y += a[i + 1]; p[i] = x; p[i + 1] = y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { p: p, b: [x0, y0, x1, y1] };
  }
  function bb(list) {
    var b = [2e9, 2e9, -2e9, -2e9];
    each(list, function (r) { b[0] = Math.min(b[0], r.b[0]); b[1] = Math.min(b[1], r.b[1]); b[2] = Math.max(b[2], r.b[2]); b[3] = Math.max(b[3], r.b[3]); });
    return b;
  }
  function build(K) {
    var d = { land: [] };
    each(K.land, function (poly) { var r = poly.map(dec); d.land.push({ rings: r, b: bb(r) }); });
    d.ksa = K.ksa.map(dec);
    d.reg = K.reg.map(dec); d.brd = K.brd.map(dec);
    d.cit = K.cit.map(function (c) { return { n: c[0], x: c[1], y: c[2], r: c[3] }; });
    d.air = K.air.map(function (a) { return { n: a[0], x: a[1], y: a[2] }; });
    d.des = L.DESERTS.map(function (a) { return { n: a[0], x: wx(a[2]), y: wy(a[1]), big: a[3] }; });
    return d;
  }

  // ---------- day colours: a light sand map by day, the dark one by night (or always one of them, from the settings) ----------
  var DAY = false, DAYC = {
    '#0A1520': '#AFCFE3', '#121820': '#E3E0D9', '#2A2419': '#EFE6D3', '#5C4F39': '#BDA882', '#7A6748': '#9A8253', '#10141A': '#DAD6CE',
    '#3A3125': '#E6DCC8', '#4E4331': '#D6CAB3', '#3A2F1E': '#EBDAB4', '#2D3A22': '#D5E3B1', '#2B3B27': '#C8E1AE', '#34302C': '#E1DAD2',
    '#35353B': '#DCDBE3', '#44463C': '#D1DBC7', '#1F5F8B': '#A6CEE6',
    '#6E5A3A': '#B19970', '#3F86B5': '#5EA3D4', '#4FA3D9': '#4A98D4', '#A59A87': '#9C8E78', '#8E877A': '#FFFFFF', '#D8A66A': '#B4844A',
    '#B5AE9C': '#FFFFFF', '#5A5A64': '#B9B9C4', '#8A7E6A': '#8C8273', '#CFC8B4': '#FFFFFF', '#DCD4BF': '#FFF3CF', '#E9D79A': '#FFE59B',
    '#EBC676': '#FFD066', '#F2B95C': '#F6AA3F', 'rgba(20,14,8,.85)': 'rgba(150,130,98,.9)',
    'rgba(8,19,29,.9)': 'rgba(255,252,245,.94)', '#EEF2F6': '#1F2731', '#C5CED8': '#3E4956', '#8D9AAB': '#5E6A79', '#D9C9A8': '#6B5B3E',
    '#C9A46A': '#7E5F2E', '#F0B65A': '#9C6A12', '#E6C36A': '#8C6A1A', '#E2C690': '#7A6232', '#F4B23E': '#B8780A', '#8CC8F0': '#2F78B0',
    '#8FDDB0': '#1C7A48', '#FF9A90': '#C0392B', '#9CC2FF': '#2F5FC0', '#F4B592': '#A34A12', '#E0C09C': '#7A5226', '#8CE3B2': '#157A48', '#B3CAFF': '#2C55B8', '#CDB8F4': '#6A3FB8', '#9EDDE2': '#167A84', '#E6D692': '#7C6712', '#C3D0DA': '#48606F', '#B7C6D8': '#3F5873', '#E4B8F6': '#8A36AC', '#EBCB9C': '#8A5E18',
    '#5DB3E8': '#2B84C6', '#EFE6D0': '#4A3F2C', '#9A8256': '#8A7040', '#5CCB8A': '#1F9D57', '#FF5B4F': '#E0352B', '#6EA8FF': '#2F6FE0', '#C9B896': '#7D6C4A', '#8DB3D9': '#3D6E9E',
    'rgba(232,196,128,.42)': 'rgba(140,100,36,.5)', 'rgba(8,10,14,.9)': 'rgba(255,255,255,.95)', 'rgba(10,15,22,.8)': 'rgba(255,255,255,.85)',
    'rgba(244,178,62,.85)': 'rgba(184,120,10,.85)', '#47D3E6': '#0E9DB3'
  };
  function C(c) { return DAY ? DAYC[c] || c : c; }
  function dayNow() { var m = L.S.mapc || 'auto'; return m === 'day' || (m === 'auto' && (L.S.theme === 'day' || !!(L.isDay && L.isDay()))); }

  // ---------- drawing ----------
  var s = 1, cs = 1, sn = 0, ox = 0, oy = 0, vb = [0, 0, 0, 0];
  function setView() {
    s = Math.pow(2, V.z) / Q;
    cs = Math.cos(V.rot); sn = Math.sin(V.rot);
    ox = W / 2; oy = mode === 'home' ? H * 0.64 : H / 2;          // on the home screen the car sits low and looks ahead
    var mx = Math.max(ox, W - ox), my = Math.max(oy, H - oy), r = V.rot ? Math.sqrt(mx * mx + my * my) : 0;
    var hw = (V.rot ? r : mx) / s + 50 / s, hh = (V.rot ? r : my) / s + 50 / s;
    vb = [V.x - hw, V.y - hh, V.x + hw, V.y + hh];
  }
  function sx(x, y) { var dx = (x - V.x) * s, dy = (y - V.y) * s; return ox + dx * cs - dy * sn; }
  function sy(x, y) { var dx = (x - V.x) * s, dy = (y - V.y) * s; return oy + dx * sn + dy * cs; }
  function vis(b) { return b[2] >= vb[0] && b[0] <= vb[2] && b[3] >= vb[1] && b[1] <= vb[3]; }
  function path(p, close) {
    var n = p.length, lx = 0, ly = 0;
    for (var i = 0; i < n; i += 2) {
      var dx = (p[i] - V.x) * s, dy = (p[i + 1] - V.y) * s, X = ox + dx * cs - dy * sn, Y = oy + dx * sn + dy * cs;
      if (!i) { cx.moveTo(X, Y); lx = X; ly = Y; } else if (i === n - 2 || Math.abs(X - lx) + Math.abs(Y - ly) > 1.6) {
        cx.lineTo(X, Y); lx = X; ly = Y;
      }
    }
    if (close) cx.closePath();
  }
  function dash(a) { if (cx.setLineDash) cx.setLineDash(a); }
  function redraw() { if (!queued && isOpen) { queued = true; (window.requestAnimationFrame || setTimeout)(draw, 16); } }

  var drawMs = 30, clsBox = null;
  function draw() {
    queued = false;
    if (!D || !W || !isOpen || (paused && mode === 'home')) return;
    var t0 = Date.now(), wasDay = DAY;
    DAY = dayNow();
    if (DAY !== wasDay || cv.parentNode !== clsBox) { clsBox = cv.parentNode; boxCls(); }
    setView();
    cx.setTransform(PR, 0, 0, PR, 0, 0);
    cx.fillStyle = C('#0A1520');
    cx.fillRect(0, 0, W, H);
    cx.lineJoin = 'round'; cx.lineCap = 'round';
    var z = V.z, sat = V.layer === 'sat', tiles = M.tiles = inView(z);
    if (sat) satellite(z);
    else {
      // the neighbours only as dark land for the coasts; the Kingdom in the colour of its sand
      cx.fillStyle = C('#121820');
      cx.beginPath();
      each(D.land, function (l) { if (vis(l.b)) each(l.rings, function (r) { path(r.p, true); }); });
      cx.fill('evenodd');
      cx.fillStyle = C('#2A2419');
      cx.beginPath();
      each(D.ksa, function (r) { if (vis(r.b)) path(r.p, true); });
      cx.fill();
      coast(tiles);                              // that was the rough outline; each tile brings the true coast and its islands
    }
    if (z >= 10 && !sat) districts(tiles);
    if (z >= 5.5) {
      cx.strokeStyle = C('#5C4F39'); cx.lineWidth = 1; dash([5, 5]);
      cx.beginPath(); each(D.reg, function (r) { if (vis(r.b)) path(r.p); }); cx.stroke(); dash([]);
    }
    osm(z, tiles);
    cx.strokeStyle = C('#9A8256'); cx.lineWidth = 2;      // the border of the Kingdom
    cx.beginPath(); each(D.brd, function (r) { if (vis(r.b)) path(r.p); }); cx.stroke();
    drawRoute();
    drawTrack();
    if (!V.fast) osmPoints(z);
    drawPlaces();
    drawFlash();
    if (!V.fast) labels();
    drawMe();
    if (mode === 'home') tape();
    scale();
    drawMs = drawMs * 0.7 + (Date.now() - t0) * 0.3;
  }

  // ---------- the detailed map: OpenStreetMap tiles (map/6, map/8, map/10) loaded as needed ----------
  var TC = {}, tcOrder = [], QL = { 6: 64, 8: 16, 10: 1 }, drawn = [];
  // The files are packed by build/pack_map.js (its head says how): names, then the lines, the areas and the points, each as rows
  // of numbers, and a move is written as what it adds to half the move before it.
  function bytes(url, ok, bad) {
    var x = new XMLHttpRequest();
    try { x.open('GET', url, true); x.responseType = 'arraybuffer'; } catch (e) { bad(); return; }
    x.onload = function () { var b = x.response; if (b && b.byteLength > 4) ok(new Uint8Array(b)); else bad(); };
    x.onerror = function () { bad(); };
    x.send();
  }
  function Row(b, i) { this.b = b; this.i = i; }
  Row.prototype.u = function () {
    var b = this.b, v = b[this.i++], s = 7, c;
    if (v < 128) return v;
    v &= 127;
    do { c = b[this.i++]; v |= (c & 127) << s; s += 7; } while (c > 127);
    return v;
  };
  Row.prototype.s = function () { var v = this.u(); return v & 1 ? -((v + 1) >> 1) : v >> 1; };
  function utf8(a) {
    if (window.TextDecoder) return new TextDecoder('utf-8').decode(a);
    for (var s = '', k = 0, i; k < a.length; k += 4096) { var c = []; for (i = k; i < a.length && i < k + 4096; i++) c.push(a[i]); s += String.fromCharCode.apply(null, c); }
    return decodeURIComponent(escape(s));
  }
  // a file opened: its names as they come up, and the next kind of thing in it as [how many, its rows …]
  function unpack(b) {
    var r = new Row(b, 2), n = r.u(), len = r.u(), names = n ? utf8(b.subarray(r.i, r.i + len)).split('\n') : [], seen = 0;
    r.i += len;
    return {
      coast: b[1] & 1,
      name: function (w) { var v = w.u(); return v === 0 ? '' : v === 1 ? names[seen++] : names[seen - v + 1]; },
      next: function (k) { var o = [r.u()]; while (k--) { var l = r.u(); o.push(new Row(b, r.i)); r.i += l; } return o; }
    };
  }
  function decodeTile(b, lv, tx, ty) {
    var f = unpack(b), q = QL[lv], span = WORLD / Math.pow(2, lv), ox = tx * span, oy = ty * span, out = { l: [], a: [], p: [], ready: true };
    var px = 0, py = 0, i, k, w, g, rings;
    function shape(rn, rs, rx, ry, ring) {        // a line starts from the end of the one before it, a ring from the start of the one before
      var n = rn.u() * 2, p = new Int32Array(n), x = px + rs.s(), y = py + rs.s(), a = 0, c = 0, x0 = 2e9, y0 = 2e9, x1 = -2e9, y1 = -2e9;
      if (ring) { px = x; py = y; }
      for (var i = 0; i < n; i += 2) {
        if (i) { a = rx.s() + ((a / 2) | 0); c = ry.s() + ((c / 2) | 0); x += a; y += c; }
        var X = ox + x * q, Y = oy + y * q;
        p[i] = X; p[i + 1] = Y;
        if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
      }
      if (!ring) { px = x; py = y; }
      return { p: p, b: [x0, y0, x1, y1] };
    }
    w = f.next(7);                                // class, name, sign, points, start, moves: the classes come in the order they are drawn
    for (i = 0; i < w[0]; i++) {
      var c = w[1].b[w[1].i++], n = f.name(w[2]), sg = w[3].u();
      g = shape(w[4], w[5], w[6], w[7], false);
      g.c = c; g.n = n; g.one = sg & 3; g.max = sg >> 2;
      out.l.push(g);
    }
    w = f.next(7); px = py = 0;
    for (i = 0; i < w[0]; i++) {
      g = { c: w[1].b[w[1].i++], n: f.name(w[2]) };
      for (rings = [], k = w[3].u(); k--;) rings.push(shape(w[4], w[5], w[6], w[7], true));
      g.rings = rings; g.b = bb(rings);
      out.a.push(g);
    }
    w = f.next(3); px = py = 0;                   // the points: the names that matter most come first
    for (i = 0; i < w[0]; i++) {
      g = { c: w[1].b[w[1].i++], n: f.name(w[2]) };
      px += w[3].s(); py += w[3].s();
      g.x = ox + px * q; g.y = oy + py * q;
      out.p.push(g);
    }
    if (f.coast) {                // this tile knows its own coast: our land (59), the neighbours' (60), and sea for the rest
      out.sq = [ox, oy, ox + span, oy, ox + span, oy + span, ox, oy + span];
      out.own = out.a.filter(function (g) { return g.c === 59; }); out.oth = out.a.filter(function (g) { return g.c === 60; });
      out.a = out.a.filter(function (g) { return g.c < 59; });
      out.inland = out.own.length === 1 && out.own[0].rings.length === 1 && out.own[0].rings[0].p.length === 8;
    }
    return out;
  }
  function tile(lv, tx, ty) {
    var key = lv + '/' + tx + '/' + ty, t = TC[key];
    if (t) return t.ready ? t : null;
    TC[key] = { ready: false };
    bytes('map/' + key + '.bin', function (b) {
      var d = null;
      try { d = decodeTile(b, lv, tx, ty); } catch (e) { d = null; }
      done(d);
    }, function () { done(null); });
    function done(d) {
      TC[key] = d || { ready: true, l: [], a: [], p: [] };
      tcOrder.push(key);
      while (tcOrder.length > 40) { var old = tcOrder.shift(); if (drawn.indexOf(old) < 0) delete TC[old]; }
      redraw();
    }
    return null;
  }
  function coast(ts) {
    cx.fillStyle = C('#0A1520');
    cx.beginPath(); each(ts, function (t) { if (t.sq && !t.inland) path(t.sq, true); }); cx.fill();
    each([['oth', '#121820'], ['own', '#2A2419']], function (k) {
      cx.fillStyle = C(k[1]);
      cx.beginPath(); each(ts, function (t) { if (t.sq) each(t[k[0]], function (g) { if (vis(g.b)) each(g.rings, function (r) { path(r.p, true); }); }); }); cx.fill();
    });
  }
  // the tiles in view at the level for this zoom; a missing one is stood in for by the coarser level while it loads
  function inView(z) {
    var lv = z < 8 ? 6 : z < 10 ? 8 : 10, span = WORLD / Math.pow(2, lv), out = [], seen = {};
    for (var tx = Math.floor(vb[0] / span); tx <= Math.floor(vb[2] / span); tx++) {
      for (var ty = Math.floor(vb[1] / span); ty <= Math.floor(vb[3] / span); ty++) {
        var t = tile(lv, tx, ty), l2 = lv, x2 = tx, y2 = ty;
        while (!t && l2 > 6) { l2 -= 2; x2 = Math.floor(x2 / 4); y2 = Math.floor(y2 / 4); t = TC[l2 + '/' + x2 + '/' + y2]; if (t && !t.ready) t = null; }
        var k = l2 + '/' + x2 + '/' + y2;
        if (t && !seen[k]) { seen[k] = 1; out.push(t); }
      }
    }
    drawn = Object.keys(seen);
    return out;
  }
  // colours of the desert map
  var AREA = [[52, '#3A2F1E'], [54, '#2D3A22'], [55, '#2B3B27'], [53, '#3A3125'], [56, '#34302C'], [58, '#35353B'], [51, '#44463C'],
    [50, '#1F5F8B']];
  // class, colour, width, from zoom, dash, casing
  var LINE = [[32, '#7A6748', 1, 12, [1, 3]], [23, '#6E5A3A', 1.2, 11, [5, 4]], [22, '#3F86B5', 1, 12], [21, '#3F86B5', 1.1, 11.5],
    [20, '#4FA3D9', 1.8, 0], [8, '#A59A87', 1, 14.5, [2, 3]], [6, '#8E877A', 1.1, 13.5], [7, '#D8A66A', 1.5, 10.5, [6, 4]],
    [5, '#B5AE9C', 1.4, 11], [31, '#5A5A64', 4, 11], [30, '#8A7E6A', 1.3, 6, [5, 4]], [4, '#CFC8B4', 1.8, 9.5, 0, 1],
    [3, '#DCD4BF', 2.1, 8, 0, 1], [2, '#E9D79A', 2.5, 0, 0, 1], [1, '#EBC676', 2.9, 0, 0, 1], [0, '#F2B95C', 3.3, 0, 0, 1]];
  function osm(z, tiles) {
    var i, k, f, st, w = Math.max(0.65, Math.min(2.6, (z - 6) / 3.2));
    for (k = 0; k < AREA.length && V.layer !== 'sat'; k++) {
      var c = AREA[k][0], any = false;
      cx.beginPath();
      for (i = 0; i < tiles.length; i++) each(tiles[i].a, function (g) { if (g.c === c && vis(g.b)) { any = true; each(g.rings, function (r) { path(r.p, true); }); } });
      if (any) { cx.fillStyle = C(AREA[k][1]); cx.fill(); }       // holes run the other way round (osm_land.py), so pieces that overlap stay filled
    }
    for (k = 0; k < LINE.length; k++) {
      st = LINE[k];
      if (z < st[3] || (V.fast && st[3] >= 11 && z < 14)) continue;
      var ids = [], c2 = st[0];
      for (i = 0; i < tiles.length; i++) {
        var ls = tiles[i].l;
        for (var j = 0; j < ls.length; j++) { f = ls[j]; if (f.c === c2 && vis(f.b)) ids.push(f); }
      }
      if (!ids.length) continue;
      if (st[5] && z >= 9) {               // a dark casing under the main roads
        cx.strokeStyle = C('rgba(20,14,8,.85)'); cx.lineWidth = st[2] * w + 2; dash([]);
        cx.beginPath(); each(ids, function (g) { path(g.p); }); cx.stroke();
      }
      cx.strokeStyle = C(st[1]); cx.lineWidth = st[2] * (c2 >= 20 && c2 < 24 ? Math.min(w, 1.8) : w); dash(st[4] || []);
      cx.beginPath(); each(ids, function (g) { path(g.p); }); cx.stroke();
    }
    dash([]);
  }
  // ---------- satellite pictures (Esri World Imagery, needs internet; what was seen stays in the WebView cache) ----------
  var SAT = {}, satOrder = [], SATURL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';
  function satImg(z, x, y) {
    var key = z + '/' + y + '/' + x, im = SAT[key];
    if (im) return im.ok ? im : null;
    im = SAT[key] = new Image();
    im.ok = false;
    im.onload = function () { im.ok = true; redraw(); };
    im.onerror = function () { if (!im.http) { im.http = true; im.src = SATURL.replace(/^https:/, 'http:') + key; } };
    im.src = SATURL + key;
    satOrder.push(key);
    while (satOrder.length > 160) { var old = satOrder.shift(); if (SAT[old]) { SAT[old].onload = SAT[old].onerror = null; delete SAT[old]; } }
    return null;
  }
  function satellite(z) {
    var tz = Math.max(3, Math.min(18, Math.round(z + 0.3))), n = Math.pow(2, tz), span = WORLD / n, k = span / 256;
    cx.fillStyle = C('#10141A');
    cx.fillRect(0, 0, W, H);
    for (var tx = Math.floor(vb[0] / span); tx <= Math.floor(vb[2] / span); tx++) {
      for (var ty = Math.max(0, Math.floor(vb[1] / span)); ty <= Math.min(n - 1, Math.floor(vb[3] / span)); ty++) {
        var x = ((tx % n) + n) % n, im = satImg(tz, x, ty), pz = tz, px = x, py = ty, sub = 0;
        while (!im && sub < 4 && pz > 3) {            // while it loads: the coarser picture, enlarged
          pz--; px = px >> 1; py = py >> 1; sub++;
          var pk = SAT[pz + '/' + py + '/' + px];
          im = pk && pk.ok ? pk : null;
        }
        if (!im) continue;
        var wx0 = tx * span, wy0 = ty * span;
        cx.setTransform(PR * s * cs * k, PR * s * sn * k, -PR * s * sn * k, PR * s * cs * k,
          PR * (ox + s * cs * (wx0 - V.x) - s * sn * (wy0 - V.y)), PR * (oy + s * sn * (wx0 - V.x) + s * cs * (wy0 - V.y)));
        if (sub) {
          var cw = 256 / (1 << sub);
          cx.drawImage(im, (x - (px << sub)) * cw, (ty - (py << sub)) * cw, cw, cw, 0, 0, 256.8, 256.8);
        } else cx.drawImage(im, 0, 0, 256.8, 256.8);
      }
    }
    cx.setTransform(PR, 0, 0, PR, 0, 0);
  }
  M.layer = function () {
    V.layer = V.layer === 'sat' ? 'map' : 'sat';
    L.save('mapLayer', V.layer);
    layerBtn();
    L.toast(V.layer === 'sat' ? 'قمر صناعي: يحتاج إنترنت، والطرق والأودية فوقه' : 'خريطة البر: تشتغل بدون نت');
    redraw();
  };
  function layerBtn() {
    $('mLayer').className = 'round small' + (V.layer === 'sat' ? ' on-layer' : '');
    $('mCredit').textContent = V.layer === 'sat' ? '© Esri, Maxar, OpenStreetMap' : '© OpenStreetMap';
  }

  // small signs for what matters in the desert: fuel, wells, mosques, hospitals, camps, peaks
  var PSIGN = { 76: [10.5, '#C9A46A'], 77: [11, '#5DB3E8'], 78: [11, '#5DB3E8'], 80: [11, '#F4B23E'], 81: [14, '#5CCB8A'], 82: [12, '#FF5B4F'],
    83: [13, '#6EA8FF'], 84: [11, '#F0B65A'], 85: [10, '#E6C36A'],
    87: [15, '#F0894A'], 88: [15.3, '#C79A6B'], 89: [14.6, '#4FD08A'], 90: [14, '#7FA8FF'], 91: [15.3, '#B592EE'], 92: [15.3, '#63C7CF'], 93: [14.8, '#D8C26A'],
    94: [14.8, '#9FB3C2'], 95: [14.6, '#8FA6C0'], 96: [12.6, '#D58CF0'], 97: [15.6, '#E0B070'], 98: [12, '#FF4038'] };
  // what stands on the new signs, drawn on a 10 × 10 grid (an old WebView without Path2D shows plain dots)
  var GLYPH = { 87: 'M3 1.5v7M1.9 1.5v2.2a1.1 1.1 0 0 0 2.2 0V1.5M7.4 8.5v-7c-1.5.9-1.6 3-.9 4h.9', 88: 'M2 3h5v3.2a1.8 1.8 0 0 1-1.8 1.8H3.8A1.8 1.8 0 0 1 2 6.2zM7 3.8h.8a1 1 0 0 1 0 2H7',
    89: 'M5 1.8v6.4M1.8 5h6.4', 90: 'M1.5 8V2.4M1.5 6.6h7V8M8.5 6.6V5.3c0-.7-.5-1.1-1.1-1.1H4.3v2.4', 91: 'M1.4 2.2h1.3l1.2 4.2h3.6l.9-3H3M4.4 8.2h.01M7 8.2h.01',
    92: 'M1.8 3h6.4v4H1.8zM5 4.6v.8', 93: 'M1.2 4 5 2.2 8.8 4 5 5.8zM2.8 5v2.1c1.3 1 3.1 1 4.4 0V5', 94: 'M6.9 1.9a2 2 0 0 0-2.5 2.6L1.8 7.1l1.1 1.1 2.6-2.6A2 2 0 0 0 8.1 3.1L6.9 4.3l-1.2-1.2z',
    95: 'M1.6 8.2h6.8M2.4 8V4.4M5 8V4.4M7.6 8V4.4M1.6 4 5 1.8 8.4 4z', 96: 'M2.2 3.6h5.6l.5 4.8H1.7zM3.6 3.6a1.4 1.4 0 0 1 2.8 0', 97: 'M1.8 5.8c0-2 1.4-3.2 3.2-3.2s3.2 1.2 3.2 3.2v1.4H1.8zM4 4.4l.4 1M6 4.4l-.4 1',
    98: 'M1.6 3.4h1.6l.7-1.1h2.2l.7 1.1h1.6v4.2H1.6zM5 4.4a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2' }, P2 = {};
  function glyph(c) { if (P2[c] === undefined) { try { P2[c] = new Path2D(GLYPH[c]); } catch (e) { P2[c] = null; } } return P2[c]; }
  function osmPoints(z) {
    var tiles = M.tiles || [];
    each(tiles, function (t) {
      each(t.p, function (p) {
        var sg = PSIGN[p.c];
        if (!sg || z < sg[0] || p.x < vb[0] || p.x > vb[2] || p.y < vb[1] || p.y > vb[3]) return;
        sign(p.c, sx(p.x, p.y), sy(p.x, p.y), sg[1]);
      });
    });
  }
  function sign(c, X, Y, col) {
    cx.fillStyle = C(col); cx.strokeStyle = C('rgba(8,10,14,.9)'); cx.lineWidth = 2;
    cx.beginPath();
    if (c >= 87) {
      cx.arc(X, Y, 8.5, 0, Math.PI * 2); cx.stroke(); cx.fill();
      var g = glyph(c);
      if (g) { cx.save(); cx.translate(X - 6, Y - 6); cx.scale(1.2, 1.2); cx.lineWidth = 1.15; cx.strokeStyle = c === 98 ? '#FFFFFF' : '#0A0F16'; cx.stroke(g); cx.restore(); }
      return;
    }
    if (c === 76) { cx.moveTo(X, Y - 7); cx.lineTo(X + 6, Y + 4); cx.lineTo(X - 6, Y + 4); cx.closePath(); }
    else if (c === 84) { cx.moveTo(X, Y - 7); cx.lineTo(X + 7, Y + 5); cx.lineTo(X - 7, Y + 5); cx.closePath(); }
    else if (c === 82) { cx.rect(X - 6, Y - 6, 12, 12); }
    else if (c === 80) { cx.rect(X - 5, Y - 7, 10, 13); }
    else cx.arc(X, Y, c === 81 ? 4.5 : 5, 0, Math.PI * 2);
    cx.stroke(); cx.fill();
    cx.fillStyle = C('#0A0F16');
    if (c === 82) { cx.fillRect(X - 1.2, Y - 4, 2.4, 8); cx.fillRect(X - 4, Y - 1.2, 8, 2.4); }
    else if (c === 80) { cx.fillRect(X - 3, Y - 5, 6, 3.5); }
    else if (c === 78 || c === 77) { cx.beginPath(); cx.arc(X, Y, 1.8, 0, Math.PI * 2); cx.fill(); }
  }
  // the names from the map: hamlets and localities, mountains, sand seas, landmarks, and the wadis along their course
  var PNAME = { 73: [11, 2.1, '#C5CED8'], 74: [10, 2.2, '#D9C9A8'], 76: [11, 2.1, '#C9A46A'], 84: [12, 2.1, '#F0B65A'], 85: [10, 2.2, '#E6C36A'],
    86: [9, 2.4, '#E2C690'], 80: [13.5, 2, '#F4B23E'], 78: [13, 2, '#8CC8F0'], 81: [15.6, 1.9, '#8FDDB0'], 82: [13.2, 2, '#FF9A90'], 83: [14.8, 1.9, '#9CC2FF'],
    87: [15.7, 1.9, '#F4B592'], 88: [15.9, 1.9, '#E0C09C'], 89: [16, 1.9, '#8CE3B2'], 90: [14.6, 1.9, '#B3CAFF'], 91: [16, 1.9, '#CDB8F4'], 92: [16.2, 1.9, '#9EDDE2'],
    93: [15, 1.9, '#E6D692'], 94: [15.8, 1.9, '#C3D0DA'], 95: [14.9, 1.9, '#B7C6D8'], 96: [13, 2.1, '#E4B8F6'], 97: [16.2, 1.9, '#EBCB9C'] };
  function osmNames(z, free) {
    var tiles = M.tiles || [], done = {}, font = 0;
    each(tiles, function (t) {
      each(t.p, function (p) {
        var st = PNAME[p.c];
        if (!st || !p.n || z < st[0] || !/[\u0600-\u06FFA-Za-z]/.test(p.n) || p.x < vb[0] || p.x > vb[2] || p.y < vb[1] || p.y > vb[3]) return;
        var X = sx(p.x, p.y), Y = sy(p.x, p.y) - (PSIGN[p.c] ? 10 : 0);
        if (X < 0 || Y < 0 || X > W || Y > H) return;
        var size = Math.round(fs(st[1]));
        if (font !== size) { font = size; cx.font = '400 ' + size + 'px Plex, sans-serif'; }
        if (!p.w) p.w = cx.measureText(p.n).width / size;
        if (!free(X, Y - 6, p.w * size + 8)) return;
        halo(p.n, X, p.c >= 87 ? Y - 2 : Y, st[2]);
      });
    });
    if (z < 11) return;
    cx.font = '400 ' + Math.round(fs(2.1)) + 'px Plex, sans-serif';
    each(tiles, function (t) {
      each(t.l, function (g) {
        if ((g.c !== 20 && g.c !== 21 && g.c !== 23) || !g.n || (g.c === 21 && z < 12.5) || done[g.n] || !vis(g.b) ||
            !/[\u0600-\u06FFA-Za-z]/.test(g.n)) return;
        var n = g.p.length / 2, m = Math.floor(n / 2) * 2, m2 = Math.min(g.p.length - 2, m + 2);
        if (m2 === m) m = Math.max(0, m - 2);
        var X = sx(g.p[m], g.p[m + 1]), Y = sy(g.p[m], g.p[m + 1]), X2 = sx(g.p[m2], g.p[m2 + 1]), Y2 = sy(g.p[m2], g.p[m2 + 1]);
        if (X < 20 || Y < 20 || X > W - 20 || Y > H - 20) return;
        var w = cx.measureText(g.n).width;
        if (!free(X, Y, w * 0.7)) return;
        var a = Math.atan2(Y2 - Y, X2 - X);
        if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
        cx.save(); cx.translate(X, Y); cx.rotate(a);
        halo(g.n, 0, -4, '#8CC8F0');
        cx.restore();
        done[g.n] = 1;
      });
    });
  }

  // the streets' names, along them: each piece of road keeps one place for its name, on its longest straight
  function roadNames(z, free) {
    var size = Math.round(fs(z >= 15 ? 2.15 : 1.95)), top = z >= 15.4 ? 6 : z >= 14.3 ? 5 : z >= 13 ? 4 : 2, done = {}, n = 0;
    cx.font = '500 ' + size + 'px Plex, sans-serif';
    for (var c = 0; c <= top && n < 16; c++) each(M.tiles || [], function (t) {
      each(t.l, function (g) {
        if (g.c !== c || !g.n || n >= 16 || !vis(g.b)) return;
        if (!g.at) {
          var p = g.p, bi = 0, bl = 0;
          for (var i = 2; i < p.length; i += 2) { var dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1], l = dx * dx + dy * dy; if (l > bl) { bl = l; bi = i; } }
          g.at = bl ? [(p[bi] + p[bi - 2]) / 2, (p[bi + 1] + p[bi - 1]) / 2, Math.atan2(p[bi + 1] - p[bi - 1], p[bi] - p[bi - 2]), Math.sqrt(bl)] : [0, 0, 0, 0];
          g.nw = cx.measureText(g.n).width / size;
        }
        var w = g.nw * size, X, Y, a;
        if (g.at[3] * s < w * .62) return;                  // too short a straight for its name
        X = sx(g.at[0], g.at[1]); Y = sy(g.at[0], g.at[1]);
        if (X < w * .3 || Y < 16 || X > W - w * .3 || Y > H - 16) return;
        if (done[g.n] && done[g.n].some(function (q) { return Math.abs(q[0] - X) + Math.abs(q[1] - Y) < 420; })) return;
        a = g.at[2] + V.rot;
        if (!free(X, Y, w * Math.abs(Math.cos(a)) + size, w * Math.abs(Math.sin(a)) + size)) return;
        while (a > Math.PI / 2) a -= Math.PI;
        while (a < -Math.PI / 2) a += Math.PI;
        cx.save(); cx.translate(X, Y); cx.rotate(a); halo(g.n, 0, size * .34, '#EFE6D0'); cx.restore();
        (done[g.n] = done[g.n] || []).push([X, Y]); n++;
      });
    });
  }

  // the districts of the cities: lighter patches that show where a town is built up
  function districts(ts) {
    if (!D.dis) {
      if (!disState) {
        disState = 1;
        L.script('js/ksadis.js', function (err) {
          if (err || !window.KSADIS) { disState = 0; return; }
          D.dis = window.KSADIS.map(function (r) { var rings = r[3].map(dec); return { n: r[0], x: r[1], y: r[2], rings: rings, b: bb(rings) }; });
          window.KSADIS = null; redraw();
        });
      }
      return;
    }
    var shore = false;
    each(ts, function (t) { if (t.sq && !t.inland) shore = true; });
    if (shore) {
      cx.save(); cx.beginPath();
      each(ts, function (t) { if (t.sq) each(t.own, function (g) { if (vis(g.b)) each(g.rings, function (r) { path(r.p, true); }); }); });
      cx.clip();
    }
    cx.beginPath();
    each(D.dis, function (g) { if (vis(g.b)) each(g.rings, function (r) { path(r.p, true); }); });
    cx.fillStyle = C('#3A3125'); cx.fill();
    cx.strokeStyle = C('#4E4331'); cx.lineWidth = 1; cx.stroke();
    if (shore) cx.restore();
  }
  function drawTrack() {
    var t = L.track;
    if (!t.length) return;
    cx.strokeStyle = C('rgba(10,15,22,.8)'); cx.lineWidth = 6;
    trackPath(t); cx.stroke();
    cx.strokeStyle = C('#47D3E6'); cx.lineWidth = 3;
    trackPath(t); cx.stroke();
    var a = t[pieceStart()];
    dot(sx(wx(a[1] / 1e5), wy(a[0] / 1e5)), sy(wx(a[1] / 1e5), wy(a[0] / 1e5)), 6, '#5CCB8A', '#0A0F16');
  }
  function pieceStart() {     // where the last piece of the track begins (after a GPS jump a new piece starts)
    var t = L.track, i = t.length - 1;
    while (i > 0 && t[i][2] >= 0) i--;
    return Math.max(0, i);
  }
  function trackPath(t) {
    cx.beginPath();
    var lx = -1e9, ly = -1e9;
    for (var i = 0; i < t.length; i++) {
      var x = wx(t[i][1] / 1e5), y = wy(t[i][0] / 1e5), X = sx(x, y), Y = sy(x, y);
      if (!i || t[i][2] < 0) cx.moveTo(X, Y); else if (Math.abs(X - lx) + Math.abs(Y - ly) > 2 || i === t.length - 1) cx.lineTo(X, Y); else continue;
      lx = X; ly = Y;
    }
  }
  function dot(X, Y, r, fill, line) {
    cx.beginPath(); cx.arc(X, Y, r, 0, Math.PI * 2);
    cx.fillStyle = C(fill); cx.fill();
    if (line) { cx.lineWidth = 2; cx.strokeStyle = C(line); cx.stroke(); }
  }
  function drawPlaces() {
    var f = L.G.last, t = L.target;
    if (t && f && !(RT && RT.pts)) {   // the way to go: a straight dashed line
      cx.strokeStyle = C('rgba(244,178,62,.85)'); cx.lineWidth = 2.5; dash([10, 8]);
      cx.beginPath();
      cx.moveTo(sx(wx(f.lon), wy(f.lat)), sy(wx(f.lon), wy(f.lat)));
      cx.lineTo(sx(wx(t.lon), wy(t.lat)), sy(wx(t.lon), wy(t.lat)));
      cx.stroke(); dash([]);
    }
    cx.font = '600 ' + Math.round(fs(2.5)) + 'px Plex, sans-serif';
    cx.textAlign = 'center';
    each(wp, function (p) {
      var X = sx(wx(p.lon), wy(p.lat)), Y = sy(wx(p.lon), wy(p.lat));
      if (X < -40 || Y < -40 || X > W + 40 || Y > H + 40) return;
      var me = t && t.lat === p.lat && t.lon === p.lon;
      cx.beginPath(); cx.moveTo(X, Y); cx.lineTo(X, Y - 22); cx.lineWidth = 2.5; cx.strokeStyle = C('#EEF2F6'); cx.stroke();
      cx.beginPath(); cx.moveTo(X, Y - 22); cx.lineTo(X + 14, Y - 17); cx.lineTo(X, Y - 12); cx.closePath();
      cx.fillStyle = C(me ? '#F4B23E' : '#EEF2F6'); cx.fill();
      halo(p.n, X, Y - 28, me ? '#F4B23E' : '#EEF2F6');
    });
  }
  function fs(rem) { return rem * parseFloat(document.documentElement.style.fontSize || 7.68); }
  function halo(text, X, Y, color) {
    cx.lineWidth = 4; cx.strokeStyle = C('rgba(8,19,29,.9)'); cx.strokeText(text, X, Y);
    cx.fillStyle = C(color); cx.fillText(text, X, Y);
  }
  function labels() {
    var z = V.z, put = [], high = fs(2.5) * .62, f, X, Y;
    function free(X, Y, w, h) {             // no name over another
      w /= 2; h = h ? h / 2 : high;
      for (var k = 0; k < put.length; k += 4) if (Math.abs(put[k] - X) < put[k + 2] + w && Math.abs(put[k + 1] - Y) < put[k + 3] + h) return false;
      put.push(X, Y, w, h);
      return true;
    }
    cx.textAlign = 'center';
    if (z < 10) {
      each(D.des, function (a) {
        if (z < 6.5 && !a.big) return;
        cx.font = '400 ' + Math.round(fs(a.big ? 4 : 3)) + 'px Plex, sans-serif';
        X = sx(a.x, a.y); Y = sy(a.x, a.y);
        if (X > -100 && Y > 0 && X < W + 100 && Y < H) { cx.fillStyle = C('rgba(232,196,128,.42)'); cx.fillText(a.n, X, Y); free(X, Y - 10, 120); }
      });
    }
    for (var pass = 0; pass < 3; pass++) {
      if ((pass === 1 && z < 7) || (pass === 2 && z < 9.5)) break;
      if (pass === 0 && z < 4.5) continue;
      cx.font = (pass ? '400 ' : '600 ') + Math.round(fs(pass === 2 ? 2.2 : pass ? 2.5 : 2.9)) + 'px Plex, sans-serif';
      for (var i = 0; i < D.cit.length; i++) {
        f = D.cit[i];
        if (f.r !== pass || f.x < vb[0] || f.x > vb[2] || f.y < vb[1] || f.y > vb[3]) continue;
        X = sx(f.x, f.y); Y = sy(f.x, f.y);
        if (X < 0 || Y < 0 || X > W || Y > H) continue;
        var w = cx.measureText(f.n).width + 10;
        if (!free(X, Y - 10, w)) continue;
        dot(X, Y, pass === 2 ? 2.5 : 3.5, pass ? '#8D9AAB' : '#EEF2F6');
        halo(f.n, X, Y - 8, pass === 2 ? '#8D9AAB' : pass ? '#C5CED8' : '#EEF2F6');
      }
    }
    if (M.tiles) osmNames(z, free);
    if (z >= 12) roadNames(z, free);
    if (z >= 12.5 && D.dis) {
      cx.font = '400 ' + Math.round(fs(2.1)) + 'px Plex, sans-serif';
      each(D.dis, function (g) {
        if (g.x < vb[0] || g.x > vb[2] || g.y < vb[1] || g.y > vb[3]) return;
        X = sx(g.x, g.y); Y = sy(g.x, g.y);
        if (X > 0 && Y > 0 && X < W && Y < H && free(X, Y - 6, cx.measureText(g.n).width + 8)) halo(g.n, X, Y, '#C9B896');
      });
    }
    if (z >= 8) {
      cx.font = '400 ' + Math.round(fs(2.3)) + 'px Plex, sans-serif';
      each(D.air, function (a) {
        X = sx(a.x, a.y); Y = sy(a.x, a.y);
        if (X > 0 && Y > 0 && X < W && Y < H && free(X, Y + 16, 80)) halo('✈ ' + a.n, X, Y + 6, '#8DB3D9');
      });
    }
  }
  function drawMe() {
    var f = L.G.last;
    if (!f) return;
    var X = sx(car.x, car.y), Y = sy(car.x, car.y);
    var mpp = 156543.03 * Math.cos(f.lat * RAD) / Math.pow(2, V.z), r = f.acc / mpp;
    if (!ACC) ACC = accent();
    if (r > 14) { cx.beginPath(); cx.arc(X, Y, r, 0, Math.PI * 2); cx.globalAlpha = 0.13; cx.fillStyle = ACC; cx.fill(); cx.globalAlpha = 1; }
    var fresh = Date.now() - f.t < 8000, big = mode === 'home' ? 1.35 : 1;
    if (f.brg >= 0 && f.spd > 3) {
      var a = f.brg * RAD + V.rot;
      cx.save(); cx.translate(X, Y); cx.rotate(a); cx.scale(big, big);
      cx.beginPath(); cx.arc(0, 0, 21, 0, Math.PI * 2); cx.globalAlpha = 0.18; cx.fillStyle = ACC; cx.fill(); cx.globalAlpha = 1;
      cx.beginPath(); cx.moveTo(0, -17); cx.lineTo(11, 12); cx.lineTo(0, 6); cx.lineTo(-11, 12); cx.closePath();
      cx.fillStyle = fresh ? ACC : '#8D9AAB'; cx.fill();
      cx.lineWidth = 2.5; cx.strokeStyle = '#060A0F'; cx.stroke();
      cx.restore();
    } else {
      cx.beginPath(); cx.arc(X, Y, 15 * big, 0, Math.PI * 2); cx.globalAlpha = 0.2; cx.fillStyle = ACC; cx.fill(); cx.globalAlpha = 1;
      dot(X, Y, 8 * big, fresh ? ACC : '#8D9AAB', '#060A0F');
    }
  }
  function scale() {
    if (mode !== 'full') return;
    var lat = ilat(V.y), mpp = 156543.03 * Math.cos(lat * RAD) / Math.pow(2, V.z), max = W * 0.22 * mpp, n = Math.pow(10, Math.floor(Math.log(max) / Math.LN10));
    var m = max >= 5 * n ? 5 * n : max >= 2 * n ? 2 * n : n;
    $('mScale').firstChild.textContent = L.dg(m >= 1000 ? m / 1000 + ' كم' : m + ' م');
    $('mScale').lastChild.style.width = Math.round(m / mpp) + 'px';
  }

  // ---------- the car moves ----------
  var car = { x: 0, y: 0 }, anim = null, autoZ = true;
  function carAim() {               // where the car is drawn: on the road it drives on, when close enough
    var f = L.G.last, r = M.road;
    if (r && r.d < 18 && f.spd > 12) return { x: r.px, y: r.py };
    return { x: wx(f.lon), y: wy(f.lat) };
  }
  function follow(now) {
    var f = L.G.last;
    if (!f) return;
    var aim = carAim(), up = mode === 'home' ? 1 : V.up;
    var to = { x: V.follow ? aim.x : V.x, y: V.follow ? aim.y : V.y, z: V.z, rot: up && f.brg >= 0 && f.spd > 5 ? -f.brg * RAD : (up ? V.rot : 0), cx: aim.x, cy: aim.y };
    if (V.follow && autoZ && mode === 'home') to.z = Math.max(13.4, Math.min(16.2, 16.2 - (f.spd - 12) / 38));      // closer in town, further out on the highway
    var d = to.rot - V.rot;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    if (now || drawMs > 45 || !car.x) { V.x = to.x; V.y = to.y; V.z = to.z; V.rot = V.rot + d; car.x = to.cx; car.y = to.cy; anim = null; return; }
    anim = { t0: Date.now(), x0: V.x, y0: V.y, z0: V.z, r0: V.rot, dr: d, c0x: car.x, c0y: car.y, to: to };
    step();
  }
  // between two positions the map glides; its pictures take a third of the unit's time at most, so the rest of the app never waits for it
  var glide = 0;
  function step() {
    clearTimeout(glide);
    if (!anim) return;
    var a = anim, at = Date.now(), k = Math.min(1, (at - a.t0) / 900), e = 1 - (1 - k) * (1 - k);
    V.x = a.x0 + (a.to.x - a.x0) * e; V.y = a.y0 + (a.to.y - a.y0) * e; V.z = a.z0 + (a.to.z - a.z0) * e; V.rot = a.r0 + a.dr * e;
    car.x = a.c0x + (a.to.cx - a.c0x) * e; car.y = a.c0y + (a.to.cy - a.c0y) * e;
    draw();
    if (k < 1 && isOpen && !paused) glide = setTimeout(step, Math.max(8, Math.max(33, drawMs * 3) - (Date.now() - at))); else anim = null;
  }
  L.onFix.push(function (f) {
    roadAt(f);
    if (L.target && !RT) M.route(L.target);      // a place to go was set before the map or the GPS was ready
    if (!isOpen) return;
    navUpdate(f);
    follow(); info();
    if (!anim) redraw();
  });
  function camsOf(t) {                        // [lat, lon, limit, direction it looks (-1: not known)], as in road.js
    if (!t.cams) { t.cams = []; each(t.p, function (p) { if (p.c === 98) t.cams.push([ilat(p.y), ilon(p.x), +p.n || 0, -1]); }); }
    return t.cams;
  }
  // the road under the car: its name and speed limit from the map
  function roadAt(f) {
    var x = wx(f.lon), y = wy(f.lat), span = WORLD / 1024, t = tile(10, Math.floor(x / span), Math.floor(y / span)), best = null, bd = 1e9;
    if (!t) return;
    var mpu = 40075016.7 * Math.cos(f.lat * RAD) / WORLD, lim = 30 / mpu;
    each(t.l, function (g) {
      if (g.c > 7 || x < g.b[0] - lim || x > g.b[2] + lim || y < g.b[1] - lim || y > g.b[3] + lim) return;
      var p = g.p;
      for (var i = 2; i < p.length; i += 2) {
        var ax = p[i - 2], ay = p[i - 1], dx = p[i] - ax, dy = p[i + 1] - ay, l2 = dx * dx + dy * dy, u = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        var qx = ax + u * dx, qy = ay + u * dy, dd = (x - qx) * (x - qx) + (y - qy) * (y - qy);
        if (dd < bd) { bd = dd; best = { g: g, px: qx, py: qy }; }
      }
    });
    M.cams = camsOf(t);
    if (f.spd > 25 && f.brg >= 0) {            // and in the tile the car is about to enter
      var hx = x + Math.sin(f.brg * RAD) * 950 / mpu, hy = y - Math.cos(f.brg * RAD) * 950 / mpu, a2 = Math.floor(hx / span), b2 = Math.floor(hy / span), t2;
      if ((a2 !== Math.floor(x / span) || b2 !== Math.floor(y / span)) && (t2 = tile(10, a2, b2))) M.cams = M.cams.concat(camsOf(t2));
    }
    var m = Math.sqrt(bd) * mpu;
    M.road = best && m < 30 ? { n: best.g.n, c: best.g.c, max: best.g.max, d: m, px: best.px, py: best.py } : null;
    if (L.onRoad) L.onRoad(M.road);
  }
  function info() {
    var f = L.G.last, t = L.target, km = 0, i, tr = L.track;
    for (i = 1; i < tr.length; i++) if (tr[i][2] > 0) km += L.dist(tr[i - 1][0] / 1e5, tr[i - 1][1] / 1e5, tr[i][0] / 1e5, tr[i][1] / 1e5);
    $('mTrk').textContent = 'المسار ' + L.dg((km / 1000).toFixed(1)) + ' كم';
    if (f) {
      $('mPos').textContent = L.dg(dms ? toDms(f.lat, 'N', 'S') + '  ' + toDms(f.lon, 'E', 'W') : f.lat.toFixed(5) + ', ' + f.lon.toFixed(5));
      $('mAlt').textContent = f.alt != null ? 'الارتفاع ' + L.dg(Math.round(f.alt)) + ' م' : '';
    }
    var el = $('mTarget');
    if (t && f) {
      var m = L.dist(f.lat, f.lon, t.lat, t.lon), b = L.bearing(f.lat, f.lon, t.lat, t.lon);
      var rel = V.rot ? b + V.rot / RAD : b;
      el.innerHTML = L.esc(t.n) + ' ' + L.dg(m < 1000 ? Math.round(m) + ' م' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' كم') +
        '<i style="-webkit-transform:rotate(' + Math.round(rel) + 'deg);transform:rotate(' + Math.round(rel) + 'deg)">↑</i>';
      if (m < 40 && !arrived) { arrived = true; L.toast('وصلت إلى ' + t.n); }
      if (m > 80) arrived = false;
    } else el.textContent = '';
  }
  var dms = false, arrived = false;
  function toDms(v, p, n) {
    var a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), sec = ((a - d) * 3600 - m * 60).toFixed(1);
    return d + '°' + (m < 10 ? '0' : '') + m + "'" + (sec < 10 ? '0' : '') + sec + '"' + (v >= 0 ? p : n);
  }

  // ---------- size ----------
  function size() {
    var r = cv.parentNode.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    PR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * PR; cv.height = H * PR;
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    redraw();
  }
  on(window, 'resize', function () { if (isOpen) setTimeout(size, 50); });

  // ---------- touch: drag, pinch, double tap, long press marks a place ----------
  var T = null, lastTap = 0, pressT = 0;
  function pt(e, i) { var t = e.touches ? e.touches[i] : e, r = cv.getBoundingClientRect(); return { x: t.clientX - r.left, y: t.clientY - r.top }; }
  function toWorld(X, Y) {
    var dx = (X - ox) / s, dy = (Y - oy) / s;
    return { x: V.x + dx * cs + dy * sn, y: V.y - dx * sn + dy * cs };
  }
  function start(e) {
    if (e.target !== cv) return;
    e.preventDefault();
    setView();
    var n = e.touches ? e.touches.length : 1, a = pt(e, 0);
    clearTimeout(pressT);
    if (n >= 2) {
      var b = pt(e, 1), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      T = { pinch: true, d0: Math.max(10, Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y))), z0: V.z, w: toWorld(m.x, m.y) };
    } else {
      T = { x: a.x, y: a.y, vx: V.x, vy: V.y, moved: false, t: Date.now() };
      pressT = setTimeout(function () { if (T && !T.moved) { var w = toWorld(T.x, T.y); T = null; mark(ilat(w.y), ilon(w.x)); } }, 700);
    }
    V.fast = true;
  }
  function move(e) {
    if (!T) return;
    e.preventDefault();
    var a = pt(e, 0);
    if (T.pinch && e.touches && e.touches.length >= 2) {
      var b = pt(e, 1), d = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      V.z = Math.max(5.5, Math.min(17, T.z0 + Math.log(d / T.d0) / Math.LN2));
      setView();
      var dx = (m.x - ox) / s, dy = (m.y - oy) / s;
      V.x = T.w.x - (dx * cs + dy * sn); V.y = T.w.y - (-dx * sn + dy * cs);
      V.follow = false;
    } else if (!T.pinch) {
      var mx = a.x - T.x, my = a.y - T.y;
      if (!T.moved && Math.abs(mx) + Math.abs(my) < 10) return;
      T.moved = true; clearTimeout(pressT);
      V.x = T.vx - (mx * cs + my * sn) / s; V.y = T.vy - (-mx * sn + my * cs) / s;
      V.follow = false;
    }
    meBtn(); redraw();
  }
  var tapT = 0, backT = 0;
  function end(e) {
    clearTimeout(pressT);
    if (T && !T.pinch && !T.moved && Date.now() - T.t < 300) {
      if (Date.now() - lastTap < 350) { clearTimeout(tapT); zoomAt(1, T.x, T.y); lastTap = 0; }
      else { lastTap = Date.now(); var tx = T.x, ty = T.y; tapT = setTimeout(function () { identify(tx, ty); }, 360); }
    }
    if (!e.touches || !e.touches.length) {
      T = null; V.fast = false; redraw();
      clearTimeout(backT);
      if (mode === 'home' && !V.follow) backT = setTimeout(function () { if (mode === 'home' && !V.follow) M.recenter(); }, 12000);
    }
  }
  on(cv, 'touchstart', start); on(cv, 'touchmove', move); on(cv, 'touchend', end); on(cv, 'touchcancel', end);
  on(cv, 'mousedown', function (e) { start(e); var up = function (ev) { end(ev); document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up); });
  on(cv, 'mousewheel', function (e) { var a = pt(e); zoomAt(e.wheelDelta > 0 ? 0.5 : -0.5, a.x, a.y); });
  function zoomAt(dz, X, Y) {
    setView();
    var w = toWorld(X, Y);
    V.z = Math.max(5.5, Math.min(17, V.z + dz));
    setView();
    if (!V.follow) { var dx = (X - ox) / s, dy = (Y - oy) / s; V.x = w.x - (dx * cs + dy * sn); V.y = w.y - (-dx * sn + dy * cs); }
    L.save('mapZ', V.z);
    autoZ = false;
    redraw();
  }
  function meBtn() {
    $('mMe').className = 'round small' + (V.follow ? ' on-me' : '');
    var h = $('hmMe');
    if (h) h.className = 'round small' + (V.follow ? '' : ' lost');
  }

  // ---------- buttons ----------
  on($('mIn'), 'click', function () { zoomAt(1, W / 2, H / 2); });
  on($('mOut'), 'click', function () { zoomAt(-1, W / 2, H / 2); });
  on($('mNorth'), 'click', function () {
    V.up = V.up ? 0 : 1; L.save('mapUp', V.up);
    if (!V.up) V.rot = 0;
    follow(); northBtn(); info(); redraw();
    L.toast(V.up ? 'الخريطة تلف مع اتجاه السيارة' : 'الشمال فوق');
  });
  function northBtn() { var g = $('mNorth').firstChild; g.style.webkitTransform = g.style.transform = V.up ? 'rotate(' + Math.round(V.rot / RAD) + 'deg)' : ''; }
  M.recenter = function () { V.follow = true; autoZ = true; meBtn(); follow(true); redraw(); };
  on($('mMe'), 'click', function () {
    V.follow = true; autoZ = true; meBtn();
    if (!L.G.last) { var h = L.home(); V.x = wx(h.lon); V.y = wy(h.lat); L.toast('ينتظر إشارة GPS'); }
    follow(); redraw();
  });
  on($('mPos'), 'click', function () { dms = !dms; info(); });
  on($('mMark'), 'click', function () {
    var f = L.G.last;
    if (!f) { L.toast('ينتظر إشارة GPS'); return; }
    mark(f.lat, f.lon);
  });
  on($('mPts'), 'click', points);
  on($('mBack'), 'click', function () {
    var t = L.track;
    if (!t.length) { L.toast('ما فيه مسار مسجّل بعد'); return; }
    var a = t[pieceStart()];
    L.setTarget({ n: 'بداية المسار', lat: a[0] / 1e5, lon: a[1] / 1e5 });
    fitTrack(); info(); redraw();
    L.toast('ارجع مع الخط الأصفر إلى بداية المسار');
  });
  var clearAsk = 0;
  on($('mClear'), 'click', function () {
    if (Date.now() - clearAsk > 3000) { clearAsk = Date.now(); L.toast('اضغط «مسح المسار» مرة ثانية للتأكيد'); return; }
    clearAsk = 0; L.trackClear(); info(); redraw(); L.toast('انمسح المسار');
  });
  function fitTrack() {
    var t = L.track.slice(pieceStart()), x0 = 2e9, y0 = 2e9, x1 = -2e9, y1 = -2e9;
    each(t, function (p) { var x = wx(p[1] / 1e5), y = wy(p[0] / 1e5); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    var f = L.G.last;
    if (f) { x0 = Math.min(x0, wx(f.lon)); x1 = Math.max(x1, wx(f.lon)); y0 = Math.min(y0, wy(f.lat)); y1 = Math.max(y1, wy(f.lat)); }
    V.follow = false; meBtn(); V.rot = 0;
    V.x = (x0 + x1) / 2; V.y = (y0 + y1) / 2;
    var span = Math.max((x1 - x0) / (W * 0.8), (y1 - y0) / (H * 0.8), 1e-9);
    V.z = Math.max(5.5, Math.min(16, Math.log(Q / span) / Math.LN2));
  }

  // ---------- places ----------
  var NAMES = ['المخيم', 'السيارة', 'مدخل البر', 'بئر', 'نقطة تجمع', 'مكان جميل'];
  function mark(lat, lon) {
    var html = '<p class="note" dir="ltr" style="text-align:right">' + lat.toFixed(5) + ', ' + lon.toFixed(5) + '</p><div class="quick">';
    each(NAMES, function (n) { html += '<button data-n="' + n + '">' + n + '</button>'; });
    html += '</div><input class="field" id="wpName" type="text" placeholder="أو اكتب اسم"><div class="quick"><button data-n="" class="pill on">احفظ</button></div>';
    L.openSheet('علّم هذا المكان', html, function (b) {
      var n = b.getAttribute('data-n');
      if (n === null) return;
      n = n || $('wpName').value.replace(/^\s+|\s+$/g, '') || ('نقطة ' + (wp.length + 1));
      wp.push({ n: n, lat: +lat.toFixed(6), lon: +lon.toFixed(6), t: Date.now() });
      L.save('wp', wp);
      L.closeSheet(); redraw();
      L.toast('انحفظ: ' + n);
    });
  }
  // one named mark, for the app around the map: where it is; put it somewhere; or (null) take it away
  M.spot = function (n, at) {
    var i = -1;
    each(wp, function (p, k) { if (p.n === n) i = k; });
    if (at === undefined) return i < 0 ? null : wp[i];
    if (i >= 0) wp.splice(i, 1);
    if (at) wp.push({ n: n, lat: +at.lat.toFixed(6), lon: +at.lon.toFixed(6), t: Date.now() });
    L.save('wp', wp); redraw();
  };
  function points() {
    var f = L.G.last, list = wp.map(function (p, i) { return { p: p, i: i, d: f ? L.dist(f.lat, f.lon, p.lat, p.lon) : 0 }; });
    list.sort(function (a, b) { return a.d - b.d; });
    var html = list.length ? '' : '<p class="note">ما فيه نقاط. اضغط «علّم هنا» أو اضغط مطوّل على الخريطة.</p>';
    each(list, function (o) {
      var t = L.target, cur = t && t.lat === o.p.lat && t.lon === o.p.lon;
      html += '<div class="row' + (cur ? ' on' : '') + '"><span class="lbl">' + L.esc(o.p.n) + '<small style="display:block">' +
        (f ? L.dg(o.d < 1000 ? Math.round(o.d) + ' م' : (o.d / 1000).toFixed(1) + ' كم') : '') + '</small></span><span class="acts">' +
        '<button data-act="go" data-i="' + o.i + '">' + (cur ? 'إلغاء' : 'ودّني') + '</button><button data-act="del" data-i="' + o.i + '">حذف</button></span></div>';
    });
    L.openSheet('النقاط', html, function (b) {
      var act = b.getAttribute('data-act'), i = +b.getAttribute('data-i'), p = wp[i];
      if (!act || !p) return;
      if (act === 'go') {
        var t = L.target;
        L.setTarget(t && t.lat === p.lat && t.lon === p.lon ? null : { n: p.n, lat: p.lat, lon: p.lon });
        L.closeSheet(); info(); redraw();
      } else {
        wp.splice(i, 1); L.save('wp', wp);
        var tg = L.target;
        if (tg && tg.lat === p.lat && tg.lon === p.lon) L.setTarget(null);
        points(); redraw();
      }
    });
  }

  // ---------- places by their name and by their kind, without internet ----------
  var KIND = { 0: 'طريق', 1: 'طريق', 2: 'طريق', 3: 'شارع', 4: 'شارع', 20: 'وادي', 21: 'شعيب', 23: 'وادي', 70: 'مدينة', 71: 'مدينة', 72: 'قرية', 73: 'هجرة', 74: 'موقع', 75: 'حي',
    76: 'جبل', 77: 'عين ماء', 78: 'بئر', 80: 'محطة بنزين', 81: 'مسجد', 82: 'مستشفى', 83: 'شرطة', 84: 'مخيم', 85: 'معلم', 86: 'معلم طبيعي', 87: 'مطعم', 88: 'قهوة', 89: 'صيدلية', 90: 'فندق',
    91: 'بقالة', 92: 'صراف', 93: 'تعليم', 94: 'خدمة سيارات', 95: 'دائرة حكومية', 96: 'سوق', 97: 'مخبز', 98: 'كاميرا سرعة' };
  var BOOK = null, POIS = null, asked = null;
  function index(done) {                      // the names and places files, read once when first needed
    if (BOOK && POIS) { done(); return; }
    if (asked) { asked.push(done); return; }
    asked = [done];
    function end() { var a = asked; asked = null; each(a, function (f) { f(); }); }
    function read(b, put) {
      var f = unpack(b), w = f.next(7), x = 0, y = 0;
      f.next(7); w = f.next(3);
      for (var out = [], i = 0; i < w[0]; i++) { var c = w[1].b[w[1].i++], n = f.name(w[2]); x += w[3].s(); y += w[3].s(); out.push(put(n, c, x, y)); }
      return out;
    }
    bytes('map/search.bin', function (b) {
      BOOK = read(b, function (n, c, x, y) { return [n, c, x, y]; });
      bytes('map/pois.bin', function (b) { POIS = read(b, function (n, c, x, y) { return [c, x, y, n]; }); end(); }, function () { POIS = null; end(); });
    }, function () { BOOK = null; end(); });
  }
  // «ضباء» finds ضبا, «الديسه» finds الديسة, «املج» finds أملج: letters people write in more than one way match each other
  function rx(w) {
    var o = '';
    each(w.split(''), function (ch) {
      o += (/[اأإآٱ]/.test(ch) ? '[اأإآٱ]' : /[هة]/.test(ch) ? '[هة]' : /[يىئ]/.test(ch) ? '[يىئ]' : /[وؤ]/.test(ch) ? '[وؤ]' : ch === 'ء' ? 'ء?' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) + '[\u064B-\u0652\u0640]*';
    });
    return o;
  }
  M.find = function (q, done) {
    q = String(q || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/^\s+|\s+$/g, '');
    if (q.length < 2) { done([]); return; }
    index(function () {
      var h = here(), hit = [], words = q.split(/\s+/).map(function (w) { return new RegExp(rx(w), 'i'); }), all = q.split(/\s+/).map(rx).join('\\s+');
      var whole = new RegExp('^(?:ال)?' + all + '$', 'i'), start = new RegExp('^(?:ال)?' + all, 'i'), in1 = words[0], many = words.length > 1;
      function look(n, c, x, y) {
        if (!in1.test(n)) return;
        for (var k = 1; many && k < words.length; k++) if (!words[k].test(n)) return;
        var lat = ilat(y * 16), lon = ilon(x * 16), d = L.dist(h.lat, h.lon, lat, lon), town = c === 70 || c === 71;
        hit.push({ n: n, k: KIND[c] || '', c: c, lat: lat, lon: lon, d: d, z: c >= 20 && c < 24 ? 12 : c < 5 || c >= 77 ? 15.5 : 13,
          s: d / 1000 + (whole.test(n) ? town ? -3000 : 0 : start.test(n) ? town ? 0 : 150 : 400) + (town ? 0 : c === 72 || c === 75 ? 20 : c < 5 ? 40 : 50) });
      }
      each(BOOK || [], function (e) { look(e[0], e[1], e[2], e[3]); });
      each(POIS || [], function (p) { if (p[3]) look(p[3], p[0], p[1], p[2]); });
      hit.sort(function (a, b) { return a.s - b.s; });
      var list = [];                          // one line per name and place: a wadi or a street has many points along its course
      for (var j = 0; j < hit.length && list.length < 40; j++) {
        var dup = false, far = hit[j].c >= 77 ? 250 : 30000;
        for (var k = 0; k < list.length && !dup; k++) dup = list[k].n === hit[j].n && L.dist(list[k].lat, list[k].lon, hit[j].lat, hit[j].lon) < far;
        if (!dup) list.push(hit[j]);
      }
      done(list);
    });
  };
  M.near = function (kinds, done, most) {
    index(function () {
      var h = here(), list = [], x = wx(h.lon) / 16, y = wy(h.lat) / 16;
      each(POIS || [], function (p) { if (kinds.indexOf(p[0]) >= 0) list.push([(p[1] - x) * (p[1] - x) + (p[2] - y) * (p[2] - y), p]); });
      list.sort(function (a, b) { return a[0] - b[0]; });
      done(list.slice(0, most || 20).map(function (e) {
        var p = e[1], lat = ilat(p[2] * 16), lon = ilon(p[1] * 16);
        return { n: p[3] || KIND[p[0]], k: KIND[p[0]], c: p[0], lat: lat, lon: lon, z: 15.5, d: L.dist(h.lat, h.lon, lat, lon) };
      }));
    });
  };
  var WIND8 = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  function here() {
    var f = L.G.last;
    return f ? { lat: f.lat, lon: f.lon } : { lat: ilat(V.y), lon: ilon(V.x) };
  }
  function away(lat, lon) {
    var h = here(), m = L.dist(h.lat, h.lon, lat, lon), b = L.bearing(h.lat, h.lon, lat, lon);
    return L.dg(m < 1000 ? Math.round(m) + ' م' : (m / 1000).toFixed(m < 20000 ? 1 : 0) + ' كم') + ' ' + WIND8[Math.round(b / 45) % 8];
  }
  function results(list, title) {
    var html = '';
    each(list, function (o, i) {
      html += '<div class="row"><span class="lbl">' + L.esc(o.n) + '<small style="display:block">' + o.k + ' · ' + away(o.lat, o.lon) +
        '</small></span><span class="acts"><button data-act="show" data-i="' + i + '">الخريطة</button><button data-act="go" data-i="' + i + '">ودّني</button></span></div>';
    });
    return html || '<p class="note">' + title + '</p>';
  }
  function resultTap(list) {
    return function (b) {
      var act = b.getAttribute('data-act'), o = list[+b.getAttribute('data-i')];
      if (!act || !o) return;
      L.closeSheet();
      if (act === 'go') { L.setTarget({ n: o.n, lat: o.lat, lon: o.lon }); info(); }
      V.follow = act === 'go' && !!L.G.last; meBtn();
      if (act === 'show') { V.x = wx(o.lon); V.y = wy(o.lat); V.z = Math.max(V.z, o.z || 13); }
      M.flash = { x: wx(o.lon), y: wy(o.lat) };
      follow(); redraw();
    };
  }
  function findSheet() {
    var list = [], t = 0, no = 0;
    L.openSheet('ابحث في الخريطة', '<input class="field" id="mQ" type="text" placeholder="مدينة، شارع، مطعم، وادي، جبل…"><div id="mRes"><p class="note">اكتب اسم المكان. البحث بدون إنترنت.</p></div>',
      function (b) { resultTap(list)(b); });
    function run() {
      var q = $('mQ').value, me = ++no;
      if (q.replace(/\s/g, '').length < 2) { $('mRes').innerHTML = '<p class="note">اكتب حرفين أو أكثر. البحث بدون إنترنت.</p>'; return; }
      M.find(q, function (r) {
        if (me !== no || !$('mRes')) return;
        list = r;
        $('mRes').innerHTML = BOOK ? results(list, 'ما لقيت «' + L.esc(q) + '». جرّب جزء من الاسم.') : '<p class="note">ما انفتح فهرس الأسماء</p>';
      });
    }
    on($('mQ'), 'input', function () { clearTimeout(t); t = setTimeout(run, 350); });
    setTimeout(function () { index(function () { /* read while the name is being typed */ }); }, 60);
  }
  // ---------- what is near me ----------
  var CAT = [[80, 'بنزين'], [81, 'مسجد'], [87, 'مطعم'], [88, 'قهوة'], [89, 'صيدلية'], [82, 'مستشفى'], [92, 'صراف'], [91, 'بقالة'], [94, 'ورشة'], [90, 'فندق'], [96, 'سوق'], [83, 'شرطة'], [78, 'بئر'], [84, 'مخيم']];
  function nearSheet(c) {
    c = c || L.load('nearC', 80);
    if (!POIS) {
      L.openSheet('قريب مني', '<p class="note">جاري التجهيز…</p>', function () { /* loading */ });
      index(function () { if (POIS) nearSheet(c); else L.toast('ما انفتحت بيانات الأماكن'); });
      return;
    }
    L.save('nearC', c);
    M.near([c], function (list) {
      var html = '<div class="seg m-cats">', name = KIND[c];
      each(CAT, function (x) { html += '<button data-cat="' + x[0] + '"' + (x[0] === c ? ' class="on"' : '') + '>' + x[1] + '</button>'; });
      html += '</div>' + results(list, 'ما فيه ' + name + ' في البيانات قريب منك.');
      var tapR = resultTap(list);
      L.openSheet('قريب مني', html, function (b) {
        if (b.getAttribute('data-cat')) { nearSheet(+b.getAttribute('data-cat')); return; }
        tapR(b);
      });
    });
  }
  // ---------- other map apps on the unit (OsmAnd, Google Maps, Waze, Petal…) ----------
  function mapApps() {
    if (!L.N.has) { L.toast('تفتح تطبيقات الخرائط من الشاشة نفسها'); return; }
    var re = /map|waze|osmand|organic|navi|sygic|here\.|locus|igo|petal|gps|nav/i, list = L.appList().filter(function (a) { return re.test(a.p + ' ' + a.l); });
    if (!list.length) list = L.appList();
    L.pickApp('افتح تطبيق خرائط', list, function (a) { if (L.N.call('launch', a.p) !== '1') L.toast('ما انفتح ' + a.l); });
  }
  on($('mFind'), 'click', findSheet);
  on($('mNear'), 'click', function () { nearSheet(); });
  on($('mApps'), 'click', mapApps);
  on($('mLayer'), 'click', function () { M.layer(); });
  function drawFlash() {
    var f = M.flash;
    if (!f) return;
    var X = sx(f.x, f.y), Y = sy(f.x, f.y);
    cx.beginPath(); cx.arc(X, Y, 16, 0, Math.PI * 2);
    cx.lineWidth = 3; cx.strokeStyle = '#FF5B4F'; cx.stroke();
    cx.beginPath(); cx.arc(X, Y, 4, 0, Math.PI * 2); cx.fillStyle = '#FF5B4F'; cx.fill();
  }

  // ---------- tap on the map: what is it, how far, and the way to it ----------
  function identify(X, Y) {
    if (!D) return;
    var best = null, bd = 26 * 26, w = toWorld(X, Y);
    each(M.tiles || [], function (t) {
      each(t.p, function (p) {
        var dx = sx(p.x, p.y) - X, dy = sy(p.x, p.y) - Y, d = dx * dx + dy * dy;
        if (d < bd && (p.n || PSIGN[p.c])) { bd = d; best = { n: p.c === 98 ? KIND[98] : p.n || KIND[p.c] || '', k: p.c === 98 && p.n ? 'الحد ' + L.dg(p.n) : KIND[p.c] || '', x: p.x, y: p.y }; }
      });
    });
    if (!best) each(D.cit, function (c) {
      if (c.x < vb[0] || c.x > vb[2] || c.y < vb[1] || c.y > vb[3]) return;
      var dx = sx(c.x, c.y) - X, dy = sy(c.x, c.y) - Y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = { n: c.n, k: c.r ? (c.r === 1 ? 'بلدة' : 'قرية') : 'مدينة', x: c.x, y: c.y }; }
    });
    if (!best) {
      var tol = 14 / s;
      each(M.tiles || [], function (t) {
        each(t.l, function (g) {
          if (w.x < g.b[0] - tol || w.x > g.b[2] + tol || w.y < g.b[1] - tol || w.y > g.b[3] + tol) return;
          var p = g.p;
          for (var i = 2; i < p.length; i += 2) {
            var ax = p[i - 2], ay = p[i - 1], dx = p[i] - ax, dy = p[i + 1] - ay, l2 = dx * dx + dy * dy, u = l2 ? ((w.x - ax) * dx + (w.y - ay) * dy) / l2 : 0;
            u = u < 0 ? 0 : u > 1 ? 1 : u;
            var qx = ax + u * dx, qy = ay + u * dy, d = ((w.x - qx) * (w.x - qx) + (w.y - qy) * (w.y - qy)) * s * s;
            if (d < bd) { bd = d; best = { n: g.n || LCLS[g.c] || '', k: LCLS[g.c] || '', x: qx, y: qy, max: g.max }; }
          }
        });
      });
    }
    if (!best) best = { n: 'نقطة على الخريطة', k: '', x: w.x, y: w.y };
    card(best);
  }
  var LCLS = { 0: 'طريق سريع', 1: 'طريق رئيسي', 2: 'طريق رئيسي', 3: 'طريق', 4: 'طريق', 5: 'طريق', 6: 'شارع', 7: 'درب', 8: 'ممشى', 20: 'وادي', 21: 'شعيب',
    22: 'قناة', 23: 'وادي', 30: 'سكة حديد', 31: 'مدرج', 32: 'حافة جبل' };
  var cardEl = null;
  function card(o) {
    if (!cardEl) { cardEl = document.createElement('div'); cardEl.className = 'm-card'; on(cardEl, 'click', cardTap); }
    var lat = ilat(o.y), lon = ilon(o.x), f = L.G.last;
    cardEl.o = { n: o.n, lat: lat, lon: lon };
    cardEl.innerHTML = '<b>' + L.esc(o.n) + '</b><small>' + (o.k && o.k !== o.n ? o.k + (o.max ? '، السرعة ' + L.dg(o.max) : '') + ' · ' : '') +
      (f ? away(lat, lon) : L.dg(lat.toFixed(5) + ', ' + lon.toFixed(5))) + '</small><span class="acts"><button data-c="go">ودّني</button>' +
      '<button data-c="mark">علّم</button><button data-c="x">✕</button></span>';
    cv.parentNode.appendChild(cardEl);
    cardEl.style.display = 'block';
    M.flash = { x: o.x, y: o.y };
    redraw();
  }
  function cardTap(e) {
    var c = e.target.getAttribute && e.target.getAttribute('data-c'), o = cardEl.o;
    if (!c) return;
    cardEl.style.display = 'none'; M.flash = null;
    if (c === 'go') L.setTarget({ n: o.n, lat: o.lat, lon: o.lon });
    else if (c === 'mark') mark(o.lat, o.lon);
    redraw();
  }

  // ---------- the way along the roads, without internet (A* over the map's own roads) ----------
  // A near place is found over every street of the close tiles. A far one over the main roads of the coarser tiles first;
  // then the stretch ahead of the car and the last one to the door are found again over every street, and the stretch
  // ahead moves on with the car: the line lies on the very road, whatever the distance.
  // FAR: the same on the open road between towns; PER: seconds a kilometre "costs" there beside its time, so that a way
  // 80 km longer is not taken to win a few minutes
  var SPEED = [110, 95, 80, 65, 55, 45, 30, 25], FAR = [110, 100, 90, 72, 60, 50, 30, 25], PER = .012, AHEAD = 30000, DOOR = 12000, ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];
  var RT = null, navEl = null, rerouteAt = 0, offCount = 0, said = {}, routeNo = 0;
  function mpuAt(lat) { return 40075016.7 * Math.cos(lat * RAD) / WORLD; }
  function mpuY(y) { var t = Math.PI * (1 - 2 * y / WORLD); return 40075016.7 / WORLD * 2 / (Math.exp(t) + Math.exp(-t)); }
  function angle(a, b) { return Math.abs(((b - a + 540) % 360 + 360) % 360 - 180); }

  function need(lv, bx, then) {             // the tiles of a box, then what to do with them
    var span = WORLD / Math.pow(2, lv), keys = [], tries = 0;
    for (var tx = Math.floor(bx[0] / span); tx <= Math.floor(bx[2] / span); tx++)
      for (var ty = Math.floor(bx[1] / span); ty <= Math.floor(bx[3] / span); ty++) keys.push([lv, tx, ty]);
    if (keys.length > 30) { then(null); return; }
    (function wait() {
      var ts = [], ready = true;
      each(keys, function (k) { var tl = tile(k[0], k[1], k[2]); if (tl) ts.push(tl); else ready = false; });
      if (!ready && tries++ < 160) { setTimeout(wait, 150); return; }
      setTimeout(function () { then(ts); }, 30);
    })();
  }
  function boxOf(list, pad) {               // around points [x, y, x, y…], with a margin
    var b = [1e30, 1e30, -1e30, -1e30];
    for (var i = 0; i < list.length; i += 2) {
      b[0] = Math.min(b[0], list[i]); b[1] = Math.min(b[1], list[i + 1]); b[2] = Math.max(b[2], list[i]); b[3] = Math.max(b[3], list[i + 1]);
    }
    return [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
  }
  // the roads of these tiles as a net: nodes, and from each node [to, seconds, road]
  function graph(ts, bx, ends, far) {
    var key = {}, G = { x: [], y: [], e: [], r: [], per: far ? PER : 0 };
    function node(x, y) { var k = x + ',' + y, i = key[k]; if (i === undefined) { i = key[k] = G.x.length; G.x.push(x); G.y.push(y); G.e.push([]); } return i; }
    function atEnd(b) {
      for (var i = 0; i < ends.length; i++) { var p = ends[i], m = 1500 / mpuY(p.y); if (b[2] >= p.x - m && b[0] <= p.x + m && b[3] >= p.y - m && b[1] <= p.y + m) return true; }
      return false;
    }
    each(ts, function (tl) {
      each(tl.l, function (g) {
        if (g.c > 7 || g.b[2] < bx[0] || g.b[0] > bx[2] || g.b[3] < bx[1] || g.b[1] > bx[3]) return;
        if (g.c === 6 && !atEnd(g.b)) return;       // side streets only around the ends
        var p = g.p, m = mpuY(p[1]), prev = node(p[0], p[1]), id = G.r.length;
        var v = 1 / (3.6 * m / (far ? Math.min(g.max || FAR[g.c], 120) : g.max || SPEED[g.c]) + G.per * m);
        G.r.push(g);
        for (var i = 2; i < p.length; i += 2) {
          var cur = node(p[i], p[i + 1]), dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1], cost = Math.sqrt(dx * dx + dy * dy) / v;
          if (g.one !== 2) G.e[prev].push(cur, cost, id);
          if (g.one !== 1) G.e[cur].push(prev, cost, id);
          prev = cur;
        }
      });
    });
    return G;
  }
  // from the road at one place to the road at another: a, b = {x, y, max: how far the road may be, brg: the way it heads}
  function solve(G, a, b) {
    var n = G.x.length, up = new Int32Array(n), i, k, e;
    for (i = 0; i < n; i++) up[i] = i;
    function root(j) { while (up[j] !== j) { up[j] = up[up[j]]; j = up[j]; } return j; }
    for (i = 0; i < n; i++) { e = G.e[i]; for (k = 0; k < e.length; k += 3) { var r1 = root(i), r2 = root(e[k]); if (r1 !== r2) up[r1] = r2; } }
    // the stretches of road around a place, and how near each connected part of the net comes to it
    function around(o) {
      var m = mpuY(o.y), lim = o.max / m, list = [], best = {};
      for (var i = 0; i < n; i++) {
        var ax = G.x[i], ay = G.y[i], e = G.e[i];
        for (var k = 0; k < e.length; k += 3) {
          var j = e[k], cx1 = G.x[j], cy1 = G.y[j];
          if ((ax < o.x - lim && cx1 < o.x - lim) || (ax > o.x + lim && cx1 > o.x + lim) || (ay < o.y - lim && cy1 < o.y - lim) || (ay > o.y + lim && cy1 > o.y + lim)) continue;
          var dx = cx1 - ax, dy = cy1 - ay, l2 = dx * dx + dy * dy, u = l2 ? ((o.x - ax) * dx + (o.y - ay) * dy) / l2 : 0;
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          var px = ax + u * dx, py = ay + u * dy, d = Math.sqrt((o.x - px) * (o.x - px) + (o.y - py) * (o.y - py)) * m;
          if (d > o.max) continue;
          var r = root(i), away = o.brg >= 0 && l2 ? angle(o.brg, Math.atan2(dx, -dy) / RAD) : 0;
          if (!(best[r] <= d)) best[r] = d;
          list.push({ a: i, b: j, d: d, u: u, x: px, y: py, c: e[k + 1], r: r, id: e[k + 2], pen: d / 5 + (away > 100 ? 120 : away > 60 ? 12 : 0) });
        }
      }
      return { list: list, best: best };
    }
    var A = around(a), B = around(b), parts = [], near = null;
    for (var r in A.best) if (B.best[r] !== undefined) parts.push(+r);
    parts.sort(function (x, y) { return A.best[x] + B.best[x] - A.best[y] - B.best[y]; });
    for (i = 0; i < parts.length && i < 5; i++) {       // the two sides of a highway may not meet here at all: the nearer one may run the other way
      var w = within(G, a, b, A, B, parts[i]);
      if (w && !w.cut) return w;
      if (w && (!near || w.gap < near.gap)) near = w;
    }
    return near;
  }
  // the quickest way in one connected part of the net
  function within(G, a, b, A, B, part) {
    var n = G.x.length, i, k, e;
    var first = {}, last = {}, T = n, direct = null;
    each(A.list, function (s) {
      if (s.r !== part || s.d > A.best[part] + 60) return;
      var c = s.pen + (1 - s.u) * s.c;
      if (!first[s.b] || c < first[s.b].cost) { first[s.b] = s; s.cost = c; }
      each(B.list, function (q) {               // both on the same stretch of road
        if (q.a === s.a && q.b === s.b && q.u > s.u && (!direct || s.pen + q.pen < direct.p)) direct = { s: s, q: q, p: s.pen + q.pen, c: (q.u - s.u) * s.c };
      });
    });
    each(B.list, function (s) {
      if (s.r !== part || s.d > B.best[part] + 40) return;
      var c = s.pen + s.u * s.c;
      if (!last[s.a] || c < last[s.a].cost) { last[s.a] = s; s.cost = c; }
    });
    // A*: time on the road, guessed at 140 km/h in a straight line
    var N = n + 1, gS = new Float64Array(N), from = new Int32Array(N), via = new Int32Array(N), done = new Uint8Array(N), heap = [], vmax = 140 / 3.6 / mpuY(Math.max(a.y, b.y));
    for (i = 0; i < N; i++) { gS[i] = 1e30; from[i] = -1; }
    function h(i) { if (i === T) return 0; var dx = G.x[i] - b.x, dy = G.y[i] - b.y; return Math.sqrt(dx * dx + dy * dy) / vmax * .97; }
    function push(i, f) { heap.push([f, i]); var k = heap.length - 1; while (k) { var pk = (k - 1) >> 1; if (heap[pk][0] <= heap[k][0]) break; var tmp = heap[pk]; heap[pk] = heap[k]; heap[k] = tmp; k = pk; } }
    function pop() {
      var top = heap[0], lastE = heap.pop();
      if (heap.length) {
        heap[0] = lastE;
        for (var k = 0; ;) {
          var l = 2 * k + 1, r = l + 1, m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          var tmp = heap[m]; heap[m] = heap[k]; heap[k] = tmp; k = m;
        }
      }
      return top;
    }
    for (k in first) { gS[+k] = first[k].cost; from[+k] = -2; via[+k] = first[k].id; push(+k, gS[+k] + h(+k)); }
    var end = -1, steps = 0;
    while (heap.length && steps++ < 1500000) {
      var u = pop()[1];
      if (done[u]) continue;
      done[u] = 1;
      if (u === T) { end = T; break; }
      e = G.e[u];
      for (k = 0; k < e.length; k += 3) { var w = e[k], c = gS[u] + e[k + 1]; if (c < gS[w]) { gS[w] = c; from[w] = u; via[w] = e[k + 2]; push(w, c + h(w)); } }
      if (last[u] && gS[u] + last[u].cost < gS[T]) { gS[T] = gS[u] + last[u].cost; from[T] = u; via[T] = last[u].id; push(T, gS[T]); }
    }
    var gap = B.best[part], tail = null;
    if (end < 0) {                            // one-way streets close the last bit: as near as the way comes
      var bd = 1e30;
      for (i = 0; i < n; i++) if (done[i]) { var ex = G.x[i] - b.x, ey = G.y[i] - b.y, ed = ex * ex + ey * ey; if (ed < bd) { bd = ed; end = i; } }
      gap = Math.sqrt(bd) * mpuY(b.y);
      if (end < 0 || gap > Math.max(b.max, 2500)) return null;
    } else tail = last[from[T]];
    var path = [], ids = [], pts = [], secs;
    if (direct && (tail === null || direct.p + direct.c < gS[T])) {
      pts.push(direct.s.x, direct.s.y, direct.q.x, direct.q.y); ids.push(direct.s.id); secs = direct.c; gap = direct.q.d;
    } else {
      for (i = end === T ? from[T] : end; i >= 0; i = from[i]) { path.push(i); ids.push(via[i]); }
      path.reverse(); ids.reverse();
      var s0 = first[path[0]];
      pts.push(s0.x, s0.y);
      each(path, function (i) { pts.push(G.x[i], G.y[i]); });
      if (tail) { pts.push(tail.x, tail.y); ids.push(tail.id); }
      secs = end === T ? gS[T] - s0.pen - tail.pen : gS[end] - s0.pen;
    }
    var R = { pts: pts, cum: [0], total: 0, time: Math.max(1, secs), turns: [], gap: gap, cut: end !== T && !direct };
    for (i = 2; i < pts.length; i += 2) {
      var ddx = pts[i] - pts[i - 2], ddy = pts[i + 1] - pts[i - 1];
      R.total += Math.sqrt(ddx * ddx + ddy * ddy) * mpuY(pts[i + 1]); R.cum.push(R.total);
    }
    R.time = Math.max(1, R.time - G.per * R.total);
    turns(G, R, path, ids);
    return R;
  }
  // what to tell the driver: only where there is a choice, by how the way bends over the metres before and after it
  function turns(G, R, path, ids) {
    var ring = null, lastAt = -99;
    function isRing(g) { var p = g.p, e = p.length - 2; return g.one === 1 && e > 6 && p[0] === p[e] && p[1] === p[e + 1]; }
    function brg(d0, d1) { var p = spot(R, d0), q = spot(R, d1); return Math.atan2(q.x - p.x, -(q.y - p.y)) / RAD; }
    for (var i = 0; i < path.length - 1; i++) {           // node i is point i + 1; it is reached by ids[i] and left by ids[i + 1]
      var at = R.cum[i + 1], e = G.e[path[i]], prev = i ? path[i - 1] : -1, seen = {}, ways = 0, g0 = G.r[ids[i]], g1 = G.r[ids[i + 1]], k;
      for (k = 0; k < e.length; k += 3) if (e[k] !== prev && !seen[e[k]]) { seen[e[k]] = 1; ways++; }
      if (ring) {                                       // on a roundabout: count the ways out until ours
        var out = false;
        for (k = 0; k < e.length; k += 3) if (!isRing(G.r[e[k + 2]])) out = true;
        if (out) ring.n++;
        if (!isRing(g1)) { ring.t.say = 'عند الدوار خذ المخرج ' + (ORD[Math.max(1, ring.n) - 1] || 'الأخير'); ring.t.n = nameAfter(i + 1); ring = null; lastAt = at; }
        continue;
      }
      if (isRing(g1) && !isRing(g0)) { ring = { n: 0, t: { at: at, k: 'o', say: 'ادخل الدوار', n: '' } }; R.turns.push(ring.t); continue; }
      var tr = brg(Math.min(at + 1, R.total - 1), Math.min(R.total, at + 28)) - brg(Math.max(0, at - 28), Math.max(0, at - 1));
      while (tr > 180) tr -= 360;
      while (tr < -180) tr += 360;
      var b = Math.abs(tr), side = tr > 0 ? 'يمين' : 'يسار', fork = b > 11 && b <= 35 && (g0.c !== g1.c || g0.n !== g1.n) && g0.c < 6;
      if (b <= 35 && !fork) continue;
      if (ways < 2 && !(b > 35 && (g0.n !== g1.n || g0.c !== g1.c))) continue;      // no choice here: only coming out onto another road is worth a word
      if (at - lastAt < 26 && b < 150) continue;          // one corner drawn in two bits
      lastAt = at;
      R.turns.push({ at: at, k: b > 150 ? 'u' : tr > 0 ? 'r' : 'l', say: b > 150 ? 'ارجع للخلف' : (fork ? 'خلك ' : 'لف ') + side, n: nameAfter(i + 1) });
    }
    function nameAfter(j) { for (var d = R.cum[j]; j < ids.length && R.cum[j] - d < 90; j++) if (G.r[ids[j]].n) return G.r[ids[j]].n; return ''; }
  }
  function spot(r, d) {                       // the point that far along a way
    var c = r.cum, lo = 0, hi = c.length - 1;
    d = Math.max(0, Math.min(r.total, d));
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (c[m] <= d) lo = m; else hi = m; }
    var u = c[hi] > c[lo] ? (d - c[lo]) / (c[hi] - c[lo]) : 0, p = r.pts;
    return { x: p[2 * lo] + (p[2 * hi] - p[2 * lo]) * u, y: p[2 * lo + 1] + (p[2 * hi + 1] - p[2 * lo + 1]) * u, i: lo };
  }
  function piece(r, d0, d1) {                 // a stretch of a way, as a way of its own
    var a = spot(r, d0), b = spot(r, d1), o = { pts: [a.x, a.y], cum: [0], total: Math.max(0, d1 - d0), turns: [], coarse: r.coarse, time: r.total ? r.time * (d1 - d0) / r.total : 0 };
    for (var i = a.i + 1; i <= b.i; i++) if (r.cum[i] > d0 && r.cum[i] < d1) { o.pts.push(r.pts[2 * i], r.pts[2 * i + 1]); o.cum.push(r.cum[i] - d0); }
    o.pts.push(b.x, b.y); o.cum.push(o.total);
    each(r.turns, function (t) { if (t.at > d0 && t.at < d1) o.turns.push({ at: t.at - d0, k: t.k, say: t.say, n: t.n }); });
    return o;
  }
  function join(t, legs, was) {               // the stretches one after another: what is drawn and followed
    var r = { t: t, legs: legs, pts: [], cum: [], total: 0, time: 0, turns: [], seg: was ? was.seg : 0, endGap: legs[legs.length - 1].gap || 0 };
    each(legs, function (g) {
      var off = r.total, k = r.pts.length, i;
      if (k) { var dx = g.pts[0] - r.pts[k - 2], dy = g.pts[1] - r.pts[k - 1]; off += Math.sqrt(dx * dx + dy * dy) * mpuY(g.pts[1]); }
      for (i = 0; i < g.cum.length; i++) { r.pts.push(g.pts[2 * i], g.pts[2 * i + 1]); r.cum.push(off + g.cum[i]); }
      each(g.turns, function (n) { r.turns.push({ at: off + n.at, k: n.k, say: n.say, n: n.n }); });
      g.from = off; r.total = g.to = off + g.total; r.time += g.time;
    });
    return r;
  }
  M.route = function (t) {
    var f = L.G.last, me = ++routeNo;
    if (!t) { RT = null; navShow(); redraw(); return; }
    if (!f) { RT = null; navShow(); return; }
    var a = { x: wx(f.lon), y: wy(f.lat), brg: f.spd > 8 && f.brg >= 0 ? f.brg : -1, max: 3000 }, b = { x: wx(t.lon), y: wy(t.lat), brg: -1, max: 8000 };
    var dist = L.dist(f.lat, f.lon, t.lat, t.lon), lv = dist <= 35000 ? 10 : dist <= 220000 ? 8 : 6;
    if (!(RT && RT.pts && RT.t.lat === t.lat && RT.t.lon === t.lon)) RT = { t: t, pts: null, busy: true };      // a way drawn again: the old line stays until then
    said = {}; offCount = 0;
    navShow('جاري رسم الطريق…');
    (function go(lv, wide) {                  // the roads around both places; if they do not join there, a wider look, then the wider roads
      var bx = boxOf([a.x, a.y, b.x, b.y], Math.max(dist * wide, 5000) / mpuAt(f.lat));
      need(lv, bx, function (ts) {
        if (me !== routeNo) return;
        var r = ts && solve(graph(ts, bx, [a, b], lv < 10), a, b);
        if (!r && wide < .5) { go(lv, .9); return; }
        if (!r && lv > 6) { go(lv - 2, .35); return; }
        if (!r) { RT = { t: t, pts: null, line: true }; navUpdate(L.G.last); redraw(); return; }      // no road goes there: a line, and how far
        if (lv === 10) { RT = join(t, [r]); navUpdate(L.G.last); redraw(); return; }
        r.coarse = lv === 8 ? 190 : 520;
        RT = join(t, [r]); RT.far = r; RT.dA = RT.fine = 0; RT.dB = r.total; RT.a = a; RT.busy = true;
        navUpdate(L.G.last); redraw();
        ahead(me, function () { door(me, b); });
      });
    })(lv, .35);
  };
  // the next stretch before the car, over every street
  function ahead(me, then) {
    var r = RT, d0 = r.dA, d1 = Math.min(r.dB, d0 + AHEAD);
    if (r.dB - d1 < 6000) d1 = r.dB;
    r.busy = true;
    var q = piece(r.far, d0, d1), e = spot(r.far, d1), e0 = spot(r.far, Math.max(d0, d1 - 400)), s = spot(r.far, d0), s1 = spot(r.far, Math.min(d1, d0 + 400));
    var a = d0 ? { x: s.x, y: s.y, brg: Math.atan2(s1.x - s.x, -(s1.y - s.y)) / RAD + 360, max: 700 } : r.a;
    var b = { x: e.x, y: e.y, brg: Math.atan2(e.x - e0.x, -(e.y - e0.y)) / RAD + 360, max: 700 };
    a.brg = a.brg < 0 ? -1 : a.brg % 360; b.brg %= 360;
    var bx = boxOf(q.pts.concat([a.x, a.y]), 3000 / mpuY(s.y));
    need(10, bx, function (ts) {
      if (me !== routeNo || RT !== r) return;
      var g = ts && solve(graph(ts, bx, d0 ? [] : [a]), a, b);
      if (g && g.total > (d1 - d0) * 1.5 + 4000) g = null;                  // found only a long way round: the main road is right
      settle(r, g, d0, d1);
      if (then) then();
    });
  }
  function settle(r, g, d0, d1) {             // the stretch d0…d1 of the far way, now known street by street (or not)
    var legs = r.legs.slice(0, r.fine || 0), n = join(r.t, legs.concat([g || piece(r.far, d0, d1)], d1 < r.dB ? [piece(r.far, d1, r.dB)] : [], r.door ? [r.door] : []), r);
    n.far = r.far; n.a = r.a; n.door = r.door; n.dA = d1; n.dB = r.dB; n.fine = legs.length + 1;
    if (!n.door) n.endGap = r.far.gap;
    RT = n; navUpdate(L.G.last); redraw();
  }
  // the last stretch, to the door
  function door(me, b) {
    var r = RT;
    if (me !== routeNo || !r || !r.far || r.door) return;
    var d0 = Math.max(r.dA, r.far.total - DOOR), s = spot(r.far, d0), s1 = spot(r.far, Math.min(r.far.total, d0 + 400)), q = piece(r.far, d0, r.far.total);
    var a = { x: s.x, y: s.y, brg: (Math.atan2(s1.x - s.x, -(s1.y - s.y)) / RAD + 360) % 360, max: 700 }, bx = boxOf(q.pts.concat([b.x, b.y]), 3000 / mpuY(b.y));
    need(10, bx, function (ts) {
      if (me !== routeNo || RT !== r) return;
      var g = ts && solve(graph(ts, bx, [b]), a, b);
      if (!g || g.gap > r.far.gap + 50) return;
      var n = join(r.t, r.legs.slice(0, r.fine).concat(d0 > r.dA ? [piece(r.far, r.dA, d0)] : [], [g]), r);
      n.far = r.far; n.a = r.a; n.dA = r.dA; n.dB = d0; n.door = g; n.fine = r.fine;
      RT = n; navUpdate(L.G.last); redraw();
    });
  }
  M.way = function () { return RT && { t: RT.t, total: RT.total, time: RT.time, left: RT.left, secs: RT.secs, gap: RT.endGap, pts: RT.pts, turns: RT.turns, line: !!RT.line, dA: RT.dA, dB: RT.dB, legs: RT.legs && RT.legs.map(function (g) { return [Math.round(g.from), Math.round(g.to), g.coarse || 0]; }) }; };
  function drawRoute() {
    if (!RT || !RT.pts) return;
    var p = RT.pts, from = Math.max(0, (RT.seg || 0) * 2);
    cx.lineJoin = 'round'; cx.lineCap = 'round'; dash([]);
    for (var pass = 0; pass < 2; pass++) {
      cx.beginPath();
      cx.moveTo(sx(car.x, car.y), sy(car.x, car.y));
      if (RT.on) cx.lineTo(sx(RT.on[0], RT.on[1]), sy(RT.on[0], RT.on[1]));          // to the road first, then along it
      for (var i = from + 2; i < p.length; i += 2) cx.lineTo(sx(p[i], p[i + 1]), sy(p[i], p[i + 1]));
      cx.strokeStyle = pass ? '#3DA9FC' : 'rgba(8,30,60,.9)';
      cx.lineWidth = pass ? 6 : 10;
      cx.stroke();
    }
    var e = p.length - 2, t = RT.t;
    if (RT.endGap > 40) {      // from the last road to the place itself
      cx.beginPath(); dash([8, 7]); cx.moveTo(sx(p[e], p[e + 1]), sy(p[e], p[e + 1])); cx.lineTo(sx(wx(t.lon), wy(t.lat)), sy(wx(t.lon), wy(t.lat)));
      cx.strokeStyle = '#3DA9FC'; cx.lineWidth = 3; cx.stroke(); dash([]);
    }
  }
  function navUpdate(f) {
    if (!RT || !f) return;
    if (!RT.pts) {
      if (!RT.line) return;                   // still being drawn
      var gone = L.dist(f.lat, f.lon, RT.t.lat, RT.t.lon);
      if (gone < 60) { reached(); return; }
      navShow('<b class="turn t-s"></b><span>كمّل على الخط إلى ' + L.esc(RT.t.n) + '</span><small>باقي ' + fmt(gone) + '، ما فيه طريق مرسوم يوصل له</small>', true);
      return;
    }
    var p = RT.pts, x = wx(f.lon), y = wy(f.lat), mpu = mpuAt(f.lat), best = RT.seg || 0, bd = 1e30, bu = 0;
    for (var i = Math.max(0, best - 30); i < Math.min(p.length / 2 - 1, best + 160); i++) {
      var ax = p[2 * i], ay = p[2 * i + 1], dx = p[2 * i + 2] - ax, dy = p[2 * i + 3] - ay, l2 = dx * dx + dy * dy, u = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      var d = (x - ax - u * dx) * (x - ax - u * dx) + (y - ay - u * dy) * (y - ay - u * dy);
      if (d < bd) { bd = d; best = i; bu = u; }
    }
    var off = Math.sqrt(bd) * mpu;
    RT.seg = best;
    RT.on = [p[2 * best] + (p[2 * best + 2] - p[2 * best]) * bu, p[2 * best + 1] + (p[2 * best + 3] - p[2 * best + 1]) * bu];
    var done = RT.cum[best] + (RT.cum[best + 1] - RT.cum[best]) * bu, left = RT.total - done, leg = null;
    each(RT.legs, function (g) { if (!leg && done <= g.to + 1) leg = g; });
    if (off > Math.max(60, Math.min(120, (f.acc || 0) * 2), (leg && leg.coarse) || 0)) {
      if (++offCount >= 3 && Date.now() - rerouteAt > 12000) { rerouteAt = Date.now(); offCount = 0; M.route(RT.t); return; }
    } else offCount = 0;
    if (RT.far && RT.fine && !RT.busy && RT.dA < RT.dB && RT.legs[RT.fine - 1].to - done < 9000) ahead(routeNo);
    var near = L.dist(f.lat, f.lon, RT.t.lat, RT.t.lon);
    if (near < 60 || (left < 40 && near < 120)) { reached(); return; }
    if (left < 40) { RT = { t: RT.t, pts: null, line: true }; navUpdate(f); redraw(); return; }      // the road ends before the place: the line leads on
    var next = null;
    each(RT.turns, function (tn) { if (!next && tn.at > done + 5) next = tn; });
    var eta = RT.total ? RT.time * left / RT.total : 0, html;
    RT.left = left; RT.secs = eta;
    var on2 = next && next.n ? ' على ' + next.n : '';
    var dir = Math.atan2(p[2 * best + 2] - p[2 * best], -(p[2 * best + 3] - p[2 * best + 1])) / RAD;
    if (done < 400 && f.spd > 8 && f.brg >= 0 && angle(f.brg, dir) > 120) {          // the way begins behind the car
      if (!said.back) { said.back = 1; speak('ارجع للخلف إذا قدرت'); }
      navShow('<b class="turn t-u"></b><span>ارجع للخلف' + (next ? '، وبعدها ' + next.say + L.esc(on2) : '') + '</span><small>' + L.esc(RT.t.n) + ': باقي ' + fmt(left) + ' · ' + L.mins(Math.max(1, Math.round(eta / 60))) + '</small>', true);
      return;
    }
    if (next) {
      var dn = next.at - done, id = Math.round(next.at), far = f.spd > 80 ? 900 : 450;
      if (dn > 4000) html = '<b class="turn t-s"></b><span>كمّل ' + fmt(dn) + (M.road && M.road.n ? ' على ' + L.esc(M.road.n) : '') + '</span>';
      else html = '<b class="turn t-' + next.k + '"></b><span>بعد ' + fmt(dn) + ' ' + next.say + L.esc(on2) + '</span>';
      if (dn < far && dn > 200 && !said[id + 'a']) { said[id + 'a'] = 1; speak('بعد ' + (dn > 950 ? 'كيلو' : Math.round(dn / 50) * 50 + ' متر') + ' ' + next.say + on2); }
      if (dn < 90 && !said[id + 'b']) { said[id + 'b'] = 1; speak(next.say + on2); }
    } else html = '<b class="turn t-s"></b><span>كمّل على الطريق</span>';
    navShow(html + '<small>' + L.esc(RT.t.n) + ': باقي ' + fmt(left) + ' · ' + L.mins(Math.max(1, Math.round(eta / 60))) + ' · الوصول ' + clock(Date.now() + eta * 1000) + '</small>', true);
  }
  function reached() { var n = RT.t.n; speak('وصلت إلى ' + n); L.toast('وصلت إلى ' + n); L.setTarget(null); }
  function clock(t) { var d = new Date(t), h = d.getHours(), m = d.getMinutes(); if (L.S.h12) h = h % 12 || 12; return L.dg(h + ':' + (m < 10 ? '0' : '') + m); }
  function fmt(m) { return L.dg(m < 1000 ? Math.round(m / 10) * 10 + ' م' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' كم'); }
  function speak(t) { if (L.S.voice && L.N.has) L.N.call('tts', t); }
  function navShow(html, isHtml) {
    if (!navEl) {
      navEl = document.createElement('div'); navEl.className = 'm-nav';
      on(navEl, 'click', function (e) { if (e.target.getAttribute && e.target.getAttribute('data-end')) L.setTarget(null); });
    }
    if (!html) { navEl.style.display = 'none'; boxCls(); return; }
    navEl.innerHTML = (isHtml ? html : '<span>' + html + '</span>') + '<button data-end="1">إنهاء</button>';
    if (navEl.parentNode !== cv.parentNode) cv.parentNode.appendChild(navEl);
    navEl.style.display = 'block';
    boxCls();
  }
  // classes on the map's box: «nav» while the way is shown (the clock moves under it), «day» for the light colours
  function boxCls() {
    var nav = !!(navEl && navEl.style.display === 'block');
    each([box, L.homeMap], function (b) {
      if (!b) return;
      var on = b === cv.parentNode;
      cls(b, 'mnav', on && nav); cls(b, 'mday', on && DAY);
    });
  }
  function cls(el, c, want) {          // only this class: the host's own classes on the box stay
    var s = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ');
    el.className = (s + (want ? c : '')).replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' ');
  }
  // the home screen keeps a live map too: the same canvas moves between there and the full map
  M.home = function (el) {
    mode = 'home'; paused = false;
    el.insertBefore(cv, el.firstChild);
    if (cardEl && cardEl.parentNode) el.appendChild(cardEl);
    if (navEl && navEl.parentNode) el.appendChild(navEl);
    isOpen = true;
    if (!D) { D = build(window.KSAMAP); window.KSAMAP = null; }
    V.follow = true; autoZ = true;
    var f = L.G.last, h = L.home();
    if (!f) { V.x = wx(h.lon); V.y = wy(h.lat); V.z = 12; }
    follow(true); size();
  };

  M.zoom = function (d) { setView(); zoomAt(d, ox, oy); };
  M.pause = function (b) { paused = b; if (!b) redraw(); };
  M.unhome = function () {          // the home screen went back to the speed dial
    if (mode !== 'home') return;
    mode = 'full'; box.insertBefore(cv, box.firstChild);
    if (cardEl && cardEl.parentNode) box.appendChild(cardEl);
    if (navEl && navEl.parentNode) box.appendChild(navEl);
    isOpen = false;
  };

  // ---------- the heading tape over the home map, with the Qibla on it ----------
  var ACC = null, KB = [21.422487, 39.826206], CARD = { 0: 'ش', 90: 'ق', 180: 'ج', 270: 'غ' };
  function accent() {
    try { return (L.accent && L.accent()) || getComputedStyle($('pName')).color || '#F4B23E'; } catch (e) { return '#F4B23E'; }
  }
  M.retheme = function () { ACC = null; redraw(); };
  M.tickDay = function () { if (dayNow() !== DAY) redraw(); };
  function tape() {
    var hd = ((-V.rot / RAD) % 360 + 360) % 360, h = Math.round(Math.max(34, Math.min(52, H * 0.075))), ppd = W / 112, c = W / 2;
    var f = L.G.last, qd = null, fs = Math.round(h * 0.34);
    if (f) qd = ((L.bearing(f.lat, f.lon, KB[0], KB[1]) - hd + 540) % 360) - 180;
    var g = cx.createLinearGradient(0, 0, 0, h * 1.6);
    g.addColorStop(0, 'rgba(5,8,12,.9)'); g.addColorStop(0.62, 'rgba(5,8,12,.55)'); g.addColorStop(1, 'rgba(5,8,12,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, W, h * 1.6);
    cx.font = '600 ' + fs + 'px Plex, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.lineCap = 'butt'; cx.strokeStyle = 'rgba(238,242,246,.5)'; cx.lineWidth = 1.2;
    var from = Math.ceil((hd - 56) / 5) * 5, d, X, n;
    cx.beginPath();
    for (d = from; d <= hd + 56; d += 5) {
      X = c + (d - hd) * ppd; n = (d % 360 + 360) % 360;
      cx.moveTo(X, h * (n % 30 ? 0.74 : 0.6)); cx.lineTo(X, h * 0.92);
    }
    cx.stroke();
    for (d = Math.ceil((hd - 56) / 30) * 30; d <= hd + 56; d += 30) {
      X = c + (d - hd) * ppd; n = (d % 360 + 360) % 360;
      if (Math.abs(d - hd) < 10 || (qd !== null && Math.abs(d - hd - qd) < 7)) continue;     // room for the heading and the Kaaba
      cx.fillStyle = CARD[n] !== undefined ? '#EEF2F6' : 'rgba(238,242,246,.62)';
      cx.fillText(CARD[n] !== undefined ? CARD[n] : L.dg(n), X, h * 0.32);
    }
    if (qd !== null) {               // the Qibla: the Kaaba on the tape, or at its edge with the way to turn
      var out = Math.abs(qd) > 52, QX = c + Math.max(-52, Math.min(52, qd)) * ppd, k = h * 0.36, facing = Math.abs(qd) < 4;
      if (!facing) kaaba(QX, h * 0.32, k);
      if (out) {
        cx.fillStyle = ACC; cx.beginPath();
        var dir = qd > 0 ? 1 : -1, ax = QX - dir * k * 1.05;
        cx.moveTo(ax + dir * k * 0.42, h * 0.32); cx.lineTo(ax - dir * k * 0.12, h * 0.32 - k * 0.42); cx.lineTo(ax - dir * k * 0.12, h * 0.32 + k * 0.42);
        cx.closePath(); cx.fill();
      }
    }
    // the heading itself in the middle, gold when the car faces the Qibla
    var bw = fs * 3.4, bh = h * 0.58, onQ = qd !== null && Math.abs(qd) < 4;
    cx.fillStyle = 'rgba(5,8,12,.92)'; rrect(c - bw / 2, h * 0.04, bw, bh, bh * 0.3); cx.fill();
    cx.lineWidth = 1.6; cx.strokeStyle = onQ ? '#D4AF37' : ACC; cx.stroke();
    cx.beginPath(); cx.moveTo(c - h * 0.13, h * 0.04 + bh); cx.lineTo(c + h * 0.13, h * 0.04 + bh); cx.lineTo(c, h * 0.04 + bh + h * 0.16); cx.closePath();
    cx.fillStyle = onQ ? '#D4AF37' : ACC; cx.fill();
    if (onQ) { kaaba(c - fs * 0.95, h * 0.04 + bh / 2, h * 0.3); cx.fillStyle = '#D4AF37'; cx.fillText(L.dg(Math.round(hd) % 360), c + fs * 0.45, h * 0.04 + bh / 2 + 1); }
    else { cx.fillStyle = '#EEF2F6'; cx.fillText(L.dg(Math.round(hd) % 360) + '°', c, h * 0.04 + bh / 2 + 1); }
    cx.lineCap = 'round';
  }
  function kaaba(X, Y, k) {         // a small Kaaba: black cube, gold band, the door
    cx.fillStyle = '#0D0D0D'; cx.fillRect(X - k / 2, Y - k / 2, k, k);
    cx.fillStyle = '#D4AF37'; cx.fillRect(X - k / 2, Y - k * 0.24, k, k * 0.13); cx.fillRect(X + k * 0.08, Y + k * 0.02, k * 0.18, k * 0.34);
    cx.lineWidth = 1; cx.strokeStyle = 'rgba(238,242,246,.7)'; cx.strokeRect(X - k / 2, Y - k / 2, k, k);
  }
  function rrect(x, y, w, h, r) {
    cx.beginPath(); cx.moveTo(x + r, y); cx.lineTo(x + w - r, y); cx.arcTo(x + w, y, x + w, y + r, r); cx.lineTo(x + w, y + h - r);
    cx.arcTo(x + w, y + h, x + w - r, y + h, r); cx.lineTo(x + r, y + h); cx.arcTo(x, y + h, x, y + h - r, r); cx.lineTo(x, y + r);
    cx.arcTo(x, y, x + r, y, r); cx.closePath();
  }

  // ---------- open / close ----------
  M.open = function () {
    mode = 'full'; paused = false;
    box.insertBefore(cv, box.firstChild);
    if (cardEl && cardEl.parentNode) box.appendChild(cardEl);
    if (navEl && navEl.parentNode) box.appendChild(navEl);
    isOpen = true;
    if (!D) { D = build(window.KSAMAP); window.KSAMAP = null; }
    $('mLoad').hidden = true;
    var f = L.G.last, h = L.home(), at = L.mapAt;
    V.z = L.load('mapZ', f ? 11 : 9);
    if (f) { V.follow = true; } else { V.follow = false; V.x = wx(h.lon); V.y = wy(h.lat); }
    if (at) { V.follow = false; V.x = wx(at.lon); V.y = wy(at.lat); V.z = at.z; L.mapAt = null; }   // «على الخريطة» from the suggestions
    follow(); meBtn(); northBtn(); layerBtn(); size(); info();
  };
  M.close = function () {
    L.trackSave();
    if (L.homeMap) { M.home(L.homeMap); return; }     // back to the live map on the home screen
    isOpen = false;
  };
  M.size = size;
})();
