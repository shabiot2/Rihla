/* care.js — «سيارتي»: the car's own page. A GPS odometer (the dashboard reading plus the distance driven since),
   vehicle care by kilometres, days or expiry date (oil, tyres, service, wash, inspection, registration, insurance,
   licence), the fuel log and the tyres. What is due shows on the home screen's smart card. */
(function () {
  'use strict';
  var CR = App.care = {};

  // ---------- odometer (dashboard reading + GPS distance since) ----------
  var odoMeters = App.store.get('odoMeters', 0), odoDirty = false;
  App.on('moved', function (m) { odoMeters += m; odoDirty = true; });
  setInterval(function () { if (odoDirty) { odoDirty = false; App.store.set('odoMeters', odoMeters); } }, 20000);
  CR.odo = function () {
    var o = App.settings.odo;
    return o && o.base != null ? o.base + (odoMeters - o.at) / 1000 : null;
  };
  CR.setOdo = function (km) { App.settings.odo = { base: km, at: odoMeters }; App.saveSettings(); };
  CR.gpsKm = function () { return odoMeters / 1000; };

  // ---------- vehicle care ----------
  var MAINT = [
    { id: 'oil', n: 'تغيير الزيت', ic: 'drop', type: 'km', every: 5000, opts: [3000, 5000, 7500, 10000, 15000] },
    { id: 'tires', n: 'تدوير الإطارات والترصيص', ic: 'tire', type: 'km', every: 10000, opts: [5000, 10000, 15000, 20000] },
    { id: 'service', n: 'الصيانة الدورية', ic: 'wrench', type: 'km', every: 20000, opts: [10000, 15000, 20000, 30000, 40000] },
    { id: 'wash', n: 'غسيل السيارة', ic: 'wash', type: 'days', every: 7, opts: [3, 5, 7, 10, 14, 30] },
    { id: 'inspection', n: 'الفحص الفني الدوري', ic: 'shield', type: 'date' },
    { id: 'registration', n: 'رخصة سير المركبة (الاستمارة)', ic: 'doc', type: 'date' },
    { id: 'insurance', n: 'تأمين المركبة', ic: 'shield', type: 'date' },
    { id: 'license', n: 'رخصة القيادة', ic: 'id', type: 'date' }
  ];
  function mstate(id) { var m = App.settings.maint || {}; return m[id] || {}; }
  function mset(id, v) {
    var m = App.settings.maint || {};
    m[id] = v;
    App.settings.maint = m;
    App.saveSettings();
  }
  function fmtKm(k) { return App.d(Math.round(k).toLocaleString('en-US')) + ' كم'; }
  function daysTo(dateStr) {
    var p = String(dateStr || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]), n = new Date();
    n = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    return Math.round((d - n) / 86400000);
  }
  function status(it) {
    var s = mstate(it.id), every = s.every || it.every;
    if (it.type === 'km') {
      var odo = CR.odo();
      if (odo == null || s.last == null) return { st: 'unset', txt: odo == null ? 'سجّل قراءة العدّاد أولاً' : 'اضغط لتسجيل آخر مرة', pct: 0 };
      var left = s.last + every - odo, pct = Math.max(0, Math.min(1, (odo - s.last) / every));
      return { st: left <= 0 ? 'due' : left < Math.max(500, every * 0.1) ? 'soon' : 'ok', pct: pct,
        txt: left <= 0 ? 'مستحق الآن (تجاوز ' + fmtKm(-left) + ')' : 'باقي ' + fmtKm(left) + ' • كل ' + fmtKm(every) };
    }
    if (it.type === 'days') {
      if (!s.last) return { st: 'unset', txt: 'اضغط لتسجيل آخر مرة', pct: 0 };
      var since = (Date.now() - s.last) / 86400000, l = every - since;
      return { st: l <= 0 ? 'due' : l < 2 ? 'soon' : 'ok', pct: Math.min(1, since / every),
        txt: l <= 0 ? 'حان وقتها' : 'باقي ' + App.d(Math.ceil(l)) + ' يوم • كل ' + App.d(every) + ' أيام' };
    }
    var dd = daysTo(s.due);
    if (dd == null) return { st: 'unset', txt: 'اضغط لإدخال تاريخ الانتهاء', pct: 0 };
    return { st: dd < 0 ? 'due' : dd <= 30 ? 'soon' : 'ok', pct: dd < 0 ? 1 : Math.max(0, 1 - dd / 365),
      txt: dd < 0 ? 'منتهية منذ ' + App.d(-dd) + ' يوم' : dd === 0 ? 'تنتهي اليوم' : 'تنتهي بعد ' + App.d(dd) + ' يوم (' + App.d(s.due) + ')' };
  }
  CR.maintDue = function () {
    return MAINT.map(function (it) { return { it: it, s: status(it) }; }).filter(function (x) { return x.s.st === 'due' || x.s.st === 'soon'; });
  };

  function editMaint(it) {
    App.panels.push(it.n, function (body) {
      var s = mstate(it.id), odo = CR.odo(), html = '<div class="big-status on">' + App.icon(it.ic) + '<div class="txt"><b>' + it.n + '</b><small>' + status(it).txt + '</small></div></div>';
      if (it.type === 'km') {
        html += '<div class="set-row"><div class="txt"><b>آخر مرة عند قراءة العدّاد</b><small>بالكيلومتر</small></div><input class="field num" type="number" inputmode="numeric" id="mLast" value="' +
          (s.last != null ? Math.round(s.last) : (odo != null ? Math.round(odo) : '')) + '"></div>' +
          '<div class="set-row"><div class="txt"><b>التكرار</b></div><div class="seg" id="mEvery">' + it.opts.map(function (o) {
            return '<button data-v="' + o + '"' + ((s.every || it.every) === o ? ' class="on"' : '') + '>' + App.d(o / 1000) + ' ألف</button>';
          }).join('') + '</div></div>' +
          '<div class="btn-row"><button class="btn ok" id="mNow">' + App.icon('check') + 'تم الآن' + (odo != null ? ' (' + fmtKm(odo) + ')' : '') + '</button>' +
          '<button class="btn primary" id="mSave">' + App.icon('check') + 'حفظ</button></div>';
      } else if (it.type === 'days') {
        html += '<div class="set-row"><div class="txt"><b>التكرار</b></div><div class="seg" id="mEvery">' + it.opts.map(function (o) {
          return '<button data-v="' + o + '"' + ((s.every || it.every) === o ? ' class="on"' : '') + '>' + App.d(o) + ' أيام</button>';
        }).join('') + '</div></div><div class="btn-row"><button class="btn ok" id="mNow">' + App.icon('check') + 'تمت اليوم</button></div>';
      } else {
        html += '<div class="set-row"><div class="txt"><b>تاريخ الانتهاء</b><small>بالميلادي — سيصلك تنبيه قبل ٣٠ يوماً</small></div><input class="field" type="date" id="mDue" value="' + (s.due || '') + '"></div>' +
          '<div class="btn-row"><button class="btn primary" id="mSave">' + App.icon('check') + 'حفظ</button></div>';
      }
      body.innerHTML = html;
      var every = s.every || it.every;
      body.querySelectorAll('#mEvery [data-v]').forEach(function (b) {
        b.onclick = function () {
          every = +b.dataset.v;
          body.querySelectorAll('#mEvery [data-v]').forEach(function (x) { x.classList.toggle('on', x === b); });
          var cur = mstate(it.id); cur.every = every; mset(it.id, cur);
        };
      });
      if (App.$('mNow')) App.$('mNow').onclick = function () {
        if (it.type === 'km') {
          if (CR.odo() == null) { App.toast('سجّل قراءة عدّاد السيارة أولاً من «سيارتي»'); return; }
          mset(it.id, { last: CR.odo(), every: every });
        } else mset(it.id, { last: Date.now(), every: every });
        App.toast('تم التسجيل ✓');
        App.panels.back();
      };
      if (App.$('mSave')) App.$('mSave').onclick = function () {
        if (it.type === 'km') {
          var v = parseFloat(App.$('mLast').value);
          if (!isFinite(v)) { App.toast('اكتب قراءة العدّاد'); return; }
          mset(it.id, { last: v, every: every });
        } else mset(it.id, { due: App.$('mDue').value });
        App.toast('تم الحفظ ✓');
        App.panels.back();
      };
    });
  }

  function maintHtml() {
    return MAINT.map(function (it) {
      var s = status(it);
      return '<button class="maint ' + s.st + '" data-m="' + it.id + '">' + App.icon(it.ic, 'lead') + '<span class="txt"><b>' + it.n + '</b><small>' + s.txt +
        '</small><span class="bar"><i style="width:' + Math.round(s.pct * 100) + '%"></i></span></span><span class="st">' +
        ({ ok: 'ممتاز', soon: 'قريباً', due: 'مستحق', unset: '' })[s.st] + '</span></button>';
    }).join('');
  }
  function bindMaint(root) {
    root.querySelectorAll('[data-m]').forEach(function (b) {
      b.onclick = function () { editMaint(MAINT.filter(function (x) { return x.id === b.dataset.m; })[0]); };
    });
  }

  function tireRow() {
    return '<button class="maint ok" id="cTires">' + App.icon('tire', 'lead') + '<span class="txt"><b>ضغط الإطارات</b><small>' +
      'يفتح صفحة الإطارات في الشاشة — ضغطة طويلة تختار التطبيق</small></span><span class="st">افتح</span></button>';
  }

  function tripsRow() {
    var n = (App.store.get('trips', []) || []).length;
    return '<button class="maint ok" id="cTrips">' + App.icon('route', 'lead') + '<span class="txt"><b>رحلاتي</b><small>' +
      (n ? 'آخر ' + App.d(n) + ' مشوار: المسافة والوقت والسرعة' : 'كل مشوار ينحفظ لحاله من GPS') + '</small></span><span class="st">افتح</span></button>';
  }
  function fuelRow() {
    var o = App.fuel ? App.fuel.stats() : { month: 0 };
    return '<button class="maint ok" id="cFuel">' + App.icon('fuel', 'lead') + '<span class="txt"><b>دفتر البنزين</b><small>' + (o.month ? 'صرفت هالشهر ' + App.d(Math.round(o.month)) + ' ريال' + (o.kml ? '، وتمشي ' + App.d(o.kml.toFixed(1)) + ' كم باللتر' : '') : 'سجّل تعبئاتك واعرف كم تصرف') + '</small></span><span class="st">افتح</span></button>';
  }

  // ---------- "My car" panel ----------
  function renderCar(body) {
    var C = App.car, odo = CR.odo();
    body.innerHTML = '<div class="car-hero">' + C.badge('bl-hero') + '<div class="txt"><b>' + App.esc(C.title()) + '</b><small>' + App.esc(C.subtitle()) + '</small>' +
      '<span class="odo"><b class="num">' + (odo != null ? pad6(Math.round(odo)) : '------') + '</b><span>كم</span></span>' +
      '<small style="margin-top:.6vmin">' + (odo != null ? 'العدّاد يتحدّث تلقائياً من GPS' : 'قطعت ' + App.d(CR.gpsKm().toFixed(1)) + ' كم منذ التثبيت — سجّل قراءة عدّاد سيارتك') + '</small></div></div>' +
      '<div class="btn-row" style="margin-bottom:1.4vmin"><button class="btn primary" id="cOdo">' + App.icon('gauge') + 'تسجيل قراءة العدّاد</button>' +
      '<button class="btn" id="cEdit">' + App.icon('edit') + 'تعديل بيانات السيارة</button></div>' +
      '<div class="sec"><div class="sec-title">العناية بالسيارة</div>' + tripsRow() + fuelRow() + tireRow() + maintHtml() + '</div>';
    bindMaint(body);
    App.$('cFuel').onclick = function () { App.panels.push('دفتر البنزين', App.fuel.render); };
    App.$('cTrips').onclick = function () { App.panels.push('رحلاتي', App.trips.render); };
    App.$('cTires').onclick = function () { App.tires.open(false); };
    App.$('cTires').oncontextmenu = function (e) { e.preventDefault(); App.tires.open(true); };
    App.$('cEdit').onclick = function () {
      App.panels.push('بيانات السيارة', function (b2) { b2.innerHTML = C.editor(); C.bindEditor(b2); });
    };
    App.$('cOdo').onclick = function () {
      App.panels.push('قراءة العدّاد', function (b2) {
        b2.innerHTML = '<div class="note" style="margin-bottom:1.4vmin">اكتب الرقم الظاهر في عدّاد المسافة بطبلون السيارة. بعدها يضيف التطبيق المسافة المقطوعة تلقائياً من GPS ويذكّرك بالزيت والصيانة.</div>' +
          '<div class="set-row"><div class="txt"><b>قراءة العدّاد الحالية</b><small>بالكيلومتر</small></div><input class="field num" type="number" inputmode="numeric" id="oVal" value="' +
          (CR.odo() != null ? Math.round(CR.odo()) : '') + '"></div><div class="btn-row"><button class="btn primary" id="oSave">' + App.icon('check') + 'حفظ</button></div>';
        App.$('oSave').onclick = function () {
          var v = parseFloat(App.$('oVal').value);
          if (!isFinite(v) || v < 0) { App.toast('اكتب رقماً صحيحاً'); return; }
          CR.setOdo(v);
          App.toast('تم حفظ قراءة العدّاد ✓');
          App.panels.back();
        };
      });
    };
  }
  function pad6(n) { var s = String(n); while (s.length < 6) s = '0' + s; return s; }
  App.panelDefs = App.panelDefs || {};
  App.panelDefs.car = { title: 'سيارتي', render: renderCar };
})();
