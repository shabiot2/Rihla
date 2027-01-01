#!/usr/bin/env python3
"""ui5.py — screenshots of خريطة البر inside رحلة 5 (web/ with the map of lite/ copied in, like the build does), in
Chromium with the mocked bridge and network of uitest.py.

    python3 build/ui5.py [OUTDIR]

Each shot: page errors (must be none) and a PNG in OUTDIR (default tmp/r5)."""
import os
import shutil
import sys
import tempfile

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import uitest  # noqa: E402
import build_apk as b  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(b.ROOT, 'tmp', 'r5')
failed = []


def assemble():
    d = tempfile.mkdtemp(prefix='r5web_')
    web = os.path.join(d, 'web')
    shutil.copytree(b.WEB, web)
    for dst, src in b.LITE_MAP:
        full, to = os.path.join(b.ROOT, 'lite', src), os.path.join(web, dst)
        if os.path.isdir(full):
            os.symlink(full, to)
        else:
            shutil.copy(full, to)
    return web


def shot(web, w, h, name, steps, settings=None, expect=None, clock=(2026, 12, 24, 20, 30)):
    import datetime
    import json
    with sync_playwright() as p:
        br = p.chromium.launch(args=['--allow-file-access-from-files'])
        ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, timezone_id='Asia/Riyadh', locale='ar-SA',
                             user_agent='Mozilla/5.0 (Linux; Android 8.1.0) Chrome/120 Mobile CamryNav/5.0 (Android head unit; SDK 27)')
        ctx.add_init_script(uitest.BRIDGE + 'window.__noHero=true;')
        st = {'onboarded': 3, 'maps': True, 'briefing': False, 'autoOccasion': False}
        st.update(settings or {})
        ctx.add_init_script('if(window.top===window)try{if(!sessionStorage.getItem("seeded")){sessionStorage.setItem("seeded","1");'
                            'localStorage.clear();localStorage.setItem("cn.settings", %s);'
                            'localStorage.setItem("cn.brief." + new Date().toDateString(), "true");}}catch(e){}' % json.dumps(json.dumps(st)))
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
        page.route('**/*', uitest.handle)
        page.clock.install(time=datetime.datetime(*clock))
        page.goto('file://' + os.path.join(web, 'index.html'))
        page.wait_for_timeout(2500)
        for s in steps:
            if isinstance(s, (int, float)):
                page.wait_for_timeout(int(s))
            elif s.startswith('click:'):
                page.click(s[6:])
                page.wait_for_timeout(300)
            elif s.startswith('drive:'):
                lat, lon, kmh, hdg, n = [float(x) for x in s[6:].split(',')]
                uitest.drive(page, int(n), lat, lon, kmh, hdg)
            else:
                page.evaluate(s)
                page.wait_for_timeout(200)
        os.makedirs(OUT, exist_ok=True)
        page.screenshot(path=os.path.join(OUT, name + '.png'))
        bad = list(errors)
        if expect and not page.evaluate(expect):
            bad.append('expected: ' + expect)
        print(('OK   ' if not bad else 'FAIL ') + name, bad[:3])
        if bad:
            failed.append(name)
        br.close()


def main():
    web = assemble()
    try:
        kfr = 'drive:26.41495,50.07729,95,241,6'
        shot(web, 1280, 720, 'r5_dashboard', [kfr, 1500],
             expect="document.querySelector('#wMap canvas#mapCv') !== null && window.L && L.map && !!L.G.last")
        shot(web, 1280, 720, 'r5_panel', [kfr, "App.panels.open('map')", 2500],
             expect="document.querySelector('#sheetBody #omap') !== null && document.getElementById('mLoad').hidden")
        shot(web, 1280, 720, 'r5_route', ['drive:26.4300,50.1000,40,200,3',
             "L.setTarget({n: 'مطار الملك فهد الدولي', lat: 26.4712, lon: 49.7979})", 9000, 'drive:26.4301,50.1000,40,300,2'],
             expect="/بعد|كمّل/.test(document.querySelector('.m-nav') && document.querySelector('.m-nav').textContent) && "
                    "App.map.dest() && App.map.dest().lat === 26.4712")
        shot(web, 1280, 720, 'r5_route_panel', ['drive:26.4300,50.1000,40,200,3',
             "App.nav ? App.map.setDest({lat: 26.4100, lon: 50.0680, name: 'طريق الملك فهد'}) : 0", 6000, "App.panels.open('map')", 2500,
             'drive:26.4301,50.1000,40,200,2'],
             expect="/بعد|كمّل/.test(document.querySelector('#omap .m-nav') && document.querySelector('#omap .m-nav').textContent)")
        shot(web, 1280, 720, 'r5_find', ['drive:24.6300,46.6200,0,0,2', "App.panels.open('map')", 2000, 'click:#mFind', 1500,
             "document.getElementById('mQ').value='حنيفة'; document.getElementById('mQ').dispatchEvent(new Event('input'))", 2500],
             expect="document.querySelectorAll('#mRes .row').length > 0")
        shot(web, 1280, 720, 'r5_back_to_dash', [kfr, "App.panels.open('map')", 2000, "App.panels.close()", 1500, kfr],
             expect="document.querySelector('#wMap canvas#mapCv') !== null && document.querySelector('.om-park #omap') !== null")
        shot(web, 1280, 720, 'r5_google', [kfr, "App.panels.open('map')", 2000, 'click:#omG', 2500],
             expect="App.settings.mapSrc === 'google' && document.querySelector('#sheetBody .mp') !== null")
        shot(web, 1280, 720, 'r5_day', [kfr, 1500], clock=(2026, 12, 24, 11, 0))
        shot(web, 1024, 600, 'r5_1024', [kfr, "App.panels.open('map')", 2500])
        shot(web, 1280, 720, 'r5_dashcam', [kfr, "App.panels.open('cam')", 1500, 'click:.dc-go', 3000],
             expect="document.querySelector('.dc-st.on') !== null && window.__cam.on === 1")
        shot(web, 1280, 720, 'r5_dashcam_dot', [kfr, "localStorage.setItem('cn.dashcam', JSON.stringify({on: 1, ids: [0], a: 0, min: 3, gb: 4}))",
             "App.dashcam.ensure()", 35000], expect="!document.getElementById('camDot').classList.contains('hidden')")
        shot(web, 1280, 720, 'r5_settings_dash', [kfr, "App.panels.open('settings')", 1500, "App.panels.close()", 1200, kfr],
             expect="document.querySelector('#wMap canvas#mapCv') !== null")
    finally:
        shutil.rmtree(os.path.dirname(web), ignore_errors=True)
    if failed:
        raise SystemExit('failed: ' + ', '.join(failed))


if __name__ == '__main__':
    main()
