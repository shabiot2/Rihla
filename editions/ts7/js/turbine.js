/* turbine.js — the dials of the four driving modes. Their rings are made of blades that light up one after another with
   the speed, and each mode has blades of its own: «رياضي» a turbine that catches fire, «بر» the tread of a mud tyre with a
   compass on the other side, «مدينة» bars of light, «اقتصادي» leaves. On the right the day's five parts, lit as far as
   the time has come. When the app opens, or the mode changes, the rings run up to full and fall back, with a sound.
   Each ring is drawn twice, cold and lit; what shows is the cold ring and a slice of the lit one, so a change costs two
   copies of a picture, and nothing is redrawn while the number of lit blades stays. */
(function () {
  'use strict';
  var T = App.turbine = {}, K = App.cockpit, $ = App.$;
  var A0 = -132, SWEEP = 264, SEG = 5, GAP = 10, PI = Math.PI;
  // colours from the first blade to the last
  var HEAT = {
    fire: [[0, 255, 196, 84], [.34, 255, 142, 38], [.62, 255, 84, 24], [1, 255, 30, 44]],
    sand: [[0, 244, 214, 150], [.4, 236, 170, 72], [.75, 214, 104, 32], [1, 190, 52, 20]],
    neon: [[0, 96, 232, 255], [.5, 70, 150, 255], [1, 150, 84, 255]],
    leaf: [[0, 120, 240, 150], [.56, 84, 214, 110], [.7, 226, 214, 74], [.86, 255, 142, 40], [1, 240, 60, 40]],
    ice: [[0, 86, 176, 255], [.55, 120, 214, 255], [1, 206, 246, 255]],
    dusk: [[0, 130, 120, 255], [1, 224, 208, 255]],
    mint: [[0, 74, 200, 190], [1, 200, 255, 236]]
  };
  function at(g, r, d) { var a = (d - 90) * PI / 180; return [g.x + Math.cos(a) * r, g.x + Math.sin(a) * r]; }
  function go(c, p, first) { if (first) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); }
  function bend(c, q, p) { c.quadraticCurveTo(q[0], q[1], p[0], p[1]); }
  // the blades: one that starts at angle d and is w wide, number i
  var SHAPE = {
    blade: { tw: 7, wide: .62, draw: function (c, g, d, w) { edge(c, g, d, 7, true); back(c, g, d + w, 7); } },
    tread: { tw: 0, wide: .74, draw: function (c, g, d, w, i) {       // long and short blocks, leaning both ways
      var h = g.r2 - g.r1, lo = i % 2 ? g.r1 : g.r1 + h * .3, hi = i % 2 ? g.r2 - h * .2 : g.r2 + h * .04, m = (lo + hi) / 2, k = i % 2 ? .9 : -.9;
      [[lo, d], [lo, d + w], [m, d + w + k], [hi, d + w], [hi, d], [m, d + k]].forEach(function (p, j) { go(c, at(g, p[0], p[1]), !j); });
    } },
    bar: { tw: 0, wide: .5, draw: function (c, g, d, w, i) {             // a longer one at every 20 km/h
      var h = g.r2 - g.r1, lo = g.long && i % g.long === 0 ? g.r1 : g.r1 + h * .2;
      [[lo, d], [lo, d + w], [g.r2, d + w], [g.r2, d]].forEach(function (p, j) { go(c, at(g, p[0], p[1]), !j); });
    } },
    leaf: { tw: 0, wide: .86, draw: function (c, g, d, w) {
      var h = g.r2 - g.r1, m = d + w * .36, tip = at(g, g.r2 + h * .03, d + w * .78);
      go(c, at(g, g.r1, m), true); bend(c, at(g, g.r1 + h * .44, d - w * .28), tip); bend(c, at(g, g.r1 + h * .42, d + w * 1.22), at(g, g.r1, m));
    }, vein: function (c, g, d, w) { var h = g.r2 - g.r1; go(c, at(g, g.r1 + h * .06, d + w * .37), true); bend(c, at(g, g.r1 + h * .5, d + w * .44), at(g, g.r2 - h * .12, d + w * .72)); } }
  };
  function edge(c, g, d, tw, first) {        // a swept blade's side, from its root to its tip
    go(c, at(g, g.r1, d), first); bend(c, at(g, (g.r1 + g.r2) / 2, d + tw * .22), at(g, g.r2, d + tw));
  }
  function back(c, g, d, tw) { go(c, at(g, g.r2, d + tw)); bend(c, at(g, (g.r1 + g.r2) / 2, d + tw * .22), at(g, g.r1, d)); }
  var KIT = {
    sport: { n: 66, shape: 'blade', left: 'fire', right: 'ice', per: 12, cold: ['#14181c', '#2f363d'] },
    desert: { n: 44, shape: 'tread', left: 'sand', right: null, per: 0, cold: ['#1d160c', '#433521'] },
    city: { n: 84, shape: 'bar', left: 'neon', right: 'dusk', per: 15, cold: ['#121a33', '#2f3d63'], long: 12 },
    eco: { n: 48, shape: 'leaf', left: 'leaf', right: 'mint', per: 9, cold: ['#101c15', '#2f4438'] }
  };
  T.KIT = KIT;
  function kit() { return KIT[App.theme && App.theme.key]; }
  function max() { return App.theme.cur.max || 220; }
  function heat(map, t) {
    for (var i = 1; i < map.length; i++) if (t <= map[i][0] || i === map.length - 1) {
      var a = map[i - 1], b = map[i], k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
      return [1, 2, 3].map(function (j) { return Math.round(a[j] + (b[j] - a[j]) * k); });
    }
  }
  function rgba(c, a) { return 'rgba(' + c.join() + ',' + a + ')'; }

  // ---------- one ring: its blades' angles, and its pictures ----------
  function off(S) { var e = document.createElement('canvas'); e.width = e.height = S; return e; }
  function ring(box, id) {                    // its canvas, in the dial's box
    var r = box.getBoundingClientRect(), S = Math.round(Math.min(r.width, r.height)), cv = $(id);
    if (S < 80) return null;
    var P = Math.round(S * Math.min(2, window.devicePixelRatio || 1));
    if (!cv) { cv = document.createElement('canvas'); cv.id = id; cv.className = 'tb-ring'; box.insertBefore(cv, box.firstChild.nextSibling); }
    cv.width = cv.height = P; cv.style.width = cv.style.height = S + 'px';
    return { S: P, x: P / 2, r1: P * .352, r2: P * .466, n: -1, cv: cv, c: cv.getContext('2d') };
  }
  function make(box, id, angles, pitch, k, map, red) {
    var g = ring(box, id);
    if (!g) return null;
    var sh = SHAPE[k.shape], P = g.S, cold = off(P), c = cold.getContext('2d'), hot = off(P), h = hot.getContext('2d'), i, t, m;
    g.a = angles; g.p = pitch; g.w = pitch * sh.wide; g.sh = sh; g.long = red && k.long;
    for (i = 0; i < angles.length; i++) {
      t = i / (angles.length - 1); m = red && red(i);
      var gr = c.createRadialGradient(g.x, g.x, g.r1, g.x, g.x, g.r2);
      gr.addColorStop(0, m ? '#1d0c0c' : k.cold[0]); gr.addColorStop(1, m ? '#4a1717' : k.cold[1]);
      c.beginPath(); sh.draw(c, g, angles[i], g.w, i); c.closePath(); c.fillStyle = gr; c.fill();
      c.lineWidth = Math.max(1, P * .0032); c.strokeStyle = m ? 'rgba(255,110,90,.28)' : 'rgba(226,238,246,.2)';            // light on its edge
      if (sh.tw) { c.beginPath(); edge(c, g, angles[i], sh.tw, true); }
      c.stroke();
      if (sh.vein) { c.beginPath(); sh.vein(c, g, angles[i], g.w); c.stroke(); }
      var col = heat(map, t), lg = h.createRadialGradient(g.x, g.x, g.r1, g.x, g.x, g.r2);
      lg.addColorStop(0, rgba(col.map(function (v) { return Math.round(v * .42); }), 1)); lg.addColorStop(.5, rgba(col, 1));
      lg.addColorStop(1, rgba(col.map(function (v) { return Math.round(v + (255 - v) * .42); }), 1));
      h.shadowColor = rgba(col, .85); h.shadowBlur = P * .022; h.fillStyle = lg; h.beginPath(); sh.draw(h, g, angles[i], g.w, i); h.closePath(); h.fill();
      if (sh.vein) { h.shadowBlur = 0; h.beginPath(); sh.vein(h, g, angles[i], g.w); h.lineWidth = Math.max(1, P * .004); h.strokeStyle = 'rgba(0,30,12,.45)'; h.stroke(); }
    }
    // the white-hot blade that leads (the tread has two kinds)
    g.tip = [0, 1].map(function (i) {
      var e = off(P), tc = e.getContext('2d'); tc.shadowColor = rgba(heat(map, .5), 1); tc.shadowBlur = P * .05; tc.fillStyle = '#fff6e6';
      tc.beginPath(); sh.draw(tc, g, 0, g.w, i + (k.shape === 'bar' ? 1 : 0)); tc.closePath(); tc.fill(); tc.fill();
      return e;
    });
    g.cold = cold; g.hot = hot;
    return g;
  }
  // parts: [from, to) ranges of blades to light, each with its strength; lead: the white-hot one
  function paint(g, parts, lead) {
    var c = g.c, tw = g.sh.tw, gap = (g.p - g.w) / 2, lo = g.r1 * .86, hi = g.r2 * 1.07;
    c.clearRect(0, 0, g.S, g.S);
    c.drawImage(g.cold, 0, 0);
    parts.forEach(function (p) {
      if (p[1] <= p[0]) return;
      var d1 = g.a[p[0]] - gap, d2 = g.a[p[1] - 1] + g.w + gap, o = { x: g.x, r1: lo, r2: hi };
      c.save(); c.beginPath();
      edge(c, o, d1, tw, true); c.arc(g.x, g.x, hi, (d1 + tw - 90) * PI / 180, (d2 + tw - 90) * PI / 180);
      back(c, o, d2, tw); c.arc(g.x, g.x, lo, (d2 - 90) * PI / 180, (d1 - 90) * PI / 180, true);
      c.closePath(); c.clip(); c.globalAlpha = p[2]; c.drawImage(g.hot, 0, 0); c.restore();
    });
    if (lead >= 0) { c.save(); c.translate(g.x, g.x); c.rotate(g.a[lead] * PI / 180); c.drawImage(g.tip[lead % 2], -g.x, -g.x); c.restore(); }
  }

  // ---------- the left ring: speed ----------
  var F = null, I = null, v = 0, show = 0, anim = 0, busy = false, key = '', glow = null, glowI = null;
  function count(s) { return F ? Math.max(0, Math.min(F.a.length, Math.round(s / max() * F.a.length))) : 0; }
  function fire(n) {
    if (!F || n === F.n) return;
    F.n = n; paint(F, n ? [[0, n, 1]] : [[0, 2, .6]], n - 1);                 // standing still it keeps a pilot flame
    if (glow) glow.style.opacity = Math.min(1, .16 + n / F.a.length * 1.15).toFixed(2);
  }
  function run(to, ms) {
    cancelAnimationFrame(anim);
    var from = show, t0 = 0;
    if (document.hidden || ms < 20 || count(from) === count(to)) { show = to; fire(count(to)); return; }
    (function step(t) {
      t0 = t0 || t || 0;
      var k = t ? Math.min(1, (t - t0) / ms) : 0;
      show = from + (to - from) * k; fire(count(show));
      if (k < 1) anim = requestAnimationFrame(step);
    })(0);
  }

  // ---------- the right ring: the day's five parts ----------
  var FIVE = [0, 2, 3, 4, 5], lastI = '';
  function dayState(now, per) {
    var P = App.prayer, t = P.today, n = now.getTime();
    if (!t) return null;
    var st = FIVE.map(function (i) { return t[i].getTime(); }), cur, k;
    if (n < st[0]) { cur = 4; k = (n - (st[4] - 864e5)) / (st[0] - st[4] + 864e5); }
    else {
      cur = st.filter(function (x) { return x <= n; }).length - 1;
      var end = cur < 4 ? st[cur + 1] : (P.tomorrow ? P.tomorrow[0].getTime() : st[0] + 864e5);
      k = (n - st[cur]) / Math.max(1, end - st[cur]);
    }
    return { cur: cur, n: Math.max(1, Math.min(per, Math.ceil(k * per))), done: n >= st[0] ? cur : 0 };
  }
  function day(now, force) {
    var per = kit() && kit().per;
    if (!I || !per) return;
    var s = dayState(now || new Date(), per), k = s && [s.cur, s.n, s.done].join();
    if (!s || (k === lastI && !force)) return;
    lastI = k;
    var parts = [];
    for (var i = 0; i < s.done; i++) parts.push([i * per, (i + 1) * per, .34]);          // what has passed stays, dim
    parts.push([s.cur * per, s.cur * per + s.n, 1]);
    paint(I, parts, s.cur * per + s.n - 1);
  }

  // ---------- «بر»: a compass rose in the right ring's place; it turns with the car ----------
  var rose = null, turned = 0;
  function bearingTo(q) { var h = App.nav.here(); return App.geo.bearing(h.lat, h.lon, q.lat, q.lon); }
  function compass(box) {
    var g = ring(box, 'tbI');
    if (!g) return null;
    var c = g.c, P = g.S, d, h = g.r2 - g.r1;
    for (d = 0; d < 360; d += 5) {
      var big = d % 90 === 0, mid = d % 30 === 0;
      if (big) continue;
      c.beginPath(); go(c, at(g, g.r2, d), true); go(c, at(g, g.r2 - h * (mid ? .34 : .2), d)); c.lineWidth = P * (mid ? .0085 : .0045); c.lineCap = 'round'; c.strokeStyle = mid ? '#f3dcab' : 'rgba(243,220,171,.42)'; c.stroke();
      if (mid) word(d, App.d(d), P * .036, '#c9b080', g.r1 + h * .3);
    }
    [['ش', 0], ['ق', 90], ['ج', 180], ['غ', 270]].forEach(function (q) { word(q[1], q[0], P * .084, q[1] ? '#ffe9bf' : '#ff5a38', g.r1 + h * .36); });
    // the needle of north, and the Qibla where it lies
    c.beginPath(); go(c, at(g, g.r2 + h * .1, 0), true); go(c, at(g, g.r2 - h * .1, -2.6)); go(c, at(g, g.r2 - h * .1, 2.6)); c.closePath(); c.fillStyle = '#ff5a38'; c.fill();
    var qb = App.prayer.qibla && App.prayer.qibla();
    if (qb) {
      var p = at(g, g.r2 - h * .1, qb.bearing), s = P * .05;
      c.save(); c.translate(p[0], p[1]); c.rotate(qb.bearing * PI / 180); c.fillStyle = '#0a0806'; c.strokeStyle = '#f3c860'; c.lineWidth = P * .005;
      c.fillRect(-s / 2, -s / 2, s, s); c.strokeRect(-s / 2, -s / 2, s, s); c.fillStyle = '#f3c860'; c.fillRect(-s / 2, -s * .22, s, s * .17); c.restore();
    }
    function word(d, t, size, col, r) {
      var p = at(g, r, d);
      c.save(); c.translate(p[0], p[1]); c.rotate(d * PI / 180); c.font = '700 ' + Math.round(size) + 'px "Changa", "Readex Pro", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(t, 0, size * .06); c.restore();
    }
    return g;
  }
  T.turn = function (h, ms) {                 // the rose so that the way the car heads is at the top
    if (!rose) return;
    var d = ((-h - turned) % 360 + 540) % 360 - 180;
    turned += d;
    rose.cv.style.transition = 'transform ' + (ms == null ? 950 : ms) + 'ms ' + (ms > 1200 ? 'cubic-bezier(.2,.7,.2,1)' : 'linear');
    rose.cv.style.transform = 'rotate(' + turned.toFixed(1) + 'deg)';
  };

  // ---------- drawing both, once for each size and mode ----------
  function lights() {
    if (glow) return;
    var h = $('home');
    glow = document.createElement('i'); glow.className = 'tb-glow'; glowI = document.createElement('i'); glowI.className = 'tb-glow ice';
    h.insertBefore(glow, $('ckSpd')); h.insertBefore(glowI, $('ckSpd'));       // over the map and its faded edges, under the dials
  }
  T.draw = function () {
    var k = kit(), b1 = $('ckSpd'), b2 = $('ckPr');
    if (!k || !b1 || !b2) return;
    var lim = K.limit(), sig = [Math.round(b1.getBoundingClientRect().width), lim, App.theme.key, App.settings.digits].join(), h = App.nav.here();
    if (sig === key && F) return;
    lights();
    var i, a = [], b = [], n = k.n, tw = SHAPE[k.shape].tw, seg = (SWEEP - GAP * (SEG - 1)) / SEG, p = k.per ? seg / k.per : 0, rest = (1 - SHAPE[k.shape].wide) / 2;
    for (i = 0; i < n; i++) a.push(A0 - tw * .5 + (i + rest) * SWEEP / n);
    F = make(b1, 'tbF', a, SWEEP / n, k, HEAT[k.left], function (j) { return (j + .5) * max() / n >= lim; });
    if (k.right) {
      for (i = 0; i < SEG * k.per; i++) b.push(A0 - tw * .5 + Math.floor(i / k.per) * (seg + GAP) + (i % k.per + rest) * p);
      I = make(b2, 'tbI', b, p, k, HEAT[k.right]); rose = null;
      if (I) { I.cv.style.transition = 'none'; I.cv.style.transform = ''; }
    } else { I = null; rose = compass(b2); turned = 0; T.turn(App.loc.heading || App.store.get('heading', 0) || 0, 0); }
    if (!F || (!I && !rose)) { F = I = rose = null; return; }
    key = sig; lastI = '';
    fire(count(show)); day(null, true);
    T.at = h;
  };

  // ---------- run up when the app opens or the mode changes ----------
  var SOUND = {        // three voices [from Hz, to Hz, loudness, wave], the air rushing with them, how long it lasts
    sport: { v: [[46, 210, .5, 'sawtooth'], [92.6, 421, .3, 'sawtooth'], [320, 1460, .09, 'triangle']], air: .55, top: 3200 },
    desert: { v: [[28, 74, .62, 'sawtooth'], [42.4, 112, .42, 'sawtooth'], [57, 149, .2, 'square']], air: .3, top: 900 },       // a big engine, low
    city: { v: [[196, 587, .2, 'sine'], [294, 880, .12, 'sine'], [392, 1175, .06, 'triangle']], air: .1, top: 4200 },             // an electric one
    eco: { v: [[262, 392, .2, 'sine'], [330, 494, .14, 'sine'], [392, 659, .09, 'sine']], air: .2, top: 2400 }
  };
  function spool() {
    if (App.settings.tbSound === false || !App.audioCtx) return;
    var c = App.audioCtx(), q = SOUND[App.theme.key];
    if (!c || !q) return;
    try {
      if (c.state === 'suspended' && c.resume) c.resume();
      var t = c.currentTime + .03, out = c.createGain(), lp = c.createBiquadFilter(), i;
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.exponentialRampToValueAtTime(q.top, t + 1.05); lp.frequency.exponentialRampToValueAtTime(260, t + 2.3);
      out.gain.setValueAtTime(.0001, t); out.gain.exponentialRampToValueAtTime(.17, t + .9); out.gain.setValueAtTime(.17, t + 1.05); out.gain.exponentialRampToValueAtTime(.0001, t + 2.35);
      lp.connect(out); out.connect(c.destination);
      q.v.forEach(function (o) {
        var s = c.createOscillator(), g = c.createGain();
        s.type = o[3]; s.frequency.setValueAtTime(o[0], t); s.frequency.exponentialRampToValueAtTime(o[1], t + 1.0); s.frequency.exponentialRampToValueAtTime(o[0] * 1.15, t + 2.3);
        g.gain.value = o[2]; s.connect(g); g.connect(lp); s.start(t); s.stop(t + 2.4);
      });
      var nb = c.createBuffer(1, Math.floor(c.sampleRate * 2.4), c.sampleRate), d = nb.getChannelData(0);
      for (i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      var ns = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain();
      ns.buffer = nb; bp.type = 'bandpass'; bp.Q.value = .8; ng.gain.value = q.air;
      bp.frequency.setValueAtTime(240, t); bp.frequency.exponentialRampToValueAtTime(q.top * .8, t + 1.05); bp.frequency.exponentialRampToValueAtTime(200, t + 2.3);
      ns.connect(bp); bp.connect(ng); ng.connect(lp); ns.start(t); ns.stop(t + 2.4);
    } catch (e) { /* an old sound engine */ }
  }
  var lap = 0;
  T.ignite = function (quiet) {
    if (!kit()) return;
    T.draw();
    if (!F) return;
    var me = ++lap, t0 = 0, UP = 950, HOLD = 130, DOWN = 850, num = $('ckNum'), b = document.body, N = F.a.length, top = max();
    busy = true; cancelAnimationFrame(anim);
    if (!quiet) spool();
    b.classList.add('tb-run');
    if (rose) { var h = -turned; turned -= 359; T.turn(h, 1900); }
    (function step(t) {
      if (me !== lap || !F) return;           // another mode was chosen meanwhile
      t0 = t0 || t || 0;
      var x = t ? t - t0 : 0, k = x < UP ? 1 - Math.pow(1 - x / UP, 2.2) : x < UP + HOLD ? 1 : Math.max(0, 1 - (x - UP - HOLD) / DOWN);
      if (x >= UP + HOLD) k = k * k * (3 - 2 * k);
      fire(Math.max(x < UP ? 0 : count(v), Math.round(k * N))); num.textContent = App.d(Math.round(Math.max(k * top, x < UP ? 0 : v)));
      num.classList.toggle('c3', num.textContent.length > 2);
      if (I) { var m = Math.round(k * I.a.length); paint(I, [[0, m, 1]], m - 1); }
      if (x < UP + HOLD + DOWN) { requestAnimationFrame(step); return; }
      busy = false; show = v; F.n = -1; fire(count(v)); day(null, true);
      num.textContent = App.d(Math.round(v)); num.classList.toggle('c3', v >= 99.5);
      b.classList.remove('tb-run');
    })(0);
  };
  T.test = function () { return { n: F && F.n, busy: busy, day: lastI, turned: Math.round(turned), rose: !!rose }; };

  // ---------- joined to the cockpit ----------
  [['eco', 'اقتصادي', 'أوراق خضراء تحمرّ إذا أسرعت، ومعها هدوء سواقتك وصرف البنزين تقريباً', '#050b08', 160],
    ['city', 'مدينة', 'أضواء المدينة، ومعها أقرب محطة ومسجد بلمسة وحدة', '#060914', 140],
    ['desert', 'بر', 'كفر البر يولّع مع السرعة، وبوصلة بدل عداد الصلاة، وطريق الرجعة للمخيم', '#0b0804', 140],
    ['sport', 'رياضي', 'توربين نار يشتعل مع سرعتك، ومعه توقيت ٠–١٠٠ وقوة الجي', '#07080a', 240]].forEach(function (m) {
    App.theme.SKINS[m[0]] = { name: m[1], sub: m[2], layout: 'cockpit', viz: 'none', metal: 'silver', font: '"Changa"', bg: m[3], fg: '#ffffff', inset: .05, max: m[4] };
    App.theme.ORDER.unshift(m[0]);
  });
  ['girls', 'glass'].forEach(function (k) { var i = App.theme.ORDER.indexOf(k); if (i >= 0) App.theme.ORDER.splice(i, 1); });      // made around the photos of another family
  if (!App.settings.modesV) { App.settings.modesV = 1; App.settings.theme = 'sport'; App.store.set('settings', App.settings); }
  var isDay = K.isDay;
  K.isDay = function (now) { return kit() ? false : isDay(now); };        // they stay dark: the blades are their light
  App.on('loc', function (f) {
    v = f && f.speed != null && f.src !== 'last' ? Math.max(0, f.speed) : 0;
    if (!kit()) return;
    if (!busy) run(v, 850);
    if (rose && f && f.heading != null) {
      T.turn(f.heading);
      if (T.at && App.geo.dist(T.at.lat, T.at.lon, f.lat, f.lon) > 15000) { key = ''; T.draw(); }      // far enough for the Qibla to lie elsewhere
    }
  });
  App.on('road', function () { T.draw(); });
  App.on('settings', function () { T.draw(); });
  App.on('skin', function (k) {
    key = ''; lap++; busy = false; document.body.classList.remove('tb-run');
    document.body.setAttribute('data-fam', KIT[k] ? 'turbine' : '');
    if (glow) glow.style.display = glowI.style.display = KIT[k] ? '' : 'none';
    if (KIT[k] && T.ready) setTimeout(function () { T.ignite(); }, 60);
  });
  window.addEventListener('resize', function () { key = ''; setTimeout(T.draw, 260); });
  T.start = function () {
    T.draw();
    setInterval(function () { if (kit() && !busy) day(); }, 20000);
    setInterval(function () { if (App.loc.heading != null) App.store.set('heading', Math.round(App.loc.heading)); }, 60000);
    var tries = 0;
    (function wait() {                      // after the opening picture and the first-start pages
      if (document.querySelector('.intro') || $('welcome') || document.body.classList.contains('booting')) { if (tries++ < 400) setTimeout(wait, 150); return; }
      T.ready = true; T.draw(); T.ignite();
    })();
    var gone = 0;
    document.addEventListener('visibilitychange', function () {          // the car was off, or another app was in front for long
      if (document.hidden) gone = Date.now(); else if (gone && Date.now() - gone > 180000) setTimeout(T.ignite, 500);
    });
  };
})();
