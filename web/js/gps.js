/* gps.js — location intake (the car's GPS first, WebView geolocation only as a last resort), smoothed so the car
   does not hop around the map: the position feeds the map, prayer times, the city, nearby places and the odometer. */
(function () {
  'use strict';
  var L = App.loc = {
    fix: null,          // {lat, lon, speed(km/h), heading, acc, alt, t, src}
    lastNative: 0,
    heading: null
  };
  var prev = null, watchId = null;
  var sm = null, held = [], base = null;      // the smoothed position, fixes held back as jumps, where the last heading was measured from

  function ahead(lat, lon, m, brg) {          // m metres along a bearing (flat earth is plenty for a second's drive)
    var r = Math.PI / 180;
    return { lat: lat + m * Math.cos(brg * r) / 111320, lon: lon + m * Math.sin(brg * r) / (111320 * Math.cos(lat * r)) };
  }
  // The head unit's GPS wanders (a small antenna under the dash). A jump the car cannot have made is held back
  // unless the next fixes confirm it, and each fix is blended with where the car should be by now (its own speed
  // and bearing), trusting it more the better its accuracy. Everything in رحلة sees only the smoothed position.
  function filter(lat, lon, v, brg, acc, now) {
    acc = isFinite(acc) && acc > 0 ? acc : 15;
    if (!sm || now - sm.t > 8000) { held = []; sm = { lat: lat, lon: lon, t: now }; return sm; }
    var dt = Math.max(.05, (now - sm.t) / 1000), d = App.geo.dist(sm.lat, sm.lon, lat, lon);
    var reach = Math.max(30, (v + 10) * dt * 1.5 + acc);
    if (d > reach) {
      held.push({ lat: lat, lon: lon });
      if (held.length < 3) return null;
      var a = held[held.length - 3];
      if (App.geo.dist(a.lat, a.lon, lat, lon) > Math.max(60, (v + 10) * 4.5)) { held.shift(); return null; }
      held = []; sm = { lat: lat, lon: lon, t: now }; return sm;     // three in a row agree: the car really is there
    }
    held = [];
    var p = v > 1.5 && brg != null && dt < 3 ? ahead(sm.lat, sm.lon, v * dt, brg) : sm;
    var g = Math.max(.25, Math.min(.8, 10 / acc));
    sm = { lat: p.lat + (lat - p.lat) * g, lon: p.lon + (lon - p.lon) * g, t: now };
    return sm;
  }

  function handle(lat, lon, mps, hasSpeed, bearing, hasBearing, acc, alt, src) {
    if (!isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0)) return;
    var now = Date.now(), own = hasSpeed && isFinite(mps) && mps >= 0;
    var kmh = own ? mps * 3.6 : (prev ? prev.speed : 0), gb = hasBearing && isFinite(bearing) ? bearing : null;
    if (kmh > 320) kmh = prev ? prev.speed : 0;          // outlier
    var p = filter(lat, lon, kmh / 3.6, gb != null ? gb : L.heading, acc, now);
    if (!p) return;                                       // a jump, held back until it repeats
    var moved = prev ? App.geo.dist(prev.lat, prev.lon, p.lat, p.lon) : 0, dt = prev ? (now - prev.t) / 1000 : 0;
    if (!own && prev && dt > .4 && dt < 6) kmh = moved / dt * 3.6;
    if (kmh < 1.5) kmh = 0;                                // stationary jitter
    // the heading: the GPS's own bearing at speed, else the smoothed track over at least 20 m; kept when stopped
    var heading = L.heading;
    if (gb != null && kmh > 5) {                         // small wobbles are averaged out; a real turn is taken at once
      var dh = heading == null ? 180 : ((gb - heading + 540) % 360) - 180;
      heading = Math.abs(dh) < 45 ? (heading + dh * .6 + 360) % 360 : gb; base = p;
    }
    else if (kmh > 5) {
      if (!base) base = { lat: p.lat, lon: p.lon };
      else if (App.geo.dist(base.lat, base.lon, p.lat, p.lon) > 20) { heading = App.geo.bearing(base.lat, base.lon, p.lat, p.lon); base = { lat: p.lat, lon: p.lon }; }
    }
    L.heading = heading;
    // distance driven (the maintenance odometer in tasks.js listens to this)
    if (prev && dt > 0 && dt < 10 && kmh > 2 && (acc || 0) < 60 && moved < dt * 90) App.emit('moved', moved);
    var fix = { lat: p.lat, lon: p.lon, speed: kmh, heading: heading, acc: acc, alt: alt, t: now, src: src, raw: { lat: lat, lon: lon } };
    prev = fix;
    L.fix = fix;
    App.emit('loc', fix);
  }
  // a remembered position (from before the engine started)
  function lastKnown(lat, lon, acc, alt, time) {
    if (L.fix && L.fix.src !== 'last') return;
    L.fix = { lat: lat, lon: lon, speed: 0, heading: L.heading, acc: acc, alt: alt, t: Date.now(), src: 'last', when: time };
    App.emit('loc', L.fix);
  }

  // satellites from the head unit's GPS receiver (Android 7+)
  window.onGnss = function (used, total) { L.sats = { used: used, total: total, t: Date.now() }; };

  // called by the Android shell (see app_code.py)
  window.onNativeLoc = function (lat, lon, spd, hasSpd, brg, hasBrg, acc, time, alt) {
    if (time > 0 && Date.now() - time > 120000) { lastKnown(lat, lon, acc, alt, time); return; }
    L.lastNative = Date.now();
    handle(lat, lon, spd, hasSpd, brg, hasBrg, acc, alt, 'gps');
  };

  function startWeb() {
    if (!navigator.geolocation || watchId != null) return;
    try {
      watchId = navigator.geolocation.watchPosition(function (p) {
        var c = p.coords;
        // the car's own GPS has priority; on the head unit the network's rough guesses (Wi-Fi, towers) never move the car
        if (Date.now() - L.lastNative < (App.Native.has ? 30000 : 4000)) return;
        if (App.Native.has && !(c.accuracy <= 80)) return;
        handle(c.latitude, c.longitude, c.speed, c.speed != null && !isNaN(c.speed), c.heading,
          c.heading != null && !isNaN(c.heading), c.accuracy, c.altitude, 'web');
      }, function () { watchId = null; }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    } catch (e) { watchId = null; }
  }
  window.onPerm = function () {
    if (watchId != null) { try { navigator.geolocation.clearWatch(watchId); } catch (e) { } watchId = null; }
    startWeb();
  };

  // a one-line description of the GPS state (settings / «where am I»)
  L.status = function () {
    var f = L.fix, now = Date.now(), sat = L.sats && now - L.sats.t < 15000 ? L.sats : null;
    var stale = !f || f.src === 'last' || now - f.t > 6000;
    if (!f) return 'جارٍ البحث عن إشارة GPS…' + (sat ? ' (' + App.d(sat.total) + ' قمر مرئي)' : '');
    if (f.src === 'last') return 'آخر موقع معروف — جارٍ التقاط الأقمار';
    if (stale) return 'إشارة GPS ضعيفة';
    return (f.src === 'gps' ? 'GPS السيارة' : 'موقع تقريبي') + (sat ? ' • ' + App.d(sat.used) + '/' + App.d(sat.total) + ' قمر' : '') +
      ' • ±' + App.d(Math.round(f.acc || 0)) + ' م';
  };
  L.start = function () { startWeb(); };
})();
