/* رحلة لايت — one ES5 file for the WebView of Android 4.4 (no Promise, fetch, arrow functions or let).
   Clock and dates, Umm al-Qura prayer times on a road, GPS speed and the trip, Qibla, Quran radio, apps.
   The desert map (map.js, loaded when first opened) and the TV (tv.js) hang on the shared object L. */
(function () {
  'use strict';
  var VERSION = '1.10.0';
  function $(id) { return document.getElementById(id); }
  function each(a, f) { for (var i = 0; i < a.length; i++) f(a[i], i); }
  function load(k, d) { try { var v = localStorage.getItem('lite.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem('lite.' + k, JSON.stringify(v)); } catch (e) { /* full */ } }
  function on(el, ev, f) { el.addEventListener(ev, f, false); }

  var DEF = { limit: 120, beep: 1, adhan: 1, voice: 1, h12: 1, ar: 0, full: 0, gap: 0, hadj: 0, rec: 1, theme: 'lc', home: 'map', mapc: 'auto', boot: 0 };
  var S = load('set', {}), k;
  for (k in DEF) if (!(k in S)) S[k] = DEF[k];
  if (!S.v13) { S.theme = 'lc'; S.v13 = 1; save('set', S); }      // 1.3: the Land Cruiser look for everyone once

  // ---------- the Android shell (prompt() is answered by the app) ----------
  var N = { has: false, call: function (c, a) {
    if (!N.has && c !== 'ping') return null;
    try { return window.prompt(c, a == null ? '' : String(a)); } catch (e) { return null; }
  } };
  N.has = /CamryNav/.test(navigator.userAgent) && N.call('ping') === 'pong';
  var L = window.L = { $: $, each: each, load: load, save: save, on: on, N: N, S: S };
  L.script = function (src, done) {
    var el = document.createElement('script');
    el.src = src; el.onload = function () { done(); }; el.onerror = function () { done(true); };
    document.body.appendChild(el);
  };
  // network without fetch (Android 4.4): XMLHttpRequest, and https → http when the old phone TLS fails
  L.get = function (url, ms, ok, bad) {
    var x = new XMLHttpRequest();
    try { x.open('GET', url, true); x.timeout = ms; } catch (e) { bad(0); return; }
    x.onload = function () { if ((x.status >= 200 && x.status < 300) || (!x.status && x.responseText)) ok(x.responseText); else bad(x.status); };
    x.onerror = x.ontimeout = function () { bad(0); };
    x.send();
  };
  L.getAny = function (urls, ms, ok, bad) {
    var all = [];
    each(urls, function (u) { all.push(u); if (/^https:/.test(u)) all.push(u.replace(/^https:/, 'http:')); });
    (function next(i) {
      if (i >= all.length) { bad(); return; }
      L.get(all[i], ms, ok, function () { next(i + 1); });
    })(0);
  };

  // ---------- size: 1rem ≈ 1/100 of the width, smaller when the screen is short, so everything fits ----------
  function fit() {
    var h = window.innerHeight, w = window.innerWidth, gap = [0, 0.1, 0.16][S.gap] || 0;
    $('app').style.paddingBottom = gap ? Math.round(h * gap) + 'px' : '';
    var tall = window.matchMedia && window.matchMedia('(max-aspect-ratio: 4/5)').matches;    // the bigger clock and gauge
    var land = w > h * 1.15;       // a wide screen: the map, the gauges or the camera on one half, the rest beside it
    $('app').className = land ? 'land v-' + S.home : '';
    document.documentElement.style.fontSize = (land ? Math.min(w * 0.5 / 100, h * (1 - gap) / 113) :      // 113: what the right half needs, with the unit's own bars on
      Math.min(w / 100, h * (1 - gap) / (tall ? 134 : 124))).toFixed(2) + 'px';
    spread();
  }
  // a wide screen: the height that is left goes to the feature buttons, so the column is full and they are easy to hit
  function wide() { return /\bland\b/.test($('app').className); }
  function spread() {
    var app = $('app'), b = $('feat').getElementsByTagName('button'), i;
    for (i = 0; i < b.length; i++) { b[i].style.height = b[i].style.paddingTop = ''; }
    if (!wide()) return;
    var rem = parseFloat(document.documentElement.style.fontSize), pad = parseFloat(getComputedStyle(app).paddingBottom) || 0;
    var free = app.getBoundingClientRect().bottom - pad - $('dock').getBoundingClientRect().bottom, h = b[0].offsetHeight;
    var add = Math.max(0, Math.min(free / 2 - 1, 12 * rem));
    for (i = 0; i < b.length; i++) { b[i].style.height = Math.round(h + add) + 'px'; b[i].style.paddingTop = Math.round(add / 2) + 'px'; }
  }

  // ---------- numbers, times and dates ----------
  var AR = '٠١٢٣٤٥٦٧٨٩';
  function dg(s) { s = String(s); return S.ar ? s.replace(/[0-9]/g, function (c) { return AR.charAt(+c); }) : s; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function hm(d) { var h = d.getHours(); if (S.h12) h = h % 12 || 12; return dg(h + ':' + p2(d.getMinutes())); }
  function ap(d) { return S.h12 ? (d.getHours() < 12 ? 'ص' : 'م') : ''; }
  var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var GM = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var HM = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال',
    'ذو القعدة', 'ذو الحجة'];
  // Umm al-Qura: the first day of each month from Rajab 1445 to Ramadan 1453, in days after 1 Jan 2024
  var UQ = [12, 41, 70, 100, 129, 158, 188, 217, 247, 277, 307, 336, 366, 396, 425, 454, 484, 513, 542, 572, 601, 631, 661, 691,
    720, 750, 779, 809, 838, 868, 897, 926, 956, 985, 1015, 1045, 1074, 1104, 1134, 1163, 1193, 1222, 1252, 1281, 1310, 1340, 1369,
    1399, 1428, 1458, 1488, 1517, 1547, 1577, 1606, 1636, 1665, 1695, 1724, 1753, 1783, 1812, 1842, 1871, 1901, 1931, 1960, 1990,
    2020, 2050, 2079, 2108, 2138, 2167, 2196, 2226, 2256, 2285, 2315, 2345, 2374, 2404, 2434, 2463, 2492, 2522, 2551, 2580, 2610,
    2639, 2669, 2699, 2728, 2758, 2788, 2817, 2847, 2876, 2906];
  function hijri(date) {
    var days = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(2024, 0, 1)) / 864e5) + S.hadj;
    if (days >= UQ[0] && days < UQ[UQ.length - 1] + 30) {
      var i = UQ.length - 1;
      while (UQ[i] > days) i--;
      var m = 6 + i;
      return { d: days - UQ[i] + 1, m: m % 12 + 1, y: 1445 + Math.floor(m / 12) };
    }
    // outside the table: the arithmetic calendar
    var jd = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5) + 2440588 + S.hadj;
    var l = jd - 1948440 + 10632, n = Math.floor((l - 1) / 10631);
    l = l - 10631 * n + 354;
    var j = Math.floor((10985 - l) / 5316) * Math.floor(50 * l / 17719) + Math.floor(l / 5670) * Math.floor(43 * l / 15238);
    l = l - Math.floor((30 - j) / 15) * Math.floor(17719 * j / 50) - Math.floor(j / 16) * Math.floor(15238 * j / 43) + 29;
    var hmn = Math.floor(24 * l / 709);
    return { d: l - Math.floor(709 * hmn / 24), m: hmn, y: 30 * n + j - 30 };
  }

  // ---------- Umm al-Qura prayer times (Fajr 18.5°, Isha 90 min after Maghrib, 120 in Ramadan) ----------
  var RAD = Math.PI / 180;
  function sin(d) { return Math.sin(d * RAD); }
  function cos(d) { return Math.cos(d * RAD); }
  function tan(d) { return Math.tan(d * RAD); }
  function fix(a, b) { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; }
  function sun(jd) {
    var D = jd - 2451545.0, g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
    var L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360), e = 23.439 - 0.00000036 * D;
    var RA = Math.atan2(cos(e) * sin(L), cos(L)) / RAD / 15;
    return { decl: Math.asin(sin(e) * sin(L)) / RAD, eqt: q / 15 - fix(RA, 24) };
  }
  function prayerHours(date, lat, lng, ramadan) {
    var y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    var jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5 - lng / 360;
    function noon(t) { return fix(12 - sun(jd + t).eqt, 24); }
    function at(angle, t, before) {
      var s = sun(jd + t), x = (-sin(angle) - sin(s.decl) * sin(lat)) / (cos(s.decl) * cos(lat));
      if (x > 1 || x < -1) return NaN;
      var T = Math.acos(x) / RAD / 15;
      return noon(t) + (before ? -T : T);
    }
    function asr(t) { var dc = sun(jd + t).decl; return at(-Math.atan(1 / (1 + tan(Math.abs(lat - dc)))) / RAD, t); }
    var t = { f: 5, r: 6, z: 12, a: 13, s: 18 };
    for (var i = 0; i < 2; i++) {
      t = { f: at(18.5, t.f / 24, true), r: at(0.833, t.r / 24, true), z: noon(t.z / 24), a: asr(t.a / 24), s: at(0.833, t.s / 24) };
    }
    var adj = -date.getTimezoneOffset() / 60 - lng / 15;
    return [t.f + adj, t.r + adj, t.z + adj, t.a + adj, t.s + adj, t.s + adj + (ramadan ? 2 : 1.5)];
  }
  var PN = ['الفجر', 'الشروق', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
  function pname(i, d) { return i === 2 && d.getDay() === 5 ? 'الجمعة' : PN[i]; }

  // ---------- place ----------
  var KAABA = [21.4225, 39.8262];
  var loc = load('loc', { lat: 26.442, lon: 50.109 });       // until the first GPS fix: Dammam
  function dist(a, b, c, d) {
    var x = (d - b) * RAD * Math.cos((a + c) / 2 * RAD), y = (c - a) * RAD;
    return Math.sqrt(x * x + y * y) * 6371000;
  }
  function bearing(a, b, c, d) {
    var p1 = a * RAD, p2 = c * RAD, dl = (d - b) * RAD;
    return fix(Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD, 360);
  }
  // the nearest city within 50 km, else the nearest town within 25 km
  function cityName() {
    var best = '', bd = 1e9;
    each(window.CITIES || [], function (c) {
      var m = dist(loc.lat, loc.lon, c[1], c[2]) * (c[3] ? 2 : 1);
      if (m < bd && m < 50000) { bd = m; best = c[0]; }
    });
    return best || 'موقعك';
  }

  // ---------- the day ----------
  var P = { key: '', t: [], prevIsha: 0, nextFajr: 0, alerted: load('alerted', ''), seen: Date.now() - 60000 };
  function times(day) {
    var h = hijri(day), base = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    var hrs = prayerHours(day, loc.lat, loc.lon, h.m === 9), out = [];
    each(hrs, function (x) { out.push(base + Math.round(x * 3600) * 1000); });
    return out;
  }
  function recalc(now) {
    var y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
    var tm = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
    P.t = times(now);
    P.prevIsha = times(y)[5];
    P.nextFajr = times(tm)[0];
    P.key = now.toDateString() + loc.lat.toFixed(2) + loc.lon.toFixed(2) + S.hadj;
    var h = hijri(now), html = '';
    $('day').textContent = DAYS[now.getDay()];
    $('hijri').textContent = dg(h.d) + ' ' + HM[h.m - 1] + ' ' + dg(h.y) + ' هـ';
    $('greg').textContent = dg(now.getDate()) + ' ' + GM[now.getMonth()] + ' ' + dg(now.getFullYear());
    where();
    each(P.t, function (t, i) {
      html += '<li><span class="n">' + pname(i, now) + '</span><span class="v" dir="ltr">' + hm(new Date(t)) + '</span></li>';
    });
    $('miles').innerHTML = html;
    var q = bearing(loc.lat, loc.lon, KAABA[0], KAABA[1]);
    P.qibla = q;
    qiblaShow();
  }
  function left(ms) {
    var s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return dg(h ? h + ':' + p2(m) + ':' + p2(s % 60) : m + ':' + p2(s % 60));
  }
  function tickPrayer(now) {
    var t = now.getTime(), i, next = -1;
    for (i = 0; i < 6; i++) if (P.t[i] > t) { next = i; break; }
    var nt = next < 0 ? P.nextFajr : P.t[next];
    var lbl = next === 1 ? 'نهاية وقت الفجر' : 'الصلاة القادمة';
    $('pLabel').textContent = lbl;
    $('pName').textContent = next < 0 ? PN[0] : pname(next, now);
    $('pLeftV').textContent = left(nt - t);
    // where «now» stands on the road: the six milestones are evenly spaced, the night runs off both ends
    var pos;
    if (next === 0) pos = (t - P.prevIsha) / (P.t[0] - P.prevIsha) * 0.5 / 6;
    else if (next < 0) pos = (11.5 + (t - P.t[5]) / (P.nextFajr - P.t[5]) * 0.5) / 6;
    else pos = (next - 0.5 + (t - P.t[next - 1]) / (P.t[next] - P.t[next - 1])) / 6;
    pos = Math.max(0, Math.min(1, pos)) * 100;
    $('now').style.right = pos.toFixed(2) + '%';
    $('roadDone').style.width = pos.toFixed(2) + '%';
    var lis = $('miles').children;
    for (i = 0; i < lis.length; i++) lis[i].className = (next < 0 || i < next) ? 'past' : (i === next ? 'next' : '');
    // the call to prayer (not for sunrise): once, when its time is crossed while the app runs
    for (i = 0; i < 6; i++) {
      if (i === 1 || P.t[i] > t || P.t[i] <= P.seen) continue;
      var key = now.toDateString() + i;
      if (P.alerted !== key) { P.alerted = key; save('alerted', key); if (S.adhan) callAlert(i, now); }
    }
    P.seen = t;
  }

  // ---------- sound: a soft chime and a short beep (Web Audio, else the files) ----------
  var AC = window.AudioContext || window.webkitAudioContext, ac = null;
  function tones(list, vol) {
    try {
      if (!AC) throw 0;
      ac = ac || new AC();
      var t0 = ac.currentTime + 0.05;
      each(list, function (n) {
        var o = ac.createOscillator(), g = ac.createGain ? ac.createGain() : ac.createGainNode();
        o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t0 + n[1]);
        g.gain.linearRampToValueAtTime(vol, t0 + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + n[2]);
        o.connect(g); g.connect(ac.destination);
        if (o.start) { o.start(t0 + n[1]); o.stop(t0 + n[1] + n[2] + 0.05); } else { o.noteOn(t0 + n[1]); o.noteOff(t0 + n[1] + n[2] + 0.05); }
      });
      return true;
    } catch (e) { return false; }
  }
  function sfx(name) {
    var ok = name === 'chime' ? tones([[659, 0, 1.2], [880, 0.35, 1.4], [1319, 0.7, 1.8]], 0.25) : tones([[1760, 0, 0.18], [1760, 0.25, 0.18]], 0.3);
    if (!ok) { try { var a = new Audio('sfx/' + name + '.wav'); a.play(); } catch (e) { /* no sound */ } }
  }

  // ---------- prayer alert ----------
  var alertT = 0;
  function callAlert(i, now) {
    $('aName').textContent = pname(i, now);
    $('aTime').textContent = hm(new Date(P.t[i])) + ' ' + ap(new Date(P.t[i]));
    $('alert').hidden = false;
    if (L.yt) L.yt.cover(true);
    duck(true);
    sfx('chime');
    if (S.voice && N.has) setTimeout(function () { N.call('tts', 'حان الآن وقت صلاة ' + pname(i, now)); }, 1800);
    clearTimeout(alertT);
    alertT = setTimeout(closeAlert, 90000);
  }
  function closeAlert() { $('alert').hidden = true; duck(false); if (L.yt) L.yt.cover(false); }

  // ---------- clock ----------
  var lastMin = -1;
  function tick() {
    var now = new Date();
    if (now.getMinutes() !== lastMin) {
      lastMin = now.getMinutes();
      $('hm').textContent = $('hmHm').textContent = hm(now);
      $('ampm').textContent = $('hmAp').textContent = ap(now);
      var key = now.toDateString() + loc.lat.toFixed(2) + loc.lon.toFixed(2) + S.hadj;
      if (key !== P.key) recalc(now);
      gpsState();
      if (L.map) L.map.tickDay();          // the map turns light at sunrise and dark at sunset
    }
    tickPrayer(now);
    setTimeout(tick, 1000 - now.getMilliseconds() + 5);
  }

  // ---------- GPS: speed, the trip, the place ----------
  var MAX = 200, ARC = 377, RING = 207.3, ROAD = null;
  var G = { last: null, native: 0 };
  var trip = load('trip', { d: 0, s: 0, max: 0, at: 0 });
  var overBeep = 0, savedAt = 0, slow = 0;
  function speedShow(kmh) {
    var v = Math.round(kmh), f = Math.min(1, kmh / MAX);
    $('spd').textContent = dg(v);
    $('gArc').style.strokeDasharray = (f * ARC).toFixed(1) + ' 400';
    $('gNeedle').setAttribute('transform', 'rotate(' + ((f - 0.5) * 270).toFixed(1) + ' 100 100)');
    var over = v > S.limit, cls = over ? 'over' : (v < 3 ? 'still' : '');
    $('drive').className = cls;
    $('hmSpd').textContent = dg(v);
    $('hmRing').style.strokeDasharray = (f * RING).toFixed(1) + ' 400';
    var sign = ROAD && ROAD.max ? ROAD.max : 0;                 // the limit of this road, from the map
    $('hmPod').className = over || (sign && v > sign + 4) ? 'over' : cls;
    $('hmLim').className = sign && v > sign + 4 ? 'over' : '';
    if (over && S.beep && Date.now() - overBeep > 8000) { overBeep = Date.now(); sfx('beep'); }
  }
  function tripShow() {
    var km = trip.d / 1000, h = Math.floor(trip.s / 3600), m = Math.floor(trip.s / 60) % 60;
    $('tDist').textContent = dg(km < 100 ? km.toFixed(1) : Math.round(km));
    $('tTime').textContent = dg(h + ':' + p2(m));
    $('tAvg').textContent = dg(trip.s > 60 ? Math.round(km / (trip.s / 3600)) : 0);
    $('tMax').textContent = dg(Math.round(trip.max));
    $('hmTrip').innerHTML = '<span><small>المسافة</small><b>' + $('tDist').textContent + '</b><em>كم</em></span><span><small>مدة القيادة</small><b>' +
      $('tTime').textContent + '</b></span><span><small>المعدّل</small><b>' + $('tAvg').textContent + '</b><em>كم/س</em></span><span><small>أعلى سرعة</small><b>' +
      $('tMax').textContent + '</b><em>كم/س</em></span>';
  }
  // the road under the car (from map.js): its name and its speed limit, the Saudi sign with both kinds of digits
  L.onRoad = function (r) {
    ROAD = r;
    var n = r && r.n ? r.n : '', el = $('hmRoad');
    if (el.textContent !== n) el.textContent = n;
    el.hidden = !n;
    $('hmLim').hidden = !(r && r.max);
    if (r && r.max) {
      $('hmLimA').textContent = String(r.max).replace(/[0-9]/g, function (c) { return AR.charAt(+c); });
      $('hmLimB').textContent = r.max;
    }
    if (G.last) speedShow(G.last.spd);
  };
  function limitShow() {
    var lf = Math.min(S.limit, MAX) / MAX;
    $('gLim').setAttribute('transform', 'rotate(' + ((lf - 0.5) * 270).toFixed(1) + ' 100 100)');
    document.querySelector('.g-red').style.strokeDasharray = '0 ' + (lf * ARC).toFixed(1) + ' ' + ((1 - lf) * ARC).toFixed(1) + ' 400';
  }
  // the needle dial: a tick every 10 km/h, a long one and the number every 20
  function ticks() {
    var g = $('gTicks'), NS = 'http://www.w3.org/2000/svg';
    while (g.firstChild) g.removeChild(g.firstChild);
    for (var v = 0; v <= MAX; v += 10) {
      var a = (-135 + v / MAX * 270) * RAD, mj = v % 20 === 0, r1 = mj ? 72 : 78, el = document.createElementNS(NS, 'line');
      el.setAttribute('x1', (100 + r1 * Math.sin(a)).toFixed(1)); el.setAttribute('y1', (100 - r1 * Math.cos(a)).toFixed(1));
      el.setAttribute('x2', (100 + 86 * Math.sin(a)).toFixed(1)); el.setAttribute('y2', (100 - 86 * Math.cos(a)).toFixed(1));
      if (mj) el.setAttribute('class', 'mj');
      g.appendChild(el);
      if (mj) {
        var tx = document.createElementNS(NS, 'text');
        tx.setAttribute('x', (100 + 59 * Math.sin(a)).toFixed(1)); tx.setAttribute('y', (104 - 59 * Math.cos(a)).toFixed(1));
        tx.textContent = dg(v);
        g.appendChild(tx);
      }
    }
  }
  function onFix(f) {
    var p = G.last, dt = p ? (f.t - p.t) / 1000 : 0, d = p ? dist(p.lat, p.lon, f.lat, f.lon) : 0;
    if (f.spd < 0) f.spd = p && dt > 0 && dt < 6 ? d / dt * 3.6 : 0;
    if (!trip.at || f.t - trip.at > 6 * 3600000) trip = { d: 0, s: 0, max: 0, at: f.t };     // parked for hours: a new trip
    if (p && dt > 0 && dt < 10 && f.acc <= 40 && f.spd > 3 && d < dt * 90) {
      trip.d += d; trip.s += dt;
      if (f.acc <= 25 && f.spd > trip.max && f.spd < 260 && Math.abs(f.spd - p.spd) < 40) trip.max = f.spd;   // not a GPS jump
    }
    trip.at = f.t;
    G.last = f;
    speedShow(f.spd);
    tripShow();
    if (f.t - savedAt > 15000) { savedAt = f.t; save('trip', trip); }
    if (f.acc <= 500 && dist(loc.lat, loc.lon, f.lat, f.lon) > 3000) {
      loc = { lat: +f.lat.toFixed(4), lon: +f.lon.toFixed(4) };
      save('loc', loc);
      P.seen = Date.now();          // the times of a new place do not ring for what already passed
      recalc(new Date());
      tickPrayer(new Date());
      weather(false);
    }
    if (S.rec) trackAdd(f);
    qiblaShow();
    gpsState();
    if (L.onFix) each(L.onFix, function (h) { h(f); });
  }
  // the desert track: a point every 12 m or more while moving, kept on the device (the last 20,000)
  var TR = L.track = load('track', []), trSaved = 0;
  function trackAdd(f) {
    if (f.acc > 50) return;
    var last = TR[TR.length - 1], t = Math.round(f.t / 1000), jump = false;
    if (last) {
      var d = dist(last[0] / 1e5, last[1] / 1e5, f.lat, f.lon);
      if (d < 12 || (f.spd < 3 && d < 40)) return;
      jump = d > 2000 && d / Math.max(1, t - Math.abs(last[2])) > 85;      // faster than 300 km/h: not driven
    }
    TR.push([Math.round(f.lat * 1e5), Math.round(f.lon * 1e5), jump ? -t : t]);   // a negative time starts a new piece
    if (TR.length > 20000) TR.splice(0, TR.length - 20000);
    if (f.t - trSaved > 20000) { trSaved = f.t; save('track', TR); }
  }
  L.trackClear = function () { TR.length = 0; save('track', TR); };
  L.trackSave = function () { save('track', TR); };
  // a place to go back to (the camp, the car…): shown on the map and, with its distance, on the home screen
  L.target = load('tg', null);
  L.setTarget = function (t) { L.target = t; save('tg', t); where(); if (L.map) L.map.route(t); };      // the way to it along the roads
  function where() {
    var el = $('city'), t = L.target, f = G.last;
    if (t && f) {
      var m = dist(f.lat, f.lon, t.lat, t.lon);
      el.textContent = t.n + ' ' + dg(m < 1000 ? Math.round(m) + ' م' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' كم');
      el.className = 'tgt';
    } else { el.textContent = cityName(); el.className = ''; }
  }
  // Qibla: against the way the car is heading while it moves, else against north («ش» on top)
  function qiblaShow() {
    var f = G.last, q = P.qibla || 0, mv = !!(f && Date.now() - f.t < 5000 && f.spd > 8 && f.brg >= 0);
    $('qArrow').setAttribute('transform', 'rotate(' + Math.round(mv ? q - f.brg : q) + ' 20 20)');
    $('qibla').className = mv ? 'mv' : '';
    $('qDeg').textContent = mv ? 'القبلة' : 'القبلة ' + dg(Math.round(q)) + '°';
  }
  function gpsState() {
    var f = G.last, age = f ? Date.now() - f.t : 1e9, el = $('gps');
    el.className = 'gps' + (age < 5000 ? (f.acc <= 30 ? ' ok' : ' weak') : '');
    where();
    if (age > 8000 && $('spd').textContent !== dg(0)) speedShow(0);
  }
  window.onNativeLoc = function (lat, lon, spd, hasSpd, brg, hasBrg, acc) {
    G.native = Date.now();
    onFix({ lat: lat, lon: lon, spd: hasSpd ? spd * 3.6 : -1, brg: hasBrg ? brg : -1, acc: acc || 50, t: Date.now() });
  };
  function webGps() {
    if (!navigator.geolocation || (N.has && Date.now() - G.native < 20000)) return;
    navigator.geolocation.watchPosition(function (p) {
      if (N.has && Date.now() - G.native < 20000) return;
      var c = p.coords;
      onFix({ lat: c.latitude, lon: c.longitude, spd: c.speed != null && c.speed >= 0 ? c.speed * 3.6 : -1,
        brg: c.heading != null && c.heading >= 0 ? c.heading : -1, acc: c.accuracy || 50, t: Date.now() });
    }, function () { /* no GPS yet */ }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 });
  }

  // ---------- Quran radio ----------
  var QB = 'https://backup.qurango.net/radio/';
  var ST = [['إذاعة القرآن الكريم من السعودية', 'https://stream.radiojar.com/0tpy1h0kxtzuv'], ['تلاوات خاشعة', QB + 'salma'],
    ['متنوعة لمختلف القراء', QB + 'mix'], ['ماهر المعيقلي', QB + 'maher'], ['ياسر الدوسري', QB + 'yasser_aldosari'],
    ['عبدالرحمن السديس', QB + 'abdulrahman_alsudaes'], ['سعود الشريم', QB + 'saud_alshuraim'], ['مشاري العفاسي', QB + 'mishary_alafasi'],
    ['سعد الغامدي', QB + 'saad_alghamdi'], ['عبدالباسط عبدالصمد', QB + 'abdulbasit_abdulsamad'],
    ['محمد صديق المنشاوي', QB + 'mohammed_siddiq_alminshawi'], ['علي الحذيفي', QB + 'ali_alhuthaifi'],
    ['أذكار الصباح', QB + 'athkar_sabah'], ['أذكار المساء', QB + 'athkar_masa'], ['الرقية الشرعية', QB + 'roqiah'],
    ['تفسير القرآن الكريم', QB + 'tafseer']];
  var R = { i: load('st', 0), on: false, tries: 0, au: null, stall: 0 };
  if (!ST[R.i]) R.i = 0;
  function rShow(state) {
    $('rName').textContent = ST[R.i][0];
    $('rState').textContent = state || (R.on ? 'تعمل الآن' : 'إذاعة القرآن');
    $('rPlay').className = 'round' + (R.on ? ' on' : '');
    $('rPlay').innerHTML = R.on ? ICON.pause : ICON.play;
  }
  function rSrc() { var u = ST[R.i][1]; return R.tries ? u.replace(/^https:/, 'http:') : u; }
  function rPlay() {
    if (!R.au) {
      R.au = new Audio();
      on(R.au, 'playing', function () { clearTimeout(R.stall); rShow(); });
      on(R.au, 'waiting', function () { if (R.on) rShow('جاري التحميل…'); });
      on(R.au, 'error', function () { if (R.on) rFail(); });
    }
    R.on = true;
    R.au.src = rSrc();
    try { var pr = R.au.play(); if (pr && pr['catch']) pr['catch'](function () { /* reported by error */ }); } catch (e) { rFail(); }
    rShow('جاري التحميل…');
    clearTimeout(R.stall);
    R.stall = setTimeout(function () { if (R.on && (R.au.paused || R.au.readyState < 3)) rFail(); }, 15000);
  }
  function rFail() {
    clearTimeout(R.stall);
    if (R.tries < 1) { R.tries++; rPlay(); return; }
    rStop();
    toast('ما اشتغلت الإذاعة. تأكد من الإنترنت وجرّب مرة ثانية');
  }
  function rStop() {
    R.on = false; R.tries = 0; clearTimeout(R.stall);
    if (R.au) { try { R.au.pause(); R.au.removeAttribute('src'); R.au.load(); } catch (e) { /* old WebView */ } }
    rShow();
  }
  function rPick(i) { R.i = i; R.tries = 0; save('st', i); rPlay(); }
  function duck(down) { if (R.au) try { R.au.volume = down ? 0.15 : 1; } catch (e) { /* fixed volume */ } }

  // ---------- apps on the dock ----------
  var favs = load('apps', null), icons = load('icons', {});
  function maxApps() { return wide() ? 6 : 3; }      // a wide screen has a row of its own for them
  function icon(p) {
    if (icons[p]) return icons[p];
    var r = N.call('icon', p);
    if (r && r !== 'ERR' && r.length > 50) { icons[p] = 'data:image/png;base64,' + r; return icons[p]; }
    return '';
  }
  // the first start: the unit's own radio, Bluetooth, maps, music and settings, whatever it calls them (YouTube plays in the app itself)
  function firstApps() {
    var list = [], got = [];
    try { list = JSON.parse(N.call('apps') || '[]') || []; } catch (e) { list = []; }
    each([/radio|راديو|المذياع|مذياع/i, /bluetooth|بلوتوث|\.bt$|^BT\b/i, /\bmaps\b|خرائط/i, /music|موسيقى/i, /^(settings|الإعدادات|الضبط)$/i], function (re) {
      for (var i = 0; i < list.length && got.length < maxApps(); i++) {
        var a = list[i], l = String(a.l || a.p || '');
        if (!a.p || a.p.indexOf('com.othio.rihla') === 0 || !(re.test(l) || re.test(a.p))) continue;
        for (var j = 0, old = false; j < got.length; j++) if (got[j].p === a.p) old = true;
        if (old) continue;
        got.push({ p: a.p, l: l });
        icon(a.p);
        return;
      }
    });
    if (got.length) { save('apps', got); save('icons', icons); }
    return got;
  }
  function dockApps() {
    var el = $('apps'), html = '', max = maxApps();
    if (!favs) favs = N.has ? firstApps() : [];
    each(favs, function (a, i) {
      if (i >= max) return;
      var src = icons[a.p] || '';
      html += '<button class="app" data-i="' + i + '">' + (src ? '<img src="' + src + '" alt="">' : '<b>' + a.l.charAt(0) + '</b>') + '</button>';
    });
    if (favs.length < max) html += '<button class="app add" data-add="1" aria-label="أضف تطبيق">+</button>';
    el.innerHTML = html;
    spread();
  }
  function launch(a) {
    if (!N.has) { toast('تفتح التطبيقات من الشاشة نفسها'); return; }
    if (N.call('launch', a.p) !== '1') toast('ما انفتح ' + a.l);
  }
  function appSheet() {
    var list = [];
    try { list = JSON.parse(N.call('apps') || '[]') || []; } catch (e) { list = []; }
    var seen = {}, apps = [];
    each(list, function (a) { if (a.p && !seen[a.p] && a.p.indexOf('com.othio.rihla') !== 0) { seen[a.p] = 1; apps.push({ p: a.p, l: String(a.l || a.p) }); } });
    apps.sort(function (a, b) { return a.l < b.l ? -1 : a.l > b.l ? 1 : 0; });
    var html = apps.length ? '<p class="note">اختر حتى ' + (maxApps() === 6 ? 'ستة' : 'ثلاثة') + ' تطبيقات تظهر أسفل الشاشة.</p>' : '<p class="note">تظهر هنا تطبيقات الشاشة.</p>';
    each(apps, function (a, i) {
      var fav = isFav(a.p) >= 0;
      html += '<div class="row' + (fav ? ' on' : '') + '" data-i="' + i + '"><span class="ph" id="ic' + i + '"></span><span class="lbl">' +
        esc(a.l) + '</span><span class="mark">' + (fav ? 'في الشريط' : '') + '</span></div>';
    });
    openSheet('التطبيقات', html, function (b) {
      var a = apps[+b.getAttribute('data-i')], j = isFav(a.p);
      if (j >= 0) favs.splice(j, 1);
      else if (favs.length >= maxApps()) { toast('الشريط فيه ' + (maxApps() === 6 ? 'ستة' : 'ثلاثة') + ' تطبيقات. شيل واحد أول'); return; }
      else { favs.push(a); icon(a.p); save('icons', icons); }
      save('apps', favs);
      b.className = 'row' + (j >= 0 ? '' : ' on');
      b.lastChild.textContent = j >= 0 ? '' : 'في الشريط';
      dockApps();
    });
    // the icons one by one, so the list opens at once
    var k = 0;
    (function next() {
      if (k >= apps.length || $('sheet').hidden) return;
      var src = icon(apps[k].p), ph = $('ic' + k);
      if (src && ph) { var im = document.createElement('img'); im.src = src; ph.parentNode.replaceChild(im, ph); }
      k++;
      setTimeout(next, 15);
    })();
  }
  function isFav(p) { for (var i = 0; i < favs.length; i++) if (favs[i].p === p) return i; return -1; }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------- sheets ----------
  var sheetTap = null;
  function openSheet(title, html, tap) {
    $('shTitle').textContent = title;
    $('shBody').innerHTML = html;
    $('shBody').scrollTop = 0;
    sheetTap = tap;
    $('sheet').hidden = false;
  }
  function closeSheet() {
    $('sheet').hidden = true; sheetTap = null; $('shBody').innerHTML = '';
    if (view() === 'cam') camHome(true);                  // the camera's own page had the picture
  }
  function stationSheet() {
    var html = '';
    each(ST, function (s, i) {
      html += '<div class="row' + (i === R.i ? ' on' : '') + '" data-i="' + i + '"><span class="lbl">' + s[0] + '</span><span class="mark">' +
        (i === R.i && R.on ? 'تعمل' : '') + '</span></div>';
    });
    openSheet('الإذاعات', html, function (b) { rPick(+b.getAttribute('data-i')); closeSheet(); });
  }
  var SETS = [
    ['home', 'الشاشة الرئيسية', [['map', 'خريطة حية'], ['gauge', 'عداد السرعة'], ['cam', 'الكاميرا']]],
    ['boot', 'يفتح مع تشغيل السيارة', [[1, 'تشغيل'], [0, 'إيقاف']]],
    ['mapc', 'ألوان الخريطة', [['auto', 'نهار وليل'], ['day', 'نهاري دائماً'], ['night', 'ليلي دائماً']]],
    ['theme', 'الثيم', [['lc', 'لاند كروزر'], ['night', 'ليل'], ['desert', 'ليل البر'], ['sand', 'رمل'], ['sea', 'بحر'], ['palm', 'نخيل'],
      ['carbon', 'كربون'], ['wood', 'خشب'], ['day', 'نهار']]],
    ['limit', 'حد السرعة للتنبيه', [[80, '80'], [100, '100'], [120, '120'], [140, '140']]],
    ['beep', 'صوت عند تجاوز الحد', [[1, 'تشغيل'], [0, 'إيقاف']]],
    ['adhan', 'تنبيه دخول وقت الصلاة', [[1, 'تشغيل'], [0, 'إيقاف']]],
    ['voice', 'نطق التنبيه', [[1, 'تشغيل'], [0, 'إيقاف']]],
    ['h12', 'الساعة', [[1, '12 ساعة'], [0, '24 ساعة']]],
    ['ar', 'الأرقام', [[0, '123'], [1, '١٢٣']]],
    ['hadj', 'تعديل التاريخ الهجري', [[-1, 'يوم قبل'], [0, 'أم القرى'], [1, 'يوم بعد']]],
    ['rec', 'تسجيل مسار البر', [[1, 'تشغيل'], [0, 'إيقاف']]],
    ['full', 'ملء الشاشة', [[0, 'إيقاف'], [1, 'تشغيل']]],
    ['gap', 'مسافة فوق شريط المكيف', [[0, 'بدون'], [1, 'صغيرة'], [2, 'كبيرة']]]
  ];
  var SDK = +(/SDK (\d+)/.exec(navigator.userAgent) || [0, 0])[1];       // the real version (the shell adds it), not the one a unit claims
  function settingsSheet() {
    var html = '';
    each(SETS, function (s) {
      if (s[0] === 'boot' && SDK >= 29) return;             // Android 10 and up keeps apps from opening by themselves
      html += '<div class="set"><span>' + s[1] + '</span><div class="seg">';
      each(s[2], function (o) {
        if (o[0] === 'cam' && !wide()) return;            // the camera beside the clock: wide screens only
        var cls = (s[0] === 'theme' ? 'thm t-' + o[0] : '') + (S[s[0]] === o[0] ? ' on' : '');
        html += '<button data-k="' + s[0] + '" data-v="' + o[0] + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + o[1] + '</button>';
      });
      html += '</div></div>';
    });
    html += '<div class="row" data-reset="1"><span class="lbl">تصفير الرحلة</span></div>';
    html += '<p class="brand">OTHIO</p><p class="note" style="text-align:center">رحلة لايت ' + VERSION + '</p>';
    openSheet('الإعدادات', html, function (b) {
      if (b.getAttribute('data-reset')) { resetTrip(); return; }
      var key = b.getAttribute('data-k');
      if (!key) return;
      var val = b.getAttribute('data-v');
      S[key] = isNaN(+val) ? val : +val;
      save('set', S);
      if (key === 'boot' && N.has) N.call('cam', 'open|' + S.boot);
      each(b.parentNode.children, function (x) { x.className = x.className.replace(/\s*\bon\b/g, '') + (x === b ? ' on' : ''); });
      applySettings();
    });
  }
  // what the home screen shows: the map, the gauges, or (on a wide screen) the camera
  function view() { return S.home === 'gauge' ? 'gauge' : S.home === 'cam' && wide() ? 'cam' : 'map'; }
  function camHome(onIt) {
    $('camHome').hidden = !onIt;
    if (!DC || !N.has) return;
    if (onIt && !scr) { DC.render($('camHome'), true); return; }
    $('camHome').innerHTML = '';
    if ($('sheet').hidden) DC.close();
  }
  function applySettings() {
    lastMin = -1; P.key = '';
    var th = S.theme || 'lc';
    fit();
    var v = view(), mapHome = v === 'map';
    document.documentElement.className = (th !== 'night' ? 'th-' + th : '') + (/^(lc|carbon|wood)$/.test(th) ? ' gz-opti' : '') +
      (mapHome ? ' home-map' : '');
    $('homeMap').hidden = !mapHome; $('clock').hidden = mapHome; $('drive').hidden = v !== 'gauge';
    each($('views').children, function (b) { b.className = b.getAttribute('data-w') === v ? 'on' : ''; });
    limitShow();
    ticks();
    fit();
    if (N.has) N.call('full', S.full ? '1' : '0');
    if (G.last) { speedShow(G.last.spd); tripShow(); } else { speedShow(0); tripShow(); }
    rShow();
    homeMap(mapHome);
    camHome(v === 'cam');
    if (L.map) L.map.retheme();
  }
  // ---------- the live map on the home screen (the same map as the full screen, one canvas moved between them) ----------
  function homeMap(onIt) {
    L.homeMap = onIt ? $('hmBox') : null;
    if (!onIt) { if (L.map) L.map.unhome(); return; }
    mapLoad(function () {
      $('hmWait').hidden = true;
      if (L.homeMap && scr !== 'map') { L.map.home(L.homeMap); if (scr) L.map.pause(true); }
    });
  }
  var mapQ = null;
  function mapLoad(done) {
    if (L.map) { done(); return; }
    if (mapQ) { mapQ.push(done); return; }
    mapQ = [done];
    L.script('js/ksamap.js', function (err) {
      if (err) { mapQ = null; toast('ما انفتحت الخريطة'); return; }
      L.script('js/map.js', function () { var q = mapQ; mapQ = null; if (L.map) each(q, function (f) { f(); }); });
    });
  }
  function resetTrip() { trip = { d: 0, s: 0, max: 0, at: Date.now() }; save('trip', trip); tripShow(); toast('بدأت رحلة جديدة'); }

  var toastT = 0;
  function toast(t) {
    var el = $('toast');
    el.textContent = t; el.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { el.hidden = true; }, 3500);
  }

  // ---------- icons ----------
  var ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M5 5l10 7-10 7zM16 5h3v14h-3z"/></svg>',
    map: '<svg viewBox="0 0 24 24"><path d="M9 3.5 3 6v14.5l6-2.5 6 2.5 6-2.5V3.5L15 6zm0 2.2 6 2.5v11.1l-6-2.5z"/></svg>',
    tv: '<svg viewBox="0 0 24 24"><path d="M8.3 2.6 12 6l3.7-3.4 1 1L14 6h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6L7.3 3.6zM4 8v10h16V8z"/></svg>',
    yt: '<svg viewBox="0 0 24 24"><path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm6 3.5v7l6-3.5z"/></svg>',
    tire: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM11 5.3h2v2.2h-2zm0 11.2h2v2.2h-2zM5.3 11h2.2v2H5.3zm11.2 0h2.2v2h-2.2z"/></svg>',
    tent: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3zm0 5.2L17.6 18H13v-5h-2v5H6.4z"/><path d="M1 21h22v1.5H1z"/></svg>',
    cam: '<svg viewBox="0 0 24 24"><path d="M4 7h3l2-2.5h6L17 7h3a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 7zm8 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>',
    apps: '<svg viewBox="0 0 24 24"><path d="M4 4h4.5v4.5H4zm5.8 0h4.4v4.5H9.8zm5.7 0H20v4.5h-4.5zM4 9.8h4.5v4.4H4zm5.8 0h4.4v4.4H9.8zm5.7 0H20v4.4h-4.5zM4 15.5h4.5V20H4zm5.8 0h4.4V20H9.8zm5.7 0H20V20h-4.5z"/></svg>',
    dial: '<svg viewBox="0 0 24 24"><path d="M12 3.5a10 10 0 0 0-8 16h2.6a8 8 0 1 1 10.8 0H20a10 10 0 0 0-8-16z"/><path d="M16.9 8.2 13.6 14a2 2 0 1 1-1.5-1.2z"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.7 7.7 0 0 0-1.7-1L14.9 3h-4l-.4 2.9a7.7 7.7 0 0 0-1.7 1l-2.5-1-2 3.5L6.4 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.7 7.7 0 0 0 1.7 1l.4 2.9h4l.4-2.9a7.7 7.7 0 0 0 1.7-1l2.5 1 2-3.5zM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>'
  };

  // ---------- taps ----------
  function closest(el, test) { while (el && el !== document) { if (test(el)) return el; el = el.parentNode; } return null; }
  var longT = 0, longDone = false;
  on($('apps'), 'touchstart', function (e) {
    longDone = false;
    var b = closest(e.target, function (x) { return x.className && String(x.className).indexOf('app') === 0 && !x.getAttribute('data-own'); });
    if (!b) return;
    longT = setTimeout(function () { longDone = true; appSheet(); }, 650);
  });
  on($('apps'), 'touchend', function () { clearTimeout(longT); });
  on($('apps'), 'touchmove', function () { clearTimeout(longT); });
  on($('apps'), 'click', function (e) {
    if (longDone) { longDone = false; return; }
    var b = closest(e.target, function (x) { return x.getAttribute && (x.getAttribute('data-i') || x.getAttribute('data-add') || x.getAttribute('data-own')); });
    if (!b) return;
    if (b.getAttribute('data-own')) openScreen(b.getAttribute('data-own'));
    else if (b.getAttribute('data-add')) appSheet(); else launch(favs[+b.getAttribute('data-i')]);
  });
  on($('shBody'), 'click', function (e) {
    var b = closest(e.target, function (x) { return x.tagName === 'BUTTON' || / row/.test(' ' + x.className); });
    if (b && sheetTap) sheetTap(b);
  });
  on($('shClose'), 'click', closeSheet);
  on($('rPlay'), 'click', function () { if (R.on) rStop(); else { R.tries = 0; rPlay(); } });
  on($('rNext'), 'click', function () { rPick((R.i + 1) % ST.length); });
  on($('rInfo'), 'click', stationSheet);
  on($('setBtn'), 'click', settingsSheet);
  on($('tReset'), 'click', resetTrip);
  on($('aOk'), 'click', closeAlert);
  on(window, 'resize', function () {
    var was = wide();
    fit();
    if (was !== wide()) applySettings();
    dockApps();
  });
  // a wide screen: one touch changes what its left half shows, and it stays so
  on($('views'), 'click', function (e) {
    var b = closest(e.target, function (x) { return x.getAttribute && x.getAttribute('data-w'); });
    if (!b || b.getAttribute('data-w') === view()) return;
    S.home = b.getAttribute('data-w');
    save('set', S);
    applySettings();
  });
  window.onBackKey = function () {
    if (!$('alert').hidden) { closeAlert(); return; }
    if (!$('sheet').hidden) { closeSheet(); return; }
    if (scr) { if (scr === 'tv' && L.tv && L.tv.back() || scr === 'yt' && L.yt.back()) return; closeScreen(); return; }
    N.call('home');
  };
  // keys (a keyboard on the unit, and the tests): M map, T TV, P play the first channel, C the dash cam, R records / stops, Esc back
  on(document, 'keydown', function (e) {
    var k = e.keyCode, t = e.target && e.target.tagName;
    if (t === 'INPUT' || t === 'SELECT') return;
    if (k === 77) openScreen('map');
    else if (k === 84) openScreen('tv');
    else if (k === 80 && scr === 'tv' && L.tv) L.tv.playFirst();
    else if (k === 89) openScreen('yt');
    else if (k === 83 && scr === 'yt') L.yt.search('سورة الملك');
    else if (k === 80 && scr === 'yt') L.yt.playFirst();
    else if (k === 85 && N.has) N.call('web', 'https://m.youtube.com/');
    else if (k === 76 && scr === 'map' && L.map) L.map.layer();
    else if (k === 66) tripsSheet();
    else if (k === 67) camSheet();
    else if (k === 82 && DC && N.has) DC.toggle();
    else if (k === 27) window.onBackKey();
  });

  // ---------- the desert map and the TV: full screens over the home screen ----------
  var scr = '';
  function openScreen(name) {
    if (scr === name) return;
    if (scr) closeScreen();
    scr = name;
    if (view() === 'cam' && DC) DC.close();                 // the camera rests under a full page
    $(name + 'Scr').hidden = false;
    if (L.map && name !== 'map') L.map.pause(true);          // the home map rests under the TV and YouTube
    if (name === 'tv') { L.tv.open(); return; }
    if (name === 'yt') { L.yt.open(); return; }
    if (L.map) { L.map.open(); return; }
    $('mLoad').hidden = false;
    mapLoad(function () { if (scr === 'map') L.map.open(); });
  }
  function closeScreen() {
    if (!scr) return;
    if (scr === 'tv') L.tv.close(); else if (scr === 'yt') L.yt.close(); else if (L.map) L.map.close();
    $(scr + 'Scr').hidden = true;
    scr = '';
    lastMin = -1;
    if (L.map) L.map.pause(false);
    if (view() === 'cam') camHome(true);
  }
  each(document.querySelectorAll('[data-close]'), function (b) { on(b, 'click', closeScreen); });
  on($('where'), 'click', function (e) { if (e.target.id !== 'setBtn') openScreen('map'); });
  window.onAppResume = function () { if (N.has && S.full) N.call('full', '1'); lastMin = -1; };
  window.onerror = function (m, src, line) { if (/[?&]debug/.test(location.search)) toast(m + ' @' + line); };

  // ---------- weather: Open-Meteo (no key), else wttr.in over plain http; the last one is kept ----------
  var WC = [[0, 'صحو'], [3, 'غائم جزئياً'], [48, 'ضباب'], [57, 'رذاذ'], [67, 'أمطار'], [77, 'ثلوج'], [82, 'زخات مطر'], [86, 'ثلوج'],
    [99, 'عواصف رعدية']];
  function wdesc(code) { for (var i = 0; i < WC.length; i++) if (code <= WC[i][0]) return WC[i][1]; return WC[0][1]; }
  var WX = load('wx', null), wxBusy = false;
  function weather(force) {
    if (wxBusy) return;
    if (!force && WX && Date.now() - WX.at < 30 * 60000 && dist(WX.lat, WX.lon, loc.lat, loc.lon) < 20000) { wxShow(); return; }
    wxBusy = true;
    var q = 'latitude=' + loc.lat.toFixed(3) + '&longitude=' + loc.lon.toFixed(3);
    L.getAny(['https://api.open-meteo.com/v1/forecast?' + q + '&current=temperature_2m,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3'], 15000, function (t) {
      wxBusy = false;
      try {
        var j = JSON.parse(t), c = j.current, d = j.daily, w = { at: Date.now(), lat: loc.lat, lon: loc.lon, t: c.temperature_2m,
          code: c.weather_code, wind: c.wind_speed_10m, days: [] };
        for (var i = 0; i < d.time.length; i++) w.days.push([d.time[i], d.temperature_2m_max[i], d.temperature_2m_min[i], d.weather_code[i]]);
        WX = w; save('wx', WX);
      } catch (e) { /* keep the last one */ }
      wxShow();
    }, function () { wxBusy = false; wttr(); });
  }
  function wttr() {
    L.get('http://wttr.in/' + loc.lat.toFixed(3) + ',' + loc.lon.toFixed(3) + '?format=j1', 15000, function (t) {
      try {
        var j = JSON.parse(t), c = j.current_condition[0], w = { at: Date.now(), lat: loc.lat, lon: loc.lon, t: +c.temp_C,
          code: wwo(+c.weatherCode), wind: +c.windspeedKmph, days: [] };
        each(j.weather || [], function (x) { w.days.push([x.date, +x.maxtempC, +x.mintempC, wwo(+(x.hourly && x.hourly[4] ? x.hourly[4].weatherCode : 113))]); });
        WX = w; save('wx', WX);
      } catch (e) { /* keep the last one */ }
      wxShow();
    }, wxShow);
  }
  function wwo(c) {          // wttr.in (WWO) codes → the WMO codes above
    if (c === 113) return 0;
    if (c <= 122) return 3;
    if (c === 143 || c === 248 || c === 260) return 45;
    if (c === 200 || c >= 386) return 95;
    if (c === 179 || c === 182 || c === 185 || c === 227 || c === 230 || (c >= 317 && c <= 350) || (c >= 362 && c <= 377)) return 73;
    return 63;
  }
  function wxShow() {
    var el = $('wx');
    if (!WX) { el.innerHTML = ''; return; }
    el.innerHTML = '<b dir="ltr">' + dg(Math.round(WX.t)) + '°</b> ' + wdesc(WX.code);
    el.className = Date.now() - WX.at > 3 * 3600000 ? 'old' : '';
  }
  function verdict() {
    if (!WX) return '';
    var d = WX.days[0] || [0, WX.t, WX.t, WX.code], c = Math.max(WX.code, d[3]);
    if (c >= 95) return 'عواصف رعدية متوقعة: أجّل طلعة البر';
    if (c >= 51) return 'فيه أمطار: انتبه للأودية والشعبان ولا تخيّم في مجرى السيل';
    if (WX.wind >= 35) return 'رياح قوية وغبار محتمل: انتبه وأنت تمشي في الرمل';
    if (d[1] >= 40) return 'حار جداً في النهار: البر في الليل أحسن، وخذ ماء زيادة';
    if (d[2] <= 8) return 'الليل بارد: خذ ملابس ثقيلة وحطب';
    return 'الجو مناسب للبر';
  }
  function weatherSheet() {
    if (!WX) { weather(true); toast('جاري جلب الطقس… يحتاج إنترنت'); return; }
    var html = '<div class="wxnow"><b dir="ltr">' + dg(Math.round(WX.t)) + '°</b><span>' + wdesc(WX.code) + '<small>الرياح ' +
      dg(Math.round(WX.wind)) + ' كم/س</small></span></div><p class="verdict">' + verdict() + '</p>';
    each(WX.days, function (d, i) {
      html += '<div class="row"><span class="lbl">' + (i ? DAYS[new Date(d[0] + 'T12:00').getDay()] : 'اليوم') + '<small style="display:block">' +
        wdesc(d[3]) + '</small></span><b dir="ltr">' + dg(Math.round(d[2])) + '° – ' + dg(Math.round(d[1])) + '°</b></div>';
    });
    html += '<p class="note">آخر تحديث ' + hm(new Date(WX.at)) + ' ' + ap(new Date(WX.at)) + '</p>';
    openSheet('الطقس', html, function () { /* nothing to tap */ });
    weather(false);
  }

  // ---------- tyres: the head unit's own TPMS app (found by its name, or picked once) ----------
  function appList() {
    var list = [], seen = {}, out = [];
    try { list = JSON.parse(N.call('apps') || '[]') || []; } catch (e) { list = []; }
    each(list, function (a) { if (a.p && !seen[a.p] && a.p.indexOf('com.othio.rihla') !== 0) { seen[a.p] = 1; out.push({ p: a.p, l: String(a.l || a.p) }); } });
    out.sort(function (a, b) { return a.l < b.l ? -1 : a.l > b.l ? 1 : 0; });
    return out;
  }
  function pickApp(title, apps, done) {
    var html = apps.length ? '' : '<p class="note">تظهر هنا تطبيقات الشاشة.</p>';
    each(apps, function (a, i) { html += '<div class="row" data-i="' + i + '"><span class="ph" id="pk' + i + '"></span><span class="lbl">' + esc(a.l) + '</span></div>'; });
    openSheet(title, html, function (b) { var a = apps[+b.getAttribute('data-i')]; if (a) { closeSheet(); done(a); } });
    var k = 0;
    (function next() {
      if (k >= apps.length || $('sheet').hidden) return;
      var src = icon(apps[k].p), ph = $('pk' + k);
      if (src && ph) { var im = document.createElement('img'); im.src = src; ph.parentNode.replaceChild(im, ph); }
      k++; setTimeout(next, 15);
    })();
  }
  // every app on the unit, to open (a button of the wide home screen)
  function drawer() {
    if (!N.has) { toast('تفتح التطبيقات من الشاشة نفسها'); return; }
    var apps = appList(), html = '<div class="grid">';
    each(apps, function (a, i) { html += '<button class="ap" data-i="' + i + '"><span class="ph" id="dr' + i + '"></span><small>' + esc(a.l) + '</small></button>'; });
    openSheet('تطبيقات الشاشة', html + '</div>', function (b) { var a = apps[+b.getAttribute('data-i')]; if (a) { closeSheet(); launch(a); } });
    var k = 0;
    (function next() {
      var ph = $('dr' + k);
      if (k >= apps.length || !ph) return;
      var src = icon(apps[k].p);
      if (src) { var im = document.createElement('img'); im.src = src; ph.parentNode.replaceChild(im, ph); }
      k++; setTimeout(next, 15);
    })();
  }
  function tires(choose) {
    if (!N.has) { toast('يفتح تطبيق الكفرات من الشاشة نفسها'); return; }
    var saved = load('tpms', '');
    if (!choose && saved && N.call('launch', saved) === '1') return;
    var apps = appList(), hit = null;
    if (!choose) each(apps, function (a) { if (!hit && /tpms|tire|tyre|إطار|اطار|كفر/i.test(a.l + ' ' + a.p)) hit = a; });
    if (hit && N.call('launch', hit.p) === '1') { save('tpms', hit.p); return; }
    pickApp('اختر تطبيق الكفرات (TPMS)', apps, function (a) { save('tpms', a.p); if (N.call('launch', a.p) !== '1') toast('ما انفتح ' + a.l); });
  }

  // ---------- desert suggestions: the sand seas and known spots, nearest first, with the weather's word ----------
  L.DESERTS = window.DESERTS || [];          // js/deserts.js: the same list in رحلة 5's map
  var SPOTS = [['روضة خريم', 25.38, 47.28], ['حافة العالم', 24.95, 45.99], ['شاطئ العقير', 25.64, 50.22], ['جبل القارة', 25.42, 49.67],
    ['واحة يبرين', 23.31, 48.95]];
  var WIND8 = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  var TIPS = ['البنزين كامل، واحتياط إذا الطلعة بعيدة', 'ماء يكفي الجميع ويزيد', 'كفر احتياط وعدة ومضخة هواء، وخفّف هواء الكفرات في الرمل وعبّها إذا رجعت للإسفلت',
    'حبل سحب ومجرفة ولوح تغريز', 'شاحن وباور بانك، وعلّم مكان المخيم والسيارة في «خريطة البر»', 'بلّغ أحد بمكانك ووقت رجعتك',
    'لا تدخل الرمل وحدك بدون خبرة، ولا تخيّم في مجرى سيل'];
  function nearestCity(lat, lon) {
    var best = null, bd = 1e12;
    each(window.CITIES || [], function (c) { var m = dist(lat, lon, c[1], c[2]); if (m < bd) { bd = m; best = c; } });
    return best;
  }
  function tripsSheet() {
    var f = G.last, here = f ? { lat: f.lat, lon: f.lon } : loc, items = [];
    each(SPOTS, function (x) { items.push({ n: x[0], lat: x[1], lon: x[2], spot: 1 }); });
    each(L.DESERTS, function (x) { items.push({ n: x[0], lat: x[1], lon: x[2], town: nearestCity(x[1], x[2]) }); });
    each(items, function (o) { o.d = dist(here.lat, here.lon, o.lat, o.lon); o.b = bearing(here.lat, here.lon, o.lat, o.lon); });
    items.sort(function (a, b) { return a.d - b.d; });
    var html = WX ? '<p class="verdict">' + dg(Math.round(WX.t)) + '° ' + verdict() + '</p>' : '';
    each(items, function (o, i) {
      html += '<div class="row"><span class="lbl">' + o.n + '<small style="display:block">' + dg(Math.round(o.d / 1000)) + ' كم ' +
        WIND8[Math.round(o.b / 45) % 8] + (o.town ? '، أقرب بلدة ' + o.town[0] : '') + '</small></span><span class="acts">' +
        '<button data-act="map" data-i="' + i + '">الخريطة</button><button data-act="go" data-i="' + i + '">ودّني</button></span></div>';
    });
    html += '<p class="note">المواقع تقريبية. «ودّني» للصحاري يوجّهك لأقرب مدينة لها، ومن هناك تأكد من الطريق.</p>' +
      '<p class="sub">قبل ما تطلع البر</p><ul class="tips"><li>' + TIPS.join('</li><li>') + '</li></ul>';
    openSheet('مقترحات البر', html, function (b) {
      var act = b.getAttribute('data-act'), o = items[+b.getAttribute('data-i')];
      if (!act || !o) return;
      closeSheet();
      if (act === 'go') {
        var t = o.town ? { n: o.town[0], lat: o.town[1], lon: o.town[2] } : { n: o.n, lat: o.lat, lon: o.lon };
        L.setTarget(t); toast('الوجهة: ' + t.n);
        openScreen('map');
      } else { L.mapAt = { lat: o.lat, lon: o.lon, z: o.spot ? 11 : 8 }; openScreen('map'); }
    });
  }

  // ---------- the sky: Qibla without a compass (by the sun, or the North Star at night) and the moon tonight ----------
  function sunNow(d, lat, lon) {
    var s = sun(d.getTime() / 864e5 + 2440587.5), ut = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    var ha = (ut + lon / 15 + s.eqt - 12) * 15;
    return { alt: Math.asin(sin(lat) * sin(s.decl) + cos(lat) * cos(s.decl) * cos(ha)) / RAD,
      az: fix(Math.atan2(-sin(ha), tan(s.decl) * cos(lat) - sin(lat) * cos(ha)) / RAD, 360) };
  }
  function moonNow(d) {
    var P0 = 29.530589, age = ((d.getTime() / 864e5 - 10962.76) % P0 + P0) % P0, ill = Math.round((1 - Math.cos(2 * Math.PI * age / P0)) * 50);
    var n = age < 1.5 ? 'محاق' : age < 6.4 ? 'هلال' : age < 8.9 ? 'تربيع أول' : age < 13.8 ? 'أحدب متزايد' : age < 15.8 ? 'بدر' :
      age < 20.8 ? 'أحدب متناقص' : age < 23.3 ? 'تربيع أخير' : age < 28 ? 'هلال آخر الشهر' : 'محاق';
    return { n: n, ill: ill };
  }
  function turn(from, to) {
    var d = Math.round(((to - from) % 360 + 540) % 360 - 180);
    return Math.abs(d) < 4 ? 'القبلة أمامك تقريباً' : 'ثم لف ' + (d > 0 ? 'يمين ' : 'يسار ') + dg(Math.abs(d)) + '°';
  }
  function skySheet() {
    var f = G.last, lat = f ? f.lat : loc.lat, lon = f ? f.lon : loc.lon, now = new Date(), q = bearing(lat, lon, KAABA[0], KAABA[1]);
    var sn = sunNow(now, lat, lon), mn = moonNow(now), html = '<div class="wxnow"><b dir="ltr">' + dg(Math.round(q)) + '°</b><span>اتجاه القبلة<small>' +
      WIND8[Math.round(q / 45) % 8] + ' من موقعك</small></span></div>';
    if (sn.alt > 3) html += '<p class="verdict">واجه الشمس، ' + turn(sn.az, q) + '</p><p class="note">الشمس الآن باتجاه ' + dg(Math.round(sn.az)) + '°.</p>';
    else html += '<p class="verdict">واجه النجم القطبي (الشمال)، ' + turn(0, q) + '</p><p class="note">النجم القطبي ثابت في الشمال، تلقاه بعد ذيل الدب الأكبر.</p>';
    html += '<div class="row"><span class="lbl">القمر الليلة</span><b>' + mn.n + ' ' + dg(mn.ill) + '٪</b></div>' +
      '<div class="row"><span class="lbl">الشروق</span><b dir="ltr">' + hm(new Date(P.t[1])) + ' ' + ap(new Date(P.t[1])) + '</b></div>' +
      '<div class="row"><span class="lbl">الغروب</span><b dir="ltr">' + hm(new Date(P.t[4])) + ' ' + ap(new Date(P.t[4])) + '</b></div>' +
      '<p class="note">بدون بوصلة: الاتجاه يحسب من موقعك والوقت.</p>';
    openSheet('القبلة والسماء', html, function () { /* nothing to tap */ });
  }
  on($('qibla'), 'click', skySheet);

  // ---------- the feature row ----------
  var featLong = 0, featLongDone = false;
  on($('feat'), 'touchstart', function (e) {
    featLongDone = false;
    var b = closest(e.target, function (x) { return x.getAttribute && x.getAttribute('data-f') === 'tpms'; });
    if (b) featLong = setTimeout(function () { featLongDone = true; tires(true); }, 700);
  });
  on($('feat'), 'touchend', function () { clearTimeout(featLong); });
  on($('feat'), 'click', function (e) {
    if (featLongDone) { featLongDone = false; return; }
    var b = closest(e.target, function (x) { return x.getAttribute && x.getAttribute('data-f'); });
    if (!b) return;
    var f = b.getAttribute('data-f');
    if (f === 'map' || f === 'tv' || f === 'yt') openScreen(f);
    else if (f === 'tpms') tires(false);
    else if (f === 'trips') tripsSheet();
    else if (f === 'cam') camSheet();
    else if (f === 'apps') drawer();
  });
  // ---------- داش كام (js/dashcam.js, the same as رحلة 5's): the cameras record the road non-stop ----------
  var DC = window.DashCam ? window.DashCam({ call: function (c, a) { return L.N.has ? L.N.call(c, a) : ''; },
    toast: function (t) { L.toast(t); }, load: function (k, d) { return L.load(k, d); }, save: function (k, v) { L.save(k, v); },
    dg: function (x) { return L.dg(x); }, esc: function (x) { return L.esc(x); }, page: camSheet,
    about: function () { var m = /Android ([\d.]+)/.exec(navigator.userAgent); return (m ? 'أندرويد ' + L.dg(m[1]) + ' — ' : '') + 'لايت ' + L.dg(VERSION); } }) : null;
  function camSheet() {
    if (!DC) return;
    if (!L.N.has) { L.toast('الداش كام يشتغل في شاشة السيارة'); return; }
    L.openSheet('داش كام', '<div id="dcBox"></div>', function () { /* the page handles its own taps */ });
    DC.render($('dcBox'));
  }
  function camDot() { if (DC && L.N.has) $('camDot').hidden = !DC.recording(); }
  setTimeout(function () { if (DC && L.N.has) { DC.ensure(); setTimeout(camDot, 4000); } }, 8000);      // records again if it was on
  setInterval(camDot, 30000);
  on($('wx'), 'click', function (e) { e.stopPropagation(); weatherSheet(); });
  on($('hmIn'), 'click', function () { if (L.map) L.map.zoom(1); });
  on($('hmOut'), 'click', function () { if (L.map) L.map.zoom(-1); });
  on($('hmMe'), 'click', function () { if (L.map) L.map.recenter(); if (!G.last) toast('ينتظر إشارة GPS'); });
  on($('hmFull'), 'click', function () { openScreen('map'); });
  on($('hmPod'), 'click', function () { $('hmTrip').hidden = !$('hmTrip').hidden; });
  on($('hmTrip'), 'click', function () { $('hmTrip').hidden = true; });

  // ---------- shared with map.js and tv.js ----------
  L.G = G; L.dist = dist; L.bearing = bearing; L.dg = dg; L.toast = toast; L.openSheet = openSheet;
  L.closeSheet = closeSheet; L.esc = esc; L.wide = wide; L.radioStop = function () { if (R.on) rStop(); }; L.onFix = [];
  if (DC) L.onFix.push(function (f) { DC.fix(f); });      // hard braking keeps the dash cam's clips
  L.home = function () { return { lat: loc.lat, lon: loc.lon }; };
  L.isDay = function () { var t = P.t, n = Date.now(); return !!t && n >= t[1] && n < t[4]; };      // between sunrise and maghrib
  L.mins = function mins(m) {
    var h = Math.floor(m / 60), r = m % 60;
    if (h) return (h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : dg(h) + (h < 11 ? ' ساعات' : ' ساعة')) + (r ? ' و' + mins(r) : '');
    return dg(m) + ' ' + (m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m <= 10 ? 'دقائق' : 'دقيقة');
  };
  L.appList = appList; L.pickApp = pickApp; L.icon = icon;

  // ---------- start ----------
  $('rNext').innerHTML = ICON.next;
  each(document.querySelectorAll('#feat [data-ic], #views [data-ic]'), function (el) { el.innerHTML = ICON[el.getAttribute('data-ic')]; });
  wxShow();
  setTimeout(function () { weather(false); }, 4000);
  var ytb = load('ytBack', null);           // back from a YouTube video: the list again
  if (ytb && Date.now() - ytb.at < 30 * 60000) {
    save('ytBack', null);
    setTimeout(function () { openScreen('yt'); L.yt.restore(ytb); }, 200);
  }
  setInterval(function () { weather(false); }, 10 * 60000);
  $('setBtn').innerHTML = ICON.gear;
  fit();
  applySettings();
  dockApps();
  tick();
  setTimeout(spread, 700);                  // once the fonts and the prayer line are in
  setTimeout(webGps, N.has ? 20000 : 0);
})();
