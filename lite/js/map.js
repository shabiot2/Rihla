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
    var d = { land: [], reg: [] };
    each(K.land, function (poly) { var r = poly.map(dec); d.land.push({ rings: r, b: bb(r) }); });
    d.ksa = K.ksa.map(dec);
    each(K.reg, function (r) { var rings = r[3].map(dec); d.reg.push({ n: r[0], rings: rings, b: bb(rings) }); });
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
    '#5DB3E8': '#2B84C6', '#5CCB8A': '#1F9D57', '#FF5B4F': '#E0352B', '#6EA8FF': '#2F6FE0', '#C9B896': '#7D6C4A', '#8DB3D9': '#3D6E9E',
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
    var z = V.z, i, f;
    var sat = V.layer === 'sat';
    if (sat) satellite(z);
    else {
      // the neighbours only as dark land for the coasts; the Kingdom in the colour of its sand
      cx.fillStyle = C('#121820');
      cx.beginPath();
      each(D.land, function (l) { if (vis(l.b)) each(l.rings, function (r) { path(r.p, true); }); });
      cx.fill('evenodd');
    }
    cx.beginPath();
    each(D.ksa, function (r) { if (vis(r.b)) path(r.p, true); });
    if (!sat) { cx.fillStyle = C('#2A2419'); cx.fill('evenodd'); }
    cx.save();
    cx.clip();                                   // everything below stays inside the Kingdom
    if (z >= 10 && !sat) districts(z);
    if (z >= 5.5) {
      cx.strokeStyle = C('#5C4F39'); cx.lineWidth = 1; dash([5, 5]);
      cx.beginPath();
      each(D.reg, function (g) { if (vis(g.b)) each(g.rings, function (r) { path(r.p, true); }); });
      cx.stroke(); dash([]);
    }
    osm(z);
    cx.restore();
    drawRoute();
    cx.strokeStyle = C('#7A6748'); cx.lineWidth = 1.6;      // the border of the Kingdom
    cx.beginPath();
    each(D.ksa, function (r) { if (vis(r.b)) path(r.p, true); });
    cx.stroke();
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
  function geomArr(a, start, q, ox, oy) {
    var n = a.length - start, p = new Int32Array(n), x = 0, y = 0, x0 = 2e9, y0 = 2e9, x1 = -2e9, y1 = -2e9;
    for (var i = 0; i < n; i += 2) {
      x += a[start + i]; y += a[start + i + 1];
      var X = ox + x * q, Y = oy + y * q;
      p[i] = X; p[i + 1] = Y;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
    return { p: p, b: [x0, y0, x1, y1] };
  }
  function decodeTile(j, lv, tx, ty) {
    var q = QL[lv], span = WORLD / Math.pow(2, lv), ox = tx * span, oy = ty * span, out = { l: [], a: [], p: [], ready: true };
    each(j.l, function (f) {
      var g = geomArr(f, 3, q, ox, oy);
      g.c = f[0]; g.n = f[1] >= 0 ? j.n[f[1]] : ''; g.one = f[2] & 3; g.max = f[2] >> 2;
      out.l.push(g);
    });
    each(j.a, function (f) {
      var rings = [];
      for (var i = 2; i < f.length; i++) rings.push(geomArr(f[i], 0, q, ox, oy));
      out.a.push({ c: f[0], n: f[1] >= 0 ? j.n[f[1]] : '', rings: rings, b: bb(rings) });
    });
    each(j.p, function (f) { out.p.push({ c: f[0], n: f[1] >= 0 ? j.n[f[1]] : '', x: ox + f[2] * q, y: oy + f[3] * q }); });
    out.l.sort(function (a, b) { return b.c - a.c; });
    return out;
  }
  function tile(lv, tx, ty) {
    var key = lv + '/' + tx + '/' + ty, t = TC[key];
    if (t) return t.ready ? t : null;
    TC[key] = { ready: false };
    L.get('map/' + key + '.json', 20000, function (text) {
      var d = null;
      try { d = decodeTile(JSON.parse(text), lv, tx, ty); } catch (e) { d = null; }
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
  function osm(z) {
    var tiles = inView(z), i, k, f, st, w = Math.max(0.65, Math.min(2.6, (z - 6) / 3.2));
    for (k = 0; k < AREA.length && V.layer !== 'sat'; k++) {
      var c = AREA[k][0], any = false;
      cx.beginPath();
      for (i = 0; i < tiles.length; i++) each(tiles[i].a, function (g) { if (g.c === c && vis(g.b)) { any = true; each(g.rings, function (r) { path(r.p, true); }); } });
      if (any) { cx.fillStyle = C(AREA[k][1]); cx.fill('evenodd'); }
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
    M.tiles = tiles;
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
    83: [13, '#6EA8FF'], 84: [11, '#F0B65A'], 85: [10, '#E6C36A'] };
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
    86: [9, 2.4, '#E2C690'], 80: [13.5, 2, '#F4B23E'], 78: [13, 2, '#8CC8F0'] };
  function osmNames(z, free) {
    var tiles = M.tiles || [], done = {};
    each(tiles, function (t) {
      each(t.p, function (p) {
        var st = PNAME[p.c];
        if (!st || !p.n || z < st[0] || !/[\u0600-\u06FFA-Za-z]/.test(p.n) || p.x < vb[0] || p.x > vb[2] || p.y < vb[1] || p.y > vb[3]) return;
        var X = sx(p.x, p.y), Y = sy(p.x, p.y) - (PSIGN[p.c] ? 10 : 0);
        cx.font = '400 ' + Math.round(fs(st[1])) + 'px Plex, sans-serif';
        if (X < 0 || Y < 0 || X > W || Y > H || !free(X, Y - 6, cx.measureText(p.n).width + 8)) return;
        halo(p.n, X, Y, st[2]);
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

  // the districts of the cities: lighter patches that show where a town is built up
  function districts() {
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
    cx.beginPath();
    each(D.dis, function (g) { if (vis(g.b)) each(g.rings, function (r) { path(r.p, true); }); });
    cx.fillStyle = C('#3A3125'); cx.fill();
    cx.strokeStyle = C('#4E4331'); cx.lineWidth = 1; cx.stroke();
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
    var z = V.z, grid = {}, cell = 70, f, X, Y;
    function free(X, Y, w) {
      var k0 = Math.floor((X - w / 2) / cell), k1 = Math.floor((X + w / 2) / cell), r = Math.floor(Y / 26), k;
      for (k = k0; k <= k1; k++) if (grid[k + ':' + r]) return false;
      for (k = k0; k <= k1; k++) grid[k + ':' + r] = 1;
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
  function step() {
    if (!anim) return;
    var a = anim, k = Math.min(1, (Date.now() - a.t0) / 900), e = 1 - (1 - k) * (1 - k);
    V.x = a.x0 + (a.to.x - a.x0) * e; V.y = a.y0 + (a.to.y - a.y0) * e; V.z = a.z0 + (a.to.z - a.z0) * e; V.rot = a.r0 + a.dr * e;
    car.x = a.c0x + (a.to.cx - a.c0x) * e; car.y = a.c0y + (a.to.cy - a.c0y) * e;
    draw();
    if (k < 1 && isOpen && !paused) (window.requestAnimationFrame || setTimeout)(step, 33); else anim = null;
  }
  L.onFix.push(function (f) {
    roadAt(f);
    if (L.target && !RT) M.route(L.target);      // a place to go was set before the map or the GPS was ready
    if (!isOpen) return;
    navUpdate(f);
    follow(); info();
    if (!anim) redraw();
  });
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

  // ---------- search the map by name, without internet: villages, localities, wadis, ravines, mountains… ----------
  var NAMEIX = null, CLS = { 20: 'وادي', 21: 'شعيب', 23: 'وادي', 70: 'مدينة', 71: 'مدينة', 72: 'قرية', 73: 'هجرة', 74: 'موقع', 76: 'جبل',
    84: 'مخيم', 85: 'معلم', 86: 'معلم طبيعي' };
  var WIND8 = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  function norm(t) {
    return String(t).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
  }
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
    var list = [];
    L.openSheet('ابحث في الخريطة', '<input class="field" id="mQ" type="text" placeholder="قرية، وادي، شعيب، جبل…"><div id="mRes"><p class="note">جاري التجهيز…</p></div>',
      function (b) { resultTap(list)(b); });
    function run() {
      var q = norm($('mQ').value.replace(/^\s+|\s+$/g, ''));
      if (q.length < 2) { $('mRes').innerHTML = '<p class="note">اكتب حرفين أو أكثر. البحث بدون إنترنت.</p>'; return; }
      var h = here(), hit = [];
      for (var i = 0; i < NAMEIX.length && hit.length < 400; i++) {
        var e = NAMEIX[i], at = e[4].indexOf(q);
        if (at < 0) continue;
        var lat = ilat(e[3] * 16), lon = ilon(e[2] * 16);
        hit.push({ n: e[0], k: CLS[e[1]] || '', lat: lat, lon: lon, z: e[1] >= 20 && e[1] < 24 ? 12 : 13,
          s: (at === 0 ? 0 : 1e7) + L.dist(h.lat, h.lon, lat, lon) });
      }
      hit.sort(function (a, b) { return a.s - b.s; });
      list = [];                       // one line per name and place: a wadi has many points along its course
      for (var j = 0; j < hit.length && list.length < 40; j++) {
        var dup = false;
        for (var k = 0; k < list.length && !dup; k++) dup = list[k].n === hit[j].n && L.dist(list[k].lat, list[k].lon, hit[j].lat, hit[j].lon) < 30000;
        if (!dup) list.push(hit[j]);
      }
      $('mRes').innerHTML = results(list, 'ما لقيت «' + L.esc($('mQ').value) + '». جرّب جزء من الاسم.');
    }
    var t = 0;
    function ready() {
      $('mRes').innerHTML = '<p class="note">اكتب اسم المكان. البحث بدون إنترنت.</p>';
      on($('mQ'), 'input', function () { clearTimeout(t); t = setTimeout(run, 350); });
    }
    if (NAMEIX) { ready(); return; }
    L.get('map/search.json', 30000, function (text) {
      try { NAMEIX = JSON.parse(text).filter(function (e) { return /[\u0600-\u06FFA-Za-z]/.test(e[0]); }); } catch (err) { NAMEIX = []; }
      each(NAMEIX, function (e) { e.push(norm(e[0])); });
      if ($('mQ')) ready();
    }, function () { NAMEIX = null; $('mRes').innerHTML = '<p class="note">ما انفتح فهرس الأسماء</p>'; });
  }
  // ---------- what is near me: fuel, mosques, wells, hospitals, police, camps ----------
  var POIS = null, CAT = [[80, 'بنزين'], [81, 'مسجد'], [78, 'بئر'], [82, 'مستشفى'], [83, 'شرطة'], [84, 'مخيم']];
  function nearSheet(c) {
    c = c || L.load('nearC', 80);
    if (!POIS) {
      L.openSheet('قريب مني', '<p class="note">جاري التجهيز…</p>', function () { /* loading */ });
      L.get('map/pois.json', 30000, function (t) { try { POIS = JSON.parse(t); } catch (e) { POIS = []; } nearSheet(c); },
        function () { L.toast('ما انفتحت بيانات الأماكن'); });
      return;
    }
    L.save('nearC', c);
    var h = here(), list = [], name = '';
    each(CAT, function (x) { if (x[0] === c) name = x[1]; });
    each(POIS, function (p) {
      if (p[0] !== c) return;
      var lat = ilat(p[2] * 16), lon = ilon(p[1] * 16);
      list.push({ n: p[3] || name, k: name, lat: lat, lon: lon, z: 15, s: L.dist(h.lat, h.lon, lat, lon) });
    });
    list.sort(function (a, b) { return a.s - b.s; });
    list = list.slice(0, 20);
    var html = '<div class="seg">';
    each(CAT, function (x) { html += '<button data-cat="' + x[0] + '"' + (x[0] === c ? ' class="on"' : '') + '>' + x[1] + '</button>'; });
    html += '</div>' + results(list, 'ما فيه ' + name + ' في البيانات قريب منك.');
    var tapR = resultTap(list);
    L.openSheet('قريب مني', html, function (b) {
      if (b.getAttribute('data-cat')) { nearSheet(+b.getAttribute('data-cat')); return; }
      tapR(b);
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
        if (d < bd && (p.n || PSIGN[p.c])) { bd = d; best = { n: p.n || CLS2[p.c] || '', k: CLS2[p.c] || CLS[p.c] || '', x: p.x, y: p.y }; }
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
  var CLS2 = { 76: 'جبل', 77: 'عين ماء', 78: 'بئر', 80: 'محطة بنزين', 81: 'مسجد', 82: 'مستشفى', 83: 'شرطة', 84: 'مخيم', 85: 'معلم', 86: 'معلم طبيعي',
    73: 'هجرة', 74: 'موقع', 75: 'حي' };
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
  var SPEED = [110, 95, 80, 65, 55, 45, 30, 25];
  var RT = null, navEl = null, rerouteAt = 0, offCount = 0, said = {};
  function mpuAt(lat) { return 40075016.7 * Math.cos(lat * RAD) / WORLD; }
  M.route = function (t) {
    var f = L.G.last;
    if (!t) { RT = null; navShow(); redraw(); return; }
    if (!f) { RT = null; navShow(); return; }
    var x0 = wx(f.lon), y0 = wy(f.lat), x1 = wx(t.lon), y1 = wy(t.lat), mpu = mpuAt(f.lat), dist = L.dist(f.lat, f.lon, t.lat, t.lon);
    var lv = dist <= 35000 ? 10 : dist <= 220000 ? 8 : 6, pad = Math.max(dist * 0.2, 5000) / mpu, span = WORLD / Math.pow(2, lv);
    var bx = [Math.min(x0, x1) - pad, Math.min(y0, y1) - pad, Math.max(x0, x1) + pad, Math.max(y0, y1) + pad], keys = [];
    for (var tx = Math.floor(bx[0] / span); tx <= Math.floor(bx[2] / span); tx++)
      for (var ty = Math.floor(bx[1] / span); ty <= Math.floor(bx[3] / span); ty++) keys.push([lv, tx, ty]);
    if (keys.length > 16) { RT = { t: t, pts: null }; navShow('الوجهة بعيدة: اتبع الخط'); return; }
    RT = { t: t, pts: null, busy: true };
    navShow('جاري رسم الطريق…');
    var tries = 0;
    (function wait() {
      var ts = [], ready = true;
      each(keys, function (k) { var tl = tile(k[0], k[1], k[2]); if (tl) ts.push(tl); else ready = false; });
      if (!ready && tries++ < 120) { setTimeout(wait, 150); return; }
      setTimeout(function () { solve(ts, bx, x0, y0, x1, y1, t, mpu); }, 30);
    })();
  };
  function solve(ts, bx, x0, y0, x1, y1, t, mpu) {
    var key = {}, X = [], Y = [], adj = [], near = 1500 / mpu;
    function nearBox(b, x, y) { return b[2] >= x - near && b[0] <= x + near && b[3] >= y - near && b[1] <= y + near; }
    function node(x, y) { var k = x + ',' + y, i = key[k]; if (i === undefined) { i = key[k] = X.length; X.push(x); Y.push(y); adj.push([]); } return i; }
    each(ts, function (tl) {
      each(tl.l, function (g) {
        if (g.c > 7 || g.b[2] < bx[0] || g.b[0] > bx[2] || g.b[3] < bx[1] || g.b[1] > bx[3]) return;
        if (g.c === 6 && !nearBox(g.b, x0, y0) && !nearBox(g.b, x1, y1)) return;       // side streets only around the two ends
        var v = (g.max || SPEED[g.c]) / 3.6, p = g.p, prev = node(p[0], p[1]);
        for (var i = 2; i < p.length; i += 2) {
          var cur = node(p[i], p[i + 1]), dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1], cost = Math.sqrt(dx * dx + dy * dy) * mpu / v;
          if (g.one !== 2) adj[prev].push(cur, cost);
          if (g.one !== 1) adj[cur].push(prev, cost);
          prev = cur;
        }
      });
    });
    var n = X.length;
    function nearest(x, y) { var b = -1, bd = 1e30; for (var i = 0; i < n; i++) { var dx = X[i] - x, dy = Y[i] - y, d = dx * dx + dy * dy; if (d < bd && adj[i].length) { bd = d; b = i; } } return [b, Math.sqrt(bd) * mpu]; }
    var a = nearest(x0, y0), z = nearest(x1, y1);
    if (a[0] < 0 || z[0] < 0 || a[1] > 3000 || z[1] > 8000) { RT = { t: t, pts: null }; navShow('ما فيه طريق مرسوم قريب: اتبع الخط'); redraw(); return; }
    // A*: time on the road, guessed at 130 km/h in a straight line
    var gS = new Float64Array(n), from = new Int32Array(n), done = new Uint8Array(n), heap = [], vmax = 130 / 3.6;
    for (var i = 0; i < n; i++) { gS[i] = 1e30; from[i] = -1; }
    function h(i) { var dx = X[i] - X[z[0]], dy = Y[i] - Y[z[0]]; return Math.sqrt(dx * dx + dy * dy) * mpu / vmax; }
    function push(i, f) { heap.push([f, i]); var k = heap.length - 1; while (k) { var pk = (k - 1) >> 1; if (heap[pk][0] <= heap[k][0]) break; var tmp = heap[pk]; heap[pk] = heap[k]; heap[k] = tmp; k = pk; } }
    function pop() { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var k = 0; for (;;) { var l = 2 * k + 1, r = l + 1, m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; var tmp = heap[m]; heap[m] = heap[k]; heap[k] = tmp; k = m; } } return top; }
    gS[a[0]] = 0; push(a[0], h(a[0]));
    var found = false, steps = 0;
    while (heap.length && steps++ < 900000) {
      var top = pop(), u = top[1];
      if (done[u]) continue;
      done[u] = 1;
      if (u === z[0]) { found = true; break; }
      var e = adj[u];
      for (var k = 0; k < e.length; k += 2) { var w = e[k], c = gS[u] + e[k + 1]; if (c < gS[w]) { gS[w] = c; from[w] = u; push(w, c + h(w)); } }
    }
    if (!found) { RT = { t: t, pts: null }; navShow('ما لقيت طريق متصل: اتبع الخط'); redraw(); return; }
    var path = [];
    for (var v = z[0]; v >= 0; v = from[v]) path.push(v);
    path.reverse();
    var pts = [], cum = [0], total = 0;
    for (i = 0; i < path.length; i++) {
      pts.push(X[path[i]], Y[path[i]]);
      if (i) { var ddx = X[path[i]] - X[path[i - 1]], ddy = Y[path[i]] - Y[path[i - 1]]; total += Math.sqrt(ddx * ddx + ddy * ddy) * mpu; }
      cum.push(total);
    }
    // turns: at a junction where the way bends more than 35°
    var turns = [];
    for (i = 1; i < path.length - 1; i++) {
      var deg = adj[path[i]].length / 2;
      if (deg < 3) continue;
      var b1 = Math.atan2(X[path[i]] - X[path[i - 1]], -(Y[path[i]] - Y[path[i - 1]])), b2 = Math.atan2(X[path[i + 1]] - X[path[i]], -(Y[path[i + 1]] - Y[path[i]]));
      var tr = (b2 - b1) / RAD;
      while (tr > 180) tr -= 360;
      while (tr < -180) tr += 360;
      if (Math.abs(tr) > 35) turns.push({ i: i, at: cum[i], dir: Math.abs(tr) > 150 ? 'ارجع' : tr > 0 ? 'يمين' : 'يسار' });
    }
    RT = { t: t, pts: pts, cum: cum, total: total, time: gS[z[0]], turns: turns, prog: 0, endGap: z[1] };
    said = {}; offCount = 0;
    navUpdate(L.G.last);
    redraw();
  }
  function drawRoute() {
    if (!RT || !RT.pts) return;
    var p = RT.pts, from = Math.max(0, (RT.seg || 0) * 2);
    cx.lineJoin = 'round'; cx.lineCap = 'round'; dash([]);
    for (var pass = 0; pass < 2; pass++) {
      cx.beginPath();
      cx.moveTo(sx(car.x, car.y), sy(car.x, car.y));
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
    if (!RT.pts) { navShow(); return; }
    var p = RT.pts, x = wx(f.lon), y = wy(f.lat), mpu = mpuAt(f.lat), best = RT.seg || 0, bd = 1e30, bu = 0;
    for (var i = Math.max(0, best - 30); i < Math.min(p.length / 2 - 1, best + 120); i++) {
      var ax = p[2 * i], ay = p[2 * i + 1], dx = p[2 * i + 2] - ax, dy = p[2 * i + 3] - ay, l2 = dx * dx + dy * dy, u = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      var d = (x - ax - u * dx) * (x - ax - u * dx) + (y - ay - u * dy) * (y - ay - u * dy);
      if (d < bd) { bd = d; best = i; bu = u; }
    }
    var off = Math.sqrt(bd) * mpu;
    RT.seg = best;
    var done = RT.cum[best] + (RT.cum[best + 1] - RT.cum[best]) * bu, left = RT.total - done;
    if (off > 70) {
      if (++offCount >= 3 && Date.now() - rerouteAt > 15000) { rerouteAt = Date.now(); offCount = 0; navShow('خرجت عن الطريق: جاري رسمه من جديد…'); M.route(RT.t); return; }
    } else offCount = 0;
    if (left < 40 && L.dist(f.lat, f.lon, RT.t.lat, RT.t.lon) < 120) {
      speak('وصلت إلى ' + RT.t.n); L.toast('وصلت إلى ' + RT.t.n); L.setTarget(null); return;
    }
    var next = null;
    each(RT.turns, function (tn) { if (!next && tn.at > done + 5) next = tn; });
    var eta = RT.total ? RT.time * left / RT.total : 0;
    var html = '';
    if (next) {
      var dn = next.at - done;
      html = '<b class="turn t-' + (next.dir === 'يمين' ? 'r' : next.dir === 'يسار' ? 'l' : 'u') + '"></b><span>بعد ' + fmt(dn) + ' ' + (next.dir === 'ارجع' ? 'ارجع للخلف' : 'لف ' + next.dir) + '</span>';
      var k1 = next.i + 'a', k2 = next.i + 'b';
      if (dn < 450 && dn > 250 && !said[k1]) { said[k1] = 1; speak('بعد ' + Math.round(dn / 50) * 50 + ' متر ' + (next.dir === 'ارجع' ? 'ارجع للخلف' : 'لف ' + next.dir)); }
      if (dn < 90 && !said[k2]) { said[k2] = 1; speak(next.dir === 'ارجع' ? 'ارجع للخلف' : 'لف ' + next.dir); }
    } else html = '<b class="turn t-s"></b><span>كمّل على الطريق</span>';
    navShow(html + '<small>' + L.esc(RT.t.n) + ': باقي ' + fmt(left) + ' · ' + L.mins(Math.max(1, Math.round(eta / 60))) + ' · الوصول ' + clock(Date.now() + eta * 1000) + '</small>', true);
  }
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
