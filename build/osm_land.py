#!/usr/bin/env python3
"""osm_land.py — the true coast, islands and border of the Kingdom in the offline map (© OpenStreetMap contributors, ODbL).

    python3 build/osm_land.py cut DIR                        # on the build server (.github/workflows/mapdata.yml)
    python3 build/osm_land.py put DIR tiles lite/js/ksamap.js        # then build/pack_map.js

cut: DIR holds near.geojson (land around the Kingdom, from osmdata.openstreetmap.de), wide.geojson (the same, simplified,
     a wider view), sa.geojson (the Kingdom's border with its sea) and r4.geojson (the regions). It writes own.json (our
     land and islands), other.json (the neighbours' land near us), border.json, wide.json and regions.json.
put: every tile learns its own coast: "w": 1, and areas 59 (our land) and 60 (the neighbours'); tiles that were missing,
     empty desert or open sea, are made. ksamap.js gets the outline, the border and the lines between the regions.
"""
import json
import math
import os
import re
import sys

WORLD = 256 * (1 << 17)
LEVELS = {6: 64, 8: 16, 10: 1}                 # as in osm_tiles.py
TOL = {6: 260, 8: 60, 10: 5}
OWN, OTHER = 59, 60


def polys(g):
    if g.is_empty:
        return []
    if g.geom_type == 'Polygon':
        return [g]
    return [p for x in g.geoms for p in polys(x)] if hasattr(g, 'geoms') else []


def lines(g):
    if g.is_empty:
        return []
    if g.geom_type in ('LineString', 'LinearRing'):
        return [g]
    return [p for x in g.geoms for p in lines(x)] if hasattr(g, 'geoms') else []


# ------------------------------------------------------------------ cut
def cut(d):
    from shapely import make_valid
    from shapely.geometry import Point, shape
    from shapely.ops import linemerge, unary_union

    def read(f):
        p = os.path.join(d, f)
        if not os.path.exists(p) or os.path.getsize(p) < 20:
            return []
        j = json.load(open(p, encoding='utf-8'))
        if j.get('type') != 'FeatureCollection':
            return [({}, make_valid(shape(j)))]
        return [(x.get('properties') or {}, make_valid(shape(x['geometry']))) for x in j['features'] if x.get('geometry')]

    def put_(f, obj):
        with open(os.path.join(d, f), 'w', encoding='utf-8') as o:
            json.dump(obj, o, ensure_ascii=False, separators=(',', ':'))

    def rings(g, nd):
        return [[[[round(x, nd), round(y, nd)] for x, y in r.coords] for r in [p.exterior] + list(p.interiors)] for p in polys(g)]

    def big(g, m2):
        return unary_union([p for p in polys(g) if p.area * 1.11e5 ** 2 * .9 > m2])

    land = unary_union([g for _, g in read('near.geojson')])
    sa = max([g for _, g in read('sa.geojson') + read('sa2.geojson') if polys(g)], key=lambda g: g.area)
    print('the Kingdom with its sea: %.1f square degrees, %s' % (sa.area, [round(v, 2) for v in sa.bounds]))
    assert sa.area > 170, 'the border is not whole'
    for n, x, y in (('تيران', 34.55, 27.95), ('صنافير', 34.70, 27.93), ('فرسان', 42.1, 16.7), ('تاروت', 50.06, 26.57)):
        assert sa.contains(Point(x, y)) and land.contains(Point(x, y)), n + ' is not in the Kingdom on this map'
    from shapely.geometry import mapping
    put_('ksa.geojson', {'type': 'Feature', 'properties': {}, 'geometry': mapping(sa.buffer(.0004).simplify(.0002))})      # what osmium cuts the map's data with
    own, other = big(land.intersection(sa), 400), big(land.difference(sa).intersection(sa.buffer(.9)), 20000)
    put_('own.json', rings(own.simplify(.00004), 5))
    put_('other.json', rings(other.simplify(.0003), 4))
    b = linemerge(lines(sa.boundary.intersection(land.buffer(-.0005))))
    put_('border.json', [[[round(x, 5), round(y, 5)] for x, y in l.simplify(.00005).coords] for l in lines(b)])
    put_('wide.json', rings(big(unary_union([g for _, g in read('wide.geojson')]), 2e7).simplify(.008), 3))
    reg = []
    for p, g in read('r4.geojson'):
        if p.get('admin_level') == '4' and p.get('boundary') == 'administrative' and g.representative_point().within(sa):
            reg.append({'n': p.get('name:ar') or p.get('name'), 'p': rings(big(g.intersection(own), 5e6).simplify(.0008), 4)})
    assert len(reg) == 13, '%d regions' % len(reg)
    put_('regions.json', reg)
    print('our land: %d pieces' % len(polys(own)))


# ------------------------------------------------------------------ put
def put(d, tiles, base):
    import numpy as np
    import shapely
    from shapely import STRtree
    from shapely.geometry import LineString, Polygon, box
    from shapely.geometry.polygon import orient
    from shapely.ops import linemerge, unary_union

    def load(f):
        return json.load(open(os.path.join(d, f), encoding='utf-8'))

    def clean(n):                              # «King Fahd Hospital (952 patient)»: the note goes, the name stays
        m = re.sub(r'\s*\([^()]*\d[^()]*\)', '', n).strip()
        return m or n

    for f, i in (('search.json', 0), ('pois.json', 3)):
        path = os.path.join(tiles, f)
        if os.path.exists(path):
            e = json.load(open(path, encoding='utf-8'))
            for x in e:
                x[i] = clean(x[i])
            with open(path, 'w', encoding='utf-8') as o:
                json.dump(e, o, ensure_ascii=False, separators=(',', ':'))

    def world(a):
        lon, lat = a[:, 0], np.radians(a[:, 1])
        return np.column_stack([(lon + 180) / 360 * WORLD, (.5 - np.log((1 + np.sin(lat)) / (1 - np.sin(lat))) / (4 * math.pi)) * WORLD])

    def area(ps):
        return [shapely.make_valid(shapely.transform(Polygon(p[0], p[1:]), world)) for p in ps]

    def turned(a):
        """An area with its outlines one way round and its holes the other, so that pieces which overlap can be filled
        together (canvas, non-zero) and stay whole."""
        rs = []
        for d_ in a[2:]:
            pts, x, y = [], 0, 0
            for i in range(0, len(d_), 2):
                x += d_[i]
                y += d_[i + 1]
                pts.append((x, y))
            rs.append(pts)
        ps = [shapely.make_valid(Polygon(r)) for r in rs] if len(rs) > 1 else []
        out = a[:2]
        for i, r in enumerate(rs):
            hole = len([1 for j, o in enumerate(ps) if j != i and o.area > ps[i].area and o.contains(ps[i].representative_point())]) % 2 if ps else 0
            turn = sum(r[k - 1][0] * r[k][1] - r[k][0] * r[k - 1][1] for k in range(len(r)))
            if (turn > 0) == bool(hole):
                r = r[::-1]
            e, lx, ly = [], 0, 0
            for x, y in r:
                e += [x - lx, y - ly]
                lx, ly = x, y
            out.append(e)
        return out

    own, other = area(load('own.json')), area(load('other.json'))
    wide = area(load('wide.json'))
    far = [x.difference(unary_union([p.simplify(300) for p in own if p.area > 1e6]).buffer(1900)) for x in wide]      # the rest of the region, for the far tiles
    made = kept = 0
    for lv, q in LEVELS.items():
        s, tol = WORLD / (1 << lv), TOL[lv]
        sets = []
        for c, g, t in ((OWN, own, tol), (OTHER, other, max(tol, 30))):
            ps = [p for x in (g + far if c == OTHER and lv < 10 else g) for p in polys(x.simplify(t)) if p.area > (t * 1.5) ** 2]
            sets.append((c, ps, STRtree(ps)))
        near = set()
        for p in sets[0][1]:                    # the tiles our land touches, and one more around them
            x0, y0, x1, y1 = p.bounds
            for tx in range(int(x0 // s), int(x1 // s) + 1):
                for ty in range(int(y0 // s), int(y1 // s) + 1):
                    if (tx, ty) not in near and p.intersects(box(tx * s, ty * s, tx * s + s, ty * s + s)):
                        near.add((tx, ty))
        near = {(a + i, b + j) for a, b in near for i in (-1, 0, 1) for j in (-1, 0, 1)}
        m = s * .01
        for tx, ty in sorted(near):
            path = os.path.join(tiles, str(lv), str(tx), '%d.json' % ty)
            t = {'n': [], 'l': [], 'a': [], 'p': []}
            if os.path.exists(path):
                t = json.load(open(path, encoding='utf-8'))
                kept += 1
            else:
                made += 1
                os.makedirs(os.path.dirname(path), exist_ok=True)
            t['a'] = [turned(a) for a in t['a'] if a[0] not in (OWN, OTHER)]
            t['n'] = [clean(n) for n in t['n']]
            b = (tx * s - m, ty * s - m, tx * s + s + m, ty * s + s + m)

            def enc(r):
                out, lx, ly = [], 0, 0
                for i, (x, y) in enumerate(r.coords[:-1]):
                    qx, qy = int(round((x - tx * s) / q)), int(round((y - ty * s) / q))
                    if out and qx == lx and qy == ly:
                        continue
                    out += [qx - lx, qy - ly] if out else [qx, qy]
                    lx, ly = qx, qy
                return out

            for c, ps, tree in sets:
                for i in tree.query(box(*b)):
                    for p in polys(shapely.clip_by_rect(ps[i], *b)):
                        p = orient(p, 1)
                        rs = [enc(r) for r in [p.exterior] + list(p.interiors)]
                        if len(rs[0]) >= 6:
                            t['a'].append([c, -1, rs[0]] + [r for r in rs[1:] if len(r) >= 6])
            t['w'] = 1
            with open(path, 'w', encoding='utf-8') as f:
                f.write(json.dumps(t, ensure_ascii=False, separators=(',', ':')))
    print('tiles with their own coast: %d, %d of them new' % (kept + made, made))

    # the base map: what is drawn before a tile is here, and far out
    def delta(a):
        out, lx, ly = [], 0, 0
        for x, y in a:
            x, y = int(round(x)), int(round(y))
            out += [x - lx, y - ly]
            lx, ly = x, y
        return out

    raw = open(base, encoding='utf-8').read()
    k = json.loads(raw[raw.index('{'):raw.rindex('}') + 1])
    k['land'] = [[delta(list(r.coords)[:-1]) for r in [p.exterior] + list(p.interiors)] for x in wide for p in polys(x)]
    k['ksa'] = [delta(list(p.exterior.coords)[:-1]) for x in own for p in polys(x.simplify(500)) if p.area > 1.5e7]
    k['brd'] = [delta(l.coords) for l in (shapely.transform(LineString(c), world) for c in load('border.json')) if l.length > 2000]
    reg = [unary_union([shapely.make_valid(shapely.transform(Polygon(p[0]), world)) for p in r['p']]) for r in load('regions.json')]
    between = []
    for i in range(len(reg)):
        for j in range(i + 1, len(reg)):
            if reg[i].distance(reg[j]) < 300:
                hit = lines(reg[i].boundary.intersection(reg[j].buffer(500)))
                hit = lines(linemerge(hit)) if len(hit) > 1 else hit
                between += [delta(l.simplify(80).coords) for l in hit if l.length > 8000]
    k['reg'] = between
    head = '/* the base of خريطة البر. Coast, islands, border and regions: © OpenStreetMap contributors (ODbL), by build/osm_land.py;\n' \
           '   airports: Natural Earth (public domain); cities and villages: GPL-2.0, by build/lite_data.py — see LICENSES.txt */\n'
    with open(base, 'w', encoding='utf-8') as f:
        f.write(head + 'var KSAMAP=' + json.dumps(k, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('ksamap.js %.0f KB: outline %d points, border %d, between the regions %d' % (os.path.getsize(base) / 1024,
          sum(len(r) for r in k['ksa']) // 2, sum(len(r) for r in k['brd']) // 2, sum(len(r) for r in between) // 2))


if __name__ == '__main__':
    if sys.argv[1:2] == ['cut'] and len(sys.argv) == 3:
        cut(sys.argv[2])
    elif sys.argv[1:2] == ['put'] and len(sys.argv) == 5:
        put(*sys.argv[2:])
    else:
        sys.exit(__doc__)
