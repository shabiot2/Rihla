/* media.js — YouTube and the TV inside رحلة: the very pages of رحلة لايت (js/yt.js, js/tv.js) as pages of the app, the picture
   on the left half and the list beside it. YouTube goes on when its page is left: small in the sound card of the home page,
   and heard alone while another page is open. */
(function () {
  'use strict';
  var L = window.L, $ = App.$, park = null, pages = {}, now = null, HTML = {}, M = App.media = {}, card = null, busy = false;

  // ---------- icons ----------
  (function () {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), d = document.createElement('div');
    s.setAttribute('style', 'display:none');
    d.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<symbol id="i-yt" viewBox="0 0 24 24"><rect x="2.4" y="5" width="19.2" height="14" rx="4.2"/><path class="fill" d="M10 9.1v5.8l5.2-2.9z"/></symbol>' +
      '<symbol id="i-tv" viewBox="0 0 24 24"><rect x="2.8" y="7.4" width="18.4" height="11.8" rx="2.6"/><path d="M8.2 3.4 12 7.2l3.8-3.8M8.5 22h7"/></symbol></svg>';
    while (d.firstChild.firstChild) s.appendChild(d.firstChild.firstChild);
    document.body.insertBefore(s, document.body.firstChild);
  })();

  // ---------- such a page waits outside the sheet, so its list stays as it was left ----------
  L.wide = function () { return true; };
  L.radioStop = function () {
    if (App.radio && App.radio.cur) App.radio.stop();
    if (now === 'tv') M.hush();
  };
  Object.defineProperty(L.S, 'full', { get: function () { return !!App.settings.full; } });
  function playing() { return L.yt && L.yt.on(); }
  M.hush = function () { if (playing()) { L.yt.close(); show(); } };            // another sound starts
  function leave() {
    if (!now) return;
    var k = now; now = null;
    park.appendChild(pages[k]);                     // back in the document first: its script looks its parts up there
    if (k === 'yt' && playing()) { spot(); return; }
    if (L[k]) L[k].close();
  }
  // ---------- YouTube away from its page: its card, over the home page's sound card ----------
  function show() {
    var on = playing(), dk = document.querySelector('.dk[data-panel="yt"]');
    if (dk) dk.classList.toggle('live', !!on);
    $('mediaCard').classList.toggle('yt', !!on && now !== 'yt');
    if (!on || now === 'yt') { if (card) card.hidden = true; return; }
    if (!card) {
      card = document.createElement('div'); card.id = 'ytCard';
      card.innerHTML = '<div id="ycV"></div><button id="ycT" aria-label="افتح يوتيوب"><b></b><small></small></button>' +
        '<button class="round" id="ycEar"></button><button class="round" id="ycOff" aria-label="إيقاف">' + App.icon('stop') + '</button>';
      $('mediaCard').appendChild(card);
      $('ycT').onclick = function () { App.panels.open('yt'); };
      $('ycEar').onclick = function () { L.yt.ear(!playing().ear); spot(); };
      $('ycOff').onclick = function () { L.yt.close(); show(); };
    }
    card.hidden = false;
    $('ycT').firstChild.textContent = on.t; $('ycT').lastChild.textContent = on.ear ? 'يوتيوب، صوت فقط' : 'يوتيوب';
    $('ycEar').innerHTML = App.icon(on.ear ? 'image' : 'speak'); $('ycEar').setAttribute('aria-label', on.ear ? 'رجّع الصورة' : 'صوت فقط');
    // a low wide card: the picture beside its name; a tall narrow one: the picture on top
    var W = card.clientWidth, H = card.clientHeight, tall = W < 430 && H > 130, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, v = $('ycV').style;
    var w = tall ? Math.min(W - 1.4 * rem, (H - 4.6 * rem) * 16 / 9) : Math.min(Math.max(60, H - 20) * 16 / 9, W * .46);
    card.className = tall ? 'tall' : '';
    v.width = Math.round(w) + 'px'; v.height = Math.round(w * 9 / 16) + 'px'; v.margin = tall ? '0 ' + Math.floor((W - 1.4 * rem - w) / 2) + 'px .4rem' : '';
    v.backgroundImage = on.pic ? 'url("' + on.pic + '")' : '';
  }
  // where the picture belongs at this moment: its page, its card, or out of sight (under another page or a message)
  function spot() {
    show();
    if (!playing()) return;
    var b = card && !card.hidden ? $('ycV').getBoundingClientRect() : null;
    L.yt.put(busy ? 0 : now === 'yt' ? null : !App.panels.current && b && b.width > 40 ? $('ycV') : 0);
  }
  M.spot = spot;
  function mount(body, k) {
    if (now && now !== k) leave();
    if (!park) { park = document.createElement('div'); park.className = 'om-park2'; document.body.appendChild(park); }
    if (!pages[k]) { var el = pages[k] = document.createElement('div'); el.id = k + 'Scr'; el.className = 'screen'; el.innerHTML = HTML[k]; }
    body.appendChild(pages[k]);
    now = k;
    if (L[k]) { L[k].open(); if (k === 'yt' && playing()) { show(); setTimeout(spot, 380); } return; }          // the sheet settles first
    L.script('js/' + k + '.js', function (bad) { if (bad) App.toast('ما انفتحت الصفحة'); else if (now === k) L[k].open(); });
  }
  App.on('panel', function (n) { if (now && n !== now) leave(); else if (n !== 'yt' && playing()) setTimeout(spot, n ? 0 : 320); });
  App.on('skin', function () { if (playing()) setTimeout(spot, 700); });
  // a page of its own, its button before CarPlay, its place among the app's own shortcuts
  M.page = function (k, title, html) {
    HTML[k] = html;
    App.panelDefs[k] = { title: title, render: function (b) { mount(b, k); } };
    $('dkCp').insertAdjacentHTML('beforebegin', '<button class="dk" data-panel="' + k + '"><svg class="ic"><use href="#i-' + k + '"/></svg><span>' + title + '</span></button>');
    if (App.home.builtin) App.home.builtin['rihla:' + k] = { l: title, ic: k, go: function () { App.panels.open(k); } };
  };
  M.page('yt', 'يوتيوب', '<div class="yt-bar"><input class="field" id="ytQ" type="text" placeholder="ابحث في يوتيوب أو الصق رابط"><button class="pill on" id="ytGo">بحث</button></div>' +
      '<div class="yt-chips" id="ytChips"></div><div id="ytList"></div>' +
      '<div id="ytNow" hidden><div id="ytBox"></div><div id="ytBar"><b id="ytT"></b><div class="acts"><button data-y="big"></button><button data-y="next">التالي</button>' +
      '<button data-y="ear"></button><button data-y="off">إيقاف</button></div><button class="ghost" data-y="site">ما اشتغل؟</button></div></div>');
  M.page('tv', 'التلفزيون', '<div id="tvBox"><video id="tvV" preload="none" poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video>' +
      '<div id="tvMsg" class="tv-msg">اختر قناة من القائمة</div><div class="tv-bar"><b id="tvName"></b><button class="mini-b" id="tvFull">ملء الشاشة</button>' +
      '<button class="mini-b" id="tvExt">مشغّل آخر</button><button class="mini-b" id="tvStop">إيقاف</button></div></div>' +
      '<div class="tv-tabs"><button data-tab="free" class="on">المجانية</button><button data-tab="sub">اشتراكي</button><button data-tab="fav">المفضلة</button></div>' +
      '<div class="tv-tools"><select id="tvGrp"></select><input id="tvQ" type="text" placeholder="بحث عن قناة"></div><div id="tvList"></div>');

  function after() {
    // the back key: out of full screen, then the video, then the page
    var was = window.onBackKey;
    window.onBackKey = function () { if (now && $('prayerAlert').classList.contains('hidden') && L[now] && L[now].back && L[now].back()) return; was(); };
    // the video lies over the whole page. The call to prayer: it waits behind it; any other message: it steps aside, still heard
    if (!window.MutationObserver) return;
    new MutationObserver(function () { if (playing()) L.yt.cover(!$('prayerAlert').classList.contains('hidden')); })
      .observe($('prayerAlert'), { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(function () {
      var b = !$('reminder').classList.contains('hidden');
      if (b !== busy) { busy = b; if (playing()) spot(); }
    }).observe($('reminder'), { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(after, 0); }); else setTimeout(after, 0);
})();
