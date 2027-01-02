"""tubetest.py — YouTube's page inside the app on a real Android, for the device tests (devicetest, ts7full, ts7test).

YouTube turns a test machine away («لست روبوت»), so no video plays there. What can be seen: the player opens where it should
and runs, the ad servers are not asked, a stand-in of an ad is skipped, and the back key closes it all.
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


def tabs():
    return json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5))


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
    for _ in range(3):
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(1.5)
    left = [t.get('url') for t in tabs() if 'youtube' in t.get('url', '')]
    check('the back key closes the video, then the page', not left and not p.js('App.panels.current'), (left, p.js('App.panels.current')))
