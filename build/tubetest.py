"""tubetest.py — YouTube's page inside the app on a real Android, for the device tests (devicetest, ts7full, ts7test).

YouTube turns a test machine away («لست روبوت»), so no video plays there. What can be seen: the player opens where it should
and runs, the ad servers are not asked, a stand-in of an ad is skipped, it goes on in the sound card of the home page when its
page is left, and the back key closes it all. Beside it: the weather page and the TV.
"""
import json
import re
import time
import urllib.request

import websocket

VIDEO = ("(function(){var v=document.querySelector('video'),e=document.querySelector('.ytp-error'),m=document.querySelector('.html5-video-player');return JSON.stringify({cls:m?m.className:'',t:v?v.currentTime:-1,r:v?v.readyState:-1,"
         "w:v?v.videoWidth:0,qm:typeof queueMicrotask,ro:typeof ResizeObserver,err:e?e.innerText.slice(0,200):'',text:document.body.innerText.slice(0,160),ref:document.referrer})})()")
ASK_ADS = ("(function(){var d=document,r=window.__ads={on:window.__na||0},s=d.createElement('script'),x=new XMLHttpRequest();"
           "s.src='https://static.doubleclick.net/instream/ad_status.js?a=1';s.onload=function(){r.status=window.google_ad_status};s.onerror=function(){r.status='error'};d.head.appendChild(s);"
           "x.open('GET','https://www.youtube.com/pagead/id?a=1');x.onload=function(){r.ad=x.status+':'+x.responseText.length};x.onerror=function(){r.ad='error'};x.send();"
           "var p=d.createElement('div'),b=d.createElement('button');p.className='html5-video-player ad-showing';p.style.cssText='position:fixed;left:0;top:0;width:200px;height:90px;z-index:99999';"
           "b.className='ytp-skip-ad-button';b.style.cssText='width:90px;height:30px';b.onclick=function(){r.skipped=(r.skipped||0)+1;p.className='html5-video-player'};p.appendChild(b);d.body.appendChild(p);"
           "setTimeout(function(){r.left=p.className;d.body.removeChild(p)},3000);return 1})()")


# a prayer reminder may come up at this very hour: the video steps aside for it, and the back key puts it away first
QUIET = "['reminder','prayerAlert'].forEach(function(k){document.getElementById(k).classList.add('hidden')})"


def tabs():
    for n in range(4):                 # an emulator that draws without a graphics card answers late now and then
        t0 = time.time()
        try:
            r = json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=20))
            if time.time() - t0 > 4:
                print('the list of pages took %.1f s' % (time.time() - t0), flush=True)
            return r
        except OSError as e:
            print('the list of pages:', e, '(%.1f s)' % (time.time() - t0), flush=True)
            if n == 3:
                raise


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


def no_ads(check, tab):
    """Without ads, in the video's own page: the two kinds of ad address answered here, and an ad (a stand-in) skipped."""
    ask(tab, ASK_ADS)
    time.sleep(5)
    v, _ = ask(tab, 'JSON.stringify(window.__ads||{})')
    r = json.loads(v or '{}')
    check('the ad servers are not asked', r.get('on') == 1 and r.get('status') == 1 and r.get('ad') == '200:0', v)
    check('an ad that comes all the same is skipped', r.get('skipped') == 1 and r.get('left') == 'html5-video-player', v)


def where():
    """Where the shell has the video now: [x, y, width, height] in the unit's pixels, or nothing."""
    for t in tabs():
        if 'youtube' in t.get('url', ''):
            d = json.loads(t.get('description') or '{}')
            return [d.get(k, 0) for k in ('screenX', 'screenY', 'width', 'height')]
    return []


def away(p, check, shot):
    """The video goes on when its page is left: in the sound card of the home page, out of sight over the map, back in its page."""
    p.js(QUIET)
    p.js('App.panels.close()')
    time.sleep(1)
    p.js(QUIET)
    time.sleep(1)
    spot = json.loads(p.js("(function(){var e=document.getElementById('ycV');if(!e)return '[]';var r=e.getBoundingClientRect(),q=window.devicePixelRatio||1;return JSON.stringify([r.left,r.top,r.width,r.height].map(function(x){return Math.round(x*q)}))})()") or '[]')
    at = where()
    check('left: the video goes on in the sound card', len(at) == 4 and len(spot) == 4 and all(abs(a - b) <= 2 for a, b in zip(at[2:], spot[2:])) and spot[2] > 60, (at, spot))
    shot('yt-card')
    p.js("App.panels.open('map')")
    time.sleep(2)
    at = where()
    check('the map over it: heard, not seen', len(at) == 4 and at[0] < 0, at)
    p.js('App.panels.close()')
    time.sleep(2)
    p.js("document.getElementById('ycEar').click()")
    time.sleep(1)
    at = where()
    check('the sound alone', len(at) == 4 and at[0] < 0 and p.js('L.yt.on().ear') is True, at)
    shot('yt-ear')
    p.js("document.getElementById('ycEar').click();document.getElementById('ycT').click()")
    time.sleep(1)
    p.js(QUIET)
    time.sleep(1)
    at = where()
    check('back in its page', len(at) == 4 and at[0] >= 0 and at[2] > spot[2] and p.js('App.panels.current') == 'yt', at)


def pages(p, check, shot):
    """The weather (asked from Open-Meteo) and the TV."""
    p.js("App.panels.open('wx')")
    check('the weather: the hours and the week', p.wait("document.querySelectorAll('.wx-hrs>div').length===24&&document.querySelectorAll('.wx-days>div').length>=6", 40),
          p.js("document.getElementById('sheetBody').innerText.replace(/\\s+/g,' ').slice(0,260)+' | '+document.getElementById('weather').innerText"))
    time.sleep(1)
    shot('weather')
    print('dust and gusts:', p.js("JSON.stringify((App.store.get('wx',{}).h||[]).slice(0,24).map(function(h){return [Math.round(h[6]),Math.round(h[4])]}))"))
    p.js("App.panels.open('tv')")
    check('the TV: its channels', p.wait("document.querySelectorAll('#tvList .row').length>=8", 15))
    p.js("document.querySelectorAll('#tvList .row')[1].click()")
    ok = p.wait("(function(v){return v.currentTime>1})(document.getElementById('tvV'))", 30)
    print('a channel plays:', ok, p.js("(function(v){return [v.currentTime,v.videoWidth,v.error&&v.error.code,document.getElementById('tvMsg').textContent].join(' | ')})(document.getElementById('tvV'))"))
    shot('tv')
    p.js('App.panels.close()')
    time.sleep(1)


def watch(p, check, shot, adb):
    """رحلة's YouTube page: a video beside the list, without ads, over the whole screen, and the back key out of it."""
    p.js("App.panels.open('yt')")
    check('the YouTube page', p.wait("!!(L.yt&&document.querySelectorAll('#ytChips button').length>3)", 15))
    time.sleep(1)
    shot('yt')
    p.js("L.yt.restore({q:'',items:[{id:'jfKfPfyJRdk',t:'فيديو تجريبي',c:'',d:''},{id:'5qap5aO4i9A',t:'فيديو ثاني',c:'',d:''}],id:''});document.querySelector('#ytList .vid').click()")
    time.sleep(10)
    shot('yt-play')
    yt = [t for t in tabs() if 'youtube.com/embed' in t.get('url', '')]
    d = yt[0].get('description', '').replace(' ', '') if yt else ''
    box = json.loads(p.js("(function(){var r=document.getElementById('ytBox').getBoundingClientRect(),q=window.devicePixelRatio||1;return JSON.stringify([Math.round(r.width*q),Math.round(r.height*q),Math.round(innerWidth*q)])})()") or '[0,0,1]')
    size = [int(x) for x in re.findall(r'"(?:width|height)":(\d+)', d)]
    check('the video opens inside the app, beside the list', len(yt) == 1 and box[0] * 2 > box[2] * .9 and box[0] < box[2] * .6 and sorted(size) == sorted(box[:2]), (d[:200], box))
    if yt:
        v, errors = ask(yt[0], VIDEO)
        print('video:', v, errors[:4])
        check('the player of YouTube runs', bool(v) and not errors, v)
        no_ads(check, yt[0])
    p.js("document.querySelector('#ytNow [data-y=\"big\"]').click()")
    time.sleep(3)
    shot('yt-big')
    p.js("document.querySelector('#ytNow [data-y=\"big\"]').click()")
    away(p, check, shot)
    p.js("document.querySelector('#ytNow [data-y=\"big\"]').click()")
    time.sleep(1)
    for _ in range(3):
        p.js(QUIET)
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(1.5)
    left = [t.get('url') for t in tabs() if 'youtube' in t.get('url', '')]
    check('the back key closes the video, then the page', not left and not p.js('App.panels.current'), (left, p.js('App.panels.current')))
