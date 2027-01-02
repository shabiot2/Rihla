/* ts7.js — what this edition of رحلة has of its own: it lives in the four modes, the TV is a page of it (js/tv.js of رحلة
   لايت, beside YouTube), no CarPlay, opening by itself when the car starts, the way led by رحلة's own map, and Tabuk until
   the GPS says where the car is. */
(function () {
  'use strict';
  var L = window.L, $ = App.$;
  if (!App.store.get('prayLoc', null)) { App.prayer.loc = { lat: 28.3835, lon: 36.5662, city: 'تبوك' }; App.store.set('prayLoc', App.prayer.loc); }
  App.store.set('askCode', new Date().toDateString()); App.codeLast = true;     // the owner's activation code is not asked of him
  // it opens in «رياضي» and lives in the four modes; the looks made around the photos of another family are not in it
  App.modes.only = true;
  (function () {
    var o = App.theme.ORDER, b = $('mdBar').firstChild;
    ['girls', 'glass'].forEach(function (k) { var i = o.indexOf(k); if (i >= 0) o.splice(i, 1); });
    o.splice(o.indexOf('qumra'), 1); o.splice(4, 0, 'qumra');
    b.parentNode.removeChild(b);
    if (!App.settings.modesV) { App.settings.modesV = 1; App.settings.theme = 'sport'; App.store.set('settings', App.settings); }
  })();
  App.car.defaults.brand = 'أخرى'; App.car.defaults.model = 'سيارتي';          // until he says which car
  if (!App.settings.ownNav) { App.settings.ownNav = 1; App.settings.navApp = 'rihla'; App.store.set('settings', App.settings); }

  // ---------- the TV beside YouTube, and no CarPlay ----------
  Object.defineProperty(L.S, 'full', { get: function () { return !!App.settings.full; } });
  App.media.page('tv', 'التلفزيون', '<div id="tvBox"><video id="tvV" preload="none" poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video>' +
      '<div id="tvMsg" class="tv-msg">اختر قناة من القائمة</div><div class="tv-bar"><b id="tvName"></b><button class="mini-b" id="tvFull">ملء الشاشة</button>' +
      '<button class="mini-b" id="tvExt">مشغّل آخر</button><button class="mini-b" id="tvStop">إيقاف</button></div></div>' +
      '<div class="tv-tabs"><button data-tab="free" class="on">المجانية</button><button data-tab="sub">اشتراكي</button><button data-tab="fav">المفضلة</button></div>' +
      '<div class="tv-tools"><select id="tvGrp"></select><input id="tvQ" type="text" placeholder="بحث عن قناة"></div><div id="tvList"></div>');
  $('dkCp').parentNode.removeChild($('dkCp'));
  if (App.home.builtin) delete App.home.builtin['rihla:carplay'];
  var set = App.panelDefs.settings, render = set.render;
  set.render = function (body) {
    render(body);
    var s = App.settings, i, all = body.querySelectorAll('.sec');
    for (i = 0; i < all.length; i++) {
      var t = all[i].querySelector('.sec-title').textContent;
      if (t === 'CarPlay') { all[i].parentNode.removeChild(all[i]); continue; }
      if (t !== 'العرض') continue;
      var d = document.createElement('div'), sdk = App.android.sdk || 0;
      d.innerHTML = (sdk && sdk >= 29 ? '' : '<div class="set-row"><div class="txt"><b>يفتح مع تشغيل السيارة</b><small>البرنامج يطلع لحاله أول ما تشتغل الشاشة</small></div><button class="switch' + (s.boot ? ' on' : '') + '" id="sBoot"></button></div>');
      while (d.firstChild) all[i].appendChild(d.firstChild);
      if ($('sBoot')) $('sBoot').onclick = function () { s.boot = !s.boot; this.classList.toggle('on', s.boot); App.saveSettings(); App.Native.call('cam', 'open|' + (s.boot ? 1 : 0)); };
    }
  };

  function after() {
    // the CarPlay card of the other looks becomes YouTube's
    var c = $('wCarplay'), n = c.cloneNode(false);
    n.innerHTML = '<span class="cp-glyph">' + App.icon('yt') + '</span><span class="cp-txt"><b>يوتيوب</b><small>شاهد وأنت في رحلة</small></span><span class="cp-go">' + App.icon('back') + '</span><small id="cpSub" class="hidden"></small>';
    n.onclick = function () { App.panels.open('yt'); };
    c.parentNode.replaceChild(n, c);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(after, 0); }); else setTimeout(after, 0);
})();
