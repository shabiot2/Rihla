#!/usr/bin/env python3
"""lite_data.py — the offline data of رحلة لايت, cut from build/data/ksa.js (see web/data/LICENSES.txt):

  lite/js/ksamap.js  the base of the desert map, the Kingdom only: its outline, regions, airports and every city and
                     village (official Arabic names); the land around it for the coasts. Roads, wadis and the rest
                     come from OpenStreetMap (build/osm_tiles.py → lite/map)
  lite/js/ksadis.js  the districts of the cities (outlines and Arabic names), for the map zoomed into a city
  lite/js/cities.js  cities and towns for the place name on the home screen

    python3 build/lite_data.py
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'build', 'data', 'ksa.js')


def absolute(delta):
    out, x, y = [], 0, 0
    for i in range(0, len(delta), 2):
        x += delta[i]
        y += delta[i + 1]
        out += [x, y]
    return out


def main():
    raw = open(SRC, encoding='utf-8').read()
    d = json.loads(raw[raw.index('{'):raw.rindex('}') + 1])
    q = 1 << d['Q']

    def ll(x, y):
        x, y = x / q, y / q
        n = math.pi - 2 * math.pi * y / 256
        return round(math.degrees(math.atan(math.sinh(n))), 3), round(x / 256 * 360 - 180, 3)

    # only the Kingdom: roads, railways and airports with a point inside its border
    rings = [absolute(r) for r in d['ksa']]

    def inside(x, y):
        c = False
        for r in rings:
            j = len(r) - 2
            for i in range(0, len(r), 2):
                xi, yi, xj, yj = r[i], r[i + 1], r[j], r[j + 1]
                if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                    c = not c
                j = i
        return c

    def touches(delta):
        a = absolute(delta)
        return any(inside(a[i], a[i + 1]) for i in range(0, len(a), 2))

    roads = [r for r in d['roads'] if touches(r[2])]
    rail = [r for r in d['rail'] if touches(r)]
    air = [a for a in d['air'] if inside(a[1], a[2])]
    m = {'Q': d['Q'], 'land': d['land'], 'ksa': d['ksa'],
         'air': air, 'reg': [[r[1], r[3], r[4], r[5]] for r in d['reg']],
         'cit': [[c[1], c[3], c[4], c[5]] for c in d['cit']]}
    print('roads %d of %d, railways %d of %d, airports %d of %d inside the Kingdom' %
          (len(roads), len(d['roads']), len(rail), len(d['rail']), len(air), len(d['air'])))
    # the districts of every city (loaded by the map only when zoomed into a city)
    dis = [[r[1], r[3], r[4], r[5]] for r in d['dis']]
    out2 = os.path.join(ROOT, 'lite', 'js', 'ksadis.js')
    with open(out2, 'w', encoding='utf-8') as f:
        f.write('/* the districts of Saudi cities, cut from data/ksa.js by build/lite_data.py (GPL-2.0, see LICENSES.txt) */\n'
                'var KSADIS=' + json.dumps(dis, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('ksadis.js %.0f KB, %d districts' % (os.path.getsize(out2) / 1024, len(dis)))
    head = '/* desert map of رحلة لايت, cut from data/ksa.js by build/lite_data.py (Natural Earth, public domain; ' \
           'regions and cities: GPL-2.0, see LICENSES.txt) */\n'
    out = os.path.join(ROOT, 'lite', 'js', 'ksamap.js')
    with open(out, 'w', encoding='utf-8') as f:
        f.write(head + 'var KSAMAP=' + json.dumps(m, ensure_ascii=False, separators=(',', ':')) + ';\n')
    cities = [[c[1]] + list(ll(c[3], c[4])) + [c[5]] for c in d['cit'] if c[5] <= 1]
    with open(os.path.join(ROOT, 'lite', 'js', 'cities.js'), 'w', encoding='utf-8') as f:
        f.write('/* Saudi cities and towns (rank 0 city, 1 town) for the place name, cut from data/ksa.js by '
                'build/lite_data.py; see LICENSES.txt */\nvar CITIES=' +
                json.dumps(cities, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('ksamap.js %.0f KB, %d cities and villages; cities.js %d' % (os.path.getsize(out) / 1024, len(m['cit']),
                                                                      len(cities)))


if __name__ == '__main__':
    main()
