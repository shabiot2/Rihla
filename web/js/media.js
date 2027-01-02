/* media.js — YouTube inside رحلة: the very page of رحلة لايت (js/yt.js) as a page of the app, the video on the left half
   and the list beside it. App.media.page adds another page of the kind (editions/ts7: the TV, js/tv.js). */
(function () {
  'use strict';
  var L = window.L, $ = App.$, park = null, pages = {}, now = null, HTML = {}, M = App.media = {};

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
    if (App.stories && App.stories.pause) App.stories.pause(true);
  };
  function leave() {
    if (!now) return;
    var k = now; now = null;
    park.appendChild(pages[k]);                     // back in the document first: its script looks its parts up there
    if (L[k]) L[k].close();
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
  App.on('panel', function (n) { if (now && n !== now) leave(); });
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
      '<button data-y="off">إيقاف</button></div><button class="ghost" data-y="site">ما اشتغل؟ افتحه من الموقع</button></div></div>');

  function after() {
    // the back key: out of full screen, then the video, then the page
    var was = window.onBackKey;
    window.onBackKey = function () { if (now && $('prayerAlert').classList.contains('hidden') && L[now] && L[now].back && L[now].back()) return; was(); };
    // the call to prayer comes over the whole screen: the video waits behind it
    if (window.MutationObserver) new MutationObserver(function () {
      if (now === 'yt' && L.yt) L.yt.cover(!$('prayerAlert').classList.contains('hidden'));
    }).observe($('prayerAlert'), { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(after, 0); }); else setTimeout(after, 0);
})();
