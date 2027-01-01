#!/usr/bin/env python3
"""liteui.py — screenshots of رحلة لايت (lite/) in Chromium with a stand-in for the Android shell.

    python3 build/liteui.py [OUTDIR]        # needs: pip install playwright && playwright install chromium

Each shot: page errors (must be none), whether the page fits the screen, and a PNG in OUTDIR (default tmp/lite).
"""
import datetime
import json
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'tmp', 'lite')
URL = 'file://' + os.path.join(ROOT, 'lite', 'index.html')
APPS = [{'p': 'com.google.android.apps.maps', 'l': 'خرائط'}, {'p': 'com.waze', 'l': 'Waze'},
        {'p': 'com.android.music', 'l': 'الموسيقى'}, {'p': 'com.example.dvr', 'l': 'DVR'}]
SHELL = '''
(function () {
  var apps = %s;
  window.__calls = [];
  window.prompt = function (c, a) {
    window.__calls.push([c, a]);
    if (c === 'ping') return 'pong';
    if (c === 'apps') return JSON.stringify(apps);
    if (c === 'launch' || c === 'tts' || c === 'tube') return '1';
    if (c === 'cam') {                       // the dash cam of the shell, pretended: two cameras, a few clips
      var cam = window.__cam = window.__cam || { on: 0 };
      if (a === 'list') return JSON.stringify([{ i: 0, f: 0 }, { i: 1, f: 1 }]);
      if (a === 'st') return JSON.stringify(cam);
      if (/^perm/.test(a)) return '1';
      if (a === 'dir') return '/sdcard/DCIM/Rihla';
      if (/^on[|]/.test(a)) {
        cam.on = 1;
        a.split('|')[1].split(',').forEach(function (i) { cam['s' + i] = Date.now() + ' rec 20261224_141000_c' + i + '.mp4'; });
        return '1';
      }
      if (a === 'off') { cam.on = 0; return '1'; }
      if (a === 'keep') return '2';
    if (/^look/.test(a)) { cam.look = a === 'look|off' ? -1 : +a.slice(5); return '1'; }
    if (/^see/.test(a)) {                 // a road, drawn: what the shell's camera would show
      var si = +a.slice(4);
      if (window.__camWhy) return '!' + window.__camWhy;
      if (cam.look !== si && !(cam.on && cam['s' + si])) return '';
      var cv = document.createElement('canvas'), x = cv.getContext('2d'), tk = Date.now();
      cv.width = 640; cv.height = 360;
      if (!window.__camDark) {
        x.fillStyle = si ? '#6d7f8c' : '#8fc3ea'; x.fillRect(0, 0, 640, 200);
        x.fillStyle = '#4b4f52'; x.beginPath(); x.moveTo(250, 200); x.lineTo(390, 200); x.lineTo(760, 360); x.lineTo(-120, 360); x.fill();
        x.fillStyle = '#c9b48a'; x.fillRect(0, 190, 640, 12);
        x.fillStyle = '#fff'; for (var q = 0; q < 5; q++) x.fillRect(316, 210 + ((q * 34 + tk / 20) %% 150), 8, 16);
      }
      return tk + '000|1280x720|' + cv.toDataURL('image/jpeg', .7).split(',')[1];
    }
      return '0';
    }
    if (c === 'ls') {
      if (/saved$/.test(a)) return JSON.stringify([{ n: '20261223_180500_c0.mp4', d: false, s: 181000000 }]);
      return JSON.stringify([{ n: '20261224_140700_c0.mp4', d: false, s: 190000000 }, { n: '20261224_141000_c0.mp4', d: false, s: 52000000 },
        { n: '20261224_140400_c1.mp4', d: false, s: 176000000 }]);
    }
    return '';
  };
})();
''' % json.dumps(APPS, ensure_ascii=False)
UA = 'Mozilla/5.0 (Linux; Android 4.4.4; rkpx3 Build/KTU84Q) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 ' \
     'Chrome/33.0.0.0 Safari/537.36 CamryNav/3.0 (Android head unit; SDK 19)'
FIX = 'onNativeLoc(%f, %f, %f, true, %f, true, %f, Date.now(), 12)'
failed = []


def shot(pw, w, h, name, clock, steps=(), store=None, expect=None):
    b = pw.chromium.launch(args=['--allow-file-access-from-files'])      # the map tiles are read like on the unit
    ctx = b.new_context(viewport={'width': w, 'height': h}, user_agent=UA, timezone_id='Asia/Riyadh', locale='ar-SA')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(SHELL)
    if store:
        page.add_init_script('for (var k in %s) localStorage.setItem("lite." + k, JSON.stringify(%s[k]));'
                             % (json.dumps(store), json.dumps(store)))
    page.clock.install(time=datetime.datetime(*clock))
    page.goto(URL)
    page.wait_for_timeout(400)
    for s in steps:
        if isinstance(s, (int, float)):
            page.clock.run_for(int(s))
        elif s.startswith('click:'):
            page.click(s[6:])
        elif s.startswith('key:'):
            page.keyboard.press(s[4:])
            page.wait_for_timeout(1500)
        elif s.startswith('wait:'):
            page.wait_for_timeout(int(s[5:]))
        else:
            page.evaluate(s)
        page.wait_for_timeout(150)
    over = page.evaluate('''(function () {
      var bad = [], H = innerHeight, W = innerWidth;
      ['top', 'clock', 'drive', 'homeMap', 'prayer', 'feat', 'dock'].forEach(function (id) {
        var r = document.getElementById(id).getBoundingClientRect();
        if (r.bottom > H + 1 || r.right > W + 1 || r.left < -1) bad.push(id + ' ' + Math.round(r.bottom) + '/' + H);
      });
      return bad;
    })()''')
    os.makedirs(OUT, exist_ok=True)
    page.screenshot(path=os.path.join(OUT, name + '.png'))
    if expect and not page.evaluate(expect):
        over.append('expected: ' + expect)
    ok = not errors and not over
    print(('OK   ' if ok else 'FAIL ') + name, errors[:2], over)
    if not ok:
        failed.append(name)
    b.close()


def main():
    # a fix in Dammam at 87 km/h heading north-west
    drive = [FIX % (26.4467, 49.8902, 24.2, 300, 8)] + [FIX % (26.4467 + 0.0002 * i, 49.8902 - 0.0002 * i, 24.2, 300, 8)
                                                        for i in range(1, 6)]
    # King Fahd Road, Dammam towards al-Khobar: 80 km/h on the map, driven at 95, heading close to the Qibla
    kfr = [FIX % (26.41495 - 0.000773 * i, 50.07729 - 0.001563 * i, 26.4, 241, 6) for i in range(7)]
    with sync_playwright() as pw:
        shot(pw, 768, 1024, 'home_map_drive', (2026, 12, 24, 14, 20), drive + ['wait:2500'],
             expect="!document.getElementById('homeMap').hidden && document.getElementById('hmWait').hidden")
        shot(pw, 768, 1024, 'home_map_kfr_limit', (2026, 12, 24, 16, 10), kfr + ['wait:3000'] + kfr[-2:] + ['wait:1500'],
             expect="!document.getElementById('hmLim').hidden && !document.getElementById('hmRoad').hidden")
        shot(pw, 768, 1024, 'home_map_route', (2026, 12, 24, 16, 10), [FIX % (26.4300, 50.1000, 0, 0, 6), 'wait:2500',
             "L.setTarget({n: 'طريق الملك فهد', lat: 26.4100, lon: 50.0680})", 'wait:6000', FIX % (26.4301, 50.1000, 3, 200, 6), 'wait:1500'],
             expect="/بعد|كمّل/.test(document.querySelector('.m-nav') && document.querySelector('.m-nav').textContent)")
        shot(pw, 768, 1024, 'home_map_route_night', (2026, 12, 24, 20, 30), [FIX % (26.4300, 50.1000, 0, 0, 6), 'wait:2500',
             "L.setTarget({n: 'مطار الملك فهد الدولي', lat: 26.4712, lon: 49.7979})", 'wait:9000', FIX % (26.4301, 50.1000, 3, 300, 6),
             'wait:1500'], expect="/بعد|كمّل|اتبع/.test(document.querySelector('.m-nav') && document.querySelector('.m-nav').textContent)")
        shot(pw, 768, 1024, 'home_map_card', (2026, 12, 24, 16, 10), [FIX % (26.4300, 50.1000, 0, 0, 6), 'wait:2500',
             'click:#hmBox canvas', 'wait:900'], expect="document.querySelector('.m-card') && document.querySelector('.m-card').style.display === 'block'")
        shot(pw, 768, 844, 'home_map_short', (2026, 12, 24, 19, 5), kfr + ['wait:2500', 'click:#hmPod'])
        shot(pw, 1024, 600, 'home_map_landscape', (2026, 12, 24, 12, 0), drive + ['wait:2500'])
        shot(pw, 768, 1024, 'home_map_day', (2026, 12, 24, 12, 0), kfr + ['wait:2500'], {'set': {'theme': 'day', 'v13': 1}})
        shot(pw, 768, 1024, 'dashcam_off', (2026, 12, 24, 14, 20), drive + ['click:#feat [data-f="cam"]', 600],
             expect="document.querySelector('#shBody .dc-go') !== null")
        shot(pw, 768, 1024, 'dashcam_on', (2026, 12, 24, 14, 20), drive + ['click:#feat [data-f="cam"]', 600, 'click:.dc-go', 3000],
             expect="document.querySelector('.dc-st.on') !== null && window.__cam.on === 1")
        shot(pw, 768, 1024, 'dashcam_dot', (2026, 12, 24, 14, 20), drive + [40000],
             {'dashcam': {'on': 1, 'ids': [0], 'a': 0, 'min': 3, 'gb': 4}},
             expect="!document.getElementById('camDot').hidden")
        shot(pw, 768, 1024, 'dashcam_play', (2026, 12, 24, 14, 20), drive + ['click:#feat [data-f="cam"]', 600, 'click:.dc-row', 800],
             expect="document.querySelector('.dc-player video') !== null")
        shot(pw, 768, 1024, 'home_gauge', (2026, 12, 24, 14, 20), drive, {'set': {'home': 'gauge'}},
             expect="document.getElementById('homeMap').hidden")
        shot(pw, 768, 1024, 'portrait_afternoon', (2026, 12, 24, 14, 20), drive, {'set': {'home': 'gauge'}})
        shot(pw, 768, 844, 'portrait_short_over_limit', (2026, 12, 24, 19, 5),
             [FIX % (26.4467, 49.8902, 37.0, 120, 6)], {'set': {'limit': 120}})
        shot(pw, 600, 961, 'nexus7_night', (2026, 12, 25, 2, 40), [], {'set': {'ar': 1, 'h12': 0}})
        shot(pw, 768, 1024, 'alert_asr', (2026, 12, 24, 14, 33, 40), [90000], expect="!document.getElementById('alert').hidden")
        shot(pw, 768, 1024, 'no_alert_on_start', (2026, 12, 24, 14, 40), [3000], expect="document.getElementById('alert').hidden")
        shot(pw, 768, 1024, 'settings', (2026, 12, 24, 9, 0), ['click:#setBtn'])
        shot(pw, 768, 1024, 'apps', (2026, 12, 24, 9, 0), ['click:.app.add'])
        shot(pw, 768, 1024, 'dock_apps', (2026, 12, 24, 9, 0), [],
             {'apps': [{'p': a['p'], 'l': a['l']} for a in APPS[:3]]})
        shot(pw, 1024, 600, 'landscape', (2026, 12, 24, 12, 0), drive[:2])
        track = [[2644670 + 40 * i, 4989020 - 25 * i + (i % 7) * 6, 1798000000 + 5 * i] for i in range(400)]
        desert = {'track': track, 'wp': [{'n': 'المخيم', 'lat': 26.448, 'lon': 49.889, 't': 1}],
                  'tg': {'n': 'المخيم', 'lat': 26.448, 'lon': 49.889}}
        shot(pw, 768, 1024, 'map_desert', (2026, 12, 24, 16, 0), drive + ['key:M', 'wait:1500'], desert,
             expect="!document.getElementById('mapScr').hidden && document.getElementById('mLoad').hidden")
        shot(pw, 768, 1024, 'map_country', (2026, 12, 24, 16, 0), ['key:M', 'wait:1500', 'click:#mOut', 'click:#mOut',
             'click:#mOut', 'click:#mOut', 'click:#mOut', 'wait:500'], {'mapZ': 9})
        city = [FIX % (26.4300, 50.1000, 0, 0, 6)]
        shot(pw, 768, 1024, 'map_city', (2026, 12, 24, 16, 0), city + ['key:M', 'wait:2500'], {'mapZ': 13.5})
        shot(pw, 768, 1024, 'map_region', (2026, 12, 24, 16, 0), city + ['key:M', 'wait:1500'], {'mapZ': 7})
        shot(pw, 768, 1024, 'map_mark', (2026, 12, 24, 16, 0), drive + ['key:M', 'wait:1200', 'click:#mMark'])
        shot(pw, 768, 1024, 'map_points', (2026, 12, 24, 16, 0), drive + ['key:M', 'wait:1200', 'click:#mPts'], desert)
        wadi = [FIX % (24.6300, 46.6200, 0, 0, 6)]
        shot(pw, 768, 1024, 'map_wadi', (2026, 12, 24, 16, 0), wadi + ['key:M', 'wait:4000'], {'mapZ': 12.5})
        khuraim = [FIX % (25.3800, 47.2800, 0, 0, 6)]
        shot(pw, 768, 1024, 'map_desert_tracks', (2026, 12, 24, 16, 0), khuraim + ['key:M', 'wait:4000'], {'mapZ': 11.5})
        shot(pw, 768, 1024, 'map_sat_offline', (2026, 12, 24, 16, 0), wadi + ['key:M', 'wait:1500', 'click:#mLayer', 'wait:2500'],
             expect="/on-layer/.test(document.getElementById('mLayer').className)")
        shot(pw, 768, 1024, 'map_find', (2026, 12, 24, 16, 0), wadi + ['key:M', 'wait:1500', 'click:#mFind', 'wait:2500',
             "document.getElementById('mQ').value='حنيفة'; document.getElementById('mQ').dispatchEvent(new Event('input'))", 'wait:1500'],
             expect="document.querySelectorAll('#mRes .row').length > 0")
        shot(pw, 768, 1024, 'map_near', (2026, 12, 24, 16, 0), wadi + ['key:M', 'wait:1500', 'click:#mNear', 'wait:2500'],
             expect="document.querySelectorAll('#shBody .row').length > 0")
        shot(pw, 768, 1024, 'youtube_screen', (2026, 12, 24, 16, 0), ['key:Y'], {'ytq': ['سورة الملك']},
             expect="!document.getElementById('ytScr').hidden")
        for th in ('lc', 'desert', 'carbon', 'wood', 'sand', 'sea', 'palm', 'day'):
            shot(pw, 768, 1024, 'theme_' + th, (2026, 12, 24, 14, 20), drive, {'set': {'theme': th, 'v13': 1}})
        shot(pw, 768, 1024, 'sky', (2026, 12, 24, 14, 20), drive + ['click:#qibla'], {}, expect="!document.getElementById('sheet').hidden")
        wx = {'at': 1798106400000, 'lat': 26.442, 'lon': 50.109, 't': 17.6, 'code': 2, 'wind': 14,
              'days': [['2026-12-24', 21.4, 11.2, 2], ['2026-12-25', 22.0, 12.1, 0], ['2026-12-26', 20.3, 10.8, 61]]}
        shot(pw, 768, 1024, 'weather', (2026, 12, 24, 14, 20), ['click:#wx'], {'wx': wx})
        shot(pw, 768, 1024, 'trips', (2026, 12, 24, 14, 20), drive + ['key:B'], {'wx': wx})
        shot(pw, 768, 1024, 'youtube', (2026, 12, 24, 14, 20), ['key:Y'], {'ytq': ['سورة البقرة']})
        shot(pw, 768, 1024, 'tires_pick', (2026, 12, 24, 14, 20), ['click:[data-f=tpms]'])
        shot(pw, 768, 1024, 'tv_free', (2026, 12, 24, 16, 0), ['key:T'],
             expect="document.querySelectorAll('#tvList .row').length >= 8")
        shot(pw, 768, 1024, 'tv_login', (2026, 12, 24, 16, 0), ['key:T', 'click:.tv-tabs [data-tab=sub]'],
             expect="!!document.getElementById('xS')")
        shot(pw, 768, 1024, 'tv_driving', (2026, 12, 24, 16, 0), ['key:T', 'key:P'] + drive,
             expect="!/drive/.test(document.getElementById('tvBox').className)")
    if failed:
        raise SystemExit('failed: ' + ', '.join(failed))


if __name__ == '__main__':
    main()
