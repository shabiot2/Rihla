#!/usr/bin/env python3
"""ts7test.py — رحلة لايت on a wide head unit: Android 8.1 at 1024x600, as on the Topway TS7 (an emulator over adb).

    python3 build/ts7test.py rihla-lite.apk        # needs adb and: pip install websocket-client pillow

Checks that it installs and starts, lays itself out for the wide screen and fits it, puts the unit's own apps in its row,
opens every page, shows the camera live, records, plays a clip, and leaves no page error and no crash.
"""
import json
import re
import sys
import time
import urllib.request

import websocket
from PIL import ImageStat

import devicetest as D
from devicetest import adb, check, shot

APP = 'com.othio.rihla.lite'
CAM = "L.N.call('cam','%s')"
INK = ("(function(){var c=document.querySelector('%s canvas'),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data,h={},i,k;"
       "for(i=0;i<x.length;i+=16004){k=x[i]+','+x[i+1]+','+x[i+2];h[k]=(h[k]||0)+1}return c.width+'x'+c.height+', '+Object.keys(h).length+' colours'})()")


def ask(tab, e):
    """One question to another page of the app (the video's), and the errors it has had."""
    ws = websocket.create_connection(tab['webSocketDebuggerUrl'], suppress_origin=True, timeout=20)
    ws.send(json.dumps({'id': 1, 'method': 'Runtime.enable', 'params': {}}))
    ws.send(json.dumps({'id': 2, 'method': 'Runtime.evaluate', 'params': {'expression': e, 'returnByValue': True}}))
    errors = []
    while True:
        m = json.loads(ws.recv())
        if m.get('method') == 'Runtime.exceptionThrown':
            d = m['params']['exceptionDetails']
            errors.append('%s %s:%s' % (((d.get('exception') or {}).get('description') or d.get('text', ''))[:200], (d.get('url') or '')[-60:], d.get('lineNumber')))
        if m.get('id') == 2:
            ws.close()
            return (m.get('result', {}).get('result') or {}).get('value'), errors


VIDEO = ("(function(){var v=document.querySelector('video'),e=document.querySelector('.ytp-error'),m=document.querySelector('.html5-video-player');return JSON.stringify({cls:m?m.className:'',t:v?v.currentTime:-1,r:v?v.readyState:-1,"
         "w:v?v.videoWidth:0,qm:typeof queueMicrotask,ro:typeof ResizeObserver,err:e?e.innerText.slice(0,200):'',text:document.body.innerText.slice(0,160),ref:document.referrer})})()")


def youtube(p):
    """A video inside the app: its own page over the left half, the list beside it, and the back key closes it."""
    p.js("document.querySelector('#feat [data-f=\"yt\"]').click()")
    p.js("L.yt.search('سورة الملك')")
    n = 0
    for _ in range(25):
        time.sleep(1)
        n = p.js("document.querySelectorAll('#ytList .vid').length") or 0
        if n:
            break
    print('search results:', n)
    if n:
        p.js("document.querySelector('#ytList .vid').click()")
    else:                                                 # the search needs YouTube to answer this machine
        p.js("L.yt.restore({q:'',items:[{id:'jfKfPfyJRdk',t:'test',c:'',d:''}],id:''});document.querySelector('#ytList .vid').click()")
    time.sleep(12)
    shot('wide-yt-play')
    try:
        tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5))
    except Exception as e:
        tabs = [{'url': str(e)}]
    print('pages:', [(t.get('url', '')[:90], t.get('description', '')[:200]) for t in tabs])
    yt = [t for t in tabs if 'youtube.com/embed' in t.get('url', '')]
    check('the video opens inside the app, over the left half', len(yt) == 1 and '"width":50' in yt[0].get('description', '').replace(' ', ''), yt[:1])
    if yt:
        v, errors = None, []
        for _ in range(8):
            v, errors = ask(yt[0], VIDEO)
            if v and json.loads(v).get('t', 0) > 1:
                break
            time.sleep(3)
        print('video:', v)
        print('its errors:', errors[:8])
        # YouTube turns a data centre away: it asks to sign in («لست روبوت») or answers 403 and the player waits («buffering-mode»).
        # Its player has then run as far as it can here; without Tube's functions it stops before that on old WebViews
        check('the player of YouTube runs', bool(v) and not errors and (json.loads(v).get('t', 0) > 0 or 'روبوت' in v or ' bot' in v or 'buffering-mode' in v), v)
        shot('wide-yt-playing')
    check('the page beside it still lives', p.js("document.getElementById('ytScr').className") == 'screen on')
    p.js("document.querySelector('#ytNow [data-y=\"big\"]').click()")
    time.sleep(3)
    shot('wide-yt-big')
    for _ in range(3):
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(1.5)
    tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5))
    check('the back key closes the video, then the page', not [t for t in tabs if 'youtube' in t.get('url', '')] and p.js("document.getElementById('ytScr').hidden") is True, [t.get('url') for t in tabs])


def boot(p):
    """«يفتح مع تشغيل السيارة»: the unit starts, the app comes to the front by itself."""
    check('opening with the car is switched on', p.js(CAM % 'open|1') == '1')
    errors = list(p.errors)
    adb('shell', 'input', 'keyevent', '3')
    time.sleep(3)
    adb('shell', 'am', 'kill', APP)
    time.sleep(2)
    print(adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.BOOT_COMPLETED', '-p', APP)[-160:])
    time.sleep(8)
    top = ' '.join(x.strip() for x in adb('shell', 'dumpsys', 'activity', 'activities').splitlines() if 'mResumedActivity' in x or 'mFocusedActivity' in x)
    check('the app opens when the unit starts', APP in top, top[:200])
    p.errors = errors


def main():
    D.APP = APP
    SDK = int(adb('shell', 'getprop', 'ro.build.version.sdk'))
    print('Android', adb('shell', 'getprop', 'ro.build.version.release'), 'API', SDK)
    adb('root')
    adb('wait-for-device')
    adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
    adb('shell', 'settings', 'put', 'secure', 'location_providers_allowed', '+gps')
    adb('shell', 'wm', 'size', '1024x600')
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
    check('the page is up', p.wait("!!(window.L&&L.openSheet&&document.readyState==='complete')", 40), p.js('navigator.userAgent'))
    print('screen', p.js("[innerWidth,innerHeight,devicePixelRatio,document.getElementById('app').className].join(' ')"))
    check('the wide layout', p.js("document.getElementById('app').className") == 'land v-map')
    time.sleep(3)
    fit = json.loads(p.js("(function(){var d=document.getElementById('dock').getBoundingClientRect(),f=document.querySelector('#feat button').getBoundingClientRect();"
                          "return JSON.stringify({dock:Math.round(d.bottom),h:innerHeight,button:[Math.round(f.width),Math.round(f.height)],over:document.body.scrollWidth-innerWidth})})()"))
    check('it fills the screen and nothing is cut', fit['h'] * .85 < fit['dock'] <= fit['h'] and fit['button'][1] >= 55 and fit['over'] <= 0, fit)
    apps = p.js("[].map.call(document.querySelectorAll('#apps .app:not(.add)'),function(b){return b.querySelector('img')?'icon':b.textContent}).join(',')")
    print('apps in the row:', apps, '| on the unit:', str(p.js("L.N.call('apps')"))[:500])
    for i in range(10):
        adb('emu', 'geo', 'fix', '%.5f' % (50.1090 - .0003 * i), '%.5f' % (26.4420 + .0003 * i), '10', '8', '49')
        time.sleep(1)
    print('drive:', p.js("document.getElementById('hmSpd').textContent+' km/h, '+document.getElementById('city').textContent"))
    check('the map is drawn', p.wait("(function(){var c=document.querySelector('#hmBox canvas');return !!c&&c.width>200&&!document.querySelector('#hmWait:not([hidden])')})()", 40))
    time.sleep(4)
    ink = p.js(INK % '#hmBox') or ''
    check('the map is painted', int((re.search(r', (\d+) colours', ink) or [0, 0])[1]) > 12, ink)
    im = shot('wide-home')
    sd = ImageStat.Stat(im.convert('L').crop((im.width * 2 // 100, im.height * 25 // 100, im.width * 46 // 100, im.height * 55 // 100))).stddev[0] if im else 0
    if SDK > 27:          # the emulator of 8.1 shows no large canvas at all, a plain red one neither
        check('the map shows on the screen', sd > 8, 'stddev %.1f' % sd)
    p.js("document.querySelector('#views [data-w=\"gauge\"]').click()")
    time.sleep(2)
    check('the gauges on the left half', p.js("document.getElementById('gauge').getBoundingClientRect().width>350&&document.getElementById('homeMap').hidden") is True)
    shot('wide-gauge')
    for f in ('map', 'tv', 'yt', 'trips', 'apps'):
        p.js("document.querySelector('#feat [data-f=\"%s\"]').click()" % f)
        time.sleep(5)
        ok = p.js("(function(){var s=document.querySelector('.screen:not([hidden]),.sheet:not([hidden])');return s?Math.round(s.getBoundingClientRect().width):0})()")
        check('the %s page opens over the whole screen' % f, ok in (1024, 853), ok)      # 853: a sheet's own pixels, 1.2 times bigger
        shot('wide-' + f)
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(2)
    youtube(p)
    cams = p.js(CAM % 'list') or ''
    check('the dash cam sees a camera', cams.startswith('[{'), cams)
    check('the dash cam starts', p.js(CAM % 'on|0|0|20000|800000000|test') == '1')
    for _ in range(5):
        time.sleep(10)
        p.js('1')
    ls = p.js("L.N.call('ls', %s + '/clips')" % (CAM % 'dir')) or '[]'
    check('it writes clips', len([c for c in json.loads(ls) if c.get('s', 0) > 20000]) >= 1, '%s | %s' % (p.js(CAM % 'st'), ls[:300]))
    p.js("document.querySelector('#views [data-w=\"cam\"]').click()")
    ok = p.wait("(function(){var i=document.querySelector('#camHome .dc-live img');return !!i&&i.naturalWidth>100&&document.querySelector('#camHome .dc-wait').hidden})()", 20)
    check('the camera on the left half', ok, p.js("(document.querySelector('#camHome .dc-wait')||{}).textContent"))
    shot('wide-cam')
    p.js("document.querySelector('#views [data-w=\"map\"]').click()")
    time.sleep(1)
    D.camera_page(p, CAM, "document.querySelector('#feat [data-f=\"cam\"]').click()", "document.getElementById('shClose').click()")
    if SDK < 29:          # Android 10 and up keeps apps from opening by themselves (and the setting is not shown)
        boot(p)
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
