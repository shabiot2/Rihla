#!/usr/bin/env python3
"""devicetest.py — رحلة on a real Android (an emulator or the unit, over adb): installs it next to the app from before
4.0, starts it and walks the first minutes, the way the owner does it.

    python3 build/devicetest.py NEW.apk [OLD.apk]        # needs adb and: pip install websocket-client pillow

Checks that it installs beside the old app, starts, does not crash, shows no page error, that the bridge answers, the
first-start pages lead to the home page, the background service runs, and that Android removes the old app when asked.
With SHOTS=1 the screen shots are printed as base64 JPEG lines, so they can be read from a build log.
"""
import base64
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

import websocket
from PIL import Image, ImageStat

HEIGHT = 720                                                  # of the screen the test runs on
APP, OLD, MAIN = 'com.othio.rihla5', 'com.othio.rihla', 'com.carnav.camry.Main'     # 5.0 installs next to رحلة 4
failed = []


def adb(*a, raw=False, timeout=180):
    r = subprocess.run(['adb', *a], capture_output=True, timeout=timeout)
    return r.stdout if raw else (r.stdout + r.stderr).decode('utf-8', 'replace').strip()


def check(name, ok, more=''):
    print(('OK   ' if ok else 'FAIL ') + name, str(more)[:300], flush=True)
    if not ok:
        failed.append(name)


def shot(name):
    png = adb('exec-out', 'screencap', '-p', raw=True)
    try:
        im = Image.open(io.BytesIO(png)).convert('RGB')
    except Exception as e:
        print('no shot', name, e, len(png))
        return
    if os.environ.get('SHOTS'):
        b = io.BytesIO()
        im.save(b, 'JPEG', quality=52)
        t = base64.b64encode(b.getvalue()).decode()
        print('SHOT-BEGIN %s %dx%d' % (name, *im.size))
        for i in range(0, len(t), 4000):
            print('SHOT ' + t[i:i + 4000])
        print('SHOT-END', flush=True)
    return im


def why():
    """What the unit is busy with, and where the app's main thread stands, when the page does not answer."""
    print(adb('shell', 'top -b -n 1 -m 9 -q -o PID,%CPU,TIME+,ARGS'))
    pid = adb('shell', 'pidof', APP)
    adb('shell', 'kill', '-3', pid)
    time.sleep(5)
    t = adb('shell', 'cat $(ls -t /data/anr/* | head -1)')
    m = re.search(r'"main" prio.*?\n\s*\n', t, re.S)
    print('main thread:', m.group(0)[:3500] if m else t[:1500], flush=True)


class Page:
    """The app's page over the WebView's own debugging socket (open on emulator images only)."""

    def __init__(self):
        self.n, self.errors = 0, []
        self.find()
        self.open()

    def find(self):
        tabs = None
        for _ in range(60):
            pid = adb('shell', 'pidof', APP)
            if pid.isdigit():
                adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid)
                try:
                    tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=3))
                    if tabs:
                        break
                except Exception:
                    pass
            time.sleep(1)
        if not tabs:                                           # the app is gone: what the system wrote about it
            print('app running:', adb('shell', 'pidof', APP) or 'no', '| up since:', adb('shell', 'uptime'), flush=True)
            for x in adb('logcat', '-d', '-v', 'time').splitlines():
                if re.search(r'FATAL|AndroidRuntime|libc  |DEBUG|tombstone|lowmemorykiller|am_(crash|kill|proc_died|anr|low_memory)|ActivityManager: (Process|Killing|Force|ANR)|has died|chromium: \[(FATAL|ERROR)|OutOfMemory', x):
                    print('  log:', x[:240], flush=True)
            raise SystemExit('the page did not open')
        self.url = tabs[0]['webSocketDebuggerUrl']

    def open(self):
        try:
            self.ws = websocket.create_connection(self.url, suppress_origin=True, timeout=45)
        except (websocket.WebSocketTimeoutException, OSError) as e:
            print('no connection:', e, flush=True)
            shot('busy-0')
            why()
            self.ws = websocket.create_connection(self.url, suppress_origin=True, timeout=180)
        self.cmd('Runtime.enable')

    def cmd(self, method, **params):
        t = time.time()
        try:
            return self.send(method, params)
        except websocket.WebSocketTimeoutException:          # a busy page: say so, look at the screen, ask once more
            print('the page did not answer for %d s: %s' % (time.time() - t, str(params)[:120]), flush=True)
            shot('busy-%d' % self.n)
            why()
            self.ws.close()
            self.ws = websocket.create_connection(self.url, suppress_origin=True, timeout=120)
            return self.send(method, params)
        except (websocket.WebSocketConnectionClosedException, ConnectionError, OSError) as e:   # the debugging line dropped
            print('the DevTools line dropped (%s): opening it again' % e, flush=True)
            time.sleep(3)
            self.find()
            self.open()
            return self.send(method, params)

    def send(self, method, params):
        self.n += 1
        self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get('method') == 'Runtime.exceptionThrown':
                d = m['params']['exceptionDetails']
                if 'google' not in str(d.get('url')):          # Google's own map scripts on an old WebView are not ours
                    self.errors.append('%s %s:%s' % ((d.get('exception') or {}).get('description') or d.get('text'), d.get('url'), d.get('lineNumber')))
            if m.get('id') == self.n:
                if 'error' in m:
                    print('DevTools:', str(m['error'])[:200], flush=True)
                return m.get('result', {})

    def js(self, e):
        r = self.cmd('Runtime.evaluate', expression=e, returnByValue=True)
        if 'exceptionDetails' in r:
            return 'JS ERROR ' + json.dumps(r['exceptionDetails'])[:200]
        return r.get('result', {}).get('value')

    def tap(self, sel):
        """A finger on the middle of an element, not a scripted click."""
        r = self.js("(function(){var e=document.querySelector(%s);if(!e)return null;var b=e.getBoundingClientRect(),d=window.devicePixelRatio;"
                    "return [(b.left+b.width/2)*d,(b.top+b.height/2)*d,window.innerHeight*d]})()" % json.dumps(sel))
        if not isinstance(r, list):
            return False
        rest = HEIGHT - r[2]                                  # the status bar on top, twice as much for the keys below
        top = rest / 3 if rest in (72, 144) else 24 if rest == 24 else 0
        adb('shell', 'input', 'tap', str(round(r[0])), str(round(r[1] + top)))
        return True

    def wait(self, e, s=20):
        for _ in range(s * 2):
            if self.js(e) is True:
                return True
            time.sleep(.5)
        return False


def tap_android(words):
    """Press a button of an Android dialog by its text."""
    for _ in range(6):
        adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
        x = adb('exec-out', 'cat', '/sdcard/ui.xml')
        for w in words:
            m = re.search(r'text="%s"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"' % w, x, re.I)
            if m:
                a, b, c, d = map(int, m.groups())
                adb('shell', 'input', 'tap', str((a + c) // 2), str((b + d) // 2))
                return w
        time.sleep(1.5)
    return ''


def settle():
    """A slow emulator's own «isn't responding» boxes (its launcher, mostly) would take the touches: close them first."""
    for _ in range(12):
        adb('shell', 'rm', '-f', '/sdcard/ui.xml')
        adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
        x = adb('exec-out', 'cat', '/sdcard/ui.xml')
        m = re.search(r'text="([^"]*responding[^"]*)"', x)
        if not m:
            return
        print('closing the emulator\'s own box:', m.group(1), flush=True)
        if APP in x or 'رحلة' in m.group(1):
            failed.append(m.group(1))
        tap_android(['Wait', 'Close app'])
        time.sleep(6)


def place(i):
    return adb('shell', 'su', '2000', 'cmd', 'location', 'providers', 'set-test-provider-location', 'gps', '--location',
               '%.5f,%.5f' % (24.7136 + i * .0002, 46.6753 + i * .0002), '--accuracy', '5')


def picture(p, call):
    """One picture of camera 1 as the page gets it: (time|size, how much is in it), or (the answer, 0)."""
    r = p.js(call % 'see|0') or ''
    part = str(r).split('|', 2)
    if len(part) < 3:
        return str(r)[:160], 0
    im = Image.open(io.BytesIO(base64.b64decode(part[2])))
    return part[0] + ' ' + part[1] + ' %dx%d' % im.size, ImageStat.Stat(im.convert('L')).stddev[0]


def camera_page(p, call, opening, closing, shots=True):
    """The dash cam page: the picture of the camera while it records and when it does not, a clip in the page's player, and
    the camera let go when the page closes. `call` is the shell's camera call with %s for its words."""
    a = ('', 0)
    for _ in range(20):                                   # the first call only asks for it
        a = picture(p, call)
        if a[1] > 5:
            break
        time.sleep(.5)
    check('a picture while it records', a[1] > 5, a)
    p.js(call % 'off')
    time.sleep(3)
    svc = adb('shell', 'dumpsys', 'activity', 'services', APP)
    check('the recorder stops when told', '.Cam}' not in svc and '.Cam ' not in svc, ' '.join(svc.split())[:300])
    for _ in range(4):
        picture(p, call)
        time.sleep(.3)
    a = picture(p, call)
    check('the recorder lets the camera go', a[0] == '', a)
    p.js(opening)
    full = "(function(){var i=document.querySelector('.dc-live img');return !!i&&i.naturalWidth>100&&document.querySelector('.dc-wait').hidden})()"
    ok = p.wait(full, 25)
    check('the page shows the camera live', ok, p.js("(document.querySelector('.dc-wait')||{}).textContent+' | '+(document.querySelector('.dc-tag')||{}).textContent"))
    a = picture(p, call)                                  # some emulators draw a still scene: the camera's own time tells
    time.sleep(1.5)
    b = picture(p, call)
    check('new pictures keep coming', a[1] > 5 and b[1] > 5 and a[0].split()[0] != b[0].split()[0], (a, b))
    print('unit line:', p.js("(document.querySelector('.dc-unit')||{}).textContent"))
    if shots:
        shot('cam-live')
    for n in (0, 1):                                      # the last clip (it was cut by the stop) and a whole one
        p.js("document.querySelectorAll('.dc-row')[%d].click()" % n)
        time.sleep(1)
        ok = p.wait("(function(){var v=document.querySelector('.dc-player video');return !!v&&v.readyState>=2&&v.videoWidth>100&&!document.querySelector('.dc-bad')})()", 20)
        check('clip %d plays on the screen' % (n + 1), ok, p.js("(function(){var v=document.querySelector('.dc-player video'),b=document.querySelector('.dc-bad'),r=v&&v.getBoundingClientRect();return v?[v.src.slice(-26),v.readyState,v.videoWidth,v.videoHeight,Math.round(r.width),Math.round(r.height),v.error&&v.error.message,b&&b.textContent].join(' '):'no player'})()"))
        if shots:
            shot('cam-clip%d' % (n + 1))
        p.js("var x=document.querySelector('.dc-player [data-p=\"x\"]');x&&x.click()")
        time.sleep(1)
    p.js(closing)
    time.sleep(4)
    a = picture(p, call)
    check('the camera is let go when the page closes', a[0] == '', a)


def packages():
    return set(re.findall(r'package:(\S+)', adb('shell', 'pm', 'list', 'packages')))


def main():
    new, old = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else None)
    print('Android', adb('shell', 'getprop', 'ro.build.version.release'), 'API', adb('shell', 'getprop', 'ro.build.version.sdk'))
    adb('root')                                           # an emulator allows it; only why() needs it
    adb('wait-for-device')
    adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')     # a slow emulator's own «isn't responding» boxes
    adb('shell', 'settings', 'put', 'secure', 'location_mode', '3')
    adb('shell', 'cmd', 'location', 'set-location-enabled', 'true')
    adb('shell', 'wm', 'size', '1280x720')
    adb('shell', 'wm', 'density', '160')
    adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0')
    adb('emu', 'geo', 'fix', '46.6753', '24.7136')
    time.sleep(10)
    settle()
    if old:
        print('old app:', adb('install', '-r', old).splitlines()[-1:])
        check('the old app is on the unit', OLD in packages())
        adb('shell', 'pm', 'grant', OLD, 'android.permission.ACCESS_FINE_LOCATION')
        adb('shell', 'am', 'start', '-W', '-n', OLD + '/' + MAIN)          # as on his unit: it has been in use
        time.sleep(14)
        shot('old')
        if adb('get-state') != 'device':
            raise SystemExit('EMULATOR DIED with the old app alone: ' + adb('get-state'))
        adb('shell', 'am', 'force-stop', OLD)
    r = adb('install', new)
    check('installs, with the old app still there' if old else 'installs', 'Success' in r and APP in packages(), r[-200:])
    for p in ('ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'READ_EXTERNAL_STORAGE', 'POST_NOTIFICATIONS',
              'BLUETOOTH_CONNECT', 'BLUETOOTH_SCAN', 'NEARBY_WIFI_DEVICES'):
        adb('shell', 'pm', 'grant', APP, 'android.permission.' + p)
    adb('logcat', '-c')
    print(adb('shell', 'am', 'start', '-W', '-n', APP + '/' + MAIN).replace('\n', ' | '))
    time.sleep(8)
    shot('0-start')
    p = Page()
    check('the page is up', p.wait("!!(window.App&&App.system&&document.readyState==='complete')", 40), p.js('navigator.userAgent'))
    check('version', bool(p.js('App.VERSION')), p.js('App.VERSION'))
    check('the bridge answers', p.js('App.Native.has') is True)
    check('opens on the house look', p.js('App.settings.theme') == 'qumra', p.js('App.settings.theme'))
    settle()
    check('first-start page', p.wait("!!document.getElementById('wNext')", 20))
    time.sleep(2)
    shot('1-first-start')
    p.tap('#wNext')
    check('second page', p.wait("!!document.getElementById('wDone')", 10))
    time.sleep(1.5)
    shot('2-look')
    p.tap('#wDone')
    done = p.wait("!document.getElementById('welcome')", 15)
    if not done:                                          # the finger came down while the page was still settling
        print('touched again, at', p.js("JSON.stringify(document.getElementById('wDone').getBoundingClientRect())"), flush=True)
        p.tap('#wDone')
        done = p.wait("!document.getElementById('welcome')", 15)
    check('home page', done)
    check('the map is light by day, dark by night', p.js("(function(){var m=document.querySelector('.mp');return !m||m.classList.contains('dark')!==document.body.classList.contains('day')})()"))
    time.sleep(6)
    shot('3-home')
    # the first card after the first-start pages: the activation code (it shows for 30 s), then the old app
    if p.js('!!(App.voice.locked&&App.voice.locked())'):
        check('asks for the activation code', p.wait("/رقم التفعيل/.test(document.getElementById('reminder').innerText)&&!document.getElementById('reminder').classList.contains('hidden')", 25))
        shot('4-code')
        p.tap('#reminder [data-b="go"]')
        check('Settings opens on the code', p.wait("!!document.getElementById('sElCode')", 10))
        time.sleep(1.5)
        shot('5-settings')
        go = '#sOldDel'
    else:
        go = '#reminder [data-b="go"]'
    if old:
        check('offers to remove the old app', p.wait("App.system.old===true&&!!document.querySelector('%s')" % go.replace("'", '"').replace('"', '\\"'), 25))
        time.sleep(1)
        shot('6-offer')
        p.tap(go)
        time.sleep(3)
        shot('7-android-asks')
        check('Android asks first', OLD in packages())
        print('pressed:', tap_android(['OK', 'Uninstall']))
        for _ in range(20):
            if OLD not in packages():
                break
            time.sleep(1)
        check('the old app is gone, the new one stays', OLD not in packages() and APP in packages())
        check('رحلة noticed', p.wait('App.system.old===false', 15), p.js("document.getElementById('toast').textContent"))
        time.sleep(1)
    p.js('App.panels.close()')
    time.sleep(1)
    adb('shell', 'appops', 'set', 'com.android.shell', 'android:mock_location', 'allow')
    r = [adb('shell', 'su', '2000', 'cmd', 'location', 'providers', *a) for a in (('add-test-provider', 'gps', '--supportsSpeed', '--supportsBearing'), ('set-test-provider-enabled', 'gps', 'true'))]
    for i in range(6):
        r.append(place(i))
        time.sleep(1)
    print('geo fix:', r, '|', ' '.join(x.strip() for x in adb('shell', 'dumpsys', 'location').splitlines() if re.search(r'last location|Location\[gps|enabled|rihla', x))[:600])
    if int(adb('shell', 'getprop', 'ro.build.version.sdk')) >= 31:      # older emulators have no way in for a test position
        check('a place from the GPS', p.wait('!!(App.loc&&App.loc.fix)', 20), p.js('JSON.stringify(App.loc.fix||null)'))
    svc = adb('shell', 'dumpsys', 'activity', 'services', APP)
    check('the background service runs', '.Gps' in svc and 'isForeground=true' in svc, ' '.join(svc.split())[:200])
    p.js('App.panels.close()')
    time.sleep(2)
    shot('8-after')
    for i in range(10):                                   # a short drive
        place(i + 6)
        time.sleep(1)
    shot('9-drive')
    # the four driving modes: a touch brings each one on, and «عادي» brings the house look back
    p.js("['touchstart','touchend','touchcancel','click'].forEach(function(k){document.addEventListener(k,function(e){window.__touch=[k,(e.target.closest&&e.target.closest('[data-m]')||e.target).outerHTML.slice(0,40),Date.now()]},true)})")
    for m in ('sport', 'desert', 'city', 'eco'):
        p.tap('#mdBar [data-m="%s"]' % m)
        up = "App.theme.key==='%s'&&!App.turbine.test().busy&&document.querySelectorAll('#home canvas.tb-ring').length===2" % m
        on = p.wait(up, 12)
        if not on:                                        # was the touch lost, or the page?
            print('no change:', p.js("(function(){var r=document.querySelector('#mdBar [data-m=\"%s\"]').getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return App.theme.key+' | under the finger: '+(e&&(e.id||e.className||e.tagName))+' | last touch: '+JSON.stringify(window.__touch||null)})()" % m),
                  '|', ' '.join(x.strip() for x in adb('shell', 'dumpsys', 'window').splitlines() if 'mCurrentFocus' in x or 'mFocusedApp' in x)[:300], flush=True)
            shot('lost-' + m)
            p.tap('#mdBar [data-m="%s"]' % m)
            on = p.wait(up, 12)                            # the input of the Android 13 emulator drops a finger's lift now and then
            print('touched again:', on, flush=True)
        check('mode «%s»' % m, on, p.js("App.theme.key+' | '+document.getElementById('mdCard').innerText.replace(/\\s+/g,' ')"))
        shot('mode-' + m)
    back = "App.theme.key==='qumra'&&!document.body.getAttribute('data-fam')"
    p.tap('#mdBar [data-m=""]')
    if not p.wait(back, 8):
        print('touched again: «عادي»', flush=True)
        p.tap('#mdBar [data-m=""]')
    check('«عادي» brings the house look back', p.wait(back, 8), p.js('App.theme.key'))
    time.sleep(1)
    import tubetest
    tubetest.watch(p, check, shot, adb)
    tubetest.pages(p, check, shot)
    print('while driving:', p.js("JSON.stringify({speed:App.loc.fix&&App.loc.fix.speed,day:document.body.classList.contains('day'),limit:(document.querySelector('.ck-road')||{}).textContent})"))
    # the dash cam: the emulator's camera records clips of 20 s in the shell's service; three of them, then it stops
    for perm in ('CAMERA', 'WRITE_EXTERNAL_STORAGE', 'READ_EXTERNAL_STORAGE'):
        adb('shell', 'pm', 'grant', APP, 'android.permission.' + perm)
    cams = p.js("App.Native.call('cam','list')") or ''
    check('the dash cam sees a camera', cams.startswith('[{'), cams)
    r = p.js("App.Native.call('cam','on|0|0|20000|800000000|test')")
    check('the dash cam starts', r == '1', r)
    for _ in range(7):                   # a word to the page every 10 s keeps the DevTools line open
        time.sleep(10)
        p.js('1')
    st = p.js("App.Native.call('cam','st')") or ''
    ls = p.js("App.Native.call('ls', App.Native.call('cam','dir') + '/clips')") or '[]'
    try:
        clips = [c for c in json.loads(ls) if c.get('n', '').endswith('.mp4') and c.get('s', 0) > 20000]
    except ValueError:
        clips = []
    check('the dash cam records clip after clip', len(clips) >= 2, '%s | %s' % (st[:300], ls[:300]))
    svc = adb('shell', 'dumpsys', 'activity', 'services', APP)
    check('the dash cam service is in front', '.Cam' in svc, ' '.join(svc.split())[:200])
    camera_page(p, "App.Native.call('cam','%s')", "App.panels.open('cam')", "App.panels.close()")
    check('no page error', not p.errors, p.errors[:3])
    log = adb('logcat', '-d')
    bad = [x for x in log.splitlines() if re.search(r'FATAL EXCEPTION|VerifyError|ANR in %s|Process: %s' % (APP, APP), x) and 'EXCEPTION: UiAutomation' not in x]      # that one is the test's own finger
    check('no crash', not bad and adb('shell', 'pidof', APP).isdigit(), bad[:4])
    for x in log.splitlines():
        if 'CONSOLE' in x and re.search(r'Uncaught|Error', x):
            print('console:', x[-220:])
    print('FAILED: %s' % failed if failed else 'ALL OK')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
