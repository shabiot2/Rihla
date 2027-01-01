/* fuel.js — دفتر البنزين: one touch at the pump keeps the amount, and the app works out the rest from the distance it
   already measures: kilometres a litre, what a kilometre costs, what the month has cost so far. */
(function () {
  'use strict';
  var F = App.fuel = {}, KEEP = 120;
  var PRICE = { 91: 2.18, 95: 2.33 };                 // Aramco's pump prices, the same in January 2027; editable on the page
  function list() { return App.store.get('fuel', []) || []; }
  function price(g) { var p = App.settings.fuelPrice || {}; return +p[g] || PRICE[g]; }
  function sar(x) { return App.d(x < 10 ? x.toFixed(2) : String(Math.round(x))); }
  // between the first fill kept and the last: the litres that went in after the first carried the car that distance
  F.stats = function () {
    var l = list(), d = new Date(), m0 = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), o = { month: 0, n: 0, kml: 0, cost: 0 };
    l.forEach(function (x) { if (x.t >= m0) { o.month += x.s; o.n++; } });
    if (l.length > 1) {
      var km = l[0].k - l[l.length - 1].k, lit = 0, s = 0;
      for (var i = 0; i < l.length - 1; i++) { lit += l[i].l; s += l[i].s; }
      if (km > 20 && lit > 1) { o.kml = km / lit; o.cost = s / km; }
    }
    return o;
  };
  function add(s, g) {
    var l = list();
    l.unshift({ t: Date.now(), s: s, g: g, l: Math.round(s / price(g) * 100) / 100, k: Math.round(App.care.gpsKm() * 10) / 10 });
    App.store.set('fuel', l.slice(0, KEEP));
    App.toast('انحفظت: ' + App.d(s) + ' ريال، ' + App.d((s / price(g)).toFixed(1)) + ' لتر');
  }
  function stat(label, v, unit) { return '<div class="tr-stat"><small>' + label + '</small><b>' + v + '</b><span>' + unit + '</span></div>'; }
  F.render = function (body) {
    var o = F.stats(), g = App.settings.fuelType || 91, l = list();
    body.innerHTML = '<div class="tr-stats">' + stat('هالشهر', o.month ? sar(o.month) : '0', o.n ? 'ريال، ' + (o.n === 1 ? 'تعبئة' : o.n === 2 ? 'تعبئتين' : App.d(o.n) + (o.n < 11 ? ' تعبئات' : ' تعبئة')) : 'ريال') +
      stat('الاستهلاك', o.kml ? App.d(o.kml.toFixed(1)) : '—', o.kml ? 'كم في اللتر' : 'يطلع بعد ثاني تعبئة') + stat('الكيلو يكلّفك', o.cost ? App.d(Math.round(o.cost * 100)) : '—', 'هللة') + '</div>' +
      '<div class="sec"><div class="sec-title"><span>كم عبّيت؟</span><div class="seg" id="fG">' + [91, 95].map(function (x) { return '<button data-v="' + x + '"' + (x === g ? ' class="on"' : '') + '>' + App.d(x) + '</button>'; }).join('') + '</div></div>' +
      '<div class="fuel-go">' + [30, 50, 80, 100, 120].map(function (x) { return '<button class="btn" data-s="' + x + '"><b class="num">' + App.d(x) + '</b> ريال</button>'; }).join('') + '</div>' +
      '<div class="set-row"><div class="txt"><b>مبلغ ثاني</b><small>بالريال</small></div><input class="field num" type="number" inputmode="decimal" id="fS"><button class="btn primary" id="fAdd" style="margin-right:.8rem">' + App.icon('plus') + 'أضف</button></div>' +
      '<div class="set-row"><div class="txt"><b>سعر اللتر</b><small>بنزين ' + App.d(g) + ' بالريال، عدّله إذا تغيّر</small></div><input class="field num" type="number" step="0.01" inputmode="decimal" id="fP" value="' + price(g) + '"></div></div>' +
      '<div class="sec"><div class="sec-title">التعبئات</div>' + (l.length ? l.slice(0, 30).map(function (x, i) {
        var d = new Date(x.t), km = l[i + 1] ? x.k - l[i + 1].k : 0;
        return '<div class="tr-row"><span class="tr-ic">' + App.icon('fuel') + '</span><div class="txt"><b>' + App.d(d.getDate() + '/' + (d.getMonth() + 1)) + ' ' + App.hmFull(d) + '</b><small>' + App.d(x.l.toFixed(1)) + ' لتر بنزين ' + App.d(x.g) +
          (km > 1 ? '، مشيت قبلها ' + App.d(Math.round(km)) + ' كم' : '') + '</small></div><div class="tr-km"><b>' + sar(x.s) + ' ريال</b></div><button class="round small" data-del="' + i + '" aria-label="حذف">' + App.icon('trash') + '</button></div>';
      }).join('') : '<div class="empty">سجّل أول تعبئة، ورحلة تحسب الباقي من المسافة اللي تمشيها</div>') + '</div>';
    body.querySelectorAll('#fG [data-v]').forEach(function (b) { b.onclick = function () { App.settings.fuelType = +b.dataset.v; App.saveSettings(); App.panels.refresh(); }; });
    body.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { add(+b.dataset.s, g); App.panels.refresh(); }; });
    body.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { var x = list(); x.splice(+b.dataset.del, 1); App.store.set('fuel', x); App.panels.refresh(); }; });
    App.$('fAdd').onclick = function () { var v = parseFloat(App.$('fS').value); if (!(v > 0 && v < 2000)) { App.toast('اكتب المبلغ بالريال'); return; } add(v, g); App.panels.refresh(); };
    App.$('fP').onchange = function () { var v = parseFloat(this.value); if (!(v > .2 && v < 20)) return; var p = App.settings.fuelPrice || {}; p[g] = v; App.settings.fuelPrice = p; App.saveSettings(); };
  };
  App.panelDefs = App.panelDefs || {};
  App.panelDefs.fuel = { title: 'دفتر البنزين', render: F.render };
})();
