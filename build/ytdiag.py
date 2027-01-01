"""what YouTube's player does in the WebView of this emulator: through Tube.embed, and by itself (nocookie address)"""
import sys, time, json, urllib.request
import websocket
import devicetest as D
from devicetest import adb, shot
D.APP = APP = 'com.othio.rihla.lite'
adb('root'); adb('wait-for-device')
adb('shell', 'wm', 'size', '1024x600'); adb('shell', 'wm', 'density', '160')
adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0')
time.sleep(8); D.settle()
print(adb('install', sys.argv[1], timeout=400)[-60:])
for q in ('ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'CAMERA', 'WRITE_EXTERNAL_STORAGE', 'READ_EXTERNAL_STORAGE'):
    adb('shell', 'pm', 'grant', APP, 'android.permission.' + q)
adb('logcat', '-c')
adb('shell', 'am', 'start', '-W', '-n', APP + '/' + D.MAIN); time.sleep(8)
p = D.Page(); p.wait("document.readyState==='complete'", 30); time.sleep(3)
Q = """(function(){var v=document.querySelector('video'),m=document.querySelector('.html5-video-player')||document.getElementById('movie_player');
return JSON.stringify({url:location.href.slice(0,80),rs:document.readyState,len:document.documentElement.outerHTML.length,cls:m&&m.className,t:v&&v.currentTime,r:v&&v.readyState,ns:v&&v.networkState,src:v&&String(v.currentSrc).slice(0,60),
err:v&&v.error&&v.error.message,text:document.body.innerText.replace(/\\s+/g,' ').slice(0,160),cfg:typeof ytcfg,yt:typeof yt,
res:performance.getEntriesByType('resource').map(function(e){return e.name.replace(/[?].*/,'').slice(-60)+'@'+Math.round(e.responseEnd)}).slice(0,24)})})()"""
def look(tag, url, secs=24):
    print('=====', tag, url)
    p.js("L.N.call('tube','off')"); time.sleep(1)
    p.js("L.N.call('tube','0,60,640,360|%s')" % url)
    time.sleep(2)
    tab = None
    for _ in range(10):
        tabs = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5))
        tab = [t for t in tabs if 'youtube' in t.get('url', '')]
        if tab: break
        time.sleep(1)
    if not tab: print('no page', [t.get('url') for t in tabs]); return
    ws = websocket.create_connection(tab[0]['webSocketDebuggerUrl'], suppress_origin=True, timeout=3)
    for i, m in enumerate(('Runtime.enable', 'Log.enable', 'Network.enable')):
        ws.send(json.dumps({'id': i + 1, 'method': m, 'params': {}}))
    n, t0, seen = 10, time.time(), 0
    while time.time() - t0 < secs:
        if time.time() - t0 > seen * 8 + 6:
            seen += 1; n += 1
            ws.send(json.dumps({'id': n, 'method': 'Runtime.evaluate', 'params': {'expression': Q, 'returnByValue': True}}))
        try: m = json.loads(ws.recv())
        except Exception: continue
        k = m.get('method', '')
        if k == 'Runtime.exceptionThrown':
            d = m['params']['exceptionDetails']; print('EXC', ((d.get('exception') or {}).get('description') or d.get('text', ''))[:400], (d.get('url') or '')[-50:], d.get('lineNumber'))
        elif k == 'Runtime.consoleAPICalled': print('CON', m['params']['type'], ' '.join(str(a.get('value', a.get('description', '')))[:200] for a in m['params']['args'])[:400])
        elif k == 'Log.entryAdded': print('LOG', m['params']['entry'].get('level'), m['params']['entry'].get('text', '')[:300])
        elif k == 'Network.loadingFailed': print('NETFAIL', m['params'].get('errorText'), m['params'].get('blockedReason'))
        elif k == 'Network.responseReceived' and m['params']['response']['status'] >= 400: print('HTTP', m['params']['response']['status'], m['params']['response']['url'][:120])
        elif m.get('id', 0) > 10: print('STATE', (m.get('result', {}).get('result') or {}).get('value'))
    ws.close(); shot('yt-' + tag)
v = 'jhMX3z1w7vM'
a = '?autoplay=1&playsinline=1&rel=0&iv_load_policy=3'
print(p.js('navigator.userAgent'))
look('ours', 'https://www.youtube.com/embed/' + v + a)
look('plain', 'https://www.youtube-nocookie.com/embed/' + v + a)
look('ours2', 'https://www.youtube.com/embed/jNQXAC9IVRw' + a)
look('site', 'https://m.youtube.com/watch?v=' + v, 20)
