/* trips.js — رحلاتي: every drive logs itself from the GPS, with no button to press. A drive starts when the car
   moves off, and ends after five minutes parked; it keeps the distance, the time on the road, the average and the
   top speed. When a drive ends a short summary shows (and stays on the smart card for a while), and a rest
   reminder speaks up after a long stretch behind the wheel. The log stays in this app's own storage only. */
(function () {
  'use strict';
  var T = App.trips = {};
  var START_KMH = 8, MOVING_KMH = 3, END_IDLE = 5 * 60000, RESUME = 10 * 60000, MIN_KM = 0.5, KEEP = 60;
  var REST_RESET = 10 * 60000, REST_AGAIN = 30 * 60000, SHOW_ENDED = 20 * 60000;
  var cur = null, drive = null, ended = null, lastFix = 0, lastSave = 0;

  function now() { return Date.now(); }
  function log() { return App.store.get('trips', []) || []; }
  function save(force) {
    var t = now();
    if (!force && t - lastSave < 15000) return;
    lastSave = t;
    App.store.set('trip.cur', cur);
    App.store.set('trip.drive', drive);
  }
  function km(x) { return App.d(x < 10 ? x.toFixed(1) : String(Math.round(x))) + ' كم'; }
  function avg(t) {
    var h = (t.mov > 60000 ? t.mov : t.t1 - t.t0) / 3600e3;
    return h > 0 ? Math.round(t.km / h) : 0;
  }
  function line(t) { return km(t.km) + ' في ' + App.durText(t.t1 - t.t0); }
  function speeds(t) { return 'متوسط ' + App.d(avg(t)) + ' كم/س • أعلى سرعة ' + App.d(Math.round(t.max)) + ' كم/س'; }

  // ---------- a drive ends: keep it if it was a real one, and say where it got to ----------
  function finish(quiet) {
    var c = cur;
    cur = null;
    save(true);
    if (!c || c.km < MIN_KM) return;
    var t = { t0: c.t0, t1: c.last, km: Math.round(c.km * 100) / 100, max: Math.round(c.max), mov: c.mov };
    var list = log();
    list.unshift(t);
    App.store.set('trips', list.slice(0, KEEP));
    if (quiet) return;
    ended = { t: t, at: now() };
    App.reminder.show({ icon: 'route', kind: 'رحلاتي', title: 'وصلت بالسلامة — ' + line(t), sub: speeds(t), timeout: 60000, chime: false,
      buttons: [['log', 'رحلاتي', 'route'], ['ok', 'تم', 'check']],
      onButton: function (k) { if (k === 'log') App.panels.open('trips'); } });
    if (App.home && App.home.smart) App.home.smart();
  }

  // ---------- rest: after a long stretch of driving without a real stop ----------
  function restCheck(t) {
    var mins = +App.settings.restMin || 0;
    if (!mins || !drive) return;
    var on = drive.last - drive.since;
    if (on < mins * 60000 || (drive.nag && t - drive.nag < REST_AGAIN)) return;
    drive.nag = t;
    save(true);
    var msg = 'لك ' + App.durText(on) + ' تسوق — خذ لك استراحة قصيرة';
    App.reminder.show({ icon: 'cafe', kind: 'تنبيه الاستراحة', title: msg, sub: 'عشر دقائق راحة وقهوة تردّ لك تركيزك على الطريق', timeout: 90000,
      buttons: [['fuel', 'أقرب محطة', 'fuel'], ['later', 'بعد ٣٠ دقيقة', 'clock']],
      onButton: function (k) { if (k === 'fuel') App.nav.listPanel('محطات الوقود القريبة', 'fuel'); } });
    if (App.settings.voice !== false && App.nav.say) App.nav.say(msg);
  }

  function onFix(f) {
    var t = now(), v = +f.speed || 0, dt = lastFix ? t - lastFix : 0;
    lastFix = t;
    if (cur && v >= MOVING_KMH && dt > 0 && dt < 15000) cur.mov += dt;
    if (v < START_KMH) { save(); return; }
    if (!cur) cur = { t0: t, last: t, km: 0, max: 0, mov: 0 };
    cur.last = t;
    if (v > cur.max && v < 260 && (f.acc || 0) < 50) cur.max = v;
    if (!drive || t - drive.last > REST_RESET) drive = { since: t, last: t, nag: 0 };
    drive.last = t;
    restCheck(t);
    save();
  }

  T.current = function () { return cur && cur.km >= MIN_KM ? { t0: cur.t0, t1: cur.last, km: cur.km, max: cur.max, mov: cur.mov } : null; };

  // ---------- the smart card on the home screen ----------
  T.card = function (d) {
    var open = function () { App.panels.open('trips'); };
    if (ended && d - ended.at < SHOW_ENDED) {
      return { ic: 'route', k: 'آخر رحلة', t: line(ended.t), s: speeds(ended.t), b: [['رحلاتي', 'route', open]] };
    }
    var c = T.current();
    if (c && c.t1 - c.t0 >= 10 * 60000 && d - c.t1 < 60000) {
      return { ic: 'gauge', k: 'الرحلة الحالية', t: line(c), s: speeds(c), b: [['رحلاتي', 'route', open]] };
    }
    return null;
  };

  // ---------- the log ----------
  function sum(list) {
    return list.reduce(function (a, t) { a.n++; a.km += t.km; a.ms += t.t1 - t.t0; return a; }, { n: 0, km: 0, ms: 0 });
  }
  function stat(label, s) {
    return '<div class="tr-stat"><small>' + label + '</small><b>' + km(s.km) + '</b><span>' +
      (s.n ? App.d(s.n) + (s.n === 1 ? ' رحلة' : ' رحلات') + ' • ' + App.durText(s.ms) : 'ما فيه رحلات') + '</span></div>';
  }
  function dayLabel(ms) {
    var d = new Date(ms), t = new Date(), y = new Date(t.getTime() - 864e5);
    if (d.toDateString() === t.toDateString()) return 'اليوم';
    if (d.toDateString() === y.toDateString()) return 'أمس';
    return App.d(d.getDate() + '/' + (d.getMonth() + 1));
  }
  function row(t, live) {
    return '<div class="tr-row' + (live ? ' live' : '') + '"><span class="tr-ic">' + App.icon(live ? 'gauge' : 'route') + '</span>' +
      '<div class="txt"><b>' + (live ? 'الرحلة الحالية' : dayLabel(t.t0)) + ' — ' + App.hmFull(new Date(t.t0)) +
      (live ? '' : ' إلى ' + App.hmFull(new Date(t.t1))) + '</b><small>' + speeds(t) + '</small></div>' +
      '<div class="tr-km"><b>' + km(t.km) + '</b><small>' + App.durText(t.t1 - t.t0) + '</small></div></div>';
  }
  T.render = function (body) {
    var list = log(), d0 = new Date(), today = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()).getTime();
    var s = App.settings, rest = String(s.restMin || 0), c = T.current();
    body.innerHTML =
      '<div class="tr-stats">' + stat('اليوم', sum(list.filter(function (t) { return t.t0 >= today; }))) +
      stat('آخر ٧ أيام', sum(list.filter(function (t) { return t.t0 >= today - 6 * 864e5; }))) +
      stat('كل المسجّل', sum(list)) + '</div>' +
      '<div class="set-row"><div class="txt"><b>تنبيه الاستراحة</b><small>ينبهك بالصوت إذا طوّلت تسوق بدون وقفة، ويدلك على أقرب محطة</small></div>' +
      '<div class="seg" id="trRest">' + [['0', 'مقفل'], ['90', 'ساعة ونص'], ['120', 'ساعتين'], ['180', '٣ ساعات']].map(function (o) {
        return '<button data-v="' + o[0] + '"' + (o[0] === rest ? ' class="on"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="sec"><div class="sec-title"><span>الرحلات</span>' +
      (list.length ? '<button class="chip" id="trClear">' + App.icon('trash') + 'مسح السجل</button>' : '') + '</div>' +
      (c ? row(c, true) : '') +
      (list.length ? list.map(function (t) { return row(t); }).join('') :
        (c ? '' : '<div class="empty">ما فيه رحلات للحين — تنحفظ كل مشوار لحالها لما تتحرك السيارة</div>')) +
      '</div><div class="note">السجل محفوظ في الشاشة فقط، وآخر ' + App.d(KEEP) + ' رحلة.</div>';
    body.querySelectorAll('#trRest [data-v]').forEach(function (b) {
      b.onclick = function () { s.restMin = +b.dataset.v; App.saveSettings(); App.panels.refresh(); };
    });
    var clr = App.$('trClear'), armed = false;
    if (clr) clr.onclick = function () {
      if (!armed) { armed = true; clr.innerHTML = App.icon('trash') + 'متأكد؟ اضغط مرة ثانية'; return; }
      App.store.set('trips', []);
      ended = null;
      App.toast('انمسح سجل الرحلات');
      App.panels.refresh();
    };
  };
  App.panelDefs.trips = { title: 'رحلاتي', render: T.render };

  T.init = function () {
    cur = App.store.get('trip.cur', null);
    drive = App.store.get('trip.drive', null);
    // the app restarted after the car was left parked for a while: the drive that was open is over
    if (cur && now() - cur.last > RESUME) finish(true);
    if (drive && now() - drive.last > REST_RESET) drive = null;
    App.on('loc', onFix);
    App.on('moved', function (m) {
      if (!cur) return;
      cur.km += m / 1000;
      save();
    });
    setInterval(function () { if (cur && now() - cur.last > END_IDLE) finish(false); }, 30000);
  };
})();
