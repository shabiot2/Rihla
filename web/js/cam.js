/* cam.js — داش كام in رحلة 5: js/dashcam.js is رحلة لايت's (the build copies it in), this is its host. The cameras on the
   unit record the road non-stop in clips of a few minutes; the recording runs in the shell with the app out of sight
   and starts again with the unit. */
(function () {
  'use strict';
  var DC = App.dashcam = window.DashCam ? window.DashCam({
    call: function (c, a) { return App.Native.has ? App.Native.call(c, a) : ''; },
    toast: function (t) { App.toast(t); },
    load: function (k, d) { return App.store.get(k, d); },
    save: function (k, v) { App.store.set(k, v); },
    dg: function (x) { return App.d(x); },
    esc: App.esc,
    about: function () { return App.android.name + ' — رحلة ' + App.d(App.VERSION); },
    say: function (t) { if (App.settings.voice !== false && App.nav && App.nav.say) App.nav.say(t); }
  }) : null;
  App.panelDefs.cam = {
    title: 'داش كام',
    render: function (body) {
      if (!DC) { body.innerHTML = '<p class="note">الداش كام ما وصل في هذي النسخة.</p>'; return; }
      if (!App.Native.has) { body.innerHTML = '<p class="note">الداش كام يشتغل في شاشة السيارة.</p>'; return; }
      DC.render(body);
    }
  };
  App.on('panel', function (name) { if (name !== 'cam' && DC) DC.close(); });
  // hard braking or a sudden stop keeps the clips of that moment (js/dashcam.js)
  App.on('loc', function (f) { if (DC && f && f.src !== 'last') DC.fix({ spd: f.speed, acc: f.acc, t: f.t || Date.now() }); });
  // a red dot on the dashboard while it records
  function dot() {
    var d = App.$('camDot');
    if (d && DC && App.Native.has) d.classList.toggle('hidden', !DC.recording());
  }
  setTimeout(function () { if (DC && App.Native.has) { DC.ensure(); setTimeout(dot, 4000); } }, 9000);     // records again if it was on
  setInterval(dot, 30000);
})();
