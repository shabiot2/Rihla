/* map.js — the place to go, the map's card on the dashboard, and Google's live map. رحلة draws the Kingdom itself, without
   internet (omap.js); with internet the driver may choose Google's («G»). With the owner's key (opened once by the activation
   code) it is the real Google map: one map for the whole drive, moved between the card and the panel, the car gliding between
   GPS fixes, live traffic and satellite. Without a key, or if Google refuses it, it is the embed page (no key), reloaded behind
   the one on screen so it never blinks. The line gone, رحلة's own map takes its place. Written for «رحلة» by أبو دانة للبرمجة. */
(function () {
  'use strict';
  var M = App.map = {}, ZMIN = 3, ZMAX = 19;
  var st = { z: 16, lat: 24.7136, lon: 46.6753, follow: true }, root = null, dark = true, dest = null;

  function here() { var f = App.loc && App.loc.fix; return f && f.lat ? f : null; }
  function shown() { return !!root && root.isConnected; }
  function speed() {
    var sp = App.$('mpSpd'), f = here();
    if (sp) sp.textContent = f && f.speed != null ? App.d(Math.round(f.speed)) : '—';
    if (App.$('mpFollow')) App.$('mpFollow').classList.toggle('on', st.follow);
  }

  // follow: dragging stops it; «إعادة التوسيط» (or 10 seconds without touching) brings the car back to the middle
  var rcT = 0;
  function recenter() { clearTimeout(rcT); st.follow = true; onLoc(); if (gl.on) gRefresh(true); speed(); reBtn(); }
  function looked() { st.follow = false; reBtn(); clearTimeout(rcT); rcT = setTimeout(function () { if (!st.follow && shown()) recenter(); }, 10000); }
  function reBtn() { var b = App.$('mpRe'); if (b) b.classList.toggle('hidden', st.follow); }
  function onLoc() {
    var f = here();
    if (!f || !shown()) return;
    var w = document.querySelector('.mp-wait'); if (w) w.remove();
    if (st.follow) { st.lat = f.lat; st.lon = f.lon; }
    if (gl.on) gRefresh(false);
    speed();
  }
  function zoom(by) { st.z = Math.max(ZMIN, Math.min(ZMAX, Math.round(st.z) + by)); App.settings.mapZoom = st.z; if (gl.on) { if (!gl.js) gLoad(true); else if (gm.map) gm.map.setZoom(st.z); } }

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
  function gShow() {
    var box = App.$('mpG');
    if (!root || !box) return;
    gl.on = online(); gl.js = gl.on && gmUsable();
    root.classList.toggle('g', gl.on && (!gl.js || gm.st === 2));
    if (App.$('mpTrf')) App.$('mpTrf').style.display = gl.js ? '' : 'none';
    if (!gl.on) { box.innerHTML = ''; return; }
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
    if (gl.js) { App.toast(msg); gShow(); }
  }
  function gmLoad(cb) {                              // the API once per run; every view after that uses the same map
    if (gm.st === 2) { cb(true); return; }
    if (gm.st === -1 || !online()) { cb(false); return; }
    gm.q.push(cb);
    if (gm.tag) return;
    window.__rihlaGm = function () {
      function ready() {
        gm.st = 2; gmEnd(true);
        if (gl.on && !gl.js && shown()) gShow();   // it came after the embed took over: switch to it now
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
      gm.map.addListener('dragstart', function () { looked(); speed(); });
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

  M.setDest = function (d) { dest = d && d.lat ? { lat: d.lat, lon: d.lon, name: d.name } : null; App.store.set('mapDest', dest); App.emit('dest', dest); if (gl.js) gmSync(true); };
  M.dest = function () { return dest; };
  // one live view at a time: the card on the dashboard, or the full panel while it is open
  var mini = false;
  function mount(el, small) {
    mini = !!small;
    var bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [0, 0, 0];
    dark = (+bg[0] * .3 + +bg[1] * .59 + +bg[2] * .11) < 140;
    st.z = App.settings.mapZoom || 16; st.follow = true; clearTimeout(rcT);
    var f = here(); if (f) { st.lat = f.lat; st.lon = f.lon; }
    el.innerHTML = '<div class="mp' + (dark ? ' dark' : '') + (mini ? ' mini' : '') + '"><div class="mp-load">جاري فتح خرائط قوقل…</div><div class="mp-g" id="mpG"></div>' +
      '<div class="mp-spd"><b id="mpSpd">—</b><small>كم/س</small></div>' +
      (mini ? '<button class="mp-tap" id="mpTap" aria-label="افتح الخريطة"></button>' +
        '<div class="mp-ctl"><button class="mp-b" id="mpBig" aria-label="كبّر الخريطة">' + App.icon('map') + '</button></div>' :
      '<div class="mp-ctl"><button class="mp-b" id="mpIn" aria-label="تكبير">+</button><button class="mp-b" id="mpOut" aria-label="تصغير">−</button>' +
      '<button class="mp-b" id="mpFollow" aria-label="تتبع السيارة">' + App.icon('gps') + '</button>' +
      '<button class="mp-b mp-t on" id="mpSrc" aria-label="ارجع لخريطة رحلة">G</button><button class="mp-b mp-t" id="mpSat" aria-label="قمر صناعي">' + App.icon('globe') + '</button>' +
      '<button class="mp-b mp-t" id="mpTrf" aria-label="الزحمة">' + App.icon('car') + '</button></div>' +
      (dest ? '<button class="btn primary mp-go" id="mpGo">' + App.icon('route') + 'انطلق إلى ' + App.esc(dest.name || 'الوجهة') + '</button>' : '') +
      '<button class="mp-re hidden" id="mpRe">' + App.icon('gps') + 'إعادة التوسيط</button>') +
      (f ? '' : '<div class="mp-wait">بانتظار إشارة GPS…</div>') + '</div>';
    root = el.firstChild;
    if (mini) {
      App.$('mpTap').onclick = App.$('mpBig').onclick = function () { App.panels.open('map'); };
    } else {
      App.$('mpIn').onclick = function () { zoom(1); };
      App.$('mpOut').onclick = function () { zoom(-1); };
      App.$('mpFollow').onclick = App.$('mpRe').onclick = recenter;
      App.$('mpSrc').onclick = function () { App.settings.mapSrc = 'osm'; App.saveSettings(); App.panels.refresh(); };        // back to رحلة's own map
      App.$('mpSat').onclick = function () { gl.sat = !gl.sat; this.classList.toggle('on', gl.sat); gRefresh(true); };
      App.$('mpTrf').onclick = function () {
        var on = App.settings.mapTraffic === false; App.settings.mapTraffic = on; App.saveSettings();
        this.classList.toggle('on', on); if (gm.trf) gm.trf.setMap(on ? gm.map : null);
      };
      if (App.$('mpGo')) App.$('mpGo').onclick = function () { App.nav.start(dest); };
    }
    gl.at = null; gl.busy = false; speed(); gShow();
  }

  function card() { return App.settings.mapCard !== false ? App.$('wMap') : null; }
  M.placeCard = function () {                   // the dashboard card takes the prayer card's place
    var on = App.settings.mapCard !== false;
    document.body.classList.toggle('has-map', on);
    if (on && App.$('wMap') && !App.panels.current) show(App.$('wMap'), true);
    if (!on && App.$('wMap')) App.$('wMap').innerHTML = '';
  };
  App.panelDefs.map = { title: 'الخريطة', render: function (body) { if (card() && !App.omap.use()) card().innerHTML = ''; show(body, false); } };
  // رحلة's own map (omap.js) unless the driver chose Google's and there is internet for it
  function show(el, small) {
    if (App.omap.use()) { root = null; gl.on = false; App.omap.mount(el, small); return; }
    App.omap.sleep();
    el.classList.remove('om-card', 'light');
    mount(el, small);
  }
  M.init = function () {
    dest = App.store.get('mapDest', null);
    App.on('loc', onLoc);
    App.on('route', function () { if (gl.js) { gmWay(); gmSync(true); } });
    App.on('panel', function (name) { if (!name && card()) setTimeout(function () { show(card(), true); }, 60); });
    // the line gone or back while Google's map is the one chosen: the right map takes the place by itself
    App.on('net', function () { if (App.settings.mapSrc !== 'google') return; if (App.panels.current === 'map') App.panels.refresh(); else M.placeCard(); });
    App.omap.init();
    M.placeCard();
    // the street pictures the versions before 5.7 kept on the unit (up to 150 MB): given back, once
    if (App.store.get('mapAreas', 0) !== 'freed') setTimeout(function () {
      App.store.set('mapAreas', 'freed'); App.Native.call('cache', 'clear');
      try { indexedDB.deleteDatabase('rihla-map'); } catch (e) { /* none */ }
    }, 20000);
  };
})();
