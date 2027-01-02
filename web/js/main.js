/* main.js — boot, Android back/resume hooks */
(function () {
  'use strict';
  window.onBackKey = function () {
    var pa = App.$('prayerAlert');
    if (!pa.classList.contains('hidden')) { pa.classList.add('hidden'); return; }
    var rm = App.$('reminder');
    if (!rm.classList.contains('hidden')) { rm.classList.add('hidden'); return; }
    if (App.$('welcome')) return;
    if (App.panels.current) { if (App.panels.stack.length) App.panels.back(); else App.panels.close(); return; }
    App.Native.call('home');   // nothing left to close: send the app to the background (GPS and the radio keep running)
  };
  window.onAppResume = function () {
    App.system.status();
    App.system.resumed();
    if (App.settings.full) App.Native.call('full', '1');
    if (App.panels.current === 'wifi' || App.panels.current === 'bt') App.panels.refresh();
    if (App.home) App.home.cpLabel();
  };

  function boot() {
    App.theme.init();
    App.prayer.recalc();
    App.nav.init();
    App.radio.init();
    App.system.init();
    App.on('net', function () { App.system.status(); });
    App.net.init();
    App.prayer.init();
    App.home.init();
    if (App.cockpit) App.cockpit.init();
    App.adhkar.init();
    if (App.trips) App.trips.init();
    if (App.tires) App.tires.init();
    if (App.map) App.map.init();
    if (App.road) App.road.init();
    // keeps the GPS and رحلاتي going while Petal Maps or another app is in front (a quiet notification)
    if (App.Native.has && App.settings.bgGps !== false) App.Native.call('bg', '1الموقع ورحلاتي شغّالة في الخلفية');
    if (App.cdata) App.cdata.init();
    App.loc.start();
    App.weather.init();
    App.on('loc', function (f) { App.prayer.setLocation(f.lat, f.lon, false); });
    if (App.settings.full) App.Native.call('full', '1');
    if (App.settings.voice) App.Native.call('tts', '');
    // after a fresh install the natural voice and the live Google map wait for the activation code: say so once a day,
    // after the first-start pages; with nothing waiting for it, offer to remove the old رحلة
    function nudge() {
      var what = App.voice.locked && App.voice.locked(), day = new Date().toDateString();
      if (App.$('welcome') || App.panels.current) return;
      if (!what || App.store.get('askCode') === day) { App.system.askOld(); return; }
      App.reminder.show({ icon: 'speak', kind: 'التفعيل', title: 'اكتب رقم التفعيل', sub: 'يرجع لك ' + what + ' — مرة وحدة بس',
        chime: false, timeout: 30000, buttons: [['go', 'الإعدادات', 'settings'], ['later', 'لاحقاً', 'clock']],
        onButton: function (k) { App.store.set('askCode', day); if (k === 'go') App.panels.open('settings'); } });
    }
    setTimeout(nudge, 7000);
    App.on('welcomeDone', function () { setTimeout(nudge, 4000); });
    document.body.classList.remove('booting');
    if (App.modes) { App.modes.start(); App.turbine.start(); }          // the four driving modes
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
