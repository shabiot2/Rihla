#!/usr/bin/env python3
"""ts7full.py — رحلة for the TS7 screen (editions/ts7) on a real Android 8.1 at 1024x600, in Tabuk (an emulator over adb).

    python3 build/ts7full.py rihla-ts7.apk        # needs adb and: pip install websocket-client pillow

Checks that it installs, leads through the first pages, opens in «رياضي», changes its four modes at a touch, shows the
Kingdom's map of Tabuk and finds ways in it without internet, plays a video inside itself, lists the TV's channels, runs the
dash cam, has no CarPlay, opens when the unit starts, and leaves no page error and no crash.
"""
import json
import re
import sys
import time
import urllib.request

import devicetest as D
import ts7test as W
from devicetest import APP, adb, check, shot

CAM = "App.Native.call('cam','%s')"


def place(p, i, kmh=50):
    """A street of Tabuk, heading north. The emulators of these Androids deliver no position, so it comes in where the shell hands it over."""
    p.js("onNativeLoc(%.5f,%.5f,%.2f,true,12,true,6,Date.now(),768)" % (28.3925 + i * .000125, 36.5660 + i * .00003, kmh / 3.6))


def video(p):
    p.js("App.panels.open('yt')")
    check('the YouTube page', p.wait("!!(L.yt&&document.querySelectorAll('#ytChips button').length>3)", 15))
    time.sleep(1)
    shot('yt')
    p.js("L.yt.restore({q:'',items:[{id:'jfKfPfyJRdk',t:'فيديو تجريبي',c:'',d:''},{id:'5qap5aO4i9A',t:'فيديو ثاني',c:'',d:''}],id:''});document.querySelector('#ytList .vid').click()")
    time.sleep(10)
    shot('yt-play')
    tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5))
    yt = [t for t in tabs if 'youtube.com/embed' in t.get('url', '')]
    d = yt[0].get('description', '').replace(' ', '') if yt else ''
    check('the video opens inside the app, beside the list', len(yt) == 1 and re.search(r'"width":5[01]\d', d), d[:200])
    if yt:
        v, errors = W.ask(yt[0], W.VIDEO)
        print('video:', v, errors[:4])
        check('the player of YouTube runs', bool(v) and not errors, v)
    p.js("document.querySelector('#ytNow [data-y=\"big\"]').click()")
    time.sleep(3)
    shot('yt-big')
    for _ in range(3):
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(1.5)
    tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5))
    check('the back key closes the video, then the page', not [t for t in tabs if 'youtube' in t.get('url', '')] and not p.js('App.panels.current'), [t.get('url') for t in tabs])


def main():
    sdk = int(adb('shell', 'getprop', 'ro.build.version.sdk'))
    print('Android', adb('shell', 'getprop', 'ro.build.version.release'), 'API', sdk)
    adb('root')
    adb('wait-for-device')
    adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
    adb('shell', 'settings', 'put', 'secure', 'location_providers_allowed', '+gps')
    adb('shell', 'wm', 'size', '1024x600')
    D.HEIGHT = 600
    adb('shell', 'wm', 'density', '160')
    adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0')
    time.sleep(10)
    D.settle()
    r = adb('install', sys.argv[1], timeout=400)
    check('installs', 'Success' in r, r[-200:])
    for q in ('ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'CAMERA', 'WRITE_EXTERNAL_STORAGE', 'READ_EXTERNAL_STORAGE', 'RECORD_AUDIO'):
        adb('shell', 'pm', 'grant', APP, 'android.permission.' + q)
    adb('logcat', '-c')
    print(adb('shell', 'am', 'start', '-W', '-n', APP + '/' + D.MAIN).replace('\n', ' | '))
    time.sleep(8)
    p = D.Page()
    check('the page is up', p.wait("!!(window.App&&App.modes&&document.readyState==='complete')", 40), p.js('navigator.userAgent'))
    print('screen', p.js("[innerWidth,innerHeight,devicePixelRatio,App.VERSION,document.documentElement.className].join(' ')"))
    check('opens in «رياضي», in Tabuk', p.js("App.theme.key+' '+App.prayer.loc.city") == 'sport تبوك', p.js("App.theme.key+' '+App.prayer.loc.city"))
    check('no CarPlay anywhere', p.js("!document.getElementById('dkCp')&&!/CarPlay/i.test(document.body.innerText)") is True)
    check('first-start page', p.wait("!!document.getElementById('wNext')", 25))
    p.tap('#wNext')
    check('second page', p.wait("!!document.getElementById('wDone')", 12))
    time.sleep(1)
    shot('first')
    p.tap('#wDone')
    check('home page', p.wait("!document.getElementById('welcome')", 15))
    for i in range(8):
        place(p, i)
        time.sleep(1)
    check('the map is ready', p.wait("!!(window.L&&L.map&&L.map.near&&document.querySelector('#wMap canvas'))", 60))
    time.sleep(4)
    ink = p.js(W.INK % '#wMap') or ''
    check('the map is painted', int((re.search(r', (\d+) colours', ink) or [0, 0])[1]) > 12, ink)
    print('fix:', p.js("JSON.stringify(App.loc.fix)"), '| road:', p.js("JSON.stringify(L.map.road)"))
    shot('sport')
    for m in ('desert', 'city', 'eco', 'sport'):
        p.tap('#mdBar [data-m="%s"]' % m)
        ok = p.wait("App.theme.key==='%s'" % m, 8)
        for i in range(4):
            place(p, 10 + i)
            time.sleep(1)
        t = p.js('JSON.stringify(App.turbine.test())')
        check('«%s» comes on' % m, ok and not json.loads(t)['busy'] and (json.loads(t)['n'] or 0) > 0, '%s | %s' % (t, p.js("document.getElementById('mdCard').innerText.replace(/\\s+/g,' ')")))
        shot(m)
    fit = json.loads(p.js("(function(){var d=document.getElementById('dock').getBoundingClientRect(),b=document.getElementById('mdBar').getBoundingClientRect();"
                          "return JSON.stringify({dock:Math.round(d.bottom),h:innerHeight,over:document.body.scrollWidth-innerWidth,bar:[Math.round(b.left),Math.round(b.right)]})})()"))
    check('it fits the screen', abs(fit['dock'] - fit['h']) <= 1 and fit['over'] <= 0, fit)
    # ways, without internet
    adb('shell', 'svc', 'wifi', 'disable')
    adb('shell', 'svc', 'data', 'disable')
    time.sleep(3)
    for n, la, lo, lo_km, hi_km in (('ضبا', 27.3517, 35.696, 150, 230), ('الوجه', 26.2445, 36.4532, 300, 380), ('الرياض', 24.7136, 46.6753, 1200, 1420)):
        t0 = time.time()
        p.js("L.setTarget({n:'%s',lat:%s,lon:%s})" % (n, la, lo))
        p.wait("(function(w){return !!w&&!!w.pts})(L.map.way())", 60)
        t1 = time.time() - t0
        p.wait("(function(w){return !!w&&!!w.legs&&w.legs.filter(function(g){return !g[2]}).length>1})(L.map.way())", 60)
        km = p.js("(function(w){return w&&w.pts?Math.round(w.total/1000):0})(L.map.way())") or 0
        check('the way to %s without internet' % n, lo_km <= km <= hi_km, '%s km, shown after %.1f s, street by street after %.1f s: %s' % (km, t1, time.time() - t0, p.js("document.querySelector('.m-nav').innerText.replace(/\\s+/g,' ')")))
    place(p, 20)
    time.sleep(2)
    shot('way')
    p.js('L.setTarget(null)')
    p.js("L.map.near([80,81,87],function(r){window.__n=r})")
    check('what is near, without internet', p.wait("!!window.__n&&window.__n.length===20&&window.__n[0].d<2500", 30), p.js("JSON.stringify((window.__n||[]).slice(0,2))"))
    p.js("L.map.find('ضباء',function(r){window.__f=r})")
    check('a name is found, without internet', p.wait("!!window.__f&&window.__f.length>0&&window.__f[0].n==='ضبا'", 20), p.js("JSON.stringify((window.__f||[]).slice(0,2))"))
    adb('shell', 'svc', 'wifi', 'enable')
    adb('shell', 'svc', 'data', 'enable')
    time.sleep(8)
    for f, q in (('map', "document.querySelector('#sheetBody #omap')!==null"), ('tv', "document.querySelectorAll('#tvList .row').length>=8"), ('settings', "document.querySelectorAll('.skin-card').length>=10"), ('nav', "!!document.getElementById('sForm')")):
        p.js("App.panels.open('%s')" % f)
        check('the %s page' % f, p.wait(q, 15))
        time.sleep(2)
        shot(f)
    p.js('App.panels.close()')
    video(p)
    check('the dash cam starts', p.js(CAM % 'on|0|0|20000|800000000|test') == '1')
    for _ in range(5):
        time.sleep(10)
        p.js('1')
    D.camera_page(p, CAM, "App.panels.open('cam')", 'App.panels.close()', shots=False)
    if sdk < 29:
        check('opening with the car is switched on', p.js(CAM % 'open|1') == '1')
        errors = list(p.errors)
        adb('shell', 'input', 'keyevent', '3')
        time.sleep(3)
        adb('shell', 'am', 'kill', APP)
        time.sleep(2)
        adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.BOOT_COMPLETED', '-p', APP)
        time.sleep(8)
        top = ' '.join(x.strip() for x in adb('shell', 'dumpsys', 'activity', 'activities').splitlines() if 'mResumedActivity' in x or 'mFocusedActivity' in x)
        check('the app opens when the unit starts', APP in top, top[:200])
        p.errors = errors
    check('no page error', not p.errors, p.errors[:3])
    log = adb('logcat', '-d')
    bad = [x for x in log.splitlines() if re.search(r'FATAL EXCEPTION|VerifyError|ANR in %s|Process: %s' % (APP, APP), x) and 'EXCEPTION: UiAutomation' not in x]      # that one is the test's own finger
    check('no crash', not bad and adb('shell', 'pidof', APP).isdigit(), bad[:4])
    for x in log.splitlines():
        if 'CONSOLE' in x and re.search(r'Uncaught|Error', x):
            print('console:', x[-220:])
    print('FAILED: %s' % D.failed if D.failed else 'ALL OK')
    sys.exit(1 if D.failed else 0)


if __name__ == '__main__':
    main()
