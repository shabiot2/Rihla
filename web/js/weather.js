/* weather.js — الجو: the words at the top of the screen, and a page with the next hours, the week, what is coming on the road
   (rain, thunder, dust, fog, strong wind) and the weather where the drive ends. From Open-Meteo, no key; the last answer stays
   for when there is no internet. Written for «رحلة» by أبو دانة للبرمجة. */
(function () {
  'use strict';
  var W = App.weather = {}, $ = App.$, esc = App.esc, wx = App.store.get('wx', null), far = null, asking = 0;
  var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  // up to this weather code (WMO): the words, the picture
  var CODES = [[1, 'صحو', 'sun'], [2, 'غائم جزئياً', 'partly'], [3, 'غائم', 'cloud'], [48, 'ضباب', 'fog'], [57, 'رذاذ', 'rain'], [67, 'أمطار', 'rain'],
    [77, 'ثلوج', 'cloud'], [82, 'زخات مطر', 'rain'], [86, 'ثلوج', 'cloud'], [99, 'عواصف رعدية', 'storm']];
  var DUST = 300, THICK = 1000;           // µg of dust in a cubic metre: seen in the air, and hard to drive in

  function sky(code, dust, night) {
    if (dust >= DUST && code < 50) return { t: dust >= THICK ? 'غبار كثيف' : 'غبار', ic: 'dust' };
    for (var i = 0; i < CODES.length; i++) if (code <= CODES[i][0]) return { t: CODES[i][1], ic: CODES[i][2] === 'sun' && night ? 'moon' : CODES[i][2] };
    return { t: '', ic: 'cloud' };
  }
  function at(s) { var m = s.match(/\d+/g).map(Number); return new Date(m[0], m[1] - 1, m[2], m[3] || 0, m[4] || 0).getTime(); }
  function deg(t) { return App.d(Math.round(t)) + '°'; }
  function pct(n) { return App.d(n) + '٪'; }
  function hour(t) { var d = new Date(t); return App.settings.clock24 ? App.d(d.getHours()) : App.d(d.getHours() % 12 || 12) + ' ' + (d.getHours() < 12 ? 'ص' : 'م'); }
  function here() { return App.loc.fix || App.prayer.loc; }

  // ---------- asking ----------
  W.load = function (force) {
    var f = here();
    if (App.offline || !f || (asking && Date.now() - asking < 15000)) return;
    if (!force && wx && Date.now() - wx.at < 20 * 60000 && App.geo.dist(f.lat, f.lon, wx.lat, wx.lon) < 15000) return;
    asking = Date.now();
    var q = 'latitude=' + f.lat.toFixed(3) + '&longitude=' + f.lon.toFixed(3) + '&timezone=auto', dust = null;
    // the dust comes from another service of theirs: without it the rest still shows
    App.fetchJSON('https://air-quality-api.open-meteo.com/v1/air-quality?' + q + '&hourly=dust&forecast_days=2', 12000)
      .then(function (j) { dust = {}; j.hourly.time.forEach(function (t, i) { dust[t] = j.hourly.dust[i]; }); }, function () { })
      .then(function () {
        return App.fetchJSON('https://api.open-meteo.com/v1/forecast?' + q + '&forecast_days=7&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
          '&hourly=temperature_2m,weather_code,precipitation_probability,wind_gusts_10m,visibility,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', 12000);
      }).then(function (j) {
        var c = j.current, h = j.hourly, d = j.daily, from = Date.now() - 3600000, hs = [];
        h.time.forEach(function (t, i) {
          var ms = at(t);
          if (ms > from && hs.length < 25) hs.push([ms, h.temperature_2m[i], h.weather_code[i], h.precipitation_probability[i] || 0, h.wind_gusts_10m[i] || 0, h.visibility[i] == null ? 99999 : h.visibility[i],
            (dust && dust[t]) || 0, h.is_day[i]]);
        });
        wx = { at: Date.now(), lat: f.lat, lon: f.lon, t: c.temperature_2m, feel: c.apparent_temperature, hum: c.relative_humidity_2m, c: c.weather_code, w: c.wind_speed_10m,
          dust: hs[0] ? hs[0][6] : 0, night: c.is_day === 0, h: hs,
          d: d.time.map(function (t, i) { return [at(t), d.weather_code[i], d.temperature_2m_max[i], d.temperature_2m_min[i], d.precipitation_probability_max[i] || 0]; }) };
        App.store.set('wx', wx);
        asking = 0;
        chip();
        if (App.panels.current === 'wx') App.panels.refresh();
        if (App.home && App.home.smart) App.home.smart();
      }).catch(function () { asking = 0; });
  };
  function chip() {
    if (!wx || Date.now() - wx.at > 6 * 3600000) return;
    var s = sky(wx.c, wx.dust, wx.night);
    $('weather').innerHTML = '<b class="num">' + deg(wx.t) + '</b> <span>' + s.t + '</span>';
  }

  // ---------- what is coming: the first hour of each kind in the next day ----------
  var KIND = [
    { k: 'storm', ic: 'storm', n: 'عواصف رعدية', is: function (h) { return h[2] >= 95; }, s: function () { return 'ابعد عن الأودية والشعبان'; } },
    { k: 'rain', ic: 'rain', n: 'مطر', is: function (h) { return h[2] >= 51 && h[2] < 95 && h[3] >= 40; }, s: function (h) { return 'احتماله ' + pct(h[3]) + '، والطريق يصير زلق'; } },
    { k: 'dust', ic: 'dust', n: 'غبار', is: function (h) { return h[6] >= DUST; }, s: function (h) { return h[6] >= THICK ? 'كثيف، الرؤية تضعف' : 'سكّر الهواء الخارجي'; } },
    { k: 'fog', ic: 'fog', n: 'ضباب', is: function (h) { return h[5] < 1000 || h[2] === 45 || h[2] === 48; }, s: function () { return 'الرؤية أقل من كيلو'; } },
    { k: 'wind', ic: 'wind', n: 'رياح قوية', is: function (h) { return h[4] >= 55; }, s: function (h) { return 'تهب لين ' + App.d(Math.round(h[4])) + ' كم/س'; } }
  ];
  function coming(hours) {
    var out = [], now = Date.now();
    if (!wx || now - wx.at > 6 * 3600000) return out;
    KIND.forEach(function (k) {
      for (var i = 0; i < wx.h.length; i++) {
        var h = wx.h[i];
        if (h[0] < now - 3600000 || !k.is(h)) continue;
        if (h[0] - now < hours * 3600000) {
          var on = h[0] <= now, day = new Date(h[0]).getDate() !== new Date(now).getDate();
          out.push({ k: k.k, ic: k.ic, at: h[0], t: k.n + (on ? ' الحين' : (day ? ' بكرة' : '') + ' الساعة ' + hour(h[0])), s: k.s(h) });
        }
        break;
      }
    });
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  // for the home page's smart card: something in the next four hours, until «تم»
  W.ahead = function () {
    var l = App.settings.wxTell === false ? [] : coming(4).filter(function (x) { return App.store.get('wxSeen', '') !== x.k + new Date().toDateString(); });
    return l[0] || null;
  };
  W.seen = function (x) { App.store.set('wxSeen', x.k + new Date().toDateString()); };

  // ---------- the page ----------
  function farText() {
    var d = App.map && App.map.dest(), f = here();
    if (!d || !f || App.geo.dist(f.lat, f.lon, d.lat, d.lon) < 30000) return '';
    if (far && App.geo.dist(far.lat, far.lon, d.lat, d.lon) < 2000 && Date.now() - far.at < 1800000) {
      var s = sky(far.c, 0, far.night);
      return '<div class="wx-row">' + App.icon(s.ic) + '<span><b>' + esc(d.name || 'وجهتك') + ' ' + deg(far.t) + '</b><small>' + s.t + ' عند وجهتك الحين</small></span></div>';
    }
    if (!App.offline) App.fetchJSON('https://api.open-meteo.com/v1/forecast?latitude=' + d.lat.toFixed(3) + '&longitude=' + d.lon.toFixed(3) + '&current=temperature_2m,weather_code,is_day&timezone=auto', 12000)
      .then(function (j) { far = { at: Date.now(), lat: d.lat, lon: d.lon, t: j.current.temperature_2m, c: j.current.weather_code, night: j.current.is_day === 0 }; if (App.panels.current === 'wx') App.panels.refresh(); }, function () { });
    return '';
  }
  App.panelDefs.wx = { title: 'الجو', render: function (body) {
    W.load();
    if (!wx) { body.innerHTML = '<div class="empty">' + (App.offline ? 'الجو يحتاج نت أول مرة' : 'جاري سؤال الجو…') + '</div>'; return; }
    var s = sky(wx.c, wx.dust, wx.night), soon = coming(24), now = Date.now(), old = now - wx.at > 90 * 60000;
    var hs = wx.h.filter(function (h) { return h[0] > now - 3600000; }), today = new Date().setHours(0, 0, 0, 0), ds = wx.d.filter(function (d) { return d[0] >= today; });
    var wet = hs.slice(0, 24).some(function (h) { return h[3] >= 20; }), wetd = ds.some(function (d) { return d[4] >= 20; });
    body.innerHTML = '<div class="wx-top"><div class="wx-now">' + App.icon(s.ic) + '<b class="num">' + deg(wx.t) + '</b><span><b>' + s.t + '</b><small>كأنها ' + deg(wx.feel) + '، رطوبة ' + pct(Math.round(wx.hum)) +
        '</small><small>رياح ' + App.d(Math.round(wx.w)) + ' كم/س</small></span></div>' +
      '<div class="wx-soon">' + soon.slice(0, 2).map(function (x) { return '<div class="wx-row warn">' + App.icon(x.ic) + '<span><b>' + x.t + '</b><small>' + x.s + '</small></span></div>'; }).join('') +
        (soon.length ? '' : '<div class="wx-row">' + App.icon('check') + '<span><b>الطريق صافي</b><small>ما فيه مطر ولا غبار ولا ضباب خلال يوم</small></span></div>') + farText() + '</div></div>' +
      '<div class="wx-hrs">' + hs.slice(0, 24).map(function (h, i) { var k = sky(h[2], h[6], h[7] === 0); return '<div><small>' + (i ? hour(h[0]) : 'الحين') + '</small>' + App.icon(k.ic) + '<b class="num">' + deg(h[1]) + '</b>' + (wet ? '<i>' + (h[3] >= 20 ? pct(h[3]) : '') + '</i>' : '') + '</div>'; }).join('') + '</div>' +
      '<div class="wx-days">' + ds.map(function (d, i) { var k = sky(d[1], 0, false); return '<div><small>' + (i ? DAYS[new Date(d[0]).getDay()] : 'اليوم') + '</small>' + App.icon(k.ic) + '<b class="num">' + deg(d[2]) + '</b><em class="num">' + deg(d[3]) + '</em>' + (wetd ? '<i>' + (d[4] >= 20 ? pct(d[4]) : '') + '</i>' : '') + '</div>'; }).join('') + '</div>' +
      (old ? '<div class="note wx-old">آخر تحديث الساعة ' + App.hmFull(new Date(wx.at)) + '</div>' : '');
  } };

  W.init = function () {
    chip();
    $('weather').onclick = function () { App.panels.open('wx'); };
    W.load();
    setInterval(W.load, 10 * 60000);
    var first = true;
    App.on('loc', function () { if (first) { first = false; W.load(); } });
    App.on('net', function (on) { if (on) W.load(); });
    App.on('settings', chip);
  };
})();
