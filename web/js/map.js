/* map.js — the live map inside رحلة: OpenStreetMap drawn by CARTO (dark or light, to match the theme), the car as an
   arrow that turns with its heading, the chosen destination, follow mode, drag, pinch and the + / − buttons. Tiles come
   from the network once and are kept on the unit (IndexedDB), so a road seen once shows again without internet. The
   spoken navigation itself opens in the navigation app (Petal Maps when it is installed).
   With internet the panel shows Google Maps. With the owner's key (opened once by the activation code) it is the real
   Google map: one map for the whole drive, moved between the card and the panel, the car gliding between GPS fixes,
   live traffic and satellite. Without a key, or if Google refuses it, it is the embed page (no key), reloaded behind
   the one on screen so it never blinks. Offline it falls back to the saved map. Written for «رحلة» by أبو دانة للبرمجة. */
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
    var way = App.road && App.road.path();
    if (dest) {                                   // the destination, and the way to it (a light straight line until the route is known)
      var d = spot(dest.lat, dest.lon);
      if (way) {
        g.save(); g.lineJoin = g.lineCap = 'round'; g.beginPath();
        way.forEach(function (q, i) { var s = spot(q[0], q[1]); if (i) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); });
        g.strokeStyle = dark ? '#06201d' : '#ffffff'; g.lineWidth = 10 * r; g.stroke(); g.strokeStyle = ac; g.lineWidth = 6 * r; g.stroke(); g.restore();
      } else if (f) { var a0 = spot(f.lat, f.lon); g.save(); g.setLineDash([10 * r, 8 * r]); g.strokeStyle = ac; g.globalAlpha = .55; g.lineWidth = 3 * r;
        g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(d[0], d[1]); g.stroke(); g.restore(); }
      g.fillStyle = '#ff5a5f'; g.beginPath(); g.arc(d[0], d[1] - 16 * r, 11 * r, Math.PI, 0); g.lineTo(d[0], d[1]); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(d[0], d[1] - 16 * r, 4.5 * r, 0, 7); g.fill();
    }
    if (f) {                                      // the car: an arrow along its heading, inside a soft accuracy ring
      var p = spot(f.lat, f.lon), mpp = 156543.03 * Math.cos(f.lat * Math.PI / 180) / Math.pow(2, st.z), acc = (f.acc || 0) / mpp * r;
      if (acc > 14 * r) { g.fillStyle = ac; g.globalAlpha = .12; g.beginPath(); g.arc(p[0], p[1], acc, 0, 7); g.fill(); g.globalAlpha = 1; }
      g.save(); g.translate(p[0], p[1]); g.rotate(((f.heading || 0) * Math.PI) / 180);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 15 * r, 0, 7); g.fill();
      g.fillStyle = ac; g.beginPath(); g.moveTo(0, -11 * r); g.lineTo(8 * r, 9 * r); g.lineTo(0, 4 * r); g.lineTo(-8 * r, 9 * r); g.closePath(); g.fill();
      g.restore();
    }
    var sp = App.$('mpSpd');
    if (sp) sp.textContent = f && f.speed != null ? App.d(Math.round(f.speed)) : '—';
    var fb = App.$('mpFollow'); if (fb) fb.classList.toggle('on', st.follow);
  }

  // follow: dragging stops it; «إعادة التوسيط» (or 10 seconds without touching) brings the car back to the middle
  var rcT = 0;
  function recenter() { clearTimeout(rcT); st.follow = true; onLoc(); if (gl.on) gRefresh(true); ask(); reBtn(); }
  function looked() { st.follow = false; reBtn(); clearTimeout(rcT); rcT = setTimeout(function () { if (!st.follow && cv && cv.isConnected) recenter(); }, 10000); }
  function reBtn() { var b = App.$('mpRe'); if (b) b.classList.toggle('hidden', st.follow); }
  function onLoc() {
    var f = here();
    if (!f || !cv) return;
    var w = document.querySelector('.mp-wait'); if (w) w.remove();
    if (st.follow) { st.lat = f.lat; st.lon = f.lon; }
    if (gl.on) gRefresh(false);
    ask();
  }
  function zoom(by) { st.z = Math.max(ZMIN, Math.min(ZMAX, Math.round(st.z) + by)); App.settings.mapZoom = st.z; if (gl.on) { if (!gl.js) gLoad(true); else if (gm.map) gm.map.setZoom(st.z); } ask(); }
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
      if (Math.abs(e.clientX - gest.x) + Math.abs(e.clientY - gest.y) > 2 && st.follow) looked();
      st.lat = ll[0]; st.lon = ll[1]; gest.x = e.clientX; gest.y = e.clientY; ask();
    });
    function up(e) { delete ptrs[e.pointerId]; if (!Object.keys(ptrs).length) { gest = null; App.settings.mapZoom = st.z; if (!st.follow) looked(); } }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }

  // ---------- Google Maps, live ----------
  var gl = { on: false, js: false, sat: false, at: null, t: 0, busy: false };
  function online() { return navigator.onLine !== false && !App.offline; }
  function gRefresh(force) { if (gl.js) gmSync(force); else gLoad(force); }
  function gUrl() {
    var f = here(), c = f ? f.lat.toFixed(6) + ',' + f.lon.toFixed(6) : st.lat.toFixed(6) + ',' + st.lon.toFixed(6);
    var q = dest && f ? 'saddr=' + c + '&daddr=' + dest.lat.toFixed(6) + ',' + dest.lon.toFixed(6) : 'q=' + c;
    return 'https://maps.google.com/maps?' + q + '&z=' + Math.round(st.z) + '&t=' + (gl.sat ? 'k' : 'm') + '&hl=ar&output=embed';
  }
  function gLoad(force) {                         // a fresh frame loads hidden, then takes the place of the shown one
    var box = App.$('mpG');
    if (!box || gl.busy || gl.js) return;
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
    var root = cv && cv.parentNode, box = App.$('mpG'); if (!root || !box) return;
    gl.js = gl.on && gmUsable();
    root.classList.toggle('g', gl.on && (!gl.js || gm.st === 2));   // the saved map stays until Google's is ready
    if (App.$('mpSrc')) App.$('mpSrc').classList.toggle('on', gl.on);
    if (App.$('mpSat')) App.$('mpSat').style.display = gl.on ? '' : 'none';
    if (App.$('mpTrf')) App.$('mpTrf').style.display = gl.js ? '' : 'none';
    if (!gl.on) { box.innerHTML = ''; ask(); return; }
    if (!gl.js) { gl.busy = false; gLoad(true); return; }
    gmLoad(function (ok) {
      if (App.$('mpG') !== box || !gl.on) return;     // the view was rebuilt meanwhile; the new one asks for itself
      if (ok) { root.classList.add('g'); gmMount(box); return; }
      gl.js = false; gl.busy = false; root.classList.add('g');   // no map yet (slow line or refused): the embed meanwhile
      if (App.$('mpTrf')) App.$('mpTrf').style.display = 'none';
      gLoad(true);
    });
  }

  // ---------- the real Google map (Maps JavaScript API) ----------
  var gm = { st: 0, q: [], tag: null, map: null, div: null, car: null, pin: null, line: null, trf: null,
             pos: null, from: null, to: null, t0: 0, dur: 0, raf: 0, last: 0, lineT: 0 };
  function gmKey() { return String(App.settings.gmKey || '').trim(); }
  function gmUsable() { return /^AIza[\w-]{35}$/.test(gmKey()) && gm.st !== -1; }
  function gmEnd(ok) { var q = gm.q; gm.q = []; q.forEach(function (f) { f(ok); }); }
  // Google writes why it refused into the console; catch it, so the reason shows on the screen in Arabic
  var GWHY = { ApiNotActivatedMapError: 'خدمة Maps JavaScript API مو مفعّلة على المفتاح', BillingNotEnabledMapError: 'قوقل يطلب ربط بطاقة لهالخدمة',
    InvalidKeyMapError: 'مفتاح الخريطة غلط', MissingKeyMapError: 'ما فيه مفتاح خريطة', RefererNotAllowedMapError: 'المفتاح مقفول على مواقع معيّنة',
    ExpiredKeyMapError: 'مفتاح الخريطة انتهى', ApiTargetBlockedMapError: 'المفتاح مقفول على خدمات ثانية', OverQuotaMapError: 'خلص حد اليوم من قوقل',
    DeletedApiProjectMapError: 'مشروع قوقل انحذف', ProjectDeniedMapError: 'قوقل وقّف مشروع الخريطة' };
  (function () {
    function hook(k) {
      var orig = console[k];
      console[k] = function () {
        try {
          var m = /Google Maps JavaScript API (?:error|warning): (\w+)/.exec(String(arguments[0]));
          if (m && GWHY[m[1]]) { App.store.set('gmWhy', m[1]); App.toast('خرائط قوقل: ' + GWHY[m[1]], 6000); }
        } catch (e) { /* never break logging */ }
        return orig.apply(console, arguments);
      };
    }
    if (window.console) { hook('error'); hook('warn'); }
  })();
  function gmDrop(msg) {                             // Google's map can't be used: the embed for the rest of this run
    gm.st = -1; gmEnd(false);
    if (gm.div) gm.div.remove();
    if (gl.js) { App.toast(msg); gShow(true); }
  }
  function gmLoad(cb) {                              // the API once per run; every view after that uses the same map
    if (gm.st === 2) { cb(true); return; }
    if (gm.st === -1 || !online()) { cb(false); return; }
    gm.q.push(cb);
    if (gm.tag) return;
    window.__rihlaGm = function () {
      function ready() {
        gm.st = 2; gmEnd(true);
        if (gl.on && !gl.js && cv && cv.isConnected) gShow(true);   // it came after the embed took over: switch to it now
      }
      if (google.maps.importLibrary) google.maps.importLibrary('maps').then(ready, ready); else ready();
    };
    window.gm_authFailure = function () { gmDrop('قوقل ما قبل مفتاح الخريطة — رجعت للخريطة العادية'); };
    var s = gm.tag = document.createElement('script');
    s.async = true;
    s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(gmKey()) +
      '&language=ar&region=SA&loading=async&callback=__rihlaGm';
    s.onerror = function () { s.remove(); gm.tag = null; gmEnd(false); };   // no line now: tried again with the next view
    document.head.appendChild(s);
    setTimeout(function () { if (gm.st !== 2 && gm.q.length) gmEnd(false); }, 15000);
  }
  var NIGHT = [
    { elementType: 'geometry', stylers: [{ color: '#151c2e' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#8c97ad' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#0d1220' }] },
    { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2a3350' }] },
    { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#18213a' }] },
    { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#14271f' }] },
    { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#273149' }] },
    { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#111827' }] },
    { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#a6b0c4' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3b4868' }] },
    { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#dbe2ee' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0a1322' }] },
    { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4e5a73' }] }
  ];
  var DAY = [{ featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
             { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] }];
  function gmOverlay(cls, svg) {                     // a marker of our own, drawn in the map's top pane
    var el = document.createElement('div'), o = new google.maps.OverlayView();
    el.className = cls; el.innerHTML = svg;
    o.el = el; o.ll = null;
    o.onAdd = function () { this.getPanes().floatPane.appendChild(el); };
    o.draw = function () {
      var pr = this.ll && this.getProjection(), p = pr && pr.fromLatLngToDivPixel(this.ll);
      el.style.display = p ? '' : 'none';
      if (p) el.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)';
    };
    o.onRemove = function () { el.remove(); };
    o.at = function (lat, lon) { this.ll = lat == null ? null : new google.maps.LatLng(lat, lon); this.draw(); };
    o.setMap(gm.map);
    return o;
  }
  function gmMount(box) {
    Array.prototype.forEach.call(box.querySelectorAll('.mp-gf'), function (o) { o.remove(); });
    var G = google.maps, f = here(), ac = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#2ee6c8';
    if (!gm.map) {
      gm.div = document.createElement('div'); gm.div.className = 'mp-gm';
      box.appendChild(gm.div);
      gm.map = new G.Map(gm.div, { center: f ? { lat: f.lat, lng: f.lon } : { lat: st.lat, lng: st.lon }, zoom: Math.round(st.z),
        disableDefaultUI: true, clickableIcons: false, keyboardShortcuts: false, backgroundColor: dark ? '#0d1220' : '#e9ecf1' });
      gm.map.addListener('dragstart', function () { looked(); ask(); });
      gm.map.addListener('dragend', function () { if (!st.follow) looked(); });
      gm.map.addListener('tilesloaded', function () { gm.ok = true; });
      setTimeout(function () { if (!gm.ok && gm.st === 2 && online()) gmDrop('خريطة قوقل ما حمّلت — رجعت للخريطة العادية'); }, 20000);
      gm.map.addListener('zoom_changed', function () { var z = gm.map.getZoom(); if (z) { st.z = z; App.settings.mapZoom = z; } });
      gm.trf = new G.TrafficLayer();
      gm.line = new G.Polyline({ map: gm.map, geodesic: true, clickable: false, strokeOpacity: 0 });
      gm.pin = gmOverlay('gm-pin', '<svg viewBox="-13 -32 26 32"><path d="M0 0C-3-9-12-13-12-20a12 12 0 0 1 24 0c0 7-9 11-12 20Z"/><circle cy="-20" r="4.6"/></svg>');
      gm.car = gmOverlay('gm-car', '<i></i><svg viewBox="-17 -17 34 34"><circle r="15.5"/><path d="M0-11 8 9 0 4-8 9Z"/></svg>');
    } else if (gm.div.parentNode !== box) box.appendChild(gm.div);
    gm.map.setOptions({ styles: dark ? NIGHT : DAY, gestureHandling: mini ? 'none' : 'greedy', zoom: Math.round(st.z) });
    gm.ac = ac; gmWay();
    gm.trf.setMap(App.settings.mapTraffic !== false ? gm.map : null);
    if (App.$('mpTrf')) App.$('mpTrf').classList.toggle('on', App.settings.mapTraffic !== false);
    gmSync(true);
  }
  // the way there: the route as a solid line, or a dotted straight one until it is known
  function gmWay() {
    if (!gm.line) return;
    var way = App.road && App.road.path();
    gm.way = !!way;
    if (way) gm.line.setOptions({ strokeColor: gm.ac, strokeOpacity: .95, strokeWeight: 7, icons: [] });
    else gm.line.setOptions({ strokeOpacity: 0, icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: .7, strokeColor: gm.ac, scale: 3 }, offset: '0', repeat: '16px' }] });
    gm.line.setPath(way ? way.map(function (q) { return { lat: q[0], lng: q[1] }; }) : []);
  }
  function gmSync(jump) {                            // a new fix (or a fresh view): glide the car to it, the camera with it
    if (!gm.map) return;
    var f = here();
    gm.map.setMapTypeId(gl.sat ? 'hybrid' : 'roadmap');
    gm.pin.at(dest ? dest.lat : null, dest ? dest.lon : null);
    if (!dest && !gm.way) gm.line.setPath([]);
    if (!f) { gm.car.at(null); return; }
    var p = gm.pos || { lat: f.lat, lon: f.lon, brg: f.heading || 0 };
    gm.from = { lat: p.lat, lon: p.lon, brg: p.brg };
    gm.to = { lat: f.lat, lon: f.lon, brg: f.heading != null ? f.heading : p.brg };
    gm.t0 = performance.now(); gm.dur = jump || dist(p, f) > 400 ? 0 : 950; gm.lineT = 0;
    if (jump && st.follow) gm.map.setCenter({ lat: f.lat, lng: f.lon });
    if (!gm.raf) gm.raf = requestAnimationFrame(gmStep);
  }
  function gmStep(now) {
    gm.raf = 0;
    if (!gm.map || !gm.to) return;
    var k = gm.dur ? Math.min(1, (now - gm.t0) / gm.dur) : 1;
    if (k < 1 && now - gm.last < (mini ? 120 : 80)) { gm.raf = requestAnimationFrame(gmStep); return; }   // 8–12 steps a second: smooth at road speeds, light on the head unit
    gm.last = now;
    var a = gm.from, b = gm.to, e = k * (2 - k), turn = ((b.brg - a.brg + 540) % 360) - 180;
    var p = gm.pos = { lat: a.lat + (b.lat - a.lat) * e, lon: a.lon + (b.lon - a.lon) * e, brg: (a.brg + turn * e + 360) % 360 };
    gm.car.at(p.lat, p.lon);
    gm.car.el.lastChild.style.transform = 'rotate(' + p.brg.toFixed(1) + 'deg)';
    if (st.follow && gm.div.isConnected) {
      var c = { lat: p.lat, lng: p.lon };
      if (gm.map.moveCamera) gm.map.moveCamera({ center: c }); else gm.map.setCenter(c);
    }
    if (dest && !gm.way && (k === 1 || now - gm.lineT > 300)) { gm.lineT = now; gm.line.setPath([{ lat: p.lat, lng: p.lon }, { lat: dest.lat, lng: dest.lon }]); }
    if (k < 1) gm.raf = requestAnimationFrame(gmStep);
  }

  M.setDest = function (d) { dest = d && d.lat ? { lat: d.lat, lon: d.lon, name: d.name } : null; App.store.set('mapDest', dest); App.emit('dest', dest); if (gl.js) gmSync(true); ask(); };
  M.dest = function () { return dest; };
  // one live view at a time: the card on the dashboard, or the full panel while it is open
  var mini = false;
  function mount(el, small) {
    mini = !!small;
    var bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [0, 0, 0];
    dark = (+bg[0] * .3 + +bg[1] * .59 + +bg[2] * .11) < 140;
    st.z = App.settings.mapZoom || 16; st.follow = true; clearTimeout(rcT);
    var f = here(); if (f) { st.lat = f.lat; st.lon = f.lon; }
    el.innerHTML = '<div class="mp' + (dark ? ' dark' : '') + (mini ? ' mini' : '') + '"><canvas id="mpCv"></canvas><div class="mp-g" id="mpG"></div>' +
      '<div class="mp-spd"><b id="mpSpd">—</b><small>كم/س</small></div>' +
      (mini ? '<button class="mp-tap" id="mpTap" aria-label="افتح الخريطة"></button>' +
        '<div class="mp-ctl"><button class="mp-b" id="mpBig" aria-label="كبّر الخريطة">' + App.icon('map') + '</button></div>' :
      '<div class="mp-ctl"><button class="mp-b" id="mpIn" aria-label="تكبير">+</button><button class="mp-b" id="mpOut" aria-label="تصغير">−</button>' +
      '<button class="mp-b" id="mpFollow" aria-label="تتبع السيارة">' + App.icon('gps') + '</button>' +
      '<button class="mp-b mp-t" id="mpSrc" aria-label="خرائط قوقل">G</button><button class="mp-b mp-t" id="mpSat" aria-label="قمر صناعي">' + App.icon('globe') + '</button>' +
      '<button class="mp-b mp-t" id="mpTrf" aria-label="الزحمة">' + App.icon('car') + '</button>' +
      '<button class="mp-b" id="mpDl" aria-label="تحميل الخرائط">' + App.icon('dl') + '</button></div>' +
      (dest ? '<button class="btn primary mp-go" id="mpGo">' + App.icon('route') + 'انطلق إلى ' + App.esc(dest.name || 'الوجهة') + '</button>' : '')) +
      (mini ? '' : '<button class="mp-re hidden" id="mpRe">' + App.icon('gps') + 'إعادة التوسيط</button>') +
      (f ? '' : '<div class="mp-wait">بانتظار إشارة GPS…</div>') +
      '<div class="mp-attr" dir="ltr">© OpenStreetMap © CARTO</div></div>';
    cv = App.$('mpCv'); g = cv.getContext('2d'); size();
    if (mini) {
      App.$('mpTap').onclick = App.$('mpBig').onclick = function () { App.panels.open('map'); };
    } else {
      gestures(cv);
      App.$('mpIn').onclick = function () { zoom(1); };
      App.$('mpOut').onclick = function () { zoom(-1); };
      App.$('mpFollow').onclick = App.$('mpRe').onclick = recenter;
      App.$('mpSrc').onclick = function () {
        if (gl.on || !online()) { App.settings.mapSrc = 'osm'; App.saveSettings(); App.panels.refresh(); return; }    // back to خريطة البر
        gShow(!gl.on); App.saveSettings(); if (!gl.on && App.settings.mapSrc === 'google') App.toast('قوقل يحتاج نت — هذي الخريطة المحفوظة'); };
      App.$('mpSat').onclick = function () { gl.sat = !gl.sat; this.classList.toggle('on', gl.sat); gRefresh(true); };
      App.$('mpTrf').onclick = function () {
        var on = App.settings.mapTraffic === false; App.settings.mapTraffic = on; App.saveSettings();
        this.classList.toggle('on', on); if (gm.trf) gm.trf.setMap(on ? gm.map : null);
      };
      if (App.$('mpGo')) App.$('mpGo').onclick = function () { App.nav.start(dest); };
      App.$('mpDl').onclick = M.download;
    }
    gl.at = null; gl.busy = false; gShow(App.settings.mapSrc !== 'saved');
  }
  // ---------- تحميل الخرائط: the saved map of an area, ahead of time, for the road without internet ----------
  // Google does not allow its map to be kept, so what is downloaded is the saved map (CARTO / OpenStreetMap). The
  // shell keeps every tile on the unit for 29 days (CARTO allows 30), so an area that old is fetched again by
  // itself the next time رحلة starts with internet.
  var PLANS = [
    { n: 'حولي', d: 'الأحياء القريبة بالتفصيل الكامل', km: 10, z: [10, 16] },
    { n: 'المدينة وما حولها', d: 'كل الطرق والأحياء، والتفصيل الكامل قريب منك', km: 30, z: [9, 15], fine: 8 },
    { n: 'المنطقة كلها', d: 'الطرق بين المدن والقرى', km: 90, z: [7, 13], fine: 15 }
  ];
  var ONEDAY = 864e5, dl = null;
  function tileList(lat, lon, km, z0, z1) {
    var out = [];
    for (var z = z0; z <= z1; z++) {
      var c = toPx(lat, lon, z), n = Math.pow(2, z), mpp = 156543.03 * Math.cos(lat * Math.PI / 180) / n;
      var r = km * 1000 / mpp / TILE, cx = c[0] / TILE, cy = c[1] / TILE;
      for (var y = Math.floor(cy - r); y <= Math.floor(cy + r); y++) {
        if (y < 0 || y >= n) continue;
        for (var x = Math.floor(cx - r); x <= Math.floor(cx + r); x++) {
          var dx = Math.max(0, Math.abs(x + .5 - cx) - .5), dy = Math.max(0, Math.abs(y + .5 - cy) - .5);
          if (dx * dx + dy * dy <= r * r) out.push(z + '/' + (((x % n) + n) % n) + '/' + y);   // a circle, not a square
        }
      }
    }
    return out;
  }
  function planTiles(p, lat, lon) {
    var l = tileList(lat, lon, p.km, p.z[0], p.z[1]);
    return p.fine ? l.concat(tileList(lat, lon, p.fine, p.z[1] + 1, 16)) : l;
  }
  function tileUrl(style, k) { var q = k.split('/'); return 'https://' + 'abcd'[(+q[1] + +q[2]) % 4] + '.basemaps.cartocdn.com/' + style + '/' + k + '.png'; }
  function mb(n, style) { return Math.max(1, Math.round(n * (style === 'dark_all' ? 15 : 28) / 1024)); }
  // fetch a list of tiles, a few at a time; the shell keeps each one on the unit as it passes
  function fetchTiles(list, style, par, tick, end) {
    var job = { i: 0, busy: 0, ok: 0, bad: 0, n: list.length, stop: false };
    function next() {
      if (job.stop) { if (!job.busy) end(job); return; }
      while (job.busy < par && job.i < list.length) {
        var k = list[job.i++];
        job.busy++;
        fetch(tileUrl(style, k)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
          .then(function () { job.ok++; }, function () { job.bad++; })
          .then(function () { job.busy--; tick(job); if (job.i >= list.length && !job.busy) end(job); else next(); });
      }
    }
    next();
    return job;
  }
  function areas() { var a = App.store.get('mapAreas', null); return Array.isArray(a) ? a : []; }
  function ago(t) { var d = Math.floor((Date.now() - t) / ONEDAY); return d < 1 ? 'اليوم' : d === 1 ? 'أمس' : 'قبل ' + App.d(d) + ' يوم'; }
  function dlPage(body) {
    var f = here(), c = st.follow && f ? { lat: f.lat, lon: f.lon } : { lat: st.lat, lon: st.lon };
    var style = dark ? 'dark_all' : 'rastertiles/voyager', place = (App.prayer && App.prayer.loc && App.prayer.loc.city) || '';
    var info = {};
    try { info = JSON.parse(App.Native.call('cache', 'size') || '{}') || {}; } catch (e) { info = {}; }
    function paint() {
      var run = dl && !dl.done;
      body.innerHTML = '<div class="note" style="margin-bottom:1.2vmin">حمّل خريطة المنطقة وهي تشتغل بدون نت. قوقل ما تسمح بحفظ خريطتها، فاللي يتحمّل هي الخريطة المحفوظة، ورحلة تبدّل لها لحالها إذا انقطع النت.' +
        (st.follow ? '' : ' تتحمّل المنطقة اللي في نص الخريطة الحين.') + '</div>' +
        (run ? '<div class="dl-run"><b>' + App.esc(dl.name) + '</b><div class="dl-bar"><i id="dlBar" style="width:' + Math.round(dl.job.i / dl.job.n * 100) + '%"></i></div>' +
          '<small id="dlTxt">' + App.d(dl.job.ok) + ' من ' + App.d(dl.job.n) + '</small><button class="btn" id="dlStop">' + App.icon('stop') + 'إيقاف</button></div>' :
          PLANS.map(function (p, i) {
            var n = planTiles(p, c.lat, c.lon).length;
            return '<button class="row" data-p="' + i + '"><span class="lead-ic">' + App.icon('dl') + '</span><span class="txt"><b>' + p.n + '، ' + App.d(p.km) + ' كم</b><small>' +
              p.d + '، تقريباً ' + App.d(mb(n, style)) + ' ميقا</small></span><span class="side">حمّل</span></button>';
          }).join('')) +
        (areas().length ? '<div class="sec-title" style="margin-top:1.4vmin">المحمّلة على الشاشة</div>' + areas().map(function (a) {
          return '<div class="row"><span class="lead-ic">' + App.icon('map') + '</span><span class="txt"><b>' + App.esc(a.name) + '</b><small>' +
            App.d(a.km) + ' كم، آخر تحديث ' + ago(a.t) + '، تتحدّث لحالها كل شهر</small></span></div>';
        }).join('') : '') +
        (info.b ? '<div class="btn-row" style="margin-top:1.2vmin"><button class="btn" id="dlClear">' + App.icon('trash') + 'امسح الخرائط المحفوظة (' + App.d(Math.round(info.b / 1048576)) + ' ميقا)</button></div>' : '');
      body.querySelectorAll('[data-p]').forEach(function (b) {
        b.onclick = function () {
          if (!online()) { App.toast('التحميل يحتاج نت'); return; }
          var p = PLANS[+b.dataset.p];
          start({ lat: c.lat, lon: c.lon, km: p.km, plan: +b.dataset.p, style: style, name: (p.n === 'حولي' ? 'حول ' : '') + (place || 'موقعك') + (p.n === 'حولي' ? '' : '، ' + p.n) }, false);
          paint();
        };
      });
      if (App.$('dlStop')) App.$('dlStop').onclick = function () { if (dl) dl.job.stop = true; };
      if (App.$('dlClear')) App.$('dlClear').onclick = function () {
        App.Native.call('cache', 'clear'); App.store.set('mapAreas', []); idb(function (d) { if (d) try { d.transaction('t', 'readwrite').objectStore('t').clear(); } catch (e) { } });
        info = {}; App.toast('مسحت الخرائط المحفوظة'); paint();
      };
    }
    dl && (dl.paint = function () {
      var b = App.$('dlBar'), t = App.$('dlTxt');
      if (b && t) { b.style.width = Math.round(dl.job.i / dl.job.n * 100) + '%'; t.textContent = App.d(dl.job.ok) + ' من ' + App.d(dl.job.n); }
      else if (body.isConnected && dl.done) paint();
    });
    paint();
    M._dlPaint = paint;
  }
  function start(a, quiet) {
    if (dl && !dl.done) return;
    var list = planTiles(PLANS[a.plan] || PLANS[0], a.lat, a.lon);
    dl = { name: a.name, done: false, paint: null };
    dl.job = fetchTiles(list, a.style, quiet ? 2 : 4, function () { if (dl.paint) dl.paint(); }, function (job) {
      dl.done = true;
      var kept = job.ok > job.n * .8;
      if (kept) { a.t = Date.now(); a.n = job.n; App.store.set('mapAreas', areas().filter(function (x) { return App.geo.dist(x.lat, x.lon, a.lat, a.lon) > 2000 || x.km !== a.km; }).concat([a]).slice(-8)); }
      if (!quiet) App.toast(job.stop ? 'وقّفت التحميل' : kept ? 'خلص تحميل خريطة ' + a.name : 'ما تحمّلت كلها، جرّب لما يكون النت أقوى', 4000);
      if (M._dlPaint && App.$('dlBar')) M._dlPaint();
      else if (dl.paint) dl.paint();
    });
  }
  // an area past the 29 days is fetched again, quietly, the next time there is internet
  function refreshAreas() {
    if (!App.Native.has || !online()) return;
    var old = areas().filter(function (a) { return Date.now() - a.t > 29 * ONEDAY; })[0];
    if (old) start(old, true);
  }
  M.download = function () { App.panels.push('تحميل الخرائط', dlPage); };

  function card() { return App.settings.mapCard !== false ? App.$('wMap') : null; }
  M.placeCard = function () {                   // the dashboard card takes the prayer card's place
    var on = App.settings.mapCard !== false;
    document.body.classList.toggle('has-map', on);
    if (on && App.$('wMap') && !App.panels.current) { show(App.$('wMap'), true); setTimeout(size, 400); }
    if (!on && App.$('wMap')) App.$('wMap').innerHTML = '';
  };
  App.panelDefs.map = { title: 'الخريطة', render: function (body) { if (card() && !(App.omap && App.omap.use())) card().innerHTML = ''; show(body, false); } };
  // خريطة البر (omap.js, the map of رحلة لايت) unless the driver chose Google's live map and there is internet for it
  function show(el, small) {
    if (App.omap && App.omap.use()) { cv = null; App.omap.mount(el, small); return; }
    if (App.omap) App.omap.sleep();
    el.classList.remove('om-card', 'light');
    mount(el, small);
  }
  M.init = function () {
    dest = App.store.get('mapDest', null);
    App.on('loc', onLoc);
    App.on('route', function () { if (gl.js) { gmWay(); gmSync(true); } ask(); });
    App.on('panel', function (name) { if (!name && card()) setTimeout(function () { show(card(), true); }, 60); });
    window.addEventListener('resize', size);
    window.addEventListener('online', function () { if (cv && cv.isConnected && !gl.on && App.settings.mapSrc !== 'saved') gShow(true); });
    if (App.omap) App.omap.init();
    M.placeCard();
    setTimeout(refreshAreas, 90000);
  };
})();
