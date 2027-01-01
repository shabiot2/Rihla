/* road.js — what the road ahead says: the street the car is on and its speed limit, a word before a speed camera,
   and, once a destination is chosen, the way there drawn on the map with the arrival time — and whether a prayer comes
   in while still on the way. The streets and cameras are OpenStreetMap's (open data, so a camera can be missing); each
   square of the map is fetched once and kept on the unit for two months, so a road driven before needs no internet. */
(function () {
  'use strict';
  var R = App.road = {}, CELL = .05, KEEP = 60 * 864e5, RAD = Math.PI / 180;
  var SRV = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  var ROADS = '^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link)$';
  var cells = {}, busy = false, wait = 0, cur = { name: '', limit: 0, id: 0 }, miss = 0, warned = {}, near = null;

  // ---------- the squares of the map kept on the unit ----------
  var db = null, dbq = [];
  function idb(cb) {
    if (db !== null) return cb(db);
    dbq.push(cb); if (dbq.length > 1) return;
    function done(d) { db = d; dbq.splice(0).forEach(function (f) { f(d); }); }
    try {
      var r = indexedDB.open('rihla-road', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('c'); };
      r.onsuccess = function () { done(r.result); }; r.onerror = function () { done(false); };
    } catch (e) { done(false); }
  }
  function load(k, cb) {
    idb(function (d) {
      if (!d) return cb(null);
      try { var q = d.transaction('c').objectStore('c').get(k); q.onsuccess = function () { cb(q.result || null); }; q.onerror = function () { cb(null); }; } catch (e) { cb(null); }
    });
  }
  function save(k, v) { idb(function (d) { if (d) try { d.transaction('c', 'readwrite').objectStore('c').put(v, k); } catch (e) { /* full: it is only a cache */ } }); }

  function num(s) { var n = parseInt(s, 10); return n >= 20 && n <= 160 ? n : 0; }
  // one square, packed: w = [name, limit, oneway, min lat, min lon, max lat, max lon, lat, lon, lat, lon, …]
  function pack(j) {
    var o = { t: Date.now(), w: [], c: [] };
    (j.elements || []).forEach(function (e) {
      var t = e.tags || {};
      if (e.type === 'node' && e.lat) { o.c.push([e.lat, e.lon, num(t.maxspeed), isFinite(parseFloat(t.direction)) ? parseFloat(t.direction) : -1]); return; }
      if (!e.geometry || e.geometry.length < 2) return;
      var w = [t['name:ar'] || t.name || t.ref || '', num(t.maxspeed), t.oneway === 'yes' || t.junction === 'roundabout' ? 1 : 0, 90, 180, -90, -180];
      e.geometry.forEach(function (p) {
        if (!p) return;
        w[3] = Math.min(w[3], p.lat); w[4] = Math.min(w[4], p.lon); w[5] = Math.max(w[5], p.lat); w[6] = Math.max(w[6], p.lon);
        w.push(Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5);
      });
      if (w[0] || w[1]) o.w.push(w);
    });
    return o;
  }
  function key(lat, lon) { return Math.floor(lat / CELL) + '_' + Math.floor(lon / CELL); }
  function fetchCell(k, i) {
    var q = k.split('_'), s = q[0] * CELL, w = q[1] * CELL, b = [s - .002, w - .002, s + CELL + .002, w + CELL + .002].map(function (x) { return x.toFixed(4); }).join(',');
    var c = [s - .012, w - .012, s + CELL + .012, w + CELL + .012].map(function (x) { return x.toFixed(4); }).join(',');
    return App.fetchJSON(SRV[i || 0] + '?data=' + encodeURIComponent('[out:json][timeout:25];way["highway"~"' + ROADS + '"](' + b + ');out tags geom qt;node["highway"="speed_camera"](' + c + ');out;'), 30000)
      .catch(function (e) { if (!i) return fetchCell(k, 1); throw e; });
  }
  function need(lat, lon) {
    var k = key(lat, lon), c = cells[k];
    if (c) return c;
    if (busy || Date.now() < wait) return null;
    busy = true;
    load(k, function (v) {
      if (v && Date.now() - v.t < KEEP) { cells[k] = v; busy = false; trim(k); return; }
      if (App.offline || navigator.onLine === false) { if (v) cells[k] = v; busy = false; wait = Date.now() + 20000; return; }
      fetchCell(k).then(function (j) { var o = pack(j); cells[k] = o; save(k, o); busy = false; trim(k); })
        .catch(function () { if (v) cells[k] = v; busy = false; wait = Date.now() + 60000; });         // the open server is busy: ask again in a minute
    });
    return null;
  }
  function trim(k) { var ks = Object.keys(cells); if (ks.length > 6) ks.forEach(function (x) { if (x !== k && ks.length > 6) { delete cells[x]; ks.pop(); } }); }

  // ---------- which street is the car on ----------
  function toSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
    return Math.sqrt(Math.pow(px - ax - t * dx, 2) + Math.pow(py - ay - t * dy, 2));
  }
  function match(c, f) {
    var kx = 111320 * Math.cos(f.lat * RAD), ky = 110540, px = f.lon * kx, py = f.lat * ky, best = null, bs = 1e9;
    for (var i = 0; i < c.w.length; i++) {
      var w = c.w[i];
      if (f.lat < w[3] - .0004 || f.lat > w[5] + .0004 || f.lon < w[4] - .0004 || f.lon > w[6] + .0004) continue;
      for (var j = 7; j + 3 < w.length; j += 2) {
        var d = toSeg(px, py, w[j + 1] * kx, w[j] * ky, w[j + 3] * kx, w[j + 2] * ky);
        if (d > 32) continue;
        var brg = (Math.atan2((w[j + 3] - w[j + 1]) * kx, (w[j + 2] - w[j]) * ky) / RAD + 360) % 360, diff = 0;
        if (f.heading != null) { diff = Math.abs(((f.heading - brg + 540) % 360) - 180); if (!w[2] && diff > 90) diff = 180 - diff; if (diff > 40) continue; }
        var s = d + diff * .45 + (w[0] === cur.name ? -6 : 0);          // the street we are on wins a close call
        if (s < bs) { bs = s; best = w; }
      }
    }
    return best;
  }
  R.limit = function () { return App.settings.roadLimit !== false && (cur.limit || (off && off.limit)) || 0; };
  R.name = function () { return cur.name || (off && off.name) || ''; };
  // خريطة البر (omap.js) knows the road too, from the map kept on the unit: what it says fills in where the live
  // data has nothing yet (no internet, or a square not fetched)
  var off = null;
  R.offline = function (r) {
    var o = r && (r.n || r.max) ? { name: r.n || '', limit: r.max || 0 } : null;
    if ((o && off && o.name === off.name && o.limit === off.limit) || (!o && !off)) return;
    off = o;
    if (!cur.name || !cur.limit) App.emit('road', { name: R.name(), limit: R.limit() });
  };

  // ---------- speed cameras ----------
  function box() {
    var b = App.$('roadAlert');
    if (!b) { b = document.createElement('div'); b.id = 'roadAlert'; b.className = 'road-alert hidden'; document.body.appendChild(b); }
    return b;
  }
  function cams(c, f) {
    if (App.settings.camAlert === false || f.heading == null || f.speed < 25) { if (near && f.speed < 10) hide(); return; }
    var reach = f.speed > 95 ? 900 : f.speed > 60 ? 600 : 400, best = null, bd = 1e9;
    for (var i = 0; i < c.c.length; i++) {
      var m = c.c[i], d = App.geo.dist(f.lat, f.lon, m[0], m[1]);
      if (d > reach || d > bd) continue;
      var off = Math.abs(((App.geo.bearing(f.lat, f.lon, m[0], m[1]) - f.heading + 540) % 360) - 180);
      if (off > (d < 120 ? 55 : 22)) continue;
      best = m; bd = d;
    }
    if (!best) { hide(); return; }
    var id = best[0].toFixed(4) + best[1].toFixed(4), lim = best[2] || R.limit(), dm = Math.max(50, Math.round(bd / 50) * 50), b = box();
    var html = App.icon('camera') + '<span><b>كاميرا سرعة</b><small>بعد ' + App.d(dm) + ' متر</small></span>' + (lim ? '<i class="num">' + App.d(lim) + '</i>' : '');
    if (b._h !== html) { b._h = html; b.innerHTML = html; }
    b.classList.toggle('bad', !!lim && f.speed > lim + 1); b.classList.remove('hidden'); document.body.classList.add('cam-on'); near = id;
    if (!warned[id] || Date.now() - warned[id] > 10 * 60000) {
      warned[id] = Date.now();
      App.nav.say('انتبه، كاميرا سرعة بعد ' + App.nav.spoken(bd) + (lim ? '، والحد ' + lim : ''));
    }
  }
  function hide() { if (near) { near = null; box().classList.add('hidden'); document.body.classList.remove('cam-on'); } }

  function onLoc(f) {
    if (!f || f.src === 'last') return;
    if (App.settings.roadLimit === false && App.settings.camAlert === false) { if (cur.name || cur.limit) { cur = { name: '', limit: 0 }; App.emit('road', cur); } hide(); }
    else if (f.speed > 5) {
      var c = need(f.lat, f.lon);
      if (c) {
        var w = match(c, f);
        if (w) miss = 0; else miss++;
        if (w || miss > 6) {
          var n = w ? w[0] : '', l = w ? w[1] || (w[0] && w[0] === cur.name ? cur.limit : 0) : 0;
          if (n !== cur.name || l !== cur.limit) { cur = { name: n, limit: l }; App.emit('road', cur); }
        }
        cams(c, f);
      } else cams({ c: window.L && L.map && L.map.cams || [] }, f);        // no internet here: the cameras the map on the unit knows
    } else if (near) hide();
    if (rt) along(f); else if (own() && !(Date.now() - R._t < 10000)) { R._t = Date.now(); show(); }
  }

  // =====================================================================================================
  // the way to a destination
  // =====================================================================================================
  var rt = null, planAt = 0, astray = 0, told = {};
  R.path = function () { return rt ? rt.p : null; };                   // [[lat, lon], …] for the map to draw
  R.route = function () { return rt; };
  function plan(d) {
    var h = App.nav.here();
    if (!d || App.offline) return;
    planAt = Date.now();
    App.fetchJSON('https://router.project-osrm.org/route/v1/driving/' + h.lon.toFixed(6) + ',' + h.lat.toFixed(6) + ';' + d.lon.toFixed(6) + ',' + d.lat.toFixed(6) +
      '?overview=full&geometries=geojson', 15000).then(function (j) {
      var r = j.routes && j.routes[0];
      if (!r || !App.map.dest() || App.map.dest().lat !== d.lat) return;
      var p = r.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }), acc = [0];
      for (var i = 1; i < p.length; i++) acc.push(acc[i - 1] + App.geo.dist(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]));
      var tot = acc[acc.length - 1] || 1;
      rt = { d: d, p: p, acc: acc, tot: tot, dur: r.duration, left: tot, i: 0, eta: Date.now() + r.duration * 1000 };
      astray = 0;
      App.emit('route', rt); show(); prayerOnWay();
    }).catch(function () { show(); });
  }
  function along(f) {
    var best = 1e9, bi = rt.i, a = Math.max(0, rt.i - 8), b = Math.min(rt.p.length - 1, rt.i + 160);
    var kx = 111320 * Math.cos(f.lat * RAD), ky = 110540, px = f.lon * kx, py = f.lat * ky;
    for (var i = a; i < b; i++) {
      var d = toSeg(px, py, rt.p[i][1] * kx, rt.p[i][0] * ky, rt.p[i + 1][1] * kx, rt.p[i + 1][0] * ky);
      if (d < best) { best = d; bi = i; }
    }
    if (best > 120) {
      if (++astray > 5 && Date.now() - planAt > 25000) plan(rt.d);             // another way was taken: ask for the route from here
      return;
    }
    astray = 0; rt.i = bi;
    rt.left = Math.max(0, rt.tot - rt.acc[bi] - App.geo.dist(rt.p[bi][0], rt.p[bi][1], f.lat, f.lon));
    rt.eta = Date.now() + rt.dur * 1000 * (rt.left / rt.tot);
    if (rt.left < 90 && App.geo.dist(f.lat, f.lon, rt.d.lat, rt.d.lon) < 160) {
      var nm = rt.d.name; R.clear(); App.toast('وصلت' + (nm ? ' ' + nm : '') + '، الحمد لله على السلامة', 5000);
      return;
    }
    if (!R._t || Date.now() - R._t > 10000) { R._t = Date.now(); show(); prayerOnWay(); }
  }
  R.clear = function () { rt = null; App.map.setDest(null); };
  // the way خريطة البر draws by itself, without internet: where that is the map in use, its time is the one shown
  function own() { var w = App.omap && App.omap.ready && App.omap.use() && window.L && L.map && L.map.way && L.map.way(); return w && w.pts && w.secs != null ? w : null; }
  function short(s) { var m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60); return h ? App.d(h) + ' س' + (m % 60 ? ' ' + App.d(m % 60) + ' د' : '') : App.d(m) + ' د'; }
  // the pill on the map: «where to?», or the destination with the time left and the arrival
  function show() {
    var t = App.$('ckFindT'), p = App.$('ckFind'), d = App.map && App.map.dest();
    if (!t) return;
    var o = d && own(), secs = o ? o.secs : rt ? rt.left / rt.tot * rt.dur : 0;
    var html = !d ? 'وين تبي تروح؟' : '<b>' + App.esc(d.name || 'الوجهة') + '</b>' + (secs ? '<em class="num">' + short(secs) + '</em><i class="num">' + App.hmFull(new Date(o ? Date.now() + secs * 1000 : rt.eta)) + '</i>' : '');
    if (t._h !== html) { t._h = html; t.innerHTML = html; }
    p.classList.toggle('dest', !!d);
    var x = App.$('ckFindX');
    if (d && !x) { x = document.createElement('span'); x.id = 'ckFindX'; x.setAttribute('role', 'button'); x.setAttribute('aria-label', 'إلغاء الوجهة'); x.innerHTML = App.icon('close'); x.onclick = function (e) { e.stopPropagation(); R.clear(); }; p.appendChild(x); }
    if (!d && x) x.remove();
  }
  // a prayer that comes in before the car arrives: said once, with the mosques near the point of the road it finds us at
  function prayerOnWay() {
    if (!rt || !App.prayer.today || App.settings.wayPrayer === false) return;
    var now = new Date(), nx = App.prayer.next(now), i = nx.i, t = nx.t;
    if (i === 1) { i = 2; t = App.prayer.today[2]; }
    var tl = t - now, el = rt.eta - now;
    if (tl <= 4 * 60000 || tl >= el - 3 * 60000) return;
    var id = rt.d.lat.toFixed(3) + ':' + i;
    if (told[id]) return;
    told[id] = 1;
    var at = rt.tot - rt.left * (1 - tl / el), k = rt.i;
    while (k < rt.acc.length - 1 && rt.acc[k] < at) k++;
    var pt = rt.p[k], nm = App.prayer.name(i, t);
    App.reminder.show({ icon: 'mosque', kind: 'الصلاة على طريقك', title: nm + ' بعد ' + App.durText(tl) + ' وأنت بالطريق', sub: 'توصل ' + App.hmFull(new Date(rt.eta)) + ' والأذان ' + App.hmFull(t), timeout: 45000, chime: false,
      buttons: [['m', 'مساجد على الطريق', 'mosque'], ['ok', 'تمام', 'check']],
      onButton: function (b) { if (b === 'm') mosquesAt(pt, nm); } });
    App.nav.say(nm + ' يأذن بعد ' + App.durText(tl) + ' وأنت بالطريق');
  }
  function mosquesAt(pt, nm) {
    App.panels.push('مساجد على طريقك قبل ' + nm, function (body) {
      body.innerHTML = '<div class="spinner"></div>';
      App.nav.around('mosque', pt[0], pt[1], 2500).then(function (r) { if (document.body.contains(body)) App.nav.fill(body, r, 'mosque'); })
        .catch(function () { body.innerHTML = '<div class="empty">' + App.nav.offMsg() + '</div>'; });
    });
  }

  R.init = function () {
    App.on('loc', onLoc);
    App.on('dest', function (d) { rt = null; App.emit('route', null); show(); if (d) plan(d); });
    App.on('net', function (on) { var d = App.map && App.map.dest(); if (on && d && !rt) plan(d); });
    var d = App.map && App.map.dest();
    show();
    if (d) setTimeout(function () { if (!rt) plan(d); }, 4000);
  };
  R._test = { pack: pack, match: match, cells: cells, key: key };
})();
