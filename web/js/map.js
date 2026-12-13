/* map.js — the live map inside رحلة: OpenStreetMap drawn by CARTO (dark or light, to match the theme), the car as an
   arrow that turns with its heading, the chosen destination, follow mode, drag, pinch and the + / − buttons. Tiles come
   from the network once and are kept on the unit (IndexedDB), so a road seen once shows again without internet. The
   spoken navigation itself opens in the navigation app (Petal Maps when it is installed).
   With internet the panel shows Google Maps (the embed page, no key) and keeps it live: it follows the car, and with a
   destination it shows Google's route from the car to it. Each refresh loads behind the one on screen and swaps in
   when ready, so the map never blinks. Offline it falls back to the saved map. Written for «رحلة» by أبو دانة للبرمجة. */
(function () {
  'use strict';
  var M = App.map = {}, TILE = 256, ZMIN = 3, ZMAX = 19, MAXC = 260;
  var st = { z: 16, lat: 24.7136, lon: 46.6753, follow: true }, cv = null, g = null, cache = {}, order = [], raf = 0;
  var dark = true, ptrs = {}, gest = null, dest = null;

  function world(z) { return TILE * Math.pow(2, z); }
  function toPx(lat, lon, z) {
    var s = world(z), r = Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180;
    return [(lon + 180) / 360 * s, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * s];
  }
  function toLL(x, y, z) {
    var s = world(z), n = Math.PI - 2 * Math.PI * y / s;
    return [180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), x / s * 360 - 180];
  }
  function url(z, x, y) {
    return 'https://' + 'abcd'[(x + y) % 4] + '.basemaps.cartocdn.com/' + (dark ? 'dark_all' : 'rastertiles/voyager') + '/' + z + '/' + x + '/' + y + '.png';
  }
  // every tile shown is kept on the unit, so the map works without internet wherever the car has been
  var db = null, dbq = [], puts = 0;
  function idb(cb) {
    if (db !== null) return cb(db);
    dbq.push(cb); if (dbq.length > 1) return;
    function done(d) { db = d; dbq.splice(0).forEach(function (f) { f(d); }); }
    try {
      var r = indexedDB.open('rihla-map', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('t'); };
      r.onsuccess = function () { done(r.result); };
      r.onerror = function () { done(false); };
    } catch (e) { done(false); }
  }
  function getT(k, cb) {
    idb(function (d) {
      if (!d) return cb(null);
      try { var q = d.transaction('t').objectStore('t').get(k); q.onsuccess = function () { cb(q.result || null); }; q.onerror = function () { cb(null); }; }
      catch (e) { cb(null); }
    });
  }
  function putT(k, b) {
    idb(function (d) {
      if (!d) return;
      try {
        var os = d.transaction('t', 'readwrite').objectStore('t');
        os.put(b, k);
        if (++puts % 200 === 0) { var c = os.count(); c.onsuccess = function () { if (c.result > 9000) os.clear(); }; }   // ~150 MB at most
      } catch (e) { }
    });
  }
  function tile(z, x, y) {
    var k = (dark ? 'd' : 'l') + z + '/' + x + '/' + y, t = cache[k];
    if (t) return t;
    t = cache[k] = new Image();
    t.onload = ask;
    t.onerror = function () { setTimeout(function () { delete cache[k]; }, 15000); };
    getT(k, function (blob) {
      if (blob) { t.src = URL.createObjectURL(blob); return; }
      var u = url(z, x, y);
      fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then(function (b) { putT(k, b); t.src = URL.createObjectURL(b); })
        .catch(function () { t.src = u; });      // offline, or no CORS: the plain image (the WebView's cache may have it)
    });
    order.push(k);
    if (order.length > MAXC) { var ok = order.shift(), o = cache[ok]; if (o && /^blob:/.test(o.src)) URL.revokeObjectURL(o.src); delete cache[ok]; }
    return t;
  }
  function ask() { if (!raf && cv) raf = requestAnimationFrame(draw); }
  function here() { var f = App.loc && App.loc.fix; return f && f.lat ? f : null; }

  function draw() {
    raf = 0;
    if (!cv || !cv.isConnected) { cv = null; return; }
    var w = cv.width, h = cv.height, r = cv.dpr, tz = Math.max(ZMIN, Math.min(ZMAX, Math.round(st.z))), sc = Math.pow(2, st.z - tz) * r;
    var c = toPx(st.lat, st.lon, tz), n = Math.pow(2, tz);
    g.fillStyle = dark ? '#0d1220' : '#e9ecf1'; g.fillRect(0, 0, w, h);
    var x0 = Math.floor((c[0] - w / 2 / sc) / TILE), x1 = Math.floor((c[0] + w / 2 / sc) / TILE);
    var y0 = Math.max(0, Math.floor((c[1] - h / 2 / sc) / TILE)), y1 = Math.min(n - 1, Math.floor((c[1] + h / 2 / sc) / TILE));
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) {
      var im = tile(tz, ((tx % n) + n) % n, ty), dx = w / 2 + (tx * TILE - c[0]) * sc, dy = h / 2 + (ty * TILE - c[1]) * sc;
      if (im.complete && im.naturalWidth) g.drawImage(im, Math.floor(dx), Math.floor(dy), Math.ceil(TILE * sc) + 1, Math.ceil(TILE * sc) + 1);
    }
    function spot(lat, lon) { var p = toPx(lat, lon, tz); return [w / 2 + (p[0] - c[0]) * sc, h / 2 + (p[1] - c[1]) * sc]; }
    var ac = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#2ee6c8', f = here();
    if (dest) {                                   // the destination, and a light line to it from the car
      var d = spot(dest.lat, dest.lon);
      if (f) { var a0 = spot(f.lat, f.lon); g.save(); g.setLineDash([10 * r, 8 * r]); g.strokeStyle = ac; g.globalAlpha = .55; g.lineWidth = 3 * r;
        g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(d[0], d[1]); g.stroke(); g.restore(); }
      g.fillStyle = '#ff5a5f'; g.beginPath(); g.arc(d[0], d[1] - 16 * r, 11 * r, Math.PI, 0); g.lineTo(d[0], d[1]); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(d[0], d[1] - 16 * r, 4.5 * r, 0, 7); g.fill();
    }
    if (f) {                                      // the car: an arrow along its heading, inside a soft accuracy ring
      var p = spot(f.lat, f.lon), mpp = 156543.03 * Math.cos(f.lat * Math.PI / 180) / Math.pow(2, st.z), acc = (f.acc || 0) / mpp * r;
      if (acc > 14 * r) { g.fillStyle = ac; g.globalAlpha = .12; g.beginPath(); g.arc(p[0], p[1], acc, 0, 7); g.fill(); g.globalAlpha = 1; }
      g.save(); g.translate(p[0], p[1]); g.rotate(((f.brg || 0) * Math.PI) / 180);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 15 * r, 0, 7); g.fill();
      g.fillStyle = ac; g.beginPath(); g.moveTo(0, -11 * r); g.lineTo(8 * r, 9 * r); g.lineTo(0, 4 * r); g.lineTo(-8 * r, 9 * r); g.closePath(); g.fill();
      g.restore();
    }
    var sp = App.$('mpSpd');
    if (sp) sp.textContent = f && f.speed != null ? App.d(Math.round(f.speed * 3.6)) : '—';
    var fb = App.$('mpFollow'); if (fb) fb.classList.toggle('on', st.follow);
  }

  function onLoc() {
    var f = here();
    if (!f || !cv) return;
    var w = document.querySelector('.mp-wait'); if (w) w.remove();
    if (st.follow) { st.lat = f.lat; st.lon = f.lon; }
    if (gl.on) gLoad(false);
    ask();
  }
  function zoom(by) { st.z = Math.max(ZMIN, Math.min(ZMAX, Math.round(st.z) + by)); App.settings.mapZoom = st.z; if (gl.on) gLoad(true); ask(); }
  function size() {
    if (!cv) return;
    var r = Math.min(2, window.devicePixelRatio || 1), b = cv.getBoundingClientRect();
    cv.dpr = r; cv.width = Math.max(1, Math.round(b.width * r)); cv.height = Math.max(1, Math.round(b.height * r)); ask();
  }
  function gestures(el) {                       // drag to look around (follow stops), two fingers to zoom
    el.addEventListener('pointerdown', function (e) {
      el.setPointerCapture(e.pointerId); ptrs[e.pointerId] = [e.clientX, e.clientY];
      var k = Object.keys(ptrs);
      gest = k.length > 1 ? { pinch: Math.hypot(ptrs[k[0]][0] - ptrs[k[1]][0], ptrs[k[0]][1] - ptrs[k[1]][1]), z: st.z } : { x: e.clientX, y: e.clientY };
    });
    el.addEventListener('pointermove', function (e) {
      if (!ptrs[e.pointerId] || !gest) return;
      ptrs[e.pointerId] = [e.clientX, e.clientY];
      var k = Object.keys(ptrs);
      if (gest.pinch && k.length > 1) {
        var d = Math.hypot(ptrs[k[0]][0] - ptrs[k[1]][0], ptrs[k[0]][1] - ptrs[k[1]][1]);
        st.z = Math.max(ZMIN, Math.min(ZMAX, gest.z + Math.log(d / gest.pinch) / Math.LN2)); ask(); return;
      }
      if (gest.pinch) return;
      var tz = Math.round(st.z), sc = Math.pow(2, st.z - tz), c = toPx(st.lat, st.lon, tz);
      var ll = toLL(c[0] - (e.clientX - gest.x) / sc, c[1] - (e.clientY - gest.y) / sc, tz);
      if (Math.abs(e.clientX - gest.x) + Math.abs(e.clientY - gest.y) > 2) st.follow = false;
      st.lat = ll[0]; st.lon = ll[1]; gest.x = e.clientX; gest.y = e.clientY; ask();
    });
    function up(e) { delete ptrs[e.pointerId]; if (!Object.keys(ptrs).length) { gest = null; App.settings.mapZoom = st.z; } }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }

  // ---------- Google Maps, live ----------
  var gl = { on: false, sat: false, at: null, t: 0, busy: false };
  function online() { return navigator.onLine !== false && !App.offline; }
  function gUrl() {
    var f = here(), c = f ? f.lat.toFixed(6) + ',' + f.lon.toFixed(6) : st.lat.toFixed(6) + ',' + st.lon.toFixed(6);
    var q = dest && f ? 'saddr=' + c + '&daddr=' + dest.lat.toFixed(6) + ',' + dest.lon.toFixed(6) : 'q=' + c;
    return 'https://maps.google.com/maps?' + q + '&z=' + Math.round(st.z) + '&t=' + (gl.sat ? 'k' : 'm') + '&hl=ar&output=embed';
  }
  function gLoad(force) {                         // a fresh frame loads hidden, then takes the place of the shown one
    var box = App.$('mpG');
    if (!box || gl.busy) return;
    var f = here(), now = Date.now();
    if (!force) {
      if (!f || !st.follow) return;
      var moved = gl.at ? dist(gl.at, f) : 1e9, every = (dest ? 60000 : 12000) * (mini ? 2.5 : 1), far = (dest ? 800 : 120) * (mini ? 2.5 : 1);
      if (now - gl.t < every && moved < far) return;
      if (moved < 25 && now - gl.t < 120000) return;
    }
    gl.busy = true; gl.t = now; gl.at = f ? { lat: f.lat, lon: f.lon } : null;
    var nf = document.createElement('iframe');
    nf.className = 'mp-gf next'; nf.setAttribute('referrerpolicy', 'no-referrer-when-downgrade'); nf.loading = 'eager';
    nf.onload = function () {
      gl.busy = false;
      Array.prototype.forEach.call(box.querySelectorAll('.mp-gf:not(.next)'), function (o) { o.remove(); });
      nf.classList.remove('next');
    };
    setTimeout(function () { if (gl.busy && nf.isConnected) nf.onload(); }, 15000);
    nf.src = gUrl();
    box.appendChild(nf);
  }
  function dist(a, b) {
    var r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
    return Math.sqrt(x * x + y * y) * 6371000;
  }
  function gShow(on) {
    gl.on = on && online(); App.settings.mapSrc = on ? 'google' : 'saved';
    var root = cv && cv.parentNode; if (!root) return;
    root.classList.toggle('g', gl.on);
    if (App.$('mpSrc')) App.$('mpSrc').classList.toggle('on', gl.on);
    if (App.$('mpSat')) App.$('mpSat').style.display = gl.on ? '' : 'none';
    if (gl.on) { gl.busy = false; gLoad(true); } else { App.$('mpG').innerHTML = ''; ask(); }
  }

  M.setDest = function (d) { dest = d && d.lat ? { lat: d.lat, lon: d.lon, name: d.name } : null; App.store.set('mapDest', dest); ask(); };
  // one live view at a time: the card on the dashboard, or the full panel while it is open
  var mini = false;
  function mount(el, small) {
    mini = !!small;
    var bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [0, 0, 0];
    dark = (+bg[0] * .3 + +bg[1] * .59 + +bg[2] * .11) < 140;
    st.z = App.settings.mapZoom || 16; st.follow = true;
    var f = here(); if (f) { st.lat = f.lat; st.lon = f.lon; }
    el.innerHTML = '<div class="mp' + (dark ? ' dark' : '') + (mini ? ' mini' : '') + '"><canvas id="mpCv"></canvas><div class="mp-g" id="mpG"></div>' +
      '<div class="mp-spd"><b id="mpSpd">—</b><small>كم/س</small></div>' +
      (mini ? '<button class="mp-tap" id="mpTap" aria-label="افتح الخريطة"></button>' +
        '<div class="mp-ctl"><button class="mp-b" id="mpCp" aria-label="CarPlay">' + App.icon('carplay') + '</button>' +
        '<button class="mp-b" id="mpBig" aria-label="كبّر الخريطة">' + App.icon('map') + '</button></div>' :
      '<div class="mp-ctl"><button class="mp-b" id="mpIn" aria-label="تكبير">+</button><button class="mp-b" id="mpOut" aria-label="تصغير">−</button>' +
      '<button class="mp-b" id="mpFollow" aria-label="تتبع السيارة">' + App.icon('gps') + '</button>' +
      '<button class="mp-b mp-t" id="mpSrc" aria-label="خرائط قوقل">G</button><button class="mp-b mp-t" id="mpSat" aria-label="قمر صناعي">' + App.icon('globe') + '</button></div>' +
      (dest ? '<button class="btn primary mp-go" id="mpGo">' + App.icon('route') + 'انطلق إلى ' + App.esc(dest.name || 'الوجهة') + '</button>' : '')) +
      (f ? '' : '<div class="mp-wait">بانتظار إشارة GPS…</div>') +
      '<div class="mp-attr" dir="ltr">© OpenStreetMap © CARTO</div></div>';
    cv = App.$('mpCv'); g = cv.getContext('2d'); size();
    if (mini) {
      App.$('mpTap').onclick = App.$('mpBig').onclick = function () { App.panels.open('map'); };
      var cp = App.$('mpCp'), lp = null, long = false;      // CarPlay keeps its place: tap to open, hold to choose the app
      cp.onpointerdown = function () { long = false; clearTimeout(lp); lp = setTimeout(function () { long = true; App.home.openCarplay(true); }, 700); };
      cp.onpointerup = cp.onpointerleave = function () { clearTimeout(lp); };
      cp.onclick = function () { if (!long) App.home.openCarplay(false); };
    } else {
      gestures(cv);
      App.$('mpIn').onclick = function () { zoom(1); };
      App.$('mpOut').onclick = function () { zoom(-1); };
      App.$('mpFollow').onclick = function () { st.follow = true; onLoc(); if (gl.on) gLoad(true); ask(); };
      App.$('mpSrc').onclick = function () { gShow(!gl.on); App.saveSettings(); if (!gl.on && App.settings.mapSrc === 'google') App.toast('قوقل يحتاج نت — هذي الخريطة المحفوظة'); };
      App.$('mpSat').onclick = function () { gl.sat = !gl.sat; this.classList.toggle('on', gl.sat); gLoad(true); };
      if (App.$('mpGo')) App.$('mpGo').onclick = function () { App.nav.start(dest); };
    }
    gl.at = null; gl.busy = false; gShow(App.settings.mapSrc !== 'saved');
  }
  function card() { return App.settings.mapCard !== false ? App.$('wMap') : null; }
  M.placeCard = function () {                   // the dashboard card takes CarPlay's place; CarPlay moves inside it
    var on = App.settings.mapCard !== false;
    document.body.classList.toggle('has-map', on);
    if (on && App.$('wMap') && !App.panels.current) { mount(App.$('wMap'), true); setTimeout(size, 400); }
    if (!on && App.$('wMap')) App.$('wMap').innerHTML = '';
  };
  App.panelDefs.map = { title: 'الخريطة', render: function (body) { if (card()) card().innerHTML = ''; mount(body, false); } };
  M.init = function () {
    dest = App.store.get('mapDest', null);
    App.on('loc', onLoc);
    App.on('panel', function (name) { if (!name && card()) setTimeout(function () { mount(card(), true); }, 60); });
    window.addEventListener('resize', size);
    M.placeCard();
  };
})();
