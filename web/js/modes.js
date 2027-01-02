/* modes.js — the four driving modes: «رياضي», «بر», «مدينة», «اقتصادي». One touch in the top line changes the whole
   dashboard, «عادي» brings back the look that was there before, and each mode has an instrument of its own in the corner
   under the speed:
     رياضي     the force on the car, and the time from a standstill to 100, taken by itself from the GPS
     بر        the way back to the camp: one touch keeps the place, then an arrow and how far; height and heading beside it
     مدينة     the nearest fuel station and mosque, and one touch leads there
     اقتصادي   how calmly the car is driven, and about how much petrol it takes
   Everything comes from the car's own GPS and the map on the unit: no sensors, no internet. */
(function () {
  'use strict';
  var M = App.modes = {}, $ = App.$, T = App.turbine, ORDER = ['sport', 'desert', 'city', 'eco'], CAMP = 'المخيم';
  function key() { return App.theme.key; }
  function on() { return ORDER.indexOf(key()) >= 0; }
  function name(k) { return k ? App.theme.SKINS[k].name : 'عادي'; }
  function usual() { var k = App.settings.usual; return App.theme.SKINS[k] && ORDER.indexOf(k) < 0 ? k : 'qumra'; }
  function put(id, t) {
    var e = $(id);
    if (!e || e.textContent === t) return;
    e.textContent = t;
    if (id === 'mdV') e.classList.toggle('wd', /^[\u0600-\u06ff]/.test(t));          // a word, not a number: letters reach lower than digits
  }

  // ---------- icons ----------
  (function () {
    var IC = {
      sport: '<path d="M12.2 2.8c.5 3.3-5 5.4-5 10.5a4.9 4.9 0 0 0 9.8 0c0-2.3-1.100-3.700-2-5-.3 1.300-.9 2-1.700 2.400.2-3-.2-5.900-1.100-7.900z"/><path d="M9 20.800h6"/>',
      desert: '<path d="M2.500 18.800c3.200-6 5.800-5.800 8.300-.2M8.900 15c2.900-5 6.500-4.300 12.600 3.800M2.500 18.800h19"/><circle cx="17" cy="6.600" r="2.300"/>',
      city: '<path d="M4 20V9.600l5-2.400M9 20V4l6 2.600V20M15 11h5v9M2.500 20h19M11.400 9.400h1.200M11.400 12.800h1.200M11.400 16.200h1.200M17.200 14h.9M17.200 17h.9"/>',
      eco: '<path d="M5 19.200C4.600 9.600 10 4.600 20 4.800c.2 9.800-5.400 14.900-13.600 13.600"/><path d="M4.200 20.400c2.400-4.600 5.500-7.600 9.800-9.400"/>',
      usual: '<path d="M3.200 15.500a8.800 8.800 0 1 1 17.600 0"/><path d="M12 15.500l3.800-4.600"/><circle cx="12" cy="15.500" r="1.400"/><path d="M6.500 19.500h11"/>',
      tent: '<path d="M12 4.500 3 19.500h18zM12 4.500l-1.500-2M12 4.500l1.500-2M12 11l-4 8.500h8z"/>'
    }, h = '', s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), d = document.createElement('div');
    Object.keys(IC).forEach(function (k) { h += '<symbol id="i-m-' + k + '" viewBox="0 0 24 24">' + IC[k] + '</symbol>'; });
    s.setAttribute('style', 'display:none');
    d.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg">' + h + '</svg>';
    while (d.firstChild.firstChild) s.appendChild(d.firstChild.firstChild);
    document.body.insertBefore(s, document.body.firstChild);
  })();

  // ---------- the switch in the top line, and the name of the mode as it comes on ----------
  var bar = document.createElement('div');
  bar.id = 'mdBar';
  bar.innerHTML = [''].concat(ORDER).map(function (k) { return '<button data-m="' + k + '">' + App.icon('m-' + (k || 'usual')) + '<span>' + name(k) + '</span></button>'; }).join('');
  $('bar').appendChild(bar);
  bar.onclick = function (e) {
    var b = e.target.closest ? e.target.closest('[data-m]') : null;
    if (b) M.set(b.getAttribute('data-m'));
  };
  M.set = function (k) {
    if (!k && !on()) return;
    if (k === key()) { T.ignite(); return; }
    if (!k) { App.settings.theme = usual(); App.store.set('settings', App.settings); App.theme.apply(false); return; }
    App.settings.theme = k; App.store.set('settings', App.settings);
    App.theme.apply(false);
    flag(k);
  };
  var flagT = 0;
  function flag(k) {
    var f = $('mdFlag');
    if (!f) { f = document.createElement('div'); f.id = 'mdFlag'; $('home').appendChild(f); }
    f.innerHTML = App.icon('m-' + k) + '<b>' + name(k) + '</b>';
    f.className = ''; void f.offsetWidth; f.className = 'on';
    clearTimeout(flagT); flagT = setTimeout(function () { f.className = ''; }, 2000);
  }

  // ---------- what the car is doing, second by second ----------
  var D = { v: 0, t: 0, h: null, ax: 0, ay: 0, score: 100, lit: 0, km: 0, use: 0, last: 0 };
  var RUN = { state: 'wait', t0: 0, ms: 0, best: App.store.get('run100', 0), last: 0, still: 0, top: 0, at: 0 };
  function fix(f) {
    if (!f || f.src === 'last') return;
    var now = f.t || Date.now(), dt = D.t ? (now - D.t) / 1000 : 0, v = f.speed / 3.6, was = D.v, a = 0;
    if (dt > .2 && dt < 4) {
      a = (v - was) / dt;
      if (Math.abs(a) < 12) {                     // a jump of the GPS is not a force
        D.ax += (a / 9.81 - D.ax) * .6;
        var dh = f.heading != null && D.h != null ? ((f.heading - D.h + 540) % 360) - 180 : 0;
        D.ay += ((v > 3 && Math.abs(dh) < 60 ? v * dh * Math.PI / 180 / dt / 9.81 : 0) - D.ay) * .6;
        calm(a, f.speed, dt); petrol(a, v, dt);
      }
      race(f.speed, was * 3.6, now, D.t);
    } else if (dt >= 4) { D.ax = D.ay = 0; RUN.state = 'wait'; }
    D.v = v; D.t = now; D.h = f.heading;
    draw();
  }
  // from a standstill to 100: it arms itself when the car stands, and starts when it moves off
  function race(v, was, now, before) {
    var R = RUN;
    if (v < 1) { if (!R.still) R.still = now; if (now - R.still > 1200 && R.state !== 'ready') { R.state = R.state === 'done' && now - R.at < 25000 ? 'done' : 'ready'; } return; }
    R.still = 0;
    if ((R.state === 'ready' || R.state === 'done') && was < 1) {                  // moved off somewhere between the two fixes
      R.state = 'run'; R.top = v; R.t0 = Math.max(before, now - Math.min(now - before, v / 3.6 / 3.2 * 1000)); R.wall = Date.now() - (now - R.t0); tick(); return;
    }
    if (R.state !== 'run') return;
    R.top = Math.max(R.top, v);
    if (v >= 100) {
      R.ms = (was < 100 ? before + (now - before) * (100 - was) / Math.max(.1, v - was) : now) - R.t0;
      R.state = 'done'; R.at = now; R.last = R.ms;
      var best = !R.best || R.ms < R.best;
      if (best) { R.best = R.ms; App.store.set('run100', R.ms); }
      var sec = (R.ms / 1000).toFixed(1).replace('.0', '');
      if (key() === 'sport') App.nav.say('من صفر إلى مية في ' + sec.replace('.', ' فاصل ') + (+sec >= 3 && +sec <= 10 && +sec % 1 === 0 ? ' ثواني' : ' ثانية') + (best ? '، وهذا أفضل وقت لك' : ''));
    } else if (v < R.top - 6 || now - R.t0 > 45000) R.state = 'wait';            // eased off: an ordinary drive
  }
  function tick() {                            // the clock runs on the screen while the car does
    if (RUN.state !== 'run' || key() !== 'sport') return;
    put('mdV', App.d(((Date.now() - RUN.wall) / 1000).toFixed(1)));
    setTimeout(tick, 100);
  }
  // calm driving: pulling hard and braking hard cost points, an even drive brings them back; a high speed sets how far back
  function calm(a, v, dt) {
    var p = a > 1.5 ? (a - 1.5) * 3 : a < -2 ? (-a - 2) * 3 : 0, top = v <= 105 ? 100 : Math.max(35, 100 - (v - 105) * 1.4);
    if (p) D.score = Math.max(0, D.score - p * dt);
    else if (D.score > top) D.score = Math.max(top, D.score - .4 * dt);
    else if (v > 15) D.score = Math.min(top, D.score + .25 * dt);
  }
  // petrol, by the work the engine does: against the air, the tyres and the car's own weight (a family saloon)
  function petrol(a, v, dt) {
    var w = 1560 * (1.05 * a + 9.81 * .011) * v + .5 * 1.16 * .66 * v * v * v, lit = (.00021 + Math.max(0, w) / .3 / 32e6) * dt;      // litres; standing with the engine on takes about ¾ of one an hour
    D.lit += lit; D.km += v * dt / 1000;
    if (D.km > 6) { D.lit *= 6 / D.km; D.km = 6; }                                 // the last few kilometres count
    D.use += lit;
    if (Date.now() - D.last > 20000) { D.last = Date.now(); App.store.set('eco', { t: D.last, s: Math.round(D.score), u: +D.use.toFixed(3) }); }
  }
  (function () { var e = App.store.get('eco', null); if (e && Date.now() - e.t < 3 * 3600000) { D.score = e.s; D.use = e.u; } })();      // the same trip goes on after a stop
  function price() { var p = App.settings.fuelPrice || {}, g = App.settings.fuelType || 91; return +p[g] || { 91: 2.18, 95: 2.33 }[g] || 2.18; }

  // ---------- the instruments ----------
  var card = document.createElement('section'), shown = '', G = 2 * Math.PI * 15.5;
  card.id = 'mdCard'; card.className = 'w ck-trip';
  $('ckTrip').parentNode.insertBefore(card, $('ckTrip'));
  var FACE = {
    sport: '<span class="md-g"><i id="mdG"></i></span><span class="md-t"><b id="mdV" class="num"></b><small id="mdS"></small></span>',
    desert: '<span class="md-a" id="mdA">' + App.icon('m-tent') + '<svg viewBox="0 0 40 40"><path d="M20 4 31 33 20 27 9 33z"/></svg></span><span class="md-t"><b id="mdV" class="num"></b><small id="mdS"></small></span>',
    city: '<button class="md-n" data-n="80">' + App.icon('fuel') + '<span><b id="mdN80" class="num">—</b><small>بنزين</small></span></button><button class="md-n" data-n="81">' + App.icon('mosque') + '<span><b id="mdN81" class="num">—</b><small>مسجد</small></span></button>',
    eco: '<span class="md-r"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5"/><circle id="mdR" cx="18" cy="18" r="15.5" stroke-dasharray="0 200"/></svg>' + App.icon('m-eco') + '</span><span class="md-t"><b id="mdV" class="num"></b><small id="mdS"></small></span>'
  };
  // «بر»: where the car heads, under the clock, and how high it is, at the foot of the compass
  var hd = document.createElement('div'); hd.id = 'mdHead'; $('dateHijri').parentNode.parentNode.insertBefore(hd, $('clNext'));
  var al = document.createElement('div'); al.id = 'mdAlt'; al.className = 'ck-at'; al.innerHTML = '<small>الارتفاع</small><b class="num">—</b>'; $('ckPr').appendChild(al);
  var DIR = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  function far(m) { return App.d(m < 1000 ? Math.round(m / 10) * 10 + ' م' : (m / 1000).toFixed(m < 9950 ? 1 : 0) + ' كم'); }
  function camp() { return window.L && L.map && L.map.spot ? L.map.spot(CAMP) : null; }

  function draw() {
    if (!on()) return;
    var k = key(), f = App.loc.fix;
    if (shown !== k) { shown = k; card.className = 'w ck-trip md-' + k; card.innerHTML = FACE[k]; near.t = 0; }
    if (k === 'sport') {
      var g = $('mdG'), x = Math.max(-1, Math.min(1, D.ay / .7)), y = Math.max(-1, Math.min(1, -D.ax / .7)), r = Math.sqrt(x * x + y * y) || 1, s = r > 1 ? 1 / r : 1;
      g.style.transform = 'translate(' + (x * s * 155).toFixed(0) + '%,' + (y * s * 155).toFixed(0) + '%)';      // thrown to the outside of a bend, and back when it pulls
      if (RUN.state === 'run') put('mdS', 'ثانية…');
      else if (RUN.state === 'done') { put('mdV', App.d((RUN.ms / 1000).toFixed(1))); put('mdS', RUN.ms === RUN.best ? 'ثانية، أفضل وقت' : 'ثانية إلى ' + App.d(100)); }
      else if (RUN.state === 'ready') { put('mdV', 'جاهز'); put('mdS', RUN.best ? 'أفضل وقت ' + App.d((RUN.best / 1000).toFixed(1)) : 'توقيت ' + App.d('0–100')); }
      else { put('mdV', App.d(Math.sqrt(D.ax * D.ax + D.ay * D.ay).toFixed(2)) + ' g'); put('mdS', RUN.best ? 'أفضل ' + App.d('0–100') + ': ' + App.d((RUN.best / 1000).toFixed(1)) : 'قوة الدفع'); }
      card.classList.toggle('hot', RUN.state === 'run' || RUN.state === 'done');
    } else if (k === 'desert') {
      var c = camp(), h = App.loc.heading;
      card.classList.toggle('has', !!c);
      if (c && f) {
        var m = App.geo.dist(f.lat, f.lon, c.lat, c.lon), b = App.geo.bearing(f.lat, f.lon, c.lat, c.lon);
        $('mdA').lastChild.style.transform = 'rotate(' + Math.round(b - (h || 0)) + 'deg)';
        put('mdV', m < 40 ? 'وصلت' : far(m)); put('mdS', m < 40 ? 'أنت عند المخيم' : 'المخيم ' + DIR[Math.round(b / 45) % 8]);
      } else { put('mdV', 'علّم مخيمك'); put('mdS', 'وارجع له بسهم'); }
      put('mdHead', h == null ? 'تحرّك شوي ويبان اتجاهك' : DIR[Math.round(h / 45) % 8] + ' ' + App.d(Math.round(h) % 360) + '°');
      var at = f && f.alt && isFinite(f.alt) ? App.d(Math.round(f.alt)) + ' م' : '—';
      if (al.lastChild.textContent !== at) al.lastChild.textContent = at;
    } else if (k === 'city') near();
    else {
      var p = Math.round(D.score), use = D.km > .4 ? D.lit / D.km * 100 : 0;
      $('mdR').setAttribute('stroke-dasharray', (G * p / 100).toFixed(1) + ' 200');
      card.classList.toggle('mid', p < 75 && p >= 50); card.classList.toggle('low', p < 50);
      put('mdV', use ? App.d(Math.min(30, use).toFixed(1)) : p >= 75 ? 'هادي' : p >= 50 ? 'خفف شوي' : 'مستعجل');
      put('mdS', !use ? 'هدوءك ' + App.d(p) + '٪' : Math.floor(Date.now() / 7000) % 2 ? 'صرفت ' + App.d((D.use * price()).toFixed(D.use * price() < 10 ? 1 : 0)) + ' ريال' : 'لتر لكل ' + App.d(100) + ' كم');      // one after the other: both do not fit
    }
  }
  M.draw = function () { shown = ''; draw(); };
  M.data = D; M.run = RUN;

  // «مدينة»: the nearest of each, asked of the map on the unit again only after the car has moved on
  var PL = {};
  function near() {
    var f = App.loc.fix || App.nav.here(), map = window.L && L.map && L.map.near ? L.map : null;
    if (!map) { setTimeout(function () { if (key() === 'city') draw(); }, 1500); return; }
    if (!near.t || App.geo.dist(near.la, near.lo, f.lat, f.lon) > 220) {
      near.t = Date.now(); near.la = f.lat; near.lo = f.lon;
      [80, 81].forEach(function (c) { map.near([c], function (r) { PL[c] = r[0]; dist(c); }, 1); });
    }
    dist(80); dist(81);
    function dist(c) { if (PL[c]) put('mdN' + c, far(App.geo.dist(f.lat, f.lon, PL[c].lat, PL[c].lon))); }
  }

  card.onclick = function (e) {
    var k = key(), n = e.target.closest ? e.target.closest('[data-n]') : null, f = App.loc.fix, c;
    if (k === 'city' && n) {
      c = PL[+n.getAttribute('data-n')];
      if (c) { App.toast('إلى ' + c.n); App.nav.start({ lat: c.lat, lon: c.lon, name: c.n }); }
    } else if (k === 'sport') {
      if (RUN.best) App.reminder.show({ icon: 'timer', kind: 'رياضي', title: 'أفضل ' + App.d('0–100') + ' لك ' + App.d((RUN.best / 1000).toFixed(1)) + ' ثانية', sub: 'يتسجّل لحاله من الـGPS كل ما وقفت وانطلقت', timeout: 12000, chime: false,
        buttons: [['ok', 'تم', 'check'], ['x', 'ابدأ من جديد', 'reset']], onButton: function (b) { if (b === 'x') { RUN.best = 0; RUN.state = 'wait'; App.store.set('run100', 0); draw(); } } });
      else App.toast('وقّف السيارة شوي وانطلق، ويتسجّل وقتك لحاله');
    } else if (k === 'desert') {
      if (!f) { App.toast('بانتظار إشارة GPS'); return; }
      c = camp();
      if (!c) { L.map.spot(CAMP, f); App.toast('انحفظ مكان المخيم'); draw(); return; }
      App.reminder.show({ icon: 'm-tent', kind: 'المخيم', title: 'المخيم على بعد ' + far(App.geo.dist(f.lat, f.lon, c.lat, c.lon)), sub: 'السهم يدلك عليه وأنت تمشي', timeout: 15000, chime: false,
        buttons: [['go', 'ودّني له', 'route'], ['here', 'غيّره لمكاني', 'pin'], ['x', 'امسحه', 'trash']],
        onButton: function (b) { if (b === 'go') App.nav.start({ lat: c.lat, lon: c.lon, name: CAMP }); else if (b === 'here') L.map.spot(CAMP, f); else if (b === 'x') L.map.spot(CAMP, null); draw(); } });
    } else if (k === 'eco') App.panels.open('fuel');
  };

  function mark() {
    var k = key();
    [].forEach.call(bar.children, function (b) { b.classList.toggle('on', b.getAttribute('data-m') === (on() ? k : '')); });
  }
  App.on('loc', fix);
  App.on('skin', function (k) {
    if (on()) { shown = ''; draw(); } else if (App.settings.usual !== k) { App.settings.usual = k; App.store.set('settings', App.settings); }
    mark();
  });
  setInterval(function () { if (on() && !document.hidden) draw(); }, 4000);
  M.start = function () { mark(); draw(); };

  // their sound, in Settings beside the other rows about the screen
  var set = App.panelDefs.settings, render = set.render;
  set.render = function (body) {
    render(body);
    var s = App.settings, all = body.querySelectorAll('.sec'), i, d = document.createElement('div');
    for (i = 0; i < all.length; i++) if (all[i].querySelector('.sec-title').textContent === 'العرض') break;
    if (!all[i]) return;
    d.innerHTML = '<div class="set-row"><div class="txt"><b>صوت الأوضاع</b><small>أول ما يفتح البرنامج على وضع، وكل ما غيّرت الوضع من فوق</small></div><button class="switch' + (s.tbSound !== false ? ' on' : '') + '" id="sTb"></button>' +
      '<button class="btn" id="sTbGo" style="margin-right:.8rem">' + App.icon('play') + 'شغّله</button></div>';
    all[i].appendChild(d.firstChild);
    $('sTb').onclick = function () { s.tbSound = s.tbSound === false; this.classList.toggle('on', s.tbSound); App.saveSettings(); };
    $('sTbGo').onclick = function () { App.panels.close(); if (!on()) M.set('sport'); else setTimeout(function () { T.ignite(); }, 350); };
  };
})();
