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
  var W = 0, H = 0, PR = 1, D = null, isOpen = false, queued = false, disState = 0;
  // the great sand seas and lava fields, named where they lie (for the label only)
  var DESERTS = [['الربع الخالي', 20.2, 50.0, 1], ['النفود الكبير', 28.4, 41.3, 1], ['الدهناء', 25.6, 47.6, 0],
    ['الصمان', 26.5, 48.3, 0], ['الجافورة', 24.2, 50.1, 0], ['نفود الدحي', 22.4, 45.0, 0], ['عروق بني معارض', 19.6, 45.4, 0],
    ['حرة خيبر', 25.6, 39.9, 0], ['حرة رهط', 23.0, 39.8, 0], ['حسمى', 28.9, 35.9, 0]];
  var V = { x: 0, y: 0, z: 12, follow: true, rot: 0, up: L.load('mapUp', 0), fast: false };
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
    var d = { land: [], reg: [], roads: [] };
    each(K.land, function (poly) { var r = poly.map(dec); d.land.push({ rings: r, b: bb(r) }); });
    d.ksa = K.ksa.map(dec);
    d.rail = K.rail.map(dec);
    each(K.reg, function (r) { var rings = r[3].map(dec); d.reg.push({ n: r[0], rings: rings, b: bb(rings) }); });
    each(K.roads, function (r) { var o = dec(r[2]); o.kind = r[0]; o.rank = r[1]; d.roads.push(o); });
    d.roads.sort(function (a, b) { return b.kind - a.kind; });
    d.cit = K.cit.map(function (c) { return { n: c[0], x: c[1], y: c[2], r: c[3] }; });
    d.air = K.air.map(function (a) { return { n: a[0], x: a[1], y: a[2] }; });
    d.des = DESERTS.map(function (a) { return { n: a[0], x: wx(a[2]), y: wy(a[1]), big: a[3] }; });
    return d;
  }

  // ---------- drawing ----------
  var s = 1, cs = 1, sn = 0, ox = 0, oy = 0, vb = [0, 0, 0, 0];
  function setView() {
    s = Math.pow(2, V.z) / Q;
    cs = Math.cos(V.rot); sn = Math.sin(V.rot);
    ox = W / 2; oy = H / 2;
    var r = (V.rot ? Math.sqrt(W * W + H * H) / 2 : 0), hw = (V.rot ? r : W / 2) / s + 50 / s, hh = (V.rot ? r : H / 2) / s + 50 / s;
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

  function draw() {
    queued = false;
    if (!D || !W || !isOpen) return;
    setView();
    cx.setTransform(PR, 0, 0, PR, 0, 0);
    cx.fillStyle = '#0A1520';
    cx.fillRect(0, 0, W, H);
    cx.lineJoin = 'round'; cx.lineCap = 'round';
    var z = V.z, i, f;
    // the neighbours only as dark land for the coasts; the Kingdom in the colour of its sand
    cx.fillStyle = '#121820';
    cx.beginPath();
    each(D.land, function (l) { if (vis(l.b)) each(l.rings, function (r) { path(r.p, true); }); });
    cx.fill('evenodd');
    cx.beginPath();
    each(D.ksa, function (r) { if (vis(r.b)) path(r.p, true); });
    cx.fillStyle = '#2A2419';
    cx.fill('evenodd');
    cx.save();
    cx.clip();                                   // everything below stays inside the Kingdom
    if (z >= 10) districts(z);
    if (z >= 5.5) {
      cx.strokeStyle = '#5C4F39'; cx.lineWidth = 1; dash([5, 5]);
      cx.beginPath();
      each(D.reg, function (g) { if (vis(g.b)) each(g.rings, function (r) { path(r.p, true); }); });
      cx.stroke(); dash([]);
    }
    // railways and roads (the more important ones from further out)
    var rmax = z < 5.5 ? 4 : z < 6.5 ? 5 : z < 7.5 ? 7 : 10, k = Math.max(0.7, Math.min(2.2, (z - 4) / 4));
    if (V.fast) rmax = Math.min(rmax, 6);
    if (z >= 6) {
      cx.strokeStyle = '#8A7E6A'; cx.lineWidth = 1.2; dash([4, 4]);
      cx.beginPath();
      each(D.rail, function (r) { if (vis(r.b)) path(r.p); });
      cx.stroke(); dash([]);
    }
    var STY = [['#F0C46A', 2.6], ['#B9AD97', 1.8], ['#7F7563', 1.3]];
    for (var kind = 2; kind >= 0; kind--) {
      cx.strokeStyle = STY[kind][0]; cx.lineWidth = STY[kind][1] * k;
      cx.beginPath();
      for (i = 0; i < D.roads.length; i++) {
        f = D.roads[i];
        if (f.kind === kind && f.rank <= rmax && vis(f.b)) path(f.p);
      }
      cx.stroke();
    }
    cx.restore();
    cx.strokeStyle = '#7A6748'; cx.lineWidth = 1.6;      // the border of the Kingdom
    cx.beginPath();
    each(D.ksa, function (r) { if (vis(r.b)) path(r.p, true); });
    cx.stroke();
    drawTrack();
    drawPlaces();
    if (!V.fast) labels();
    drawMe();
    scale();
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
    cx.fillStyle = '#3A3125'; cx.fill();
    cx.strokeStyle = '#4E4331'; cx.lineWidth = 1; cx.stroke();
  }
  function drawTrack() {
    var t = L.track;
    if (!t.length) return;
    cx.strokeStyle = 'rgba(10,15,22,.8)'; cx.lineWidth = 6;
    trackPath(t); cx.stroke();
    cx.strokeStyle = '#47D3E6'; cx.lineWidth = 3;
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
    cx.fillStyle = fill; cx.fill();
    if (line) { cx.lineWidth = 2; cx.strokeStyle = line; cx.stroke(); }
  }
  function drawPlaces() {
    var f = L.G.last, t = L.target;
    if (t && f) {   // the way to go: a straight dashed line
      cx.strokeStyle = 'rgba(244,178,62,.85)'; cx.lineWidth = 2.5; dash([10, 8]);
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
      cx.beginPath(); cx.moveTo(X, Y); cx.lineTo(X, Y - 22); cx.lineWidth = 2.5; cx.strokeStyle = '#EEF2F6'; cx.stroke();
      cx.beginPath(); cx.moveTo(X, Y - 22); cx.lineTo(X + 14, Y - 17); cx.lineTo(X, Y - 12); cx.closePath();
      cx.fillStyle = me ? '#F4B23E' : '#EEF2F6'; cx.fill();
      halo(p.n, X, Y - 28, me ? '#F4B23E' : '#EEF2F6');
    });
  }
  function fs(rem) { return rem * parseFloat(document.documentElement.style.fontSize || 7.68); }
  function halo(text, X, Y, color) {
    cx.lineWidth = 4; cx.strokeStyle = 'rgba(8,19,29,.9)'; cx.strokeText(text, X, Y);
    cx.fillStyle = color; cx.fillText(text, X, Y);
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
        if (X > -100 && Y > 0 && X < W + 100 && Y < H) { cx.fillStyle = 'rgba(232,196,128,.42)'; cx.fillText(a.n, X, Y); free(X, Y - 10, 120); }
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
    var X = sx(wx(f.lon), wy(f.lat)), Y = sy(wx(f.lon), wy(f.lat));
    var mpp = 156543.03 * Math.cos(f.lat * RAD) / Math.pow(2, V.z), r = f.acc / mpp;
    if (r > 14) { cx.beginPath(); cx.arc(X, Y, r, 0, Math.PI * 2); cx.fillStyle = 'rgba(244,178,62,.12)'; cx.fill(); }
    var fresh = Date.now() - f.t < 8000;
    if (f.brg >= 0 && f.spd > 3) {
      var a = f.brg * RAD + V.rot;
      cx.save(); cx.translate(X, Y); cx.rotate(a);
      cx.beginPath(); cx.moveTo(0, -17); cx.lineTo(11, 12); cx.lineTo(0, 6); cx.lineTo(-11, 12); cx.closePath();
      cx.fillStyle = fresh ? '#F4B23E' : '#8D9AAB'; cx.fill();
      cx.lineWidth = 2.5; cx.strokeStyle = '#0A0F16'; cx.stroke();
      cx.restore();
    } else dot(X, Y, 9, fresh ? '#F4B23E' : '#8D9AAB', '#0A0F16');
  }
  function scale() {
    var lat = ilat(V.y), mpp = 156543.03 * Math.cos(lat * RAD) / Math.pow(2, V.z), max = W * 0.22 * mpp, n = Math.pow(10, Math.floor(Math.log(max) / Math.LN10));
    var m = max >= 5 * n ? 5 * n : max >= 2 * n ? 2 * n : n;
    $('mScale').firstChild.textContent = L.dg(m >= 1000 ? m / 1000 + ' كم' : m + ' م');
    $('mScale').lastChild.style.width = Math.round(m / mpp) + 'px';
  }

  // ---------- the car moves ----------
  function follow() {
    var f = L.G.last;
    if (!f) return;
    if (V.follow) { V.x = wx(f.lon); V.y = wy(f.lat); }
    V.rot = V.up && f.brg >= 0 && f.spd > 5 ? -f.brg * RAD : (V.up ? V.rot : 0);
  }
  L.onFix.push(function (f) {
    if (!isOpen) return;
    follow(); info(); redraw();
  });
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
    var r = box.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    PR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * PR; cv.height = H * PR;
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    redraw();
  }
  on(window, 'resize', function () { if (isOpen) size(); });

  // ---------- touch: drag, pinch, double tap, long press marks a place ----------
  var T = null, lastTap = 0, pressT = 0;
  function pt(e, i) { var t = e.touches ? e.touches[i] : e, r = box.getBoundingClientRect(); return { x: t.clientX - r.left, y: t.clientY - r.top }; }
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
  function end(e) {
    clearTimeout(pressT);
    if (T && !T.pinch && !T.moved && Date.now() - T.t < 300) {
      if (Date.now() - lastTap < 350) { zoomAt(1, T.x, T.y); lastTap = 0; } else lastTap = Date.now();
    }
    if (!e.touches || !e.touches.length) { T = null; V.fast = false; redraw(); }
  }
  on(box, 'touchstart', start); on(box, 'touchmove', move); on(box, 'touchend', end); on(box, 'touchcancel', end);
  on(box, 'mousedown', function (e) { start(e); var up = function (ev) { end(ev); document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up); });
  on(box, 'mousewheel', function (e) { var a = pt(e); zoomAt(e.wheelDelta > 0 ? 0.5 : -0.5, a.x, a.y); });
  function zoomAt(dz, X, Y) {
    setView();
    var w = toWorld(X, Y);
    V.z = Math.max(5.5, Math.min(17, V.z + dz));
    setView();
    if (!V.follow) { var dx = (X - ox) / s, dy = (Y - oy) / s; V.x = w.x - (dx * cs + dy * sn); V.y = w.y - (-dx * sn + dy * cs); }
    L.save('mapZ', V.z);
    redraw();
  }
  function meBtn() { $('mMe').className = 'round small' + (V.follow ? ' on-me' : ''); }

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
  on($('mMe'), 'click', function () {
    V.follow = true; meBtn();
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

  // ---------- open / close ----------
  M.open = function () {
    isOpen = true;
    if (!D) { D = build(window.KSAMAP); window.KSAMAP = null; }
    $('mLoad').hidden = true;
    var f = L.G.last, h = L.home();
    V.z = L.load('mapZ', f ? 11 : 9);
    if (f) { V.follow = true; } else { V.follow = false; V.x = wx(h.lon); V.y = wy(h.lat); }
    follow(); meBtn(); northBtn(); size(); info();
  };
  M.close = function () { isOpen = false; L.trackSave(); };
})();
