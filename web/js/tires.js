/* tires.js — «الإطارات». The tyre pressures live in the head unit's own page (the TPMS reader feeds it), so رحلة
   just opens that page: the one chosen before, else the screen's TPMS entry, else the known reglink page, else the
   only app that looks like it. When none is clear, a short list asks once and the choice is kept.
   Written for «رحلة» by أبو دانة للبرمجة. */
(function () {
  'use strict';
  var T = App.tires = {};
  var WORDS = /tpms|tyre|tire|胎压|ضغط|إطار|اطار|كفر/i;
  var LOOKS = /tpms|tyre|tire|canbus|can ?bus|carinfo|car ?info|vehicle|serviceui|معلومات السيارة|ضغط|إطار|كفر|胎压/i;
  // where reglink/yunovo screens keep their TPMS page (seen inside com.reglink.apps.serviceui)
  var KNOWN = ['com.reglink.apps.serviceui/com.reglink.apps.serviceui.TpmsActivity',
               'com.reglink.apps.serviceui/com.reglink.apps.serviceui.tpms.TpmsActivity',
               'com.reglink.apps.serviceui/com.reglink.apps.serviceui.activity.TpmsActivity',
               'com.reglink.apps.serviceui/com.reglink.apps.serviceui.ui.TpmsActivity'];

  function go(target) {                           // a component «pkg/class» or a package
    return App.Native.call(target.indexOf('/') > 0 ? 'start' : 'launch', target) === '1';
  }
  function keep(target) { if (App.settings.tpmsApp !== target) { App.settings.tpmsApp = target; App.saveSettings(); } }

  T.open = function (choose) {
    if (!App.Native.has) { App.toast('صفحة الإطارات تفتح من شاشة السيارة نفسها', 3200); return; }
    if (!choose) {
      var s = App.settings.tpmsApp;
      if (s && go(s)) return;
      App.system.apps();
      var e = (App.system.launchers || []).filter(function (a) { return a.c && WORDS.test(String(a.l)); })[0];
      if (e && go(e.p + '/' + e.c)) { keep(e.p + '/' + e.c); return; }
      for (var i = 0; i < KNOWN.length; i++) if (go(KNOWN[i])) { keep(KNOWN[i]); return; }
      var like = App.system.apps().filter(function (a) { return WORDS.test(a.p) || WORDS.test(String(a.l)); });
      if (like.length === 1 && go(like[0].p)) { keep(like[0].p); return; }
    }
    pick();
  };
  T.openSensors = T.open;

  function pick() {                               // once: which app shows the tyres
    var all = App.system.apps(), s = App.settings.tpmsApp || '';
    var first = all.filter(function (a) { return LOOKS.test(a.p) || LOOKS.test(String(a.l)); });
    var rest = all.filter(function (a) { return first.indexOf(a) < 0; });
    App.panels.push('صفحة الإطارات', function (body) {
      body.innerHTML = '<div class="note" style="margin-bottom:1.2vmin">اختر التطبيق اللي يعرض ضغط الإطارات في شاشتك. تختاره مرة وحدة، وبعدها زر الإطارات يفتحه على طول.</div>' +
        '<div class="search-input">' + App.icon('search') + '<input id="tpFilter" placeholder="ابحث في تطبيقات الشاشة…"></div>' +
        '<div id="tpList">' + first.concat(rest).map(function (a) {
          return '<button class="row" data-p="' + App.esc(a.p) + '" data-l="' + App.esc(String(a.l).toLowerCase()) + '"><span data-icon="' + App.esc(a.p) +
            '" class="lead-ic"><span class="ph">' + App.esc(String(a.l).charAt(0)) + '</span></span><span class="txt"><b>' + App.esc(a.l) +
            '</b><small>' + App.esc(a.p) + '</small></span>' + (s.split('/')[0] === a.p ? '<span class="side">' + App.icon('check') + '</span>' : '') + '</button>';
        }).join('') + '</div>';
      body.querySelectorAll('[data-p]').forEach(function (b) {
        b.onclick = function () { keep(b.dataset.p); App.panels.back(); App.system.launch(b.dataset.p, App.system.label(b.dataset.p)); };
      });
      App.$('tpFilter').oninput = function () {
        var q = this.value.trim().toLowerCase();
        body.querySelectorAll('[data-p]').forEach(function (x) { x.style.display = !q || x.dataset.l.indexOf(q) >= 0 || x.dataset.p.indexOf(q) >= 0 ? '' : 'none'; });
      };
      App.system.lazyIcons(body);
    });
  }

  T.init = function () {
    document.querySelectorAll('[data-tires]').forEach(function (b) {
      b.onclick = function () { if (b._long) { b._long = false; return; } T.open(false); };
      // a long press chooses again
      b.addEventListener('pointerdown', function () { clearTimeout(b._t); b._t = setTimeout(function () { b._long = true; T.open(true); }, 900); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { b.addEventListener(ev, function () { clearTimeout(b._t); }); });
    });
  };
})();
