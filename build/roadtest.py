"""the street and its limit, a camera ahead, the route with its arrival, a prayer on the way, the pump log — with stand-in map data"""
import json
import math
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import uitest  # noqa: E402
OUT = sys.argv[1] if len(sys.argv) > 1 else uitest.OUT
os.makedirs(OUT, exist_ok=True)
uitest.OUT = OUT
LAT, LON = 24.7136, 46.6753
seen = []
base = uitest.handle
def way(name, lim, pts, oneway=False, i=1):
    return {'type': 'way', 'id': i, 'tags': {'highway': 'primary', 'name': name, 'name:ar': name, 'maxspeed': str(lim) if lim else None, **({'oneway': 'yes'} if oneway else {})}, 'geometry': [{'lat': a, 'lon': b} for a, b in pts]}
def handle(route):
    u = route.request.url
    if 'interpreter' in u and 'speed_camera' in u:
        seen.append('road')
        diag = [(LAT + (k - 40) * .0006, LON + (k - 40) * .00066) for k in range(120)]
        el = [way('طريق الملك فهد', 80, diag), way('شارع العليا', 60, [(LAT + .002, LON - .01), (LAT + .002, LON + .01)], i=2),
              {'type': 'node', 'id': 9, 'lat': CAM[0], 'lon': CAM[1], 'tags': {'highway': 'speed_camera', 'maxspeed': '80'}}]
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'elements': el}))
    if 'route/v1/driving' in u: seen.append('osrm')
    return base(route)
uitest.handle = handle
CAM = (LAT + .0105, LON + .01155)
R = {}
def act(p):
    ev = p.evaluate
    uitest.drive(p, 4, hdg=45.0); p.wait_for_timeout(500); uitest.drive(p, 3, hdg=45.0)
    R['fix'] = ev('[App.loc.fix.lat, App.loc.fix.lon, App.loc.fix.speed, App.loc.fix.heading].map(x => +x.toFixed(4))')
    R['street'] = ev('[App.road.name(), App.road.limit(), document.getElementById("ckLim").textContent, document.getElementById("ckRoad").textContent, document.body.classList.contains("over")]')
    p.screenshot(path=OUT + '/road_over.png')
    # a camera 380 m ahead of where the car is now
    f = ev('App.loc.fix'); m = 380
    cam = [f['lat'] + m * math.cos(math.radians(45)) / 111320, f['lon'] + m * math.sin(math.radians(45)) / (111320 * math.cos(math.radians(f['lat'])))]
    ev('c => { var k = App.road._test.key(App.loc.fix.lat, App.loc.fix.lon); App.road._test.cells[k].c = [[c[0], c[1], 80, -1]]; window.__said = []; App.nav.say = t => window.__said.push(t); }', cam)
    uitest.drive(p, 2, hdg=45.0); p.wait_for_timeout(200)
    R['camera'] = ev('({shown: !document.getElementById("roadAlert").classList.contains("hidden"), text: document.getElementById("roadAlert").textContent, bad: document.getElementById("roadAlert").classList.contains("bad"), said: window.__said})')
    p.screenshot(path=OUT + '/road_cam.png')
    ev('App.road._test.cells[App.road._test.key(App.loc.fix.lat, App.loc.fix.lon)].c = []'); uitest.drive(p, 1, hdg=45.0)
    R['camera_gone'] = ev('document.getElementById("roadAlert").classList.contains("hidden")')
    # a destination: the route, the arrival, and maghrib in 27 minutes on a 60 minute drive
    ev('App.nav.openExternal = function () {}; window.__said = []')
    ev('''(function(){ var o = App.fetchJSON; App.fetchJSON = function (u, t) { return o(u, t).then(function (j) { if (/route\\/v1/.test(u)) j.routes[0].duration = 3600; return j; }); }; })()''')
    ev('App.nav.start({lat: App.loc.fix.lat + .012, lon: App.loc.fix.lon + .023, name: "مطار الملك خالد"})'); p.wait_for_timeout(900)
    R['route'] = ev('({pts: App.road.path() && App.road.path().length, pill: document.getElementById("ckFindT").textContent, x: !!document.getElementById("ckFindX"), rem: document.querySelector("#reminder .rm-t").textContent, remShown: !document.getElementById("reminder").classList.contains("hidden"), said: window.__said})')
    p.screenshot(path=OUT + '/road_route.png')
    ev('document.getElementById("reminder").classList.add("hidden")'); p.wait_for_timeout(300); p.screenshot(path=OUT + '/road_route2.png'); ev('document.getElementById("reminder").classList.remove("hidden")')
    p.click('#reminder [data-b="m"]'); p.wait_for_timeout(700)
    R['mosques'] = ev('({title: document.getElementById("sheetTitle").textContent, rows: document.querySelectorAll("#sheetBody .row").length})')
    ev('App.panels.close()'); p.wait_for_timeout(200)
    p.click('#ckFindX'); p.wait_for_timeout(300)
    R['cleared'] = ev('({pill: document.getElementById("ckFindT").textContent, dest: App.map.dest(), panel: App.panels.current})')
    # the pump
    ev('App.panels.open("fuel")'); p.click('[data-s="80"]'); p.wait_for_timeout(200)
    ev('App.emit("moved", 412000)'); ev('App.panels.refresh()'); p.click('[data-s="100"]'); p.wait_for_timeout(300)
    R['fuel'] = ev('[...document.querySelectorAll(".tr-stat")].map(x => x.textContent)')
    p.screenshot(path=OUT + '/fuel.png'); ev('App.panels.close()')
    R['asked'] = seen
errs, _ = uitest.run(1280, 720, 'road_last', act, settings={'onboarded': 3, 'liteV': 99, 'qumraV': 9, 'othioV': 9, 'theme': 'qumra', 'briefing': False, 'autoFriday': False, 'autoOccasion': False, 'mapSrc': 'saved', 'speedLimit': 120}, clock=(2026, 11, 16, 16, 38))
for k, v in R.items(): print(k, '=>', v)
print('errors:', errs[:6])
