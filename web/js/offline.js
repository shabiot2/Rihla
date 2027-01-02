/* offline.js — internet status: the chip, and «net» for whoever needs to know. */
(function () {
  'use strict';
  var O = App.net = { online: true };
  App.offline = false;

  function set(on) {
    if (on === O.online) return;
    O.online = on;
    App.offline = !on;
    document.body.classList.toggle('is-offline', !on);
    App.$('netChip').classList.toggle('hidden', on);
    App.emit('net', on);
    App.toast(on ? 'رجع الاتصال بالإنترنت' : 'بدون إنترنت — الخريطة والصلاة والـGPS والراديو شغّالة', 3500);
  }
  function check() {
    var on;
    if (App.Native.has) on = App.Native.call('net', '') !== '0';
    else on = navigator.onLine !== false;
    set(on);
  }
  O.check = check;

  O.init = function () {
    check();
    setInterval(check, 8000);
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    App.$('netChip').onclick = function () { App.panels.open('wifi'); };
  };
})();
