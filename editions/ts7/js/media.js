/* media.js — what this edition of رحلة has of its own besides the modes: YouTube and the TV as pages (the very pages of
   رحلة لايت, js/yt.js and js/tv.js, with the picture beside the list), no CarPlay, opening by itself when the car starts,
   the way led by رحلة's own map, and Tabuk until the GPS says where the car is. */
(function () {
  'use strict';
  var L = window.L, $ = App.$, park = null, pages = {}, now = null;
  if (!App.store.get('prayLoc', null)) { App.prayer.loc = { lat: 28.3835, lon: 36.5662, city: 'تبوك' }; App.store.set('prayLoc', App.prayer.loc); }
  App.store.set('askCode', new Date().toDateString()); App.codeLast = true;     // the owner's activation code is not asked of him
  App.car.defaults.brand = 'أخرى'; App.car.defaults.model = 'سيارتي';          // until he says which car
  if (!App.settings.ownNav) { App.settings.ownNav = 1; App.settings.navApp = 'rihla'; App.store.set('settings', App.settings); }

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

  // ---------- the two pages wait outside the sheet, so a list stays as it was left ----------
  var HTML = {
    yt: '<div class="yt-bar"><input class="field" id="ytQ" type="text" placeholder="ابحث في يوتيوب أو الصق رابط"><button class="pill on" id="ytGo">بحث</button></div>' +
      '<div class="yt-chips" id="ytChips"></div><div id="ytList"></div>' +
      '<div id="ytNow" hidden><div id="ytBox"></div><div id="ytBar"><b id="ytT"></b><div class="acts"><button data-y="big"></button><button data-y="next">التالي</button>' +
      '<button data-y="off">إيقاف</button></div><button class="ghost" data-y="site">ما اشتغل؟ افتحه من موقع يوتيوب</button></div></div>',
    tv: '<div id="tvBox"><video id="tvV" preload="none" poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video>' +
      '<div id="tvMsg" class="tv-msg">اختر قناة من القائمة</div><div class="tv-bar"><b id="tvName"></b><button class="mini-b" id="tvFull">ملء الشاشة</button>' +
      '<button class="mini-b" id="tvExt">مشغّل آخر</button><button class="mini-b" id="tvStop">إيقاف</button></div></div>' +
      '<div class="tv-tabs"><button data-tab="free" class="on">المجانية</button><button data-tab="sub">اشتراكي</button><button data-tab="fav">المفضلة</button></div>' +
      '<div class="tv-tools"><select id="tvGrp"></select><input id="tvQ" type="text" placeholder="بحث عن قناة"></div><div id="tvList"></div>'
  };
  L.wide = function () { return true; };
  Object.defineProperty(L.S, 'full', { get: function () { return !!App.settings.full; } });
  L.radioStop = function () {
    if (App.radio && App.radio.cur) App.radio.stop();
    if (App.stories && App.stories.pause) App.stories.pause(true);
  };
  function leave() {
    if (!now) return;
    var k = now; now = null;
    park.appendChild(pages[k]);                     // back in the document first: its script looks its parts up there
    L[k].close();
  }
  function mount(body, k) {
    if (now && now !== k) leave();
    if (!park) { park = document.createElement('div'); park.className = 'om-park2'; document.body.appendChild(park); }
    if (!pages[k]) { var el = pages[k] = document.createElement('div'); el.id = k + 'Scr'; el.className = 'screen'; el.innerHTML = HTML[k]; }
    body.appendChild(pages[k]);
    now = k;
    if (L[k]) { L[k].open(); return; }
    L.script('js/' + k + '.js', function (bad) { if (bad) App.toast('ما انفتحت الصفحة'); else if (now === k) L[k].open(); });
  }
  App.panelDefs.yt = { title: 'يوتيوب', render: function (b) { mount(b, 'yt'); } };
  App.panelDefs.tv = { title: 'التلفزيون', render: function (b) { mount(b, 'tv'); } };
  App.on('panel', function (n) { if (now && n !== now) leave(); });

  // ---------- no CarPlay: its places go to YouTube and the TV ----------
  function btn(k, t) { return '<button class="dk" data-panel="' + k + '"><svg class="ic"><use href="#i-' + k + '"/></svg><span>' + t + '</span></button>'; }
  $('dkCp').insertAdjacentHTML('beforebegin', btn('yt', 'يوتيوب') + btn('tv', 'التلفزيون'));
  $('dkCp').parentNode.removeChild($('dkCp'));
  if (App.home.builtin) {
    delete App.home.builtin['rihla:carplay'];
    App.home.builtin['rihla:yt'] = { l: 'يوتيوب', ic: 'yt', go: function () { App.panels.open('yt'); } };
    App.home.builtin['rihla:tv'] = { l: 'التلفزيون', ic: 'tv', go: function () { App.panels.open('tv'); } };
  }
  var set = App.panelDefs.settings, render = set.render;
  set.render = function (body) {
    render(body);
    var s = App.settings, i, all = body.querySelectorAll('.sec');
    for (i = 0; i < all.length; i++) {
      var t = all[i].querySelector('.sec-title').textContent;
      if (t === 'CarPlay') { all[i].parentNode.removeChild(all[i]); continue; }
      if (t !== 'العرض') continue;
      var d = document.createElement('div'), sdk = App.android.sdk || 0;
      d.innerHTML = '<div class="set-row"><div class="txt"><b>صوت الأوضاع</b><small>أول ما يفتح البرنامج، وكل ما غيّرت الوضع من فوق</small></div><button class="switch' + (s.tbSound !== false ? ' on' : '') + '" id="sTb"></button>' +
        '<button class="btn" id="sTbGo" style="margin-right:.8rem">' + App.icon('play') + 'شغّله</button></div>' +
        (sdk && sdk >= 29 ? '' : '<div class="set-row"><div class="txt"><b>يفتح مع تشغيل السيارة</b><small>البرنامج يطلع لحاله أول ما تشتغل الشاشة</small></div><button class="switch' + (s.boot ? ' on' : '') + '" id="sBoot"></button></div>');
      while (d.firstChild) all[i].appendChild(d.firstChild);
      $('sTb').onclick = function () { s.tbSound = s.tbSound === false; this.classList.toggle('on', s.tbSound); App.saveSettings(); };
      $('sTbGo').onclick = function () { App.panels.close(); if (!App.turbine.KIT[App.theme.key]) App.modes.set('sport'); else setTimeout(function () { App.turbine.ignite(); }, 350); };
      if ($('sBoot')) $('sBoot').onclick = function () { s.boot = !s.boot; this.classList.toggle('on', s.boot); App.saveSettings(); App.Native.call('cam', 'open|' + (s.boot ? 1 : 0)); };
    }
  };

  function after() {
    // the CarPlay card of the other looks becomes YouTube's
    var c = $('wCarplay'), n = c.cloneNode(false);
    n.innerHTML = '<span class="cp-glyph">' + App.icon('yt') + '</span><span class="cp-txt"><b>يوتيوب</b><small>شاهد وأنت في رحلة</small></span><span class="cp-go">' + App.icon('back') + '</span><small id="cpSub" class="hidden"></small>';
    n.onclick = function () { App.panels.open('yt'); };
    c.parentNode.replaceChild(n, c);
    // the back key: out of full screen, then the video, then the page
    var was = window.onBackKey;
    window.onBackKey = function () { if (now && $('prayerAlert').classList.contains('hidden') && L[now] && L[now].back && L[now].back()) return; was(); };
    // the call to prayer comes over the whole screen: the video waits behind it
    if (window.MutationObserver) new MutationObserver(function () {
      if (now === 'yt' && L.yt) L.yt.cover(!$('prayerAlert').classList.contains('hidden'));
    }).observe($('prayerAlert'), { attributes: true, attributeFilter: ['class'] });
    App.modes.start(); App.turbine.start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(after, 0); }); else setTimeout(after, 0);
})();
