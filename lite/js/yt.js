/* yt.js — يوتيوب of رحلة لايت, light for an old head unit: the search results come as one page read here and shown as
   a simple list; a video opens in YouTube's own player inside the app, and the back key brings you to the list. ES5. */
(function () {
  'use strict';
  var L = window.L, $ = L.$, each = L.each, on = L.on;
  var Y = L.yt = {};
  var LIVE = 'https://www.youtube.com/embed/live_stream?channel=UCos52azQNBgW63_9uDJoPDA&autoplay=1';
  var TOPICS = ['تلاوات خاشعة', 'أخبار السعودية', 'رحلات برية', 'تطعيس', 'طبخ كبسة'];
  var items = [], q = '', lastId = '';

  function open(url, id) {
    L.save('ytBack', { at: Date.now(), q: q, items: items, id: id || '' });      // the list comes back when you return
    if (!L.N.has) { window.open(url, '_blank'); return; }
    L.radioStop();
    L.N.call('web', url);
  }
  function play(id) { open('https://www.youtube.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0&iv_load_policy=3', id); }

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
      if (!o || typeof o !== 'object') continue;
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
    var rec = L.load('ytq', []), html = '<button class="live" data-live="1">الحرم المكي مباشر</button>';
    each(rec.concat(TOPICS.filter(function (t) { return rec.indexOf(t) < 0; })).slice(0, 9), function (t) {
      html += '<button data-q="' + L.esc(t) + '">' + L.esc(t) + '</button>';
    });
    html += '<button data-site="2">موقع يوتيوب</button>';
    $('ytChips').innerHTML = html;
  }
  function render() {
    var html = lastId ? '<div class="row" data-watch="' + lastId + '"><span class="lbl">ما اشتغل الفيديو؟ افتحه من موقع يوتيوب</span><span class="mark">افتح</span></div>' : '';
    each(items, function (v, i) {
      html += '<div class="vid" data-i="' + i + '"><img src="https://i.ytimg.com/vi/' + v.id + '/mqdefault.jpg" alt=""><span class="lbl">' + L.esc(v.t) +
        '<small><span class="dur' + (v.d ? '' : ' lv') + '">' + (v.d ? L.dg(v.d) : 'مباشر') + '</span>' + L.esc(v.c) + '</small></span></div>';
    });
    $('ytList').innerHTML = html;
    $('ytList').scrollTop = 0;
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
      el.getAttribute('data-watch'))) el = el.parentNode;
    if (!el || !el.getAttribute) return;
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
  Y.close = function () { /* nothing running */ };
  Y.restore = function (b) { q = b.q || ''; items = b.items || []; lastId = b.id || ''; $('ytQ').value = q; Y.open(); };
  Y.search = search;
  Y.playFirst = function () { if (items[0]) play(items[0].id); };
})();
