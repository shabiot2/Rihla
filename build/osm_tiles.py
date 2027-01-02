#!/usr/bin/env python3
"""osm_tiles.py — the detailed desert map of رحلة لايت, from OpenStreetMap (© OpenStreetMap contributors, ODbL).

    python3 build/osm_tiles.py saudi.osm.pbf tiles        # the tiles (needs: pip install osmium); then build/osm_land.py, build/pack_map.js
                                                             # gives each its coast (.github/workflows/mapdata.yml runs both)

Everything a desert trip needs, in three levels of detail so a weak head unit draws only what it shows:
  6/x/y.json   whole country (z5.5–8): main roads, the long wadis, big sand, water, cities and towns
  8/x/y.json   a region (z8–10): + secondary roads, every named wadi and شعيب, villages, localities, peaks
  10/x/y.json  close (z10+): everything — tracks, every wadi and stream, farms, wells, fuel, mosques…
  search.json  names to search for (places, wadis, mountains, streets…); pois.json  fuel, mosques, wells, hospitals, camps,
               food, pharmacies, hotels, shops, banks, workshops, schools… (point classes 77–84, 87–97; 98: a speed camera)
A tile: {"n": names, "l": lines [class, name, meta, x0, y0, dx, dy…], "a": areas [class, name, ring, ring…],
"p": points [class, name, x, y]}; coordinates in the tile, in steps of Q units (world = 256·2^17 units). meta, for roads: one-way (1 forward, 2 backward)
+ 4 × the speed limit in km/h (0 unknown). Junctions are never simplified away, so roads join exactly (offline routing).
"""
import json
import math
import os
import sys

WORLD = 256 * (1 << 17)
LEVELS = {6: 64, 8: 16, 10: 1}            # tile zoom → coordinate step (units ≈ 1.1 m)
TOL = {6: 300, 8: 70, 10: 3}               # simplification, in units

# ---- classes (the same numbers in lite/js/map.js) ----
HW = {'motorway': 0, 'motorway_link': 0, 'trunk': 1, 'trunk_link': 1, 'primary': 2, 'primary_link': 2, 'secondary': 3,
      'secondary_link': 3, 'tertiary': 4, 'tertiary_link': 4, 'unclassified': 5, 'road': 5, 'residential': 6,
      'living_street': 6, 'service': 6, 'track': 7, 'path': 8, 'bridleway': 8}
WW = {'river': 20, 'wadi': 20, 'stream': 21, 'canal': 22, 'drain': 22, 'ditch': 22}
PLACE = {'city': 70, 'town': 71, 'village': 72, 'hamlet': 73, 'isolated_dwelling': 73, 'farm': 73, 'locality': 74,
         'suburb': 75, 'neighbourhood': 75, 'quarter': 75}
NAMED_NATURAL = {'sand', 'dune', 'desert', 'plateau', 'plain', 'valley', 'cape', 'bay', 'cave_entrance', 'rock', 'saddle',
                 'ridge', 'oasis', 'wetland', 'beach'}


def mx(lon):
    return (lon + 180.0) / 360.0 * WORLD


def my(lat):
    s = math.sin(math.radians(max(-85.0, min(85.0, lat))))
    return (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * WORLD


def nm(t):
    return (t.get('name:ar') or t.get('name') or t.get('name:en') or '').strip()


def road_name(t, c):
    """A main road without a name goes by its number: طريق 80."""
    name = nm(t)
    if not name and c <= 4:
        ref = (t.get('ref') or '').split(';')[0].strip()
        if ref and len(ref) <= 6:
            name = 'طريق ' + ref
    return name


def line_class(t):
    h = t.get('highway')
    if h in HW and t.get('area') != 'yes':
        if h == 'service' and t.get('service') in ('parking_aisle', 'driveway', 'drive-through'):
            return None
        return HW[h]
    w = t.get('waterway')
    if w in WW:
        return WW[w]
    n = t.get('natural')
    if n == 'valley':
        return 23
    if n in ('ridge', 'cliff', 'arete'):
        return 32
    if t.get('railway') in ('rail', 'light_rail', 'narrow_gauge'):
        return 30
    if t.get('aeroway') == 'runway':
        return 31
    return None


def road_meta(t, c):
    if c > 8:
        return 0
    one = 0
    o = t.get('oneway')
    if o in ('yes', '1', 'true') or t.get('junction') in ('roundabout', 'circular') or (t.get('highway') == 'motorway' and o != 'no'):
        one = 1
    elif o == '-1':
        one = 2
    sp = 0
    m = (t.get('maxspeed') or '').split(' ')[0]
    if m.isdigit():
        sp = min(200, int(m))
    return one + 4 * sp


def area_class(t):
    n, lu = t.get('natural'), t.get('landuse')
    if n == 'water' or lu in ('reservoir', 'basin') or t.get('water'):
        return 50
    if n == 'wetland':
        return 51
    if n in ('sand', 'dune', 'desert'):
        return 52
    if lu == 'residential':
        return 53
    if lu in ('farmland', 'farmyard', 'orchard', 'meadow', 'plant_nursery', 'greenhouse_horticulture', 'allotments'):
        return 54
    if t.get('leisure') in ('park', 'garden') or lu in ('grass', 'recreation_ground', 'village_green'):
        return 55
    if lu in ('industrial', 'commercial', 'retail'):
        return 56
    if t.get('aeroway') == 'aerodrome':
        return 58
    return None


def point_class(t):
    name = nm(t)
    p = t.get('place')
    if p in PLACE:
        return PLACE[p] if name else None
    n, a, tour = t.get('natural'), t.get('amenity'), t.get('tourism')
    if n in ('peak', 'hill', 'volcano'):
        return 76 if name else None
    if n == 'spring':
        return 77
    if t.get('man_made') == 'water_well':
        return 78
    if a == 'fuel':
        return 80
    if a == 'place_of_worship':
        return 81
    if a in ('hospital', 'clinic', 'doctors'):
        return 82
    if a == 'police':
        return 83
    if tour in ('camp_site', 'caravan_site'):
        return 84
    if (tour in ('viewpoint', 'attraction', 'museum') or t.get('historic')) and name:
        return 85
    if n in NAMED_NATURAL and name:
        return 86
    shop = t.get('shop')
    if t.get('highway') == 'speed_camera':
        return 98
    if a == 'pharmacy' or shop == 'chemist':
        return 89
    if a in ('atm', 'bank'):
        return 92
    if a == 'car_wash' or shop in ('car_repair', 'tyres', 'car_parts'):
        return 94
    if not name:
        return None
    if a in ('restaurant', 'fast_food', 'food_court'):
        return 87
    if a in ('cafe', 'ice_cream') or shop == 'coffee':
        return 88
    if tour in ('hotel', 'motel', 'guest_house', 'hostel', 'apartment', 'chalet'):
        return 90
    if shop in ('mall', 'department_store') or a == 'marketplace':
        return 96
    if shop in ('supermarket', 'convenience', 'grocery', 'greengrocer', 'wholesale'):
        return 91
    if shop in ('bakery', 'pastry', 'confectionery'):
        return 97
    if a in ('school', 'kindergarten', 'college', 'university'):
        return 93
    if a in ('townhall', 'courthouse', 'post_office', 'fire_station') or t.get('office') == 'government':
        return 95
    return None


def line_level(c, name, length):
    if c <= 3 or c == 30:                 # the far tiles are also what far ways are found over (they are drawn from zoom 8)
        return 6
    if c in (4, 31):
        return 8
    if c == 20:
        return 6 if name and length > 15000 else 8 if name else 10
    if c == 21:
        return 8 if name and length > 5000 else 10
    if c == 23:
        return 8 if name else 10
    return 10


def area_level(c, size):
    km2 = size / 1e6
    if c in (50, 51):
        return 6 if km2 >= 5 else 8 if km2 >= 0.05 else 10
    if c == 52:
        return 6 if km2 >= 50 else 8 if km2 >= 1 else 10
    if c in (53, 58):
        return 8 if km2 >= 1 else 10
    if c == 54:
        return 8 if km2 >= 2 else 10
    return 10


def point_level(c):
    if c in (70, 71):
        return 6
    if c in (72, 74, 76, 85, 86):
        return 8
    return 10


# ---- geometry ----
def simplify(pts, tol, keep_at=None):
    """Douglas–Peucker, iterative; the indices in keep_at (junctions) always stay."""
    if keep_at:
        out, start = [], 0
        for k in sorted(keep_at) + [len(pts) - 1]:
            if k <= start:
                continue
            part = simplify(pts[start:k + 1], tol)
            out += part if not out else part[1:]
            start = k
        return out or pts
    if len(pts) < 3 or tol <= 0:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    t2 = tol * tol
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        d2 = dx * dx + dy * dy
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            if d2 == 0:
                e = (px - ax) ** 2 + (py - ay) ** 2
            else:
                u = ((px - ax) * dx + (py - ay) * dy) / d2
                u = 0 if u < 0 else 1 if u > 1 else u
                e = (px - ax - u * dx) ** 2 + (py - ay - u * dy) ** 2
            if e > best:
                best, bi = e, i
        if best > t2:
            keep[bi] = True
            stack.append((a, bi))
            stack.append((bi, b))
    return [p for p, k in zip(pts, keep) if k]


def length(pts):
    return sum(math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) for i in range(1, len(pts)))


def ring_area(r):
    a = 0.0
    for i in range(len(r)):
        x1, y1 = r[i - 1]
        x2, y2 = r[i]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


def clip_ring(r, x0, y0, x1, y1):
    """Sutherland–Hodgman against a rectangle."""
    def cut(pts, inside, inter):
        out = []
        for i in range(len(pts)):
            cur, prev = pts[i], pts[i - 1]
            ci, pi = inside(cur), inside(prev)
            if ci:
                if not pi:
                    out.append(inter(prev, cur))
                out.append(cur)
            elif pi:
                out.append(inter(prev, cur))
        return out

    def ix(p, q, x):
        t = (x - p[0]) / (q[0] - p[0]) if q[0] != p[0] else 0
        return (x, p[1] + t * (q[1] - p[1]))

    def iy(p, q, y):
        t = (y - p[1]) / (q[1] - p[1]) if q[1] != p[1] else 0
        return (p[0] + t * (q[0] - p[0]), y)

    pts = r
    for inside, inter in ((lambda p: p[0] >= x0, lambda p, q: ix(p, q, x0)),
                          (lambda p: p[0] <= x1, lambda p, q: ix(p, q, x1)),
                          (lambda p: p[1] >= y0, lambda p, q: iy(p, q, y0)),
                          (lambda p: p[1] <= y1, lambda p, q: iy(p, q, y1))):
        if not pts:
            break
        pts = cut(pts, inside, inter)
    return pts


def bbox(pts):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


# ---- tiles ----
class Tiles:
    def __init__(self):
        self.t = {lv: {} for lv in LEVELS}

    def tile(self, lv, tx, ty):
        k = (tx, ty)
        d = self.t[lv].get(k)
        if d is None:
            d = self.t[lv][k] = {'n': [], 'ni': {}, 'l': [], 'a': [], 'p': []}
        return d

    @staticmethod
    def span(lv):
        return WORLD / (1 << lv)

    def name(self, d, name):
        if not name:
            return -1
        i = d['ni'].get(name)
        if i is None:
            i = d['ni'][name] = len(d['n'])
            d['n'].append(name)
        return i

    def enc(self, lv, tx, ty, pts):
        s, q = self.span(lv), LEVELS[lv]
        ox, oy = tx * s, ty * s
        out, lx, ly = [], 0, 0
        for i, (x, y) in enumerate(pts):
            qx, qy = int(round((x - ox) / q)), int(round((y - oy) / q))
            if i and qx == lx and qy == ly:
                continue
            out += [qx - lx, qy - ly] if out else [qx, qy]
            lx, ly = qx, qy
        return out

    def add_line(self, lv, c, name, pts, meta=0, keep_at=None):
        pts = simplify(pts, TOL[lv], keep_at)
        if len(pts) < 2:
            return
        s = self.span(lv)
        for k in range(0, len(pts) - 1, 48):                     # pieces of ~48 points, each to the tiles it touches
            piece = pts[k:k + 49]
            x0, y0, x1, y1 = bbox(piece)
            for tx in range(int(x0 // s), int(x1 // s) + 1):
                for ty in range(int(y0 // s), int(y1 // s) + 1):
                    d = self.tile(lv, tx, ty)
                    e = self.enc(lv, tx, ty, piece)
                    if len(e) >= 4:
                        d['l'].append([c, self.name(d, name), meta] + e)

    def add_area(self, lv, c, name, rings):
        rings = [simplify(r, TOL[lv]) for r in rings]
        rings = [r for r in rings if len(r) >= 3]
        if not rings:
            return
        s = self.span(lv)
        x0, y0, x1, y1 = bbox([p for r in rings for p in r])
        m = s * 0.01
        for tx in range(int(x0 // s), int(x1 // s) + 1):
            for ty in range(int(y0 // s), int(y1 // s) + 1):
                bx0, by0 = tx * s - m, ty * s - m
                cut = []
                for r in rings:
                    rx0, ry0, rx1, ry1 = bbox(r)
                    if rx1 < bx0 or ry1 < by0 or rx0 > bx0 + s + 2 * m or ry0 > by0 + s + 2 * m:
                        continue
                    if rx0 >= bx0 and ry0 >= by0 and rx1 <= bx0 + s + 2 * m and ry1 <= by0 + s + 2 * m:
                        cr = r
                    else:
                        cr = clip_ring(r, bx0, by0, bx0 + s + 2 * m, by0 + s + 2 * m)
                    if len(cr) >= 3:
                        e = self.enc(lv, tx, ty, cr)
                        if len(e) >= 6:
                            cut.append(e)
                if cut:
                    d = self.tile(lv, tx, ty)
                    d['a'].append([c, self.name(d, name)] + cut)

    def add_point(self, lv, c, name, x, y):
        s = self.span(lv)
        tx, ty = int(x // s), int(y // s)
        d = self.tile(lv, tx, ty)
        e = self.enc(lv, tx, ty, [(x, y)])
        d['p'].append([c, self.name(d, name)] + e)

    def write(self, out):
        total, files = 0, 0
        for lv, tiles in self.t.items():
            size = 0
            for (tx, ty), d in tiles.items():
                if not (d['l'] or d['a'] or d['p']):
                    continue
                path = os.path.join(out, str(lv), str(tx))
                os.makedirs(path, exist_ok=True)
                body = json.dumps({'n': d['n'], 'l': d['l'], 'a': d['a'], 'p': d['p']}, ensure_ascii=False,
                                  separators=(',', ':'))
                with open(os.path.join(path, '%d.json' % ty), 'w', encoding='utf-8') as f:
                    f.write(body)
                size += len(body.encode('utf-8'))
                files += 1
            print('level %d: %d tiles, %.1f MB' % (lv, len(tiles), size / 1e6), flush=True)
            total += size
        print('all tiles: %d files, %.1f MB' % (files, total / 1e6), flush=True)


def run(src, out):
    import osmium

    tiles = Tiles()
    search, pois, once, streets = {}, [], set(), set()
    stats = {}
    # pass 1: the nodes that two or more roads share (junctions)
    from array import array
    refs = array('q')

    class Count(osmium.SimpleHandler):
        def way(self, w):
            c = line_class(w.tags)
            if c is not None and c <= 8:
                refs.extend(n.ref for n in w.nodes)

    Count().apply_file(src)
    try:
        import numpy as np
        a = np.frombuffer(refs, dtype=np.int64).copy()
        a.sort()
        junctions = set(a[1:][a[1:] == a[:-1]].tolist())
    except ImportError:
        seen, junctions = set(), set()
        for r in refs:
            if r in seen:
                junctions.add(r)
            seen.add(r)
    del refs
    print('junctions: %d' % len(junctions), flush=True)

    def keep_name(name, c, x, y):
        k = (name, c, int(x // 4000), int(y // 4000))      # one entry per name, class and ~4 km
        if name and k not in search:
            search[k] = [name, c, int(x // 16), int(y // 16)]

    class H(osmium.SimpleHandler):
        limit = ''                                # of the speed camera being read

        def node(self, n):
            c = point_class(n.tags)
            if c is None or not n.location.valid():
                return
            x, y, name = mx(n.location.lon), my(n.location.lat), nm(n.tags)
            self.limit = (n.tags.get('maxspeed') or '').split(' ')[0]
            self.point(c, name, x, y)

        def point(self, c, name, x, y):
            if c == 98:
                name = self.limit
            if c >= 80:                            # a shop drawn as a building and again as a point: once
                X, Y = int(x // 120), int(y // 120)
                if any((c, name, X + i, Y + j) in once for i in (-1, 0, 1) for j in (-1, 0, 1)):
                    return
                once.add((c, name, X, Y))
            stats[c] = stats.get(c, 0) + 1
            lv = point_level(c)
            for L in LEVELS:
                if L >= lv:
                    tiles.add_point(L, c, name, x, y)
            if 77 <= c <= 84 or 87 <= c <= 97:
                pois.append([c, int(x // 16), int(y // 16), name])
            if c in (70, 71, 72, 73, 74, 76, 85, 86) or (c == 84 and name):
                keep_name(name, c, x, y)

        def way(self, w):
            c = line_class(w.tags)
            if c is None:
                return
            try:
                pts = [(mx(nd.lon), my(nd.lat)) for nd in w.nodes]
                keep = [i for i, nd in enumerate(w.nodes) if c <= 8 and nd.ref in junctions] if c <= 8 else None
            except osmium.InvalidLocationError:
                return
            if len(pts) < 2:
                return
            name, ln, meta = road_name(w.tags, c) if c <= 8 else nm(w.tags), length(pts), road_meta(w.tags, c)
            stats[c] = stats.get(c, 0) + 1
            lv = line_level(c, name, ln)
            for L in LEVELS:
                if L >= lv:
                    tiles.add_line(L, c, name, pts, meta, keep)
            if name and c in (20, 21, 23):
                mid = pts[len(pts) // 2]
                keep_name(name, c, mid[0], mid[1])
            elif name and c <= 4 and nm(w.tags):          # the streets that have names: one entry every ~10 km
                mid = pts[len(pts) // 2]
                k = (name, int(mid[0] // 9500), int(mid[1] // 9500))
                if k not in streets:
                    streets.add(k)
                    search[('street',) + k] = [name, c, int(mid[0] // 16), int(mid[1] // 16)]

        def area(self, a):
            c = area_class(a.tags)
            pc = point_class(a.tags) if not a.tags.get('place') else None
            if c is None and pc is None:
                return
            rings = []
            try:
                for outer in a.outer_rings():
                    rings.append([(mx(n.lon), my(n.lat)) for n in outer])
                    for inner in a.inner_rings(outer):
                        rings.append([(mx(n.lon), my(n.lat)) for n in inner])
            except osmium.InvalidLocationError:
                return
            if not rings or len(rings[0]) < 3:
                return
            if pc is not None:                    # a fuel station or a mosque drawn as a building: a point in its middle
                r = rings[0]
                self.point(pc, nm(a.tags), sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r))
            if c is not None:
                size = ring_area(rings[0]) * 1.1 ** 2
                stats[c] = stats.get(c, 0) + 1
                lv = area_level(c, size)
                for L in LEVELS:
                    if L >= lv:
                        tiles.add_area(L, c, nm(a.tags), rings)

    H().apply_file(src, locations=True, idx='flex_mem')
    print('features by class:', json.dumps(dict(sorted(stats.items()))), flush=True)
    tiles.write(out)
    names = sorted(search.values(), key=lambda e: (e[1], e[0]))
    with open(os.path.join(out, 'search.json'), 'w', encoding='utf-8') as f:
        json.dump(names, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(out, 'pois.json'), 'w', encoding='utf-8') as f:
        json.dump(pois, f, ensure_ascii=False, separators=(',', ':'))
    print('search: %d names, pois: %d' % (len(names), len(pois)), flush=True)


if __name__ == '__main__':
    run(sys.argv[1], sys.argv[2])
