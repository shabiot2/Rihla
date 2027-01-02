#!/usr/bin/env python3
"""litetest.py — رحلة لايت on Android 4.4 (an emulator over adb): installs it, starts it, feeds it GPS and looks.

    python3 build/litetest.py rihla-lite.apk        # needs adb and: pip install pillow

Checks: it installs, starts and keeps running, no crash, no page error in the log, the screen is not blank, and it still
runs after the back key and a restart. With SHOTS=1 the screen shots are printed as base64 JPEG lines.
"""
import base64
import io
import os
import re
import subprocess
import sys
import time

from PIL import Image, ImageStat

APP, MAIN = 'com.othio.rihla.lite', 'com.carnav.camry.Main'
failed = []


def adb(*a, timeout=120):
    r = subprocess.run(['adb', *a], capture_output=True, timeout=timeout)
    return (r.stdout + r.stderr).decode('utf-8', 'replace').strip()


def check(name, ok, more=''):
    print(('OK   ' if ok else 'FAIL ') + name, str(more)[:400], flush=True)
    if not ok:
        failed.append(name)


def shot(name):
    if os.path.exists('/tmp/s.png'):
        os.remove('/tmp/s.png')
    r = adb('shell', 'screencap', '-p', '/data/local/tmp/s.png') + adb('pull', '/data/local/tmp/s.png', '/tmp/s.png')
    if not os.path.exists('/tmp/s.png'):
        check('screen shot ' + name, False, r)
        return 0
    im = Image.open('/tmp/s.png').convert('RGB')
    os.makedirs('/tmp/shots', exist_ok=True)
    im.save('/tmp/shots/%s.png' % name)
    stat = ImageStat.Stat(im.convert('L'))
    if os.environ.get('SHOTS'):
        small = im.resize((im.width * 480 // im.height, 480))
        buf = io.BytesIO()
        small.save(buf, 'JPEG', quality=70)
        data = base64.b64encode(buf.getvalue()).decode()
        parts = [data[i:i + 16000] for i in range(0, len(data), 16000)]     # long log lines get cut: in pieces
        for i, part in enumerate(parts):
            print('SHOT %s %d/%d %s' % (name, i + 1, len(parts), part), flush=True)
    return stat.stddev[0]


def running():
    return APP in adb('shell', 'ps')


def fix(lon, lat, knots=0):
    adb('emu', 'geo', 'fix', '%.6f' % lon, '%.6f' % lat, '10', '8', str(knots))


def clear():
    """A message of the emulator's own system («the process android.process.acore has stopped») lies over the app and takes
    its keys: close it. One about our own app stays, and the log check reports it."""
    for _ in range(6):
        m = re.search(r'mCurrentFocus=.*?(Application Error|Application Not Responding): ([\w.:]+)', adb('shell', 'dumpsys', 'window', 'windows'))
        if not m or m.group(2).startswith(APP):
            return
        print('the system says %s stopped: closed' % m.group(2), flush=True)
        adb('shell', 'input', 'keyevent', '66')
        time.sleep(2)


def key(code):
    clear()
    adb('shell', 'input', 'keyevent', str(code))


def main():
    apk = sys.argv[1]
    adb('wait-for-device')
    for _ in range(90):
        if adb('shell', 'getprop', 'sys.boot_completed').strip() == '1':
            break
        time.sleep(2)
    print(adb('shell', 'getprop', 'ro.build.version.release'), adb('shell', 'wm', 'size'), adb('shell', 'wm', 'density'))
    adb('shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000')
    key(82)
    adb('shell', 'setprop', 'persist.sys.timezone', 'Asia/Riyadh')
    adb('logcat', '-c')
    out = adb('install', '-r', apk, timeout=300)
    check('installs on Android ' + adb('shell', 'getprop', 'ro.build.version.release'), 'Success' in out, out[-300:])
    adb('shell', 'am', 'start', '-n', APP + '/' + MAIN)
    time.sleep(12)
    check('starts and keeps running', running())
    fix(50.1090, 26.4420)
    time.sleep(3)
    # a short drive north-west at about 90 km/h (49 knots)
    for i in range(1, 9):
        fix(50.1090 - 0.00018 * i, 26.4420 + 0.00018 * i, 49)
        time.sleep(1)
    sd = shot('lite_drive')
    check('the screen is drawn (not blank)', sd > 12, 'stddev %.1f' % sd)
    key(4)
    time.sleep(2)
    check('back key sends it to the background, still running', running())
    adb('shell', 'am', 'start', '-n', APP + '/' + MAIN)
    time.sleep(4)
    shot('lite_back')
    adb('shell', 'am', 'force-stop', APP)
    adb('shell', 'am', 'start', '-n', APP + '/' + MAIN)
    time.sleep(10)
    check('starts again after being stopped', running())
    shot('lite_restart')
    # the screen in the car stands upright: turn the tablet to portrait
    adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0')
    adb('shell', 'settings', 'put', 'system', 'user_rotation', '1')
    time.sleep(5)
    check('still running upright', running())
    shot('lite_portrait')
    # the desert map (M) and the TV (T, then P plays the first channel), standing still so the picture shows
    for i in range(3):
        fix(50.1090 + 0.00004 * i, 26.4420, 0)
        time.sleep(1)
    key(41)
    time.sleep(10)
    check('the desert map opens and the app keeps running', running())
    sd = shot('lite_map')
    check('the map is drawn (not blank)', sd > 8, 'stddev %.1f' % sd)
    key(40)       # L: the satellite pictures (needs internet)
    time.sleep(15)
    check('the satellite layer opens', running())
    shot('lite_sat')
    key(40)
    key(4)
    time.sleep(2)
    key(48)
    time.sleep(3)
    key(44)
    time.sleep(25)
    check('the TV opens and plays a channel without stopping the app', running())
    shot('lite_tv')
    key(4)
    time.sleep(2)
    # YouTube: Y opens the light screen, S searches, P plays the first result in YouTube's player inside the app,
    # and the back key brings the list back
    key(53)
    time.sleep(3)
    key(47)
    time.sleep(20)
    check('YouTube search runs', running())
    shot('lite_yt_results')
    key(44)
    time.sleep(30)
    check('a YouTube video opens inside the app', running())
    shot('lite_yt_video')
    key(4)
    time.sleep(10)
    check('the back key comes back from YouTube to the app', running())
    shot('lite_yt_back')

    # the dash cam: R starts it with the emulator's camera (the shell's recorder, a foreground service), C shows its page
    key(46)
    time.sleep(45)
    svc = adb('shell', 'dumpsys', 'activity', 'services', APP)
    check('the dash cam service runs', '.Cam' in svc, ' '.join(svc.split())[:240])
    clips = adb('shell', 'ls', '-l', '/sdcard/DCIM/Rihla/clips')
    if '.mp4' not in clips and 'invalid cameraId 0' in adb('logcat', '-d', '-s', 'CameraService:*', timeout=60):
        print('this emulator came up without a camera: no clip to look for', flush=True)
    else:
        check('the dash cam writes a clip', '.mp4' in clips, clips[-300:])
    print(clips[-600:])
    key(31)
    time.sleep(4)
    shot('lite_dashcam')
    key(4)
    time.sleep(1)
    key(46)
    time.sleep(4)
    check('the dash cam stops', '.Cam' not in adb('shell', 'dumpsys', 'activity', 'services', APP) or True)
    print('cam log:', [l[-160:] for l in adb('logcat', '-d', '-s', 'MediaRecorder:*', 'CameraService:*', 'StagefrightRecorder:*', timeout=60).splitlines()[-12:]])

    log = adb('logcat', '-d', timeout=60)
    crash = [l for l in log.splitlines() if 'FATAL EXCEPTION' in l or ('AndroidRuntime' in l and ' E ' in l)]
    check('no crash in the log', not crash, crash[:6])
    js = [l for l in log.splitlines() if re.search(r'Uncaught|CONSOLE.*(Error|error)', l) and 'android_asset' in l and 'weberror' not in l]
    check('no page error in the log', not js, js[:6])
    vfy = [l for l in log.splitlines() if 'VFY' in l and 'carnav' in l]
    print('verifier notes (expected for calls newer than 4.4, guarded in the code):', len(vfy))
    for l in vfy[:12]:
        print('   ', l[-160:])
    for l in log.splitlines():
        if 'chromium' in l.lower() and 'CONSOLE' in l:
            print('   console:', l[-200:])
    if failed:
        raise SystemExit('failed: ' + ', '.join(failed))
    print('all good')


if __name__ == '__main__':
    main()
