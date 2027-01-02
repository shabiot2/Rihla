/* cockpit.js — «قمرة», the cockpit: two large dials with the live map flowing between them, a light look by day and a
   dark one by night (it changes over by itself at sunrise and sunset), numbers and buttons sized to be read at a glance.
   The dials' faces are drawn once; only the lit arc of the speed dial is redrawn, on its own small canvas and only
   while the speed changes, so the head unit has nothing to do when nothing moves. */
(function () {
  'use strict';
  var K = App.cockpit = {}, $ = App.$, A0 = -132, SWEEP = 264, SMAX = 220;
  function on() { return !!(App.theme.cur && App.theme.cur.layout === 'cockpit'); }
  function rem() { return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16; }
  function f1(x) { return Math.round(x * 10) / 10; }
  function pt(c, r, deg) { var a = deg * Math.PI / 180; return [c.x + Math.sin(a) * r, c.y - Math.cos(a) * r]; }
  function arc(c, r, d1, d2) {
    if (d2 - d1 < .15) return 'M0 0';
    var a = pt(c, r, d1), b = pt(c, r, d2);
    return 'M' + f1(a[0]) + ' ' + f1(a[1]) + 'A' + f1(r) + ' ' + f1(r) + ' 0 ' + (d2 - d1 > 180 ? 1 : 0) + ' 1 ' + f1(b[0]) + ' ' + f1(b[1]);
  }

  // ---------- day and night ----------
  K.isDay = function (now) {
    var m = App.settings.dayMode || 'auto', t = App.prayer.today;
    if (m !== 'auto') return m === 'day';
    if (!t) return false;
    now = now || new Date();
    return now >= new Date(t[1].getTime() + 10 * 60000) && now < new Date(t[4].getTime() - 5 * 60000);   // sunrise → just before maghrib
  };
  K.applyDay = function () {
    var d = on() && K.isDay();
    if (document.body.classList.contains('day') === d) return false;
    document.body.classList.toggle('day', d);
    return true;
  };

  // ---------- the dials: one geometry, one face ----------
  // R is the middle of the ring; the box is square and the ring's foot is left open for the read-out under it
  function geo(box) {
    var r = box.getBoundingClientRect(), S = Math.round(Math.min(r.width, r.height));
    return { S: S, x: S / 2, y: S / 2, R: S * .428, w: S * .052 };
  }
  function face(g, id, track, marks) {
    var c = g, s = '<svg viewBox="0 0 ' + g.S + ' ' + g.S + '" width="' + g.S + '" height="' + g.S + '" aria-hidden="true"><defs>' +
      '<radialGradient id="' + id + 'd" cx="50%" cy="38%" r="62%"><stop offset="0" style="stop-color:var(--ck-dial-a)"/><stop offset=".72" style="stop-color:var(--ck-dial-b)"/><stop offset="1" style="stop-color:var(--ck-dial-c)"/></radialGradient>' +
      '<linearGradient id="' + id + 'm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--ck-metal-a)"/><stop offset=".22" style="stop-color:var(--ck-metal-b)"/>' +
      '<stop offset=".46" style="stop-color:var(--ck-metal-c)"/><stop offset=".62" style="stop-color:var(--ck-metal-b)"/><stop offset=".8" style="stop-color:var(--ck-metal-c)"/><stop offset="1" style="stop-color:var(--ck-metal-a)"/></linearGradient></defs>';
    s += '<circle cx="' + c.x + '" cy="' + c.y + '" r="' + f1(g.R + g.w * .98) + '" fill="url(#' + id + 'd)"/>';                       // the dial plate
    s += '<circle cx="' + c.x + '" cy="' + c.y + '" r="' + f1(g.R + g.w * .98) + '" fill="none" stroke="url(#' + id + 'm)" stroke-width="' + f1(g.S * .007) + '"/>';   // its machined rim
    s += '<path d="' + track + '" fill="none" style="stroke:var(--ck-track)" stroke-width="' + f1(g.w) + '" stroke-linecap="round"/>';
    return s + marks + '</svg>';
  }
  function tick(g, deg, len, wid, color) {
    var a = pt(g, g.R - g.w * .92, deg), b = pt(g, g.R - g.w * .92 - len, deg);
    return '<path d="M' + f1(a[0]) + ' ' + f1(a[1]) + 'L' + f1(b[0]) + ' ' + f1(b[1]) + '" style="stroke:var(' + color + ')" stroke-width="' + wid + '" stroke-linecap="round"/>';
  }
  function text(g, deg, r, txt, cls, size, dy) {
    var p = pt(g, r, deg); p[1] += dy || 0;
    return '<text x="' + f1(p[0]) + '" y="' + f1(p[1] + size * .35) + '" text-anchor="middle" class="' + cls + '" style="font-size:' + f1(size) + 'px">' + txt + '</text>';
  }

  // ---------- the speed dial ----------
  // Its lit arc never repaints while the car drives. The arc is drawn once, as two half rings, and the graphics chip
  // turns them: each half shows only its own side of the dial, so turning it uncovers as much arc as the speed asks for.
  var sp = { key: '', g: null, v: 0, over: null, d: A0, num: 0, nt: 0 };
  K.limit = function () { var r = App.road && App.road.limit && App.road.limit(); return r || +App.settings.speedLimit || 120; };
  function deg(v) { return A0 + SWEEP * Math.min(v, SMAX) / SMAX; }
  function rgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function mix(a, b, k) { return 'rgb(' + [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * k); }).join() + ')'; }
  function css(n) { return getComputedStyle(document.body).getPropertyValue(n).trim(); }
  function canvas(id, S) {
    var r = Math.min(2, window.devicePixelRatio || 1), cv = $(id), c = cv.getContext('2d');
    cv.width = cv.height = Math.round(S * r); cv.style.width = cv.style.height = S + 'px'; c.setTransform(r, 0, 0, r, 0, 0);
    return c;
  }
  function rad(d) { return (d - 90) * Math.PI / 180; }
  function drawSpeed() {
    var box = $('ckSpd');
    if (!box) return;
    var g = geo(box), lim = K.limit(), day = document.body.classList.contains('day');
    if (g.S < 80) return;
    SMAX = App.theme.cur.max || 220;                          // a look may read to another top speed
    var key = [g.S, lim, day, App.settings.digits, SMAX].join(), by = SMAX > 160 ? 40 : 20;
    if (key === sp.key) return;
    sp.key = key; sp.g = g; sp.over = null;
    var m = '<path d="' + arc(g, g.R + g.w * .5 - g.S * .004, deg(lim), A0 + SWEEP) + '" fill="none" style="stroke:var(--danger)" stroke-width="' + f1(g.S * .008) + '" opacity=".85"/>';
    for (var v = 0; v <= SMAX; v += 10) {
      var big = v % by === 0, mid = v % 20 === 0;
      m += tick(g, deg(v), g.S * (big ? .036 : mid ? .024 : .014), big ? 3.2 : 2, big ? '--ck-tick' : '--ck-tick2');
      if (big) m += text(g, deg(v), g.R - g.w * .92 - g.S * .078, App.d(v), 'ck-n', g.S * .044);
    }
    $('ckSpdF').innerHTML = face(g, 'cs', arc(g, g.R, A0, A0 + SWEEP), m);
    // over the arcs, once: the part of the ring before zero stays covered (with a round notch, so the arc starts round),
    // and the first stretch is dimmed, which makes the arc brighten towards its tip
    var c = canvas('ckTop', g.S), pr = g.R + g.w * .98, pg = c.createRadialGradient(g.x, g.y - pr * .24, 0, g.x, g.y - pr * .24, pr * 1.24);
    pg.addColorStop(0, css('--ck-dial-a')); pg.addColorStop(.72, css('--ck-dial-b')); pg.addColorStop(1, css('--ck-dial-c'));
    c.lineWidth = g.w * 3.3; c.strokeStyle = pg; c.beginPath(); c.arc(g.x, g.y, g.R - g.w * 1.1, rad(-184), rad(A0)); c.stroke();
    var a0 = pt(g, g.R, A0);
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(a0[0], a0[1], g.w / 2, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over';
    c.lineWidth = g.w + .6; c.strokeStyle = 'rgba(' + rgb(css('--ck-shade')).join() + ',.024)';      // forty thin layers, each a little longer: no seams
    for (var i = 1; i <= 40; i++) { c.beginPath(); c.arc(g.x, g.y, g.R, rad(A0), rad(A0 + i * 4.2)); c.stroke(); }
    c.fillStyle = 'rgba(' + rgb(css('--ck-shade')).join() + ',.62)'; c.beginPath(); c.arc(a0[0], a0[1], g.w / 2, rad(A0), rad(A0) + Math.PI, true); c.fill();     // its round start
    var t1 = pt(g, g.R - g.w * .92, A0), t2 = pt(g, g.R - g.w * .92 - g.S * .036, A0), tn = pt(g, g.R - g.w * .92 - g.S * .078, A0);      // the zero mark, back on top
    c.lineWidth = 3.2; c.lineCap = 'round'; c.strokeStyle = c.fillStyle = css('--ck-tick'); c.beginPath(); c.moveTo(t1[0], t1[1]); c.lineTo(t2[0], t2[1]); c.stroke();
    c.font = '500 ' + f1(g.S * .044) + 'px "Changa", sans-serif'; c.textAlign = 'center'; c.fillText(App.d(0), tn[0], tn[1] + g.S * .044 * .35);
    [['ckL1', 0], ['ckL2', -g.S / 2]].forEach(function (q) { var e = $(q[0]); e.style.left = q[1] + 'px'; e.style.transformOrigin = g.x + 'px ' + g.y + 'px'; e.parentNode.style.width = g.S / 2 + 'px'; e.parentNode.style.height = g.S + 'px'; });
    $('ckL2').parentNode.style.left = g.S / 2 + 'px';
    var tp = $('ckTip'); tp.style.width = tp.style.height = f1(g.w) + 'px'; tp.style.left = f1(g.x - g.w / 2) + 'px'; tp.style.top = f1(g.y - g.R - g.w / 2) + 'px'; tp.style.transformOrigin = f1(g.w / 2) + 'px ' + f1(g.R + g.w / 2) + 'px';
    var lb = $('ckLim'), lt = App.d(lim); if (lb.textContent !== lt) lb.textContent = lt;
    lit(sp.v > lim + 1); turn(deg(sp.v), 0);
  }
  // the two half arcs in the colour of the moment (turquoise, or red over the limit), each ending at twelve o'clock
  function lit(over) {
    if (sp.over === over || !sp.g) return;
    sp.over = over;
    var g = sp.g, A = rgb(css(over ? '--ck-over-b' : '--ck-lit-b')), D = rgb(css(over ? '--ck-over-c' : '--ck-lit-c'));
    ['ckL1', 'ckL2'].forEach(function (id) {
      var c = canvas(id, g.S), gw = c.createRadialGradient(g.x, g.y, g.R - g.w * 2.7, g.x, g.y, g.R);
      gw.addColorStop(0, 'rgba(' + A.join() + ',0)'); gw.addColorStop(1, 'rgba(' + A.join() + ',.26)');       // the light it throws on the dial
      c.lineWidth = g.w * 2.7; c.strokeStyle = gw; c.beginPath(); c.arc(g.x, g.y, g.R - g.w * 1.35, rad(A0), rad(0)); c.stroke();
      for (var k = 0; k < 8; k++) {                                                                          // rounded like a tube: lighter along its middle
        c.lineWidth = g.w * (1 - k / 8); c.strokeStyle = mix(D, A, Math.min(1, .25 + k / 6)); c.beginPath(); c.arc(g.x, g.y, g.R, rad(A0 - 6), rad(0)); c.stroke();
      }
    });
    $('ckTip').style.background = 'rgb(' + A.join() + ')';
  }
  function turn(d, ms) {
    var a = $('ckL1'), b = $('ckL2'), t = $('ckTip'), from = sp.d, k = from < 0 && d > 0 ? -from / (d - from) : from > 0 && d < 0 ? from / (from - d) : -1;
    // the two halves hand over at twelve o'clock: the one left behind finishes first, the other starts then
    function go(e, to, dur, wait) { e.style.transition = dur > 5 ? 'transform ' + Math.round(dur) + 'ms linear ' + Math.round(wait || 0) + 'ms' : 'none'; e.style.transform = 'rotate(' + f1(to) + 'deg)'; }
    var l = Math.min(0, d), r = Math.max(0, d);
    if (k < 0) { go(a, l, ms); go(b, r, ms); }
    else if (d > 0) { go(a, l, ms * k); go(b, r, ms * (1 - k), ms * k); }
    else { go(b, r, ms * k); go(a, l, ms * (1 - k), ms * k); }
    go(t, d, ms);
    sp.d = d;
    var off = d <= A0 + .5;
    $('ckSpd').classList.toggle('zero', off);
  }
  function num(v) { var n = App.d(Math.round(v)), e = $('ckNum'); if (e.textContent !== n) { e.textContent = n; e.classList.toggle('c3', n.length > 2); } }
  var overT = 0, beepT = 0;
  K.speed = function (f) {
    if (!on()) return;
    var v = f && f.speed != null && f.src !== 'last' ? Math.max(0, f.speed) : 0, lim = K.limit(), over = v > lim + 1, b = document.body.classList;
    if (b.contains('over') !== over) b.toggle('over', over);
    if (App.settings.overBeep && v > lim + 4) { overT = overT || Date.now(); if (Date.now() - overT > 3000 && Date.now() - beepT > 60000) { beepT = Date.now(); App.beep([[660, 120], [660, 160]], .16); } } else overT = 0;
    if (Math.abs(v - sp.v) < .4) return;
    var was = sp.v; sp.v = v;
    if (!sp.g) return;
    lit(over); turn(deg(v), document.hidden || Math.abs(v - was) > 60 ? 0 : 950);
    clearTimeout(sp.nt);                                      // the number passes through the middle once, then settles
    if (Math.abs(v - was) > 2 && Math.abs(v - was) < 60) { num((v + was) / 2); sp.nt = setTimeout(function () { num(v); }, 420); } else num(v);
  };

  // ---------- the prayer dial: the day in five parts, one between each prayer and the next ----------
  var FIVE = [0, 2, 3, 4, 5], GAP = 10;      // the round ends of each part take most of the gap
  K.prayer = function (now) {
    var box = $('ckPr'), P = App.prayer, t = P.today;
    if (!box || !t) return;
    var g = geo(box);
    if (g.S < 80) return;
    var seg = (SWEEP - GAP * 4) / 5, st = FIVE.map(function (i) { return t[i].getTime(); }), n = now.getTime(), next = P.next(now);
    st.push((P.tomorrow ? P.tomorrow[0] : new Date(st[0] + 864e5)).getTime());
    if (n < st[0]) { st = [st[0], st[1], st[2], st[3], st[4] - 864e5, st[0]]; }        // before fajr: we are still in last night's part
    var cur = n < t[0].getTime() ? 4 : FIVE.map(function (i) { return t[i].getTime(); }).filter(function (x) { return x <= n; }).length - 1;
    var m = '', tip = '';
    for (var i = 0; i < 5; i++) {
      var d0 = A0 + i * (seg + GAP), a = st[i], b = st[i + 1], k = i === cur ? Math.max(.02, Math.min(1, (n - a) / Math.max(1, b - a))) : 0;
      var done = n >= t[0].getTime() && i < cur;
      if (done) m += '<path d="' + arc(g, g.R, d0, d0 + seg) + '" fill="none" style="stroke:var(--ck-gold2)" stroke-width="' + f1(g.w) + '" stroke-linecap="round"/>';
      if (i === cur) {
        m += '<path d="' + arc(g, g.R, d0, d0 + seg * k) + '" fill="none" style="stroke:var(--gold)" stroke-width="' + f1(g.w * 2.1) + '" stroke-linecap="round" opacity=".13"/>' +
          '<path d="' + arc(g, g.R, d0, d0 + seg * k) + '" fill="none" style="stroke:var(--gold)" stroke-width="' + f1(g.w) + '" stroke-linecap="round"/>';
        var q = pt(g, g.R, d0 + seg * k);
        tip = '<circle cx="' + f1(q[0]) + '" cy="' + f1(q[1]) + '" r="' + f1(g.w * .3) + '" style="fill:var(--ck-tip)"/>';
      }
    }
    var NM = [0, 2, 3, 4, 5, 0], nxi = next.i === 1 ? 2 : next.i, inset = g.S * (App.theme.cur.inset || 0);       // a look with a wider ring keeps the names clear of it
    NM.forEach(function (pi, j) {
      var dd = A0 + j * (seg + GAP) - (j ? GAP / 2 : 0), isN = j === 5 ? cur === 4 && nxi === 0 : j > 0 && pi === nxi && cur === j - 1;
      if (cur === 4 ? j === 0 || (j === 5 && inset) : j === 5) return;                                      // fajr opens and closes the ring: name it once, on the side that matters now (moved inwards it would stand under «الفجر بعد»)
      m += text(g, dd, g.R - g.w * .92 - g.S * .06 - inset, P.name(pi, j === 5 ? new Date(st[5]) : t[pi]), 'ck-p' + (isN ? ' nx' : ''), g.S * (isN ? .047 : .04), j === 1 || j === 4 ? g.S * .028 : -inset * .5);      // the two at the sides a little lower, clear of the clock
    });
    $('ckPrF').innerHTML = face(g, 'cp', FIVE.map(function (x, j) { return arc(g, g.R, A0 + j * (seg + GAP), A0 + j * (seg + GAP) + seg); }).join(''), m + tip);
    var nt = $('ckNext'), h = App.hmFull(next.t); if (nt.textContent !== h) nt.textContent = h;
  };

  // ---------- the strips under the dials ----------
  var DIRS = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  function put(id, v) { var e = $(id); if (e && e.textContent !== v) e.textContent = v; }
  K.info = function () {
    if (!on()) return;
    var f = App.loc && App.loc.fix, c = App.trips && App.trips.current(), road = App.road && App.road.name && App.road.name();
    var mv = f && f.speed > 3 && f.heading != null;
    put('ckRoad', road || (mv ? 'متجه ' + DIRS[Math.round((((f.heading % 360) + 360) % 360) / 45) % 8] : f && f.src !== 'last' ? 'واقف' : 'بانتظار الإشارة'));
    put('ckRoadS', road && mv ? 'متجه ' + DIRS[Math.round((((f.heading % 360) + 360) % 360) / 45) % 8] : App.road && App.road.limit && App.road.limit() ? 'حد هذا الشارع' : 'الحد اللي حددته');
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var day = (App.store.get('trips', []) || []).filter(function (t) { return t.t0 >= d0.getTime(); }).reduce(function (a, t) { return a + t.km; }, 0) + (c ? c.km : 0);
    put('ckT1', c ? App.d(c.km < 10 ? c.km.toFixed(1) : Math.round(c.km)) : App.d(day < 10 ? day.toFixed(1) : Math.round(day)));
    put('ckT1s', c ? 'كم هالمشوار' : 'كم اليوم');
    put('ckT2', c ? App.d(Math.max(1, Math.round((c.t1 - c.t0) / 60000))) : '');
    put('ckT2s', c ? 'دقيقة' : '');
    $('ckT2b').classList.toggle('hidden', !c);
  };

  K.draw = function (now) {
    if (!on()) return;
    now = now || new Date();
    if (K.applyDay()) { sp.key = ''; if (App.map) App.map.placeCard(); }
    drawSpeed(); K.prayer(now); K.info();
  };
  K.init = function () {
    App.on('loc', function (f) { K.speed(f); });
    App.on('skin', function () { K.applyDay(); sp.key = ''; setTimeout(function () { K.draw(); K.speed(App.loc.fix); }, 30); });
    App.on('settings', function () { if (!on()) return; sp.key = ''; K.draw(); });
    App.on('road', function () { K.draw(); });
    window.addEventListener('resize', function () { sp.key = ''; setTimeout(function () { K.draw(); }, 200); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { sp.key = ''; K.draw(); });
    setInterval(K.info, 5000);
    var tr = $('ckTrip'); if (tr) tr.onclick = function () { App.panels.open('trips'); };
    var sb = $('ckFind'); if (sb) sb.onclick = function (e) { if (!e.target.closest('#ckFindX')) App.panels.open('nav'); };
    var lm = $('ckLim'); if (lm) lm.onclick = function () {                  // 80 → 100 → 120 → 140, the driver's own limit
      if (App.road && App.road.limit()) { App.toast('هذا حد الشارع اللي أنت فيه'); return; }
      var L = [80, 100, 120, 140], i = L.indexOf(+App.settings.speedLimit); App.settings.speedLimit = L[(i + 1) % L.length]; App.saveSettings();
    };
    var cp = $('dkCp'), lp = 0, held = false;
    if (cp) {
      cp.onpointerdown = function () { held = false; clearTimeout(lp); lp = setTimeout(function () { held = true; App.home.openCarplay(true); }, 700); };
      cp.onpointerup = cp.onpointerleave = cp.onpointercancel = function () { clearTimeout(lp); };
      cp.onclick = function () { if (!held) App.home.openCarplay(false); };
    }
    K.applyDay();
    setTimeout(function () { K.draw(); }, 60);
  };
})();
