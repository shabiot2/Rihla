/* omap.js — خريطة البر inside رحلة 5: the very map of رحلة لايت. js/omapcore.js is lite/js/map.js and map/ its
   OpenStreetMap tiles, both copied in by the build, so the two apps always draw the same map: no internet needed, the
   wadis and شعبان, desert tracks, districts, signs, offline routes with a voice, the heading tape with the Qibla, the
   road's name and limit, day and night colours.
   This file is its host: the small shared object the engine expects (window.L), the GPS fed into it, its own sheet
   for search and marks, and the one map moved between the dashboard card and the map panel. Google's live map stays
   one tap away (the «G» button). Written for «رحلة» by أبو دانة للبرمجة. */
(function () {
  'use strict';
  var O = App.omap = { ready: false };
  var root = null, park = null, pending = null, loading = false, syncing = false, sheetTap = null;

  function $(id) { return document.getElementById(id); }
  function each(a, f) { for (var i = 0; i < a.length; i++) f(a[i], i); }
  function load(k, d) { try { var v = localStorage.getItem('om.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem('om.' + k, JSON.stringify(v)); } catch (e) { /* full */ } }
  function on(el, ev, f) { el.addEventListener(ev, f, false); }
  function light() {
    var bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [0, 0, 0];
    return (+bg[0] * .3 + +bg[1] * .59 + +bg[2] * .11) >= 140;
  }
  function online() { return navigator.onLine !== false && !App.offline; }

  // ---------- what the engine reads from its host ----------
  var S = {};
  Object.defineProperty(S, 'voice', { get: function () { return !!App.settings.voice && App.settings.navVoice !== false; } });
  Object.defineProperty(S, 'h12', { get: function () { return !App.settings.clock24; } });
  Object.defineProperty(S, 'mapc', { get: function () { return App.settings.mapColors || 'auto'; } });
  Object.defineProperty(S, 'theme', { get: function () { return 'host'; } });
  var N = {
    has: App.Native.has,
    call: function (c, a) {
      if (c === 'tts') { if (App.voice && App.voice.speak) { App.voice.speak(a); return '1'; } }
      return App.Native.call(c, a);
    }
  };
  var L = window.L = { $: $, each: each, load: load, save: save, on: on, N: N, S: S, onFix: [], G: { last: null }, mapAt: null, homeMap: null };
  L.script = function (src, done) {
    var el = document.createElement('script');
    el.src = src; el.onload = function () { done(); }; el.onerror = function () { done(true); };
    document.body.appendChild(el);
  };
  L.get = function (url, ms, ok, bad) {
    var x = new XMLHttpRequest();
    try { x.open('GET', url, true); x.timeout = ms; } catch (e) { bad(0); return; }
    x.onload = function () { if ((x.status >= 200 && x.status < 300) || (!x.status && x.responseText)) ok(x.responseText); else bad(x.status); };
    x.onerror = x.ontimeout = function () { bad(0); };
    x.send();
  };
  L.getAny = function (urls, ms, ok, bad) {
    (function next(i) { if (i >= urls.length) { bad(); return; } L.get(urls[i], ms, ok, function () { next(i + 1); }); })(0);
  };
  L.dist = function (a, b, c, d) { return App.geo.dist(a, b, c, d); };
  L.bearing = function (a, b, c, d) { return App.geo.bearing(a, b, c, d); };
  L.dg = function (s) { return App.d(s); };
  L.esc = App.esc;
  L.toast = function (t) { App.toast(t); };
  L.mins = function (m) { return m >= 60 ? App.durText(m * 60000) : App.d(m) + ' ' + (m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m <= 10 ? 'دقائق' : 'دقيقة'); };
  L.home = function () {
    var f = App.loc && App.loc.fix, p = App.prayer && App.prayer.loc;
    if (f && f.lat) return { lat: f.lat, lon: f.lon };
    if (p && p.lat) return { lat: p.lat, lon: p.lon };
    return { lat: 24.7136, lon: 46.6753 };
  };
  L.isDay = light;
  L.accent = function () { return getComputedStyle(document.body).getPropertyValue('--accent').trim(); };
  L.DESERTS = window.DESERTS || [];
  L.appList = function () {
    return (App.system && App.system.apps ? App.system.apps() : []).map(function (a) { return { p: a.p, l: String(a.l || a.p) }; });
  };
  L.icon = function (p) { return App.system && App.system.icon ? App.system.icon(p) : ''; };
  L.pickApp = function (title, apps, done) {
    var html = apps.length ? '' : '<p class="note">تظهر هنا تطبيقات الشاشة.</p>';
    each(apps, function (a, i) {
      var src = L.icon(a.p);
      html += '<div class="row" data-i="' + i + '">' + (src ? '<img src="' + src + '" alt="">' : '<span class="ph"></span>') + '<span class="lbl">' + App.esc(a.l) + '</span></div>';
    });
    L.openSheet(title, html, function (b) { var a = apps[+b.getAttribute('data-i')]; if (a) { L.closeSheet(); done(a); } });
  };
  // the road under the car, from the map: the dashboard shows it when OpenStreetMap's live data has nothing
  L.onRoad = function (r) { O.road = r; if (App.road && App.road.offline) App.road.offline(r); };

  // ---------- the place to go: one for the whole app (App.map keeps it, road.js plans the drive) ----------
  function tg(d) { return d && d.lat ? { n: d.name || 'الوجهة', lat: d.lat, lon: d.lon } : null; }
  L.target = null;
  L.setTarget = function (t) {
    L.target = t;
    syncing = true;
    if (App.map && App.map.setDest) App.map.setDest(t ? { lat: t.lat, lon: t.lon, name: t.n } : null);
    syncing = false;
    if (L.map) L.map.route(t);
  };

  // ---------- the desert track: a point every 12 m or more while moving (the last 20,000) ----------
  var TR = L.track = load('track', []), trSaved = 0;
  function trackAdd(f) {
    if (f.acc > 50 || App.settings.omTrack === false) return;
    var last = TR[TR.length - 1], t = Math.round(f.t / 1000), jump = false;
    if (last) {
      var d = L.dist(last[0] / 1e5, last[1] / 1e5, f.lat, f.lon);
      if (d < 12 || (f.spd < 3 && d < 40)) return;
      jump = d > 2000 && d / Math.max(1, t - Math.abs(last[2])) > 85;
    }
    TR.push([Math.round(f.lat * 1e5), Math.round(f.lon * 1e5), jump ? -t : t]);
    if (TR.length > 20000) TR.splice(0, TR.length - 20000);
    if (f.t - trSaved > 20000) { trSaved = f.t; save('track', TR); }
  }
  L.trackClear = function () { TR.length = 0; save('track', TR); };
  L.trackSave = function () { save('track', TR); };

  // ---------- the map's own sheet (search, marks, nearby): inside the map, so the panel under it stays as it is ----------
  L.openSheet = function (title, html, tap) {
    $('omTitle').textContent = title;
    $('omBody').innerHTML = html;
    $('omBody').scrollTop = 0;
    sheetTap = tap;
    $('omSheet').classList.remove('hidden');
  };
  L.closeSheet = function () { $('omSheet').classList.add('hidden'); sheetTap = null; $('omBody').innerHTML = ''; };

  var IC = {
    north: '<svg viewBox="0 0 24 24"><path class="nn" d="M12 2 16 12H8z"/><path d="M12 22 8 12h8z" opacity=".45"/></svg>',
    me: '<svg viewBox="0 0 24 24"><path d="M11 1h2v3.1A8 8 0 0 1 19.9 11H23v2h-3.1A8 8 0 0 1 13 19.9V23h-2v-3.1A8 8 0 0 1 4.1 13H1v-2h3.1A8 8 0 0 1 11 4.1zm1 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/></svg>',
    find: '<svg viewBox="0 0 24 24"><path d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg>',
    near: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>',
    layer: '<svg viewBox="0 0 24 24"><path d="M12 2 1 8l11 6 11-6zm-9 10.2L1 13.3l11 6 11-6-2-1.1-9 4.9zm0 4.5L1 17.8 12 24l11-6.2-2-1.1-9 5z"/></svg>',
    apps: '<svg viewBox="0 0 24 24"><path d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z"/></svg>'
  };
  function build() {
    park = document.createElement('div');
    park.className = 'om-park';
    root = document.createElement('div');
    root.id = 'omap';
    // (no spaces inside #mScale and #mNorth: the engine writes to their first and last child)
    root.innerHTML =
      '<div id="mapBox" class="om-box"><canvas id="mapCv"></canvas><div id="mLoad" class="m-load">جاري تجهيز الخريطة…</div>' +
      '<div class="m-side"><button class="round small" id="mIn" aria-label="تكبير">+</button><button class="round small" id="mOut" aria-label="تصغير">−</button>' +
      '<button class="round small" id="mNorth" aria-label="اتجاه الخريطة">' + IC.north + '</button><button class="round small" id="mMe" aria-label="موقعي">' + IC.me + '</button></div>' +
      '<div class="m-side m-right"><button class="round small" id="mFind" aria-label="بحث">' + IC.find + '</button>' +
      '<button class="round small" id="mNear" aria-label="قريب مني">' + IC.near + '</button><button class="round small" id="mLayer" aria-label="قمر صناعي">' + IC.layer + '</button>' +
      '<button class="round small om-g" id="omG" aria-label="خرائط قوقل">G</button><button class="round small" id="mApps" aria-label="تطبيقات الخرائط">' + IC.apps + '</button></div>' +
      '<div id="mScale" class="m-scale"><span></span><i></i></div><div class="m-osm" id="mCredit">© OpenStreetMap</div></div>' +
      '<div class="om-bar"><span id="mTarget" class="m-target"></span><span id="mPos" dir="ltr">—</span><span id="mAlt"></span><span id="mTrk"></span>' +
      '<span class="om-acts"><button class="om-p" id="mMark">علّم هنا</button><button class="om-p" id="mPts">النقاط</button>' +
      '<button class="om-p" id="mBack">طريق الرجعة</button><button class="om-p" id="mClear">مسح المسار</button></span></div>' +
      '<div id="omSheet" class="om-sheet hidden"><div class="om-sh-head"><b id="omTitle"></b><button class="om-p" id="omClose">إغلاق</button></div>' +
      '<div id="omBody" class="om-sh-body"></div></div>';
    park.appendChild(root);
    document.body.appendChild(park);
    on($('omBody'), 'click', function (e) {
      var b = e.target;
      while (b && b !== this && b.tagName !== 'BUTTON' && !/(^| )row( |$)/.test(b.className)) b = b.parentNode;
      if (b && b !== this && sheetTap) sheetTap(b);
    });
    on($('omClose'), 'click', L.closeSheet);
    on($('omG'), 'click', function () {
      if (!online()) { App.toast('خرائط قوقل تحتاج نت'); return; }
      App.settings.mapSrc = 'google'; App.saveSettings(); App.panels.refresh();
    });
  }
  function start() {
    if (loading || O.ready) return;
    loading = true;
    L.script('js/deserts.js', function () {
      L.DESERTS = window.DESERTS || [];
      L.script('js/ksamap.js', function (err) {
        if (err) { loading = false; App.toast('ما انفتحت خريطة البر'); return; }
        L.script('js/omapcore.js', function (err2) {
          loading = false;
          if (err2 || !L.map) { App.toast('ما انفتحت خريطة البر'); return; }
          O.ready = true;
          var d = App.map && App.map.dest && App.map.dest();
          if (d) { L.target = tg(d); L.map.route(L.target); }
          if (pending) { var p = pending; pending = null; O.mount(p[0], p[1]); }
        });
      });
    });
  }

  // ---------- one map, two places: the dashboard card (small, a tap opens the panel) or the panel ----------
  O.mount = function (el, small) {
    if (!root) build();
    if (!O.ready) {
      pending = [el, small];
      if (!small) { el.innerHTML = ''; el.appendChild(root); }
      else el.innerHTML = '<div class="om-wait">جاري تجهيز خريطة البر…</div>';
      start();
      return;
    }
    if (small) {
      if (root.parentNode !== park) park.appendChild(root);
      el.innerHTML = '';
      el.classList.add('om-card');
      L.homeMap = el;
      L.map.home(el);
      var tap = document.createElement('button');
      tap.className = 'om-tap'; tap.setAttribute('aria-label', 'افتح الخريطة');
      tap.onclick = function () { App.panels.open('map'); };
      el.appendChild(tap);
    } else {
      el.innerHTML = '';
      el.appendChild(root);
      L.homeMap = App.settings.mapCard !== false ? App.$('wMap') : null;
      L.map.open();
    }
    root.classList.toggle('light', light());
    if (small) el.classList.toggle('light', light());
    L.map.retheme();
    setTimeout(function () { if (L.map.size) L.map.size(); }, 350);      // the panel settles after it opens
  };
  O.sleep = function () {               // Google's map took over: this one stops drawing until it comes back
    if (!root) return;
    if (root.parentNode !== park) park.appendChild(root);
    L.homeMap = null;
    if (L.map) { L.map.unhome(); L.map.close(); }
  };
  // a place by its name or its kind, whenever the engine is ready for it
  O.find = function (q, done) {
    var n = 0;
    start();
    (function wait() { if (O.ready) L.map.find(q, done); else if (++n < 60) setTimeout(wait, 250); else done([]); })();
  };
  O.use = function () { return App.settings.mapSrc !== 'google' || !online(); };
  O.init = function () {
    if (!root) build();
    App.on('loc', function (fx) {
      if (!fx || !isFinite(fx.lat)) return;
      var f = { lat: fx.lat, lon: fx.lon, spd: fx.speed || 0, brg: fx.heading != null && isFinite(fx.heading) ? fx.heading : -1,
        acc: fx.acc || 10, t: fx.src === 'last' ? Date.now() - 60000 : fx.t || Date.now(), alt: fx.alt };
      L.G.last = f;
      if (fx.src !== 'last') trackAdd(f);
      each(L.onFix, function (h) { h(f); });
    });
    App.on('dest', function (d) {
      if (syncing) return;
      L.target = tg(d);
      if (L.map) L.map.route(L.target);
    });
    // the panel went away or another took its place: the map's page goes back out of sight (it keeps its state)
    App.on('panel', function (name) {
      if (name === 'map' || !root || !L.map || !O.use()) return;
      if (root.parentNode !== park) {
        park.appendChild(root); L.closeSheet(); L.trackSave();
        if (L.homeMap) L.map.home(L.homeMap); else L.map.close();
      }
      L.map.pause(!!name);              // under another panel the card rests
    });
    App.on('settings', function () { if (L.map) L.map.retheme(); });
    App.on('skin', function () { setTimeout(function () { if (L.map) L.map.retheme(); }, 40); });      // the arrow wears the look's own colour
    window.addEventListener('pagehide', L.trackSave);
    setTimeout(start, 1500);
  };
})();
