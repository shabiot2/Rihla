/* dashcam.js — داش كام of رحلة (رحلة لايت and رحلة 5 share this file): the cameras on the unit record the road
   non-stop, in clips of a few minutes. When the room given to the clips is full (or the unit has less than 1 GB
   free) the oldest clips make room; kept ones («احفظ آخر مقطعين») stay. The recording itself runs in the shell, a
   service with the app out of sight, and it starts again with the unit. ES5, for Android 4.4.

   var dc = DashCam(host)   host: { call(cmd, arg) -> string, toast(t), load(k, d), save(k, v), dg(s), esc(s), say(t)?,
                            about()? -> the unit and the version, in words }
   dc.render(el)            the page: the live picture of the camera, state, start/stop, the clips, then the choices
   dc.render(el, true)      only its top: the live picture, the state and the buttons (the home screen of a wide unit);
                            host.page() opens the whole page from there
   dc.ensure()              at start: records again if it was on and the recorder went quiet
   dc.recording()           true while a clip is being written (for a dot on the home screen)
   dc.fix({spd, acc, t})    every GPS fix (km/h, metres, ms): hard braking or a sudden stop keeps that moment's clips */
(function () {
  'use strict';
  var GB = 1073741824;

  window.DashCam = function (host) {
    var DC = {}, box = null, mini = false, timer = 0, cams = null;
    var view = -1, looking = -1, liveT = 0, okp = false, pic = '', seen = { ts: '', at: 0, dark: 0, n: 0 }, wired = null;
    var DEF = { on: 0, ids: [0], a: 0, min: 3, gb: 4, auto: 1 };

    function cfg() {
      var c = host.load('dashcam', null) || {};
      for (var k in DEF) if (c[k] === undefined) c[k] = DEF[k];
      return c;
    }
    function keep(c) { host.save('dashcam', c); }
    function call(a) { var r = host.call('cam', a); return r === null || r === undefined ? '' : String(r); }
    function state() { try { return JSON.parse(call('st') || '{}') || {}; } catch (e) { return {}; } }
    function list() {
      if (cams) return cams;
      try { cams = JSON.parse(call('list') || '[]') || []; } catch (e) { cams = []; }
      return cams;
    }
    // each camera's last word: "rec <file>" or "err <why>", with its time
    function words(s, ids) {
      var out = [];
      for (var i = 0; i < ids.length; i++) {
        var v = s['s' + ids[i]];
        if (!v) continue;
        var k = String(v).indexOf(' ');
        out.push({ i: ids[i], t: +String(v).slice(0, k), w: String(v).slice(k + 1) });
      }
      return out;
    }
    function live_(s, c) {           // a clip began within the clip's length (and a minute and a half)
      var now = Date.now(), n = 0, w = words(s, c.ids);
      for (var i = 0; i < w.length; i++) if (/^rec /.test(w[i].w) && now - w[i].t < c.min * 60000 + 90000) n++;
      return s.on ? n : 0;
    }
    DC.recording = function () { var c = cfg(); return c.on ? live_(state(), c) > 0 : false; };

    // the first time Android asks for the camera and the storage: once allowed, it starts by itself
    function begin(c) {
      var q = c.a ? 'perm|a' : 'perm', tries = 0;
      if (call(q) === '1') {
        if (start(c)) { c.on = 1; keep(c); host.toast('بدأ التسجيل'); }
        draw();
        return;
      }
      host.toast('وافق على إذن الكاميرا والتخزين');
      (function wait() {
        setTimeout(function () {
          if (call(q + '?') === '1') { begin(cfg()); return; }
          if (++tries < 25) wait();
        }, 1600);
      })();
    }
    function start(c) {
      unlook();                              // the live picture lets the camera go: the recorder opens it
      var r = call('on|' + c.ids.join(',') + '|' + (c.a ? 1 : 0) + '|' + c.min * 60000 + '|' + String(Math.round(c.gb * GB)) +
        '|الداش كام يسجّل الطريق');
      if (r !== '1') { host.toast('ما قدرت أشغّل التسجيل' + (r && r !== '0' ? ': ' + r : '')); return false; }
      return true;
    }
    DC.ensure = function () {
      var c = cfg();
      if (!c.on) return;
      var s = state();
      if (!live_(s, c)) start(c);            // the unit started again, or the recorder went quiet
    };

    // ---------- hard braking or a crash: the clips of that moment are kept by themselves ----------
    // From the GPS speed (head units have no shock sensor): a drop of 30 km/h or more at 14 km/h a second or faster
    // (about 0.4 g) from 40 km/h and up, confirmed by the next fix so a GPS glitch does not count. Twenty seconds
    // later the newest clips move to «محفوظ», with what came after the moment in them.
    var hist = [], pend = null, lastEvent = 0;
    DC.fix = function (f) {
      var c = cfg();
      if (!c.on || !c.auto || !f || !(f.t > 0)) return;
      var v = +f.spd;
      if (!(v >= 0) || f.acc > 35) { hist = []; pend = null; return; }
      if (pend) {
        var p = pend;
        pend = null;
        if (f.t - p.t < 4500 && v <= p.to + 8) { event(); return; }
      }
      hist.push([f.t, v]);
      while (hist.length > 1 && f.t - hist[0][0] > 3500) hist.shift();
      if (f.t - lastEvent < 120000) return;
      for (var i = 0; i < hist.length - 1; i++) {
        var dt = (f.t - hist[i][0]) / 1000, dv = hist[i][1] - v;
        if (dt > 0 && dt <= 3.2 && hist[i][1] >= 40 && dv >= 30 && dv / dt >= 14) { pend = { t: f.t, to: v }; return; }
      }
    };
    function event() {
      lastEvent = Date.now();
      hist = [];
      if (!DC.recording()) return;
      host.toast('فرملة قوية — أحفظ مقطع الكاميرا');
      setTimeout(function () {
        var n = +call('keep') || 0;
        if (!n) return;
        host.toast('انحفظ مقطع الفرملة القوية، تلقاه في التسجيلات «محفوظ»');
        if (host.say) host.say('انحفظ مقطع الكاميرا');
        draw();
      }, 20000);
    }

    // ---------- the clips: DCIM/Rihla/clips (and saved) ----------
    function dir() { return call('dir'); }
    function clips(sub) {
      var d = dir(), out = [];
      if (!d) return out;
      try { out = JSON.parse(host.call('ls', d + '/' + sub) || '[]') || []; } catch (e) { out = []; }
      var r = [];
      for (var i = 0; i < out.length; i++) {
        var f = out[i];
        if (f.d || !/\.mp4$/.test(f.n)) continue;
        r.push({ n: f.n, s: f.s, sub: sub, url: 'file://' + d + '/' + sub + '/' + f.n });
      }
      return r;
    }
    function when(n) {
      var m = /^(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)_c(\d+)/.exec(n);
      if (!m) return { t: n, c: 0 };
      var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), h = d.getHours(), ap = h < 12 ? 'ص' : 'م';
      var days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      return { t: host.dg((h % 12 || 12) + ':' + m[5]) + ' ' + ap + ' · ' + days[d.getDay()] + ' ' + host.dg(d.getDate() + '/' + (d.getMonth() + 1)), c: +m[7] };
    }
    function size(b) { return b > GB ? host.dg((b / GB).toFixed(1)) + ' جيجا' : host.dg(Math.max(1, Math.round(b / 1048576))) + ' ميجا'; }

    // ---------- the page ----------
    function pills(k, opts, cur) {
      var h = '';
      for (var i = 0; i < opts.length; i++)
        h += '<button class="dc-pill' + (opts[i][0] === cur ? ' on' : '') + '" data-k="' + k + '" data-v="' + opts[i][0] + '">' + opts[i][1] + '</button>';
      return h;
    }
    // ---------- the live picture: the recorder's while it records, else the camera is opened only to look at it ----------
    function unlook() { if (looking >= 0) { call('look|off'); looking = -1; } }
    function say(t) { var w = box && box.querySelector('.dc-wait'); if (w) { w.innerHTML = t; w.hidden = !t; } }
    function tag() {
      var t = box && box.querySelector('.dc-tag');
      if (t) t.innerHTML = camName(view) + (seen.size ? ' · <span dir="ltr">' + host.dg(seen.size.replace('x', '×')) + '</span>' : '');
    }
    function live() {
      clearTimeout(liveT);
      if (!box || box.offsetParent === null) { unlook(); return; }
      if (view < 0) return;
      if (!okp && !(okp = call('perm?') === '1')) {
        say('<button class="dc-pill on" data-a="allow">اسمح للكاميرا</button>');
        liveT = setTimeout(live, 1500);
        return;
      }
      var c = cfg(), rec = c.on && c.ids.indexOf(view) >= 0;
      if (rec) unlook();
      else if (looking !== view) { call('look|' + view); looking = view; seen = { ts: '', at: Date.now(), dark: 0, n: 0 }; }
      var r = call('see|' + view), k = r.indexOf('|'), now = Date.now();
      if (!r && !rec) looking = -1;                          // let go meanwhile (another screen came in front): open it again
      if (k > 0) {
        var k2 = r.indexOf('|', k + 1), ts = r.slice(0, k), im = box.querySelector('.dc-live img');
        if (ts !== seen.ts) {
          seen.ts = ts; seen.at = now; seen.n++;
          pic = 'data:image/jpeg;base64,' + r.slice(k2 + 1);
          if (seen.size !== r.slice(k + 1, k2)) { seen.size = r.slice(k + 1, k2); tag(); }
          if (im) { im.hidden = false; im.src = pic; if (seen.n % 12 === 3) setTimeout(shade, 60); }
          say(seen.dark ? 'الصورة سودا: الكاميرا هذي ما توصل منها إشارة' : '');
        } else if (now - seen.at > 5000) say('الصورة واقفة: الكاميرا ما ترسل صور جديدة');
      } else if (now - seen.at > 2500) {
        var e = r.slice(1);
        say(e && !/^rec /.test(e) ? host.esc(why(e.replace(/^err /, ''))) : 'ينتظر صورة الكاميرا…');
      }
      liveT = setTimeout(live, k > 0 ? 140 : 400);
    }
    // all black, or one flat colour: nothing comes out of that camera
    function shade() {
      var im = box && box.querySelector('.dc-live img');
      if (!im || !im.naturalWidth) return;
      try {
        var cv = document.createElement('canvas'), x = cv.getContext('2d');
        cv.width = 32; cv.height = 18;
        x.drawImage(im, 0, 0, 32, 18);
        var d = x.getImageData(0, 0, 32, 18).data, sum = 0, sq = 0, n = d.length / 4;
        for (var i = 0; i < d.length; i += 4) { var l = (d[i] + d[i + 1] * 2 + d[i + 2]) / 4; sum += l; sq += l * l; }
        var m = sum / n;
        seen.dark = m < 20 && sq / n - m * m < 30 ? 1 : 0;
      } catch (e) { /* no canvas: say nothing */ }
    }
    function camName(i) {
      var cl = list(), f = 0;
      for (var k = 0; k < cl.length; k++) if (cl[k].i === i) f = cl[k].f;
      return 'الكاميرا ' + host.dg(i + 1) + (f === 1 ? ' (أمامية)' : '');
    }
    // what is wired to the unit, in one line: the cameras Android hands to the apps, and what sits on USB
    function unit() {
      if (wired !== null) return wired;
      var u = [], all = [];
      try { u = (JSON.parse(host.call('probe', '') || '{}') || {}).usb || []; } catch (e) { u = null; }
      for (var i = 0; u && i < u.length; i++)
        all.push((u[i].pr || u[i].m || 'جهاز') + ' ' + (+u[i].v).toString(16) + ':' + (+u[i].p).toString(16) + ' (' + u[i].c + '/' + u[i].ic + ')');
      wired = 'كاميرات الشاشة: ' + host.dg(list().length) + ' — USB: ' + (u === null ? '؟' : all.length ? host.esc(all.join('، ')) : 'ما فيه شي موصّل') +
        (host.about ? ' — ' + host.esc(host.about()) : '');
      return wired;
    }

    function draw() {
      if (!box) return;
      var c = cfg(), s = state(), cl = list(), n = live_(s, c), w = words(s, c.ids), err = '', i;
      if (view < 0 && cl.length) {
        view = c.ids.length && c.ids[0] < cl.length ? c.ids[0] : cl[0].i;
        for (i = 0; i < cl.length; i++) if (cl[i].i === c.v) view = c.v;         // the one he looked at last
      }
      for (i = 0; i < w.length; i++) if (/^err /.test(w[i].w) && (!n || w[i].t > Date.now() - 60000)) err = w[i].w.slice(4);
      var head;
      if (!cl.length) head = '<b>ما لقيت كاميرا في الشاشة</b><small>إذا عندك كاميرا DVR شغّالة في برنامج ثاني، قفّله وارجع هنا.</small>';
      else if (c.on && n) head = '<b><i class="dc-dot"></i>يسجّل الحين</b><small>' + host.dg(n) + ' من ' + host.dg(c.ids.length) +
        ' كاميرا · مقاطع ' + host.dg(c.min) + ' د · يحفظ آخر ' + host.dg(c.gb) + ' جيجا ويمسح الأقدم</small>';
      else if (c.on) head = '<b>يحاول يسجّل…</b><small>' + (err ? host.esc(why(err)) : 'ينتظر الكاميرا') + '</small>';
      else head = '<b>التسجيل متوقف</b><small>شغّله ويسجّل على طول، حتى والبرنامج مو قدامك، ويرجع يشتغل مع تشغيل الشاشة.</small>';
      var camH = '', recH = '';
      for (i = 0; i < cl.length; i++) {
        camH += '<button class="dc-pill' + (cl[i].i === view ? ' on' : '') + '" data-k="view" data-v="' + cl[i].i + '">' + camName(cl[i].i) + '</button>';
        recH += '<button class="dc-pill' + (c.ids.indexOf(cl[i].i) >= 0 ? ' on' : '') + '" data-k="cam" data-v="' + cl[i].i + '">' + camName(cl[i].i) + '</button>';
      }
      var top = '<div class="dc-top">' +
        (cl.length ? '<div class="dc-live"><img alt=""' + (pic ? ' src="' + pic + '"' : ' hidden') + '><div class="dc-wait"' + (pic ? ' hidden' : '') +
          '>ينتظر صورة الكاميرا…</div><span class="dc-tag"></span></div>' : '') +
        '<div class="dc-side"><div class="dc-st' + (c.on && n ? ' on' : err && c.on ? ' err' : '') + '">' + head + '</div>' +
        (cl.length > 1 ? '<div class="dc-pills dc-views">' + camH + '</div>' : '') +
        '<div class="dc-acts"><button class="dc-go' + (c.on ? ' stop' : '') + '" data-a="go">' + (c.on ? 'وقّف التسجيل' : 'شغّل التسجيل') + '</button>' +
        (mini ? '<button data-a="all">التسجيلات</button>' : '<button class="dc-keep" data-a="keep">احفظ آخر مقطعين</button>') + '</div></div></div>';
      if (mini) {
        box.innerHTML = '<div class="dc">' + top + '</div>';
        tag();
        live();
        return;
      }
      var all = clips('saved').concat(clips('clips'));
      all.sort(function (a, b) { return a.n < b.n ? 1 : -1; });
      var used = 0, rows = '', now = {};
      for (i = 0; c.on && n && i < w.length; i++) if (/^rec /.test(w[i].w)) now[w[i].w.slice(4)] = 1;       // being written
      for (i = 0; i < all.length; i++) {
        used += all[i].s;
        if (i >= 60) continue;
        var t = when(all[i].n);
        rows += '<div class="dc-row" data-i="' + i + '"><span class="dc-play-ic"></span><span class="dc-t"><b>' + t.t + '</b><small>الكاميرا ' +
          host.dg(t.c + 1) + ' · ' + (now[all[i].n] ? 'يتسجّل الحين' : size(all[i].s) + (all[i].sub === 'saved' ? ' · محفوظ' : '')) + '</small></span></div>';
      }
      DC.all = all;
      DC.now = now;
      box.innerHTML = '<div class="dc">' + top +
        '<div class="dc-lbl dc-h">التسجيلات' + (all.length ? ' <small>' + host.dg(all.length) + ' مقطع · ' + size(used) + '</small>' : '') + '</div>' +
        (rows || '<p class="dc-note">المقاطع تظهر هنا بعد ما يبدأ التسجيل. تلقاها كمان في الذاكرة: DCIM/Rihla</p>') +
        '<div class="dc-lbl dc-h">إعدادات التسجيل</div>' +
        (cl.length > 1 ? '<div class="dc-sec"><span class="dc-lbl">الكاميرات اللي تسجّل</span><div class="dc-pills">' + recH + '</div></div>' : '') +
        '<div class="dc-sec"><span class="dc-lbl">الصوت</span><div class="dc-pills">' + pills('a', [[0, 'بدون صوت'], [1, 'مع الصوت']], c.a ? 1 : 0) + '</div></div>' +
        '<div class="dc-sec"><span class="dc-lbl">طول المقطع</span><div class="dc-pills">' +
        pills('min', [[1, 'دقيقة'], [3, host.dg(3) + ' دقائق'], [5, host.dg(5) + ' دقائق']], c.min) + '</div></div>' +
        '<div class="dc-sec"><span class="dc-lbl">المساحة للتسجيلات</span><div class="dc-pills">' +
        pills('gb', [[2, host.dg(2) + ' جيجا'], [4, host.dg(4) + ' جيجا'], [8, host.dg(8) + ' جيجا'], [16, host.dg(16) + ' جيجا']], c.gb) + '</div></div>' +
        '<div class="dc-sec"><span class="dc-lbl">حفظ تلقائي</span><div class="dc-pills">' +
        pills('auto', [[1, 'عند الفرملة القوية'], [0, 'لا']], c.auto ? 1 : 0) + '</div></div>' +
        '<p class="dc-note dc-unit">' + unit() + '</p></div>';
      tag();
      live();
    }
    function why(e) {
      if (/busy|in use|connect|Fail to connect|being used/i.test(e)) return 'الكاميرا مشغولة مع برنامج ثاني (مثل DVR أو كاميرا الرجوع)، بيرجع يحاول';
      if (/permission|denied|Permission/i.test(e)) return 'محتاج إذن الكاميرا والتخزين';
      if (/ENOSPC|space/i.test(e)) return 'الذاكرة ممتلية';
      return 'ما اشتغلت الكاميرا، بيرجع يحاول (' + e.slice(0, 60) + ')';
    }
    function tap(e) {
      var b = e.target;
      while (b && b !== box && !(b.getAttribute && (b.getAttribute('data-k') || b.getAttribute('data-a') || b.getAttribute('data-i')))) b = b.parentNode;
      if (!b || b === box) return;
      var c = cfg(), k = b.getAttribute('data-k'), v = +b.getAttribute('data-v'), a = b.getAttribute('data-a'), i = b.getAttribute('data-i');
      if (a === 'allow') { call(c.a ? 'perm|a' : 'perm'); return; }
      if (a === 'all') { if (host.page) host.page(); return; }
      if (k === 'view') { view = c.v = v; keep(c); pic = ''; seen = { ts: '', at: Date.now(), dark: 0, n: 0 }; draw(); return; }
      if (k === 'cam') {
        var at = c.ids.indexOf(v);
        if (at >= 0 && c.ids.length > 1) c.ids.splice(at, 1); else if (at < 0) c.ids.push(v);
        c.ids.sort();
      } else if (k) c[k] = v;
      if (k) { keep(c); if (c.on && k !== 'auto') start(c); draw(); return; }
      if (a === 'go') {
        if (c.on) { c.on = 0; keep(c); call('off'); host.toast('وقّف التسجيل'); draw(); }
        else begin(c);
        setTimeout(draw, 2500);
        return;
      }
      if (a === 'keep') {
        var nk = +call('keep') || 0;
        host.toast(nk ? 'انحفظ ' + host.dg(nk) + ' مقطع، ما راح ينمسح' : 'ما فيه مقاطع للحين');
        draw();
        return;
      }
      if (i !== null && DC.all && DC.all[+i]) {
        if (DC.now[DC.all[+i].n]) host.toast('هذا المقطع يتسجّل الحين، يفتح لما يكتمل');
        else play(DC.all[+i]);
      }
    }
    // ---------- a clip on the screen ----------
    function play(f) {
      var t = when(f.n), ov = document.createElement('div');
      ov.className = 'dc-player';
      ov.innerHTML = '<video src="' + f.url + '" controls autoplay playsinline></video><div class="dc-bar"><b>' + t.t + '</b>' +
        (f.sub === 'clips' ? '' : '<small>محفوظ</small>') + '<button data-p="del">احذف</button><button data-p="x">رجوع</button></div>';
      unlook();
      document.body.appendChild(ov);
      var vid = ov.querySelector('video');
      vid.onerror = function () {
        var m = document.createElement('p');
        m.className = 'dc-bad';
        m.innerHTML = f.s < 50000 ? 'المقطع فاضي: انقطع قبل ما يكتمل' : 'ما انفتح المقطع هنا (رمز ' + (vid.error ? vid.error.code : '؟') + '). تلقاه في DCIM/Rihla/' + f.sub;
        ov.appendChild(m);
      };
      ov.onclick = function (e) {
        var p = e.target.getAttribute && e.target.getAttribute('data-p');
        if (!p) return;
        var v = ov.querySelector('video');
        try { v.pause(); v.removeAttribute('src'); v.load(); } catch (x) { /* gone */ }
        if (p === 'del') host.toast(call('rm|' + f.sub + '/' + f.n) === '1' ? 'انحذف المقطع' : 'ما انحذف (يمكن يسجّل فيه الحين)');
        ov.parentNode.removeChild(ov);
        draw();
      };
    }

    DC.toggle = function () {          // a key on a keyboard (and the tests): on / off with the saved choices
      var c = cfg();
      if (c.on) { c.on = 0; keep(c); call('off'); host.toast('وقّف التسجيل'); } else begin(c);
    };
    DC.render = function (el, small) {
      box = el;
      mini = !!small;
      cams = wired = null;
      box.onclick = tap;
      draw();
      clearTimeout(timer);
      (function again() { timer = setTimeout(function () { if (box && box.offsetParent !== null) { draw(); again(); } }, 15000); })();
    };
    DC.close = function () { clearTimeout(timer); clearTimeout(liveT); unlook(); box = null; pic = ''; view = -1; };
    return DC;
  };
})();
