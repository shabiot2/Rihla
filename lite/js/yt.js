/* yt.js — يوتيوب of رحلة لايت, light for an old head unit: the search results come as one page read here and shown as
   a simple list; a video opens in YouTube's own player inside the app, and the back key brings you to the list. «بدون إعلانات»
   (on from the start) has the shell keep the ad servers out and skip an ad that comes all the same (build/app_tube.py).
   «صوت فقط» keeps the sound and puts the picture away; the star keeps a video, and what was watched last is a list too. ES5. */
(function () {
  'use strict';
  var L = window.L, $ = L.$, each = L.each, on = L.on;
  var Y = L.yt = {};
  var LIVE = 'https://www.youtube.com/embed/live_stream?channel=UCos52azQNBgW63_9uDJoPDA&autoplay=1';
  var TOPICS = ['تلاوات خاشعة', 'قصص الأنبياء', 'أخبار السعودية', 'أناشيد أطفال', 'رحلات برية', 'تطعيس', 'طبخ كبسة'];
  var fav = L.load('ytFav', []), seen = L.load('ytSeen', []);
  var items = [], q = '', lastId = '', clean = L.load('ytClean', 1);
  function rule() { if (L.N.has) L.N.call('tube', clean ? 'noads' : 'ads'); }
  rule();

  function open(url, id) {
    L.save('ytBack', { at: Date.now(), q: q, items: items, id: id || '' });      // the list comes back when you return
    if (!L.N.has) { window.open(url, '_blank'); return; }
    L.radioStop();
    L.N.call('web', url);
  }
  // ---------- a wide screen: the video plays inside the page, on its left half, with the list beside it ----------
  var now = null, big = false, ear = false, spot = null;      // ear: the sound alone; spot: another place for the picture (Y.put)
  function split() { return L.wide() && L.N.has; }
  function rect() {                // where the video goes, in the unit's own pixels
    var d = window.devicePixelRatio || 1, el = ear || spot === 0 ? null : spot || $('ytBox'), r = el && el.getBoundingClientRect();
    r = r ? [r.left, r.top, r.width, r.height] : [-1000, 0, 320, 180];      // heard and not seen: small, so YouTube sends its lightest picture
    return r.map(function (x) { return Math.round(x * d); }).join(',');
  }
  function thumb(id) { return 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg'; }
  function place() {
    var b = $('ytNow').querySelector('[data-y="ear"]');
    $('ytNow').hidden = !now;
    $('ytScr').className = 'screen' + (now ? ' on' : '') + (now && big ? ' big' : '');
    $('ytNow').querySelector('[data-y="big"]').textContent = big ? 'صغّر' : 'كبّر';
    if (b) b.textContent = ear ? 'الصورة' : 'صوت فقط';
    $('ytBox').className = ear ? 'ear' : '';
    $('ytBox').style.backgroundImage = ear && now && now.id ? 'url("' + thumb(now.id) + '")' : '';
  }
  function find(id) {
    var v = null;
    each(items, function (x) { if (x.id === id) v = x; });
    return v;
  }
  function watched(v) {
    if (!v) return;
    seen = [v].concat(seen.filter(function (x) { return x.id !== v.id; })).slice(0, 30);
    L.save('ytSeen', seen);
    if (seen.length === 1) chips();
  }
  function show(id, url) {
    var v = find(id);
    now = { id: id };
    place();
    $('ytT').textContent = v ? v.t : id ? '' : 'الحرم المكي مباشر';
    watched(v);
    L.radioStop();
    L.N.call('tube', rect() + '|' + url);
    mark();
  }
  // for the app around it: what is on, another element to show it in (0: out of sight, still heard; null: its own page), the sound alone
  Y.on = function () { return now && { id: now.id, t: $('ytT').textContent, ear: ear, pic: now.id ? thumb(now.id) : '' }; };
  Y.put = function (el) { spot = el; if (now) L.N.call('tube', rect()); };
  Y.ear = function (b) { ear = b; if (ear) big = false; place(); if (now) L.N.call('tube', rect()); };
  function mark() {
    each(document.querySelectorAll('#ytList .vid'), function (el) { el.className = 'vid' + (now && items[+el.getAttribute('data-i')].id === now.id ? ' on' : ''); });
  }
  function stop() {
    if (!now) return;
    now = null; big = ear = false;
    L.N.call('tube', 'off');
    place(); mark();
  }
  on($('ytNow'), 'click', function (e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-y');
    if (!k || !now) return;
    if (k === 'big') { big = !big; ear = false; place(); L.N.call('tube', rect()); }
    else if (k === 'ear') Y.ear(!ear);
    else if (k === 'off') stop();
    else if (k === 'site') { L.toast('أفتحه من موقع يوتيوب نفسه'); L.N.call('tube', rect() + '|' + (now.id ? 'https://m.youtube.com/watch?v=' + now.id : 'https://m.youtube.com/')); }
    else {
      var at = -1;
      each(items, function (x, i) { if (x.id === now.id) at = i; });
      if (items[at + 1]) play(items[at + 1].id); else L.toast('ما فيه فيديو بعده في القائمة');
    }
  });
  on(window, 'resize', function () { if (now) setTimeout(function () { if (now) L.N.call('tube', rect()); }, 300); });
  // the prayer's call comes over the whole screen: the video waits behind it
  Y.cover = function (b) { if (now) L.N.call('tube', b ? 'hide' : 'show'); };
  Y.back = function () {           // the back key: small again, then the video goes, then the page
    if (big) { big = false; place(); L.N.call('tube', rect()); return true; }
    if (now) { stop(); return true; }
    return false;
  };

  function embed(id) { return id ? 'https://www.youtube.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0&iv_load_policy=3' : LIVE; }
  function play(id) {
    var url = embed(id);
    if (split()) { show(id, url); return; }
    watched(find(id));
    open(url, id);
  }

  // ---------- reading the results page ----------
  function unescape(s) {           // the mobile page keeps its data in a JavaScript string: \x22, \u0627, \\ …
    return s.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])/g, function (m, e) {
      var c = e.charAt(0);
      if (c === 'x' || c === 'u') return String.fromCharCode(parseInt(e.slice(1), 16));
      return c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '' : c;
    });
  }
  function data(h) {
    var keys = ['var ytInitialData = ', 'window["ytInitialData"] = ', "ytInitialData = "];
    for (var k = 0; k < keys.length; k++) {
      var i = h.indexOf(keys[k]);
      if (i < 0) continue;
      var s = i + keys[k].length;
      try {
        if (h.charAt(s) === "'") return JSON.parse(unescape(h.slice(s + 1, h.indexOf("';", s + 1))));
        var e = h.indexOf(';</script>', s);
        return JSON.parse(h.slice(s, e));
      } catch (err) { /* try the next form */ }
    }
    return null;
  }
  function txt(t) {
    if (!t) return '';
    if (t.simpleText) return t.simpleText;
    if (t.runs) return t.runs.map(function (x) { return x.text; }).join('');
    return '';
  }
  function parse(h) {
    var root = data(h), out = [], stack = [root], n = 0, seen = {};
    while (stack.length && out.length < 40 && n++ < 300000) {
      var o = stack.pop();
      if (!o || typeof o !== 'object' || o.adSlotRenderer) continue;            // a paid place is not a result
      var r = o.videoRenderer || o.compactVideoRenderer || o.videoWithContextRenderer;
      if (r && r.videoId) {
        if (!seen[r.videoId]) {
          seen[r.videoId] = 1;
          out.push({ id: r.videoId, t: txt(r.title) || txt(r.headline), c: txt(r.ownerText) || txt(r.shortBylineText) || txt(r.longBylineText),
            d: txt(r.lengthText) });
        }
        continue;
      }
      if (o instanceof Array) { for (var i = o.length - 1; i >= 0; i--) stack.push(o[i]); continue; }
      var ks = [];
      for (var k in o) if (o.hasOwnProperty(k)) ks.push(k);
      for (var j = ks.length - 1; j >= 0; j--) stack.push(o[ks[j]]);
    }
    return out;
  }

  // ---------- the screen ----------
  function msg(t, site) {
    $('ytList').innerHTML = '<p class="note">' + t + '</p>' + (site ? '<div class="quick"><button class="pill" data-site="1">افتح البحث في موقع يوتيوب</button></div>' : '');
  }
  function chips() {
    var rec = L.load('ytq', []), html = '<button data-clean="1"' + (clean ? ' class="on"' : '') + '>بدون إعلانات</button>' +
      (fav.length ? '<button data-list="fav">المفضلة</button>' : '') + (seen.length ? '<button data-list="seen">شاهدتها</button>' : '') +
      '<button class="live" data-live="1">الحرم المكي مباشر</button>';
    each(rec.concat(TOPICS.filter(function (t) { return rec.indexOf(t) < 0; })).slice(0, 10), function (t) {
      html += '<button data-q="' + L.esc(t) + '">' + L.esc(t) + '</button>';
    });
    html += '<button data-site="2">موقع يوتيوب</button>';
    $('ytChips').innerHTML = html;
  }
  function kept(id) { for (var i = 0; i < fav.length; i++) if (fav[i].id === id) return i; return -1; }
  function star(v, el) {
    var i = kept(v.id);
    if (i < 0) fav.unshift(v); else fav.splice(i, 1);
    if (fav.length > 100) fav.length = 100;
    L.save('ytFav', fav);
    el.className = 'star' + (i < 0 ? '' : ' off');
    L.toast(i < 0 ? 'انحفظ في المفضلة' : 'انشال من المفضلة');
    chips();
  }
  function listed(k) {             // the stars, or what was watched last
    q = ''; lastId = ''; $('ytQ').value = '';
    items = (k === 'fav' ? fav : seen).slice();
    if (items.length) render(); else msg(k === 'fav' ? 'اضغط النجمة جنب أي فيديو ينحفظ هنا.' : 'ما شاهدت شي للحين.');
  }
  function render() {
    var html = lastId ? '<div class="row" data-watch="' + lastId + '"><span class="lbl">ما اشتغل الفيديو؟ افتحه من موقع يوتيوب</span><span class="mark">افتح</span></div>' : '';
    each(items, function (v, i) {
      html += '<div class="vid" data-i="' + i + '"><img src="' + thumb(v.id) + '" alt=""><span class="lbl">' + L.esc(v.t) +
        '<small><span class="dur' + (v.d ? '' : ' lv') + '">' + (v.d ? L.dg(v.d) : 'مباشر') + '</span>' + L.esc(v.c) + '</small></span>' +
        '<span class="star' + (kept(v.id) < 0 ? ' off' : '') + '" data-fav="' + i + '">★</span></div>';
    });
    $('ytList').innerHTML = html;
    $('ytList').scrollTop = 0;
    mark();
  }
  function search(text) {
    text = String(text || '').replace(/^\s+|\s+$/g, '');
    if (!text) { L.toast('اكتب كلمة البحث'); return; }
    var id = /(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/.exec(text);
    if (id) { play(id[1]); return; }
    q = text; lastId = '';
    $('ytQ').value = text;
    var rec = L.load('ytq', []);
    rec = [text].concat(rec.filter(function (x) { return x !== text; })).slice(0, 6);
    L.save('ytq', rec);
    chips();
    msg('جاري البحث عن «' + L.esc(text) + '»…');
    L.get('https://www.youtube.com/results?search_query=' + encodeURIComponent(text) + '&hl=ar&gl=SA', 25000, function (h) {
      items = parse(h);
      if (items.length) render(); else msg('ما قدرت أقرأ النتائج هنا.', true);
    }, function () { msg('ما قدرت أبحث. تأكد من الإنترنت.', true); });
  }
  on($('ytGo'), 'click', function () { search($('ytQ').value); });
  on($('ytQ'), 'keydown', function (e) { if (e.keyCode === 13) search($('ytQ').value); });
  function tap(e) {
    var el = e.target;
    while (el && el.getAttribute && !(el.getAttribute('data-i') || el.getAttribute('data-q') || el.getAttribute('data-live') || el.getAttribute('data-site') ||
      el.getAttribute('data-watch') || el.getAttribute('data-clean') || el.getAttribute('data-fav') || el.getAttribute('data-list'))) el = el.parentNode;
    if (!el || !el.getAttribute) return;
    if (el.getAttribute('data-fav')) { star(items[+el.getAttribute('data-fav')], el); return; }
    if (el.getAttribute('data-list')) { listed(el.getAttribute('data-list')); return; }
    if (el.getAttribute('data-clean')) {
      clean = clean ? 0 : 1; L.save('ytClean', clean); rule(); chips();
      L.toast(clean ? 'يوتيوب بدون إعلانات' : 'رجعت إعلانات يوتيوب');
      if (now) L.N.call('tube', rect() + '|' + embed(now.id));              // the video on now, by the new rule
      return;
    }
    if (el.getAttribute('data-live') && split()) { show('', LIVE); return; }
    if (el.getAttribute('data-watch')) open('https://m.youtube.com/watch?v=' + el.getAttribute('data-watch'));
    else if (el.getAttribute('data-live')) open(LIVE);
    else if (el.getAttribute('data-q')) search(el.getAttribute('data-q'));
    else if (el.getAttribute('data-site')) open(q && el.getAttribute('data-site') === '1' ? 'https://m.youtube.com/results?search_query=' + encodeURIComponent(q) : 'https://m.youtube.com/');
    else { var v = items[+el.getAttribute('data-i')]; if (v) play(v.id); }
  }
  on($('ytList'), 'click', tap);
  on($('ytChips'), 'click', tap);

  Y.open = function () {
    chips();
    if (items.length) render(); else msg('ابحث عن أي فيديو، أو اختر من فوق.');
  };
  Y.close = stop;
  Y.restore = function (b) { q = b.q || ''; items = b.items || []; lastId = b.id || ''; $('ytQ').value = q; Y.open(); };
  Y.search = search;
  Y.playFirst = function () { if (items[0]) play(items[0].id); };
})();
