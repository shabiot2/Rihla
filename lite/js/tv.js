/* tv.js — التلفزيون of رحلة لايت: free Saudi channels, more free channels from the iptv-org list, and the owner's own
   IPTV subscription (Xtream Codes or an M3U link). The picture stops while the car moves; the sound goes on. ES5. */
(function () {
  'use strict';
  var L = window.L, $ = L.$, each = L.each, on = L.on;
  var TV = L.tv = {};
  var GLOBE = 'https://cdn-globecast.akamaized.net/live/eds/', EDGE = 'https://shd-gcp-live.edgenextcdn.net/live/bitmovin-';
  // each channel: several addresses, the plain-HTTP and older-format ones first (they suit Android 4.4 best)
  var FREE = [
    ['قناة القرآن الكريم', ['http://m.live.net.sa:1935/live/quran/playlist.m3u8', GLOBE + 'saudi_quran/hls_roku/index.m3u8']],
    ['قناة السنة النبوية', ['http://m.live.net.sa:1935/live/sunnah/playlist.m3u8', GLOBE + 'saudi_sunnah/hls_roku/index.m3u8']],
    ['السعودية', [GLOBE + 'saudi_tv/hls_roku/index.m3u8', EDGE + 'saudi-tv/2ad66056b51fd8c1b624854623112e43/index.m3u8']],
    ['الإخبارية', [GLOBE + 'al_ekhbariya/hls_roku/index.m3u8', EDGE + 'al-ekhbaria/297b3ef1cd0633ad9cfba7473a686a06/index.m3u8']],
    ['السعودية الآن', [EDGE + 'ksa-now/71ed3aa814c643306c0a8bc4fcc7d17f/index.m3u8']],
    ['SBC', [EDGE + 'sbc/90e09c0c28db26435799b4a14892a167/index.m3u8']],
    ['الثقافية', [EDGE + 'thaqafeyyah/28c0d2a20dbf1dc049ce15d3973f494b/index.m3u8']],
    ['إذاعة القرآن الكريم (مرئي)', ['https://live.kwikmotion.com/sbrksaquranradiolive/srpksaquranradio/playlist.m3u8']]
  ].map(function (c) { return { n: c[0], u: c[1], g: 'قنوات سعودية' }; });
  var MORE = ['https://cdn.jsdelivr.net/gh/iptv-org/iptv@master/streams/sa.m3u', 'https://iptv-org.github.io/iptv/countries/sa.m3u'];
  var PAGE = 150;

  var v = $('tvV'), boxEl = $('tvBox'), tab = 'free', list = [], shown = PAGE, cur = null, alt = 0, watch = 0, open = false;
  var favs = L.load('tvFav', []), more = L.load('tvMore', null), xt = L.load('xt', null), sub = L.load('tvSub', null);

  // ---------- network (XMLHttpRequest: Android 4.4 has no fetch) ----------
  function get(url, ms, ok, bad) {
    var x = new XMLHttpRequest();
    try { x.open('GET', url, true); x.timeout = ms; } catch (e) { bad(0); return; }
    x.onload = function () { if ((x.status >= 200 && x.status < 300) || (!x.status && x.responseText)) ok(x.responseText); else bad(x.status); };
    x.onerror = x.ontimeout = function () { bad(0); };
    x.send();
  }
  function getAny(urls, ms, ok, bad) {      // the first address that answers; https → http when the old phone TLS fails
    var all = [];
    each(urls, function (u) { all.push(u); if (/^https:/.test(u)) all.push(u.replace(/^https:/, 'http:')); });
    (function next(i) {
      if (i >= all.length) { bad(); return; }
      get(all[i], ms, ok, function () { next(i + 1); });
    })(0);
  }
  function parseM3U(text, group) {
    var out = [], lines = text.split(/\r?\n/), meta = null;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].replace(/^\s+|\s+$/g, '');
      if (!l) continue;
      if (l.indexOf('#EXTINF') === 0) {
        var g = /group-title="([^"]*)"/.exec(l), lg = /tvg-logo="([^"]*)"/.exec(l), c = l.lastIndexOf(',');
        meta = { n: c >= 0 ? l.slice(c + 1).replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/^\s+|\s+$/g, '') : 'قناة', g: g && g[1] ? g[1] : group, logo: lg ? lg[1] : '' };
      } else if (l.charAt(0) !== '#' && meta) {
        meta.u = [l]; out.push(meta); meta = null;
      }
    }
    return out;
  }

  // ---------- the subscription ----------
  // a full link (…/get.php?username=…&password=…) fills the three fields; any other link is read as an M3U list
  function readLink(s) {
    var m = /^(https?:\/\/[^\/?#]+)\/(?:get|player_api)\.php\?(.*)$/i.exec(s);
    if (!m) return null;
    var q = {}, parts = m[2].split('&');
    each(parts, function (p) { var kv = p.split('='); q[kv[0]] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')); });
    return q.username && q.password ? { s: m[1], u: q.username, p: q.password } : null;
  }
  function api(a) { return xt.s + '/player_api.php?username=' + encodeURIComponent(xt.u) + '&password=' + encodeURIComponent(xt.p) + (a ? '&action=' + a : ''); }
  function loadSub(force) {
    if (!force && sub && Date.now() - sub.at < 12 * 3600000) { show(); return; }
    if (xt) {
      msgList('جاري تحميل قنوات اشتراكك…');
      get(api('get_live_categories'), 25000, function (t1) {
        var cats = {};
        try { each(JSON.parse(t1) || [], function (c) { cats[c.category_id] = c.category_name; }); } catch (e) { /* no groups */ }
        get(api('get_live_streams'), 60000, function (t2) {
          var arr = [];
          try { arr = JSON.parse(t2) || []; } catch (e) { arr = []; }
          var base = xt.s + '/live/' + encodeURIComponent(xt.u) + '/' + encodeURIComponent(xt.p) + '/';
          var chans = arr.map(function (c) {
            return { n: String(c.name || ''), g: cats[c.category_id] || 'بدون مجموعة', logo: c.stream_icon || '',
              u: [base + c.stream_id + '.m3u8', base + c.stream_id + '.ts'] };
          });
          if (!chans.length) { msgList('ما وصلت قنوات من الاشتراك. تأكد من البيانات', true); return; }
          sub = { at: Date.now(), list: chans }; L.save('tvSub', sub); show();
        }, function () { msgList('ما قدرت أحمّل القنوات. تأكد من الإنترنت والبيانات', true); });
      }, function () { msgList('السيرفر ما رد. تأكد من الرابط والإنترنت', true); });
    } else if (L.load('m3u', '')) {
      msgList('جاري تحميل القائمة…');
      getAny([L.load('m3u', '')], 60000, function (t) {
        var chans = parseM3U(t, 'قائمتي');
        if (!chans.length) { msgList('القائمة فاضية أو الرابط غلط', true); return; }
        sub = { at: Date.now(), list: chans }; L.save('tvSub', sub); show();
      }, function () { msgList('ما انفتحت القائمة. تأكد من الرابط والإنترنت', true); });
    } else login();
  }
  function login() {
    $('tvGrp').parentNode.style.display = 'none';
    $('tvList').innerHTML = '<div class="form"><p class="note">أدخل بيانات اشتراك IPTV مرة وحدة وتنحفظ على الشاشة. تقدر تلصق رابط M3U الكامل في خانة السيرفر.</p>' +
      '<input class="field" id="xS" type="url" placeholder="السيرفر أو رابط M3U" value="' + L.esc(xt ? xt.s : L.load('m3u', '')) + '">' +
      '<input class="field" id="xU" type="text" placeholder="اسم المستخدم" value="' + L.esc(xt ? xt.u : '') + '">' +
      '<input class="field" id="xP" type="text" placeholder="كلمة المرور" value="' + L.esc(xt ? xt.p : '') + '">' +
      '<div class="quick"><button class="pill on" id="xGo">دخول</button></div></div>';
    on($('xS'), 'input', function () {
      var r = readLink($('xS').value.replace(/\s/g, ''));
      if (r) { $('xS').value = r.s; $('xU').value = r.u; $('xP').value = r.p; }
    });
    on($('xGo'), 'click', function () {
      var s = $('xS').value.replace(/\s/g, ''), u = $('xU').value.replace(/^\s+|\s+$/g, ''), p = $('xP').value.replace(/^\s+|\s+$/g, '');
      if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
      s = s.replace(/\/+$/, '');
      var r = readLink(s);
      if (r) { s = r.s; u = r.u; p = r.p; }
      sub = null; L.save('tvSub', null);
      if (u && p) { xt = { s: s, u: u, p: p }; L.save('xt', xt); L.save('m3u', ''); }
      else if (s.length > 12) { xt = null; L.save('xt', null); L.save('m3u', s); }
      else { L.toast('اكتب السيرفر واسم المستخدم وكلمة المرور'); return; }
      $('tvGrp').parentNode.style.display = '';
      loadSub(true);
    });
  }

  // ---------- the list ----------
  function source() {
    if (tab === 'free') return FREE.concat(more ? more.list : []);
    if (tab === 'sub') return sub ? sub.list : [];
    return favs;
  }
  function key(c) { return c.n + '|' + c.u[0]; }
  function isFav(c) { var k = key(c); for (var i = 0; i < favs.length; i++) if (key(favs[i]) === k) return i; return -1; }
  function groups(src) {
    var seen = {}, out = [];
    each(src, function (c) { if (c.g && !seen[c.g]) { seen[c.g] = 1; out.push(c.g); } });
    var sel = $('tvGrp'), was = sel.value, html = '<option value="">كل المجموعات (' + L.dg(src.length) + ')</option>';
    each(out, function (g) { html += '<option>' + L.esc(g) + '</option>'; });
    sel.innerHTML = html;
    sel.value = was && seen[was] ? was : '';
  }
  function show() {
    var src = source();
    $('tvGrp').parentNode.style.display = '';
    groups(src);
    var g = $('tvGrp').value, q = $('tvQ').value.replace(/^\s+|\s+$/g, '').toLowerCase();
    list = [];
    each(src, function (c) { if ((!g || c.g === g) && (!q || c.n.toLowerCase().indexOf(q) >= 0)) list.push(c); });
    var html = '';
    if (tab === 'free' && !more) html += '<div class="row" data-more="1"><span class="lbl">قنوات مجانية أكثر من الإنترنت</span><span class="mark">تحميل</span></div>';
    if (tab === 'sub') html += '<div class="row" data-relog="1"><span class="lbl"><small>' + L.esc(xt ? xt.u + ' @ ' + xt.s.replace(/^https?:\/\//, '') : 'قائمة M3U') +
      '</small></span><span class="acts"><button data-reload="1">تحديث</button><button data-edit="1">تعديل</button></span></div>';
    if (!list.length) html += '<p class="note">' + (tab === 'fav' ? 'اضغط النجمة جنب أي قناة تنضاف هنا.' : 'ما فيه قنوات هنا.') + '</p>';
    for (var i = 0; i < list.length && i < shown; i++) {
      var c = list[i], f = isFav(c) >= 0, playing = cur && key(cur) === key(c);
      html += '<div class="row' + (playing ? ' playing' : '') + '" data-i="' + i + '"><span class="logo"' + (c.logo ? ' style="background-image:url(\'' +
        L.esc(c.logo).replace(/'/g, '%27') + '\')"' : '') + '></span><span class="lbl">' + L.esc(c.n) + '<small style="display:block">' + L.esc(c.g || '') +
        '</small></span><span class="star' + (f ? '' : ' off') + '" data-star="' + i + '">★</span></div>';
    }
    if (list.length > shown) html += '<div class="row" data-page="1"><span class="lbl">عرض المزيد (' + L.dg(list.length - shown) + ')</span></div>';
    $('tvList').innerHTML = html;
  }
  function msgList(t, retry) {
    $('tvList').innerHTML = '<p class="note">' + t + '</p>' + (retry ? '<div class="quick"><button class="pill" data-edit="1">تعديل البيانات</button><button class="pill" data-reload="1">حاول مرة ثانية</button></div>' : '');
  }
  on($('tvList'), 'click', function (e) {
    var el = e.target;
    while (el && el !== this && !(el.getAttribute && (el.getAttribute('data-i') || el.getAttribute('data-star') || el.getAttribute('data-more') ||
      el.getAttribute('data-page') || el.getAttribute('data-reload') || el.getAttribute('data-edit')))) el = el.parentNode;
    if (!el || el === this) return;
    if (el.getAttribute('data-star')) {
      var c = list[+el.getAttribute('data-star')], j = isFav(c);
      if (j >= 0) favs.splice(j, 1); else favs.push({ n: c.n, u: c.u, g: c.g, logo: c.logo });
      L.save('tvFav', favs); show(); return;
    }
    if (el.getAttribute('data-more')) { loadMore(); return; }
    if (el.getAttribute('data-page')) { shown += PAGE; show(); return; }
    if (el.getAttribute('data-reload')) { loadSub(true); return; }
    if (el.getAttribute('data-edit')) { login(); return; }
    play(list[+el.getAttribute('data-i')]);
  });
  function loadMore() {
    msgList('جاري تحميل القنوات المجانية…');
    getAny(MORE, 30000, function (t) {
      var chans = parseM3U(t, 'مجانية');
      each(chans, function (c) { if (!c.g || c.g === 'مجانية') c.g = 'من الإنترنت'; });
      more = { at: Date.now(), list: chans }; L.save('tvMore', more); show();
    }, function () { more = null; msgList('ما قدرت أحمّل القائمة. تأكد من الإنترنت'); });
  }
  each(document.querySelectorAll('.tv-tabs button'), function (b) {
    on(b, 'click', function () {
      tab = b.getAttribute('data-tab'); shown = PAGE; $('tvQ').value = ''; $('tvGrp').value = '';
      each(document.querySelectorAll('.tv-tabs button'), function (x) { x.className = x === b ? 'on' : ''; });
      if (tab === 'sub') loadSub(false); else show();
    });
  });
  on($('tvGrp'), 'change', function () { shown = PAGE; show(); });
  var qT = 0;
  on($('tvQ'), 'input', function () { clearTimeout(qT); qT = setTimeout(function () { shown = PAGE; show(); }, 300); });

  // ---------- the player ----------
  function msg(t) { $('tvMsg').textContent = t; $('tvMsg').style.display = t ? 'block' : 'none'; }
  function play(c) {
    if (!c) return;
    cur = c; alt = 0;
    L.radioStop();
    $('tvName').textContent = c.n;
    start();
    show();
  }
  function start() {
    msg('جاري تشغيل ' + cur.n + '…');
    clearTimeout(watch);
    v.src = cur.u[alt];
    try { var p = v.play(); if (p && p['catch']) p['catch'](function () { /* the error event decides */ }); } catch (e) { failed(); }
    watch = setTimeout(function () { if (v.paused || v.readyState < 3) failed(); }, 25000);
  }
  function failed() {
    clearTimeout(watch);
    if (!cur) return;
    if (alt < cur.u.length - 1) { alt++; start(); return; }
    msg('ما اشتغلت هذي القناة هنا. جرّب «مشغّل آخر» أو قناة ثانية');
  }
  on(v, 'playing', function () { clearTimeout(watch); msg(''); });
  on(v, 'waiting', function () { if (cur) msg('جاري التحميل…'); });
  on(v, 'error', function () { if (cur && v.getAttribute('src')) failed(); });
  function stop() {
    clearTimeout(watch);
    cur = null;
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* old WebView */ }
    $('tvName').textContent = '';
    msg('اختر قناة من القائمة');
    boxEl.className = boxEl.className.replace(/\s*fs|\s*bar/g, '');
  }
  on($('tvStop'), 'click', function () { stop(); show(); });
  on($('tvFull'), 'click', function () {
    if (!cur) return;
    boxEl.className += ' fs';
    if (L.N.has) L.N.call('full', '1');
  });
  on(boxEl, 'click', function (e) {     // in full screen a tap shows the bar for a few seconds
    if (!/fs/.test(boxEl.className) || e.target.tagName === 'BUTTON') return;
    boxEl.className += ' bar';
    setTimeout(function () { boxEl.className = boxEl.className.replace(/\s*bar/g, ''); }, 4000);
  });
  on($('tvExt'), 'click', function () {
    if (!cur) { L.toast('اختر قناة أول'); return; }
    if (!L.N.has) { L.toast('يفتح مشغل الفيديو من الشاشة نفسها'); return; }
    var u = cur.u[cur.u.length - 1], r = L.N.call('video', u);
    if (r === '1') { try { v.pause(); } catch (e) { /* */ } } else L.toast('ما فيه مشغل فيديو على الشاشة. ثبّت VLC أو MX Player');
  });
  // the picture stops while driving (from 10 km/h, back under 5); the sound goes on
  var driving = false;
  L.onFix.push(function (f) {
    var d = driving ? f.spd > 5 : f.spd > 10;
    if (d === driving) return;
    driving = d;
    boxEl.className = boxEl.className.replace(/\s*drive/g, '') + (d ? ' drive' : '');
  });

  // ---------- open / close / back ----------
  TV.open = function () {
    open = true;
    if (tab === 'sub') loadSub(false); else show();
  };
  TV.close = function () { open = false; stop(); };
  TV.back = function () {
    if (/fs/.test(boxEl.className)) {
      boxEl.className = boxEl.className.replace(/\s*fs|\s*bar/g, '');
      if (L.N.has && !L.S.full) L.N.call('full', '0');
      return true;
    }
    return false;
  };
  TV.playFirst = function () { play(source()[0]); };
})();
