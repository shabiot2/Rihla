import json, sys
from shapely.geometry import shape, mapping, Point, box
from shapely.ops import unary_union, linemerge
from shapely import make_valid
rep = open('report.txt', 'w')
def say(*a):
    print(*a, flush=True); print(*a, file=rep, flush=True)
def polys(g):
    return [] if g.is_empty else [g] if g.geom_type == 'Polygon' else [p for x in g.geoms for p in polys(x)] if hasattr(g, 'geoms') else []
def read(f):
    try:
        d = json.load(open(f))
    except Exception as e:
        say(f, 'unreadable', e); return []
    if d.get('type') in ('MultiPolygon', 'Polygon'): return [({}, make_valid(shape(d)))]
    if d.get('type') == 'GeometryCollection': return [({}, make_valid(shape(g))) for g in d['geometries']]
    return [(x.get('properties') or {}, make_valid(shape(x['geometry']))) for x in d['features'] if x.get('geometry')]
def put(f, g, nd=5):
    out = []
    for p in polys(g):
        out.append([[[round(x, nd), round(y, nd)] for x, y in r.coords] for r in [p.exterior] + list(p.interiors)])
    json.dump(out, open(f, 'w'), separators=(',', ':'))
    say(f, len(out), 'polygons', sum(len(r) for p in out for r in p), 'points')
land = unary_union([g for _, g in read('near.geojson')])
say('land near', round(land.area, 2), len(polys(land)))
a = [(p, g) for p, g in read('sa.geojson')]
for p, g in a: say('relation', p.get('name:en') or p.get('name'), p.get('admin_level'), p.get('boundary'), p.get('type'), round(g.area, 3))
b = read('sa2.geojson')
say('polygons.fr', [round(g.area, 3) for _, g in b])
sa = max([g for _, g in a] + [g for _, g in b], key=lambda g: g.area)
say('the Kingdom with its sea', round(sa.area, 3), [round(v, 3) for v in sa.bounds])
TEST = {'Tiran': (34.55, 27.95), 'Sanafir': (34.70, 27.93), 'Haql': (34.9380, 29.2920), 'Duba': (35.69, 27.35), 'Wajh': (36.447, 26.240), 'Umluj': (37.262, 25.03), 'Magna': (34.7446, 28.4024), 'Farasan': (42.1, 16.7),
        'Tarout': (50.06, 26.57), 'Jeddah corniche': (39.105, 21.60), 'Khafji': (48.49, 28.43), 'Aqaba': (35.0, 29.53), 'Manama': (50.58, 26.22), 'Doha': (51.53, 25.28), 'Kuwait': (47.97, 29.37)}
for n, (x, y) in TEST.items(): say(n, 'land', land.contains(Point(x, y)), 'ours', sa.contains(Point(x, y)))
for n in ('Tiran', 'Sanafir'):                       # part of the Kingdom since the 2016 agreement
    p = Point(*TEST[n])
    if not sa.contains(p):
        isl = [q for q in polys(land) if q.distance(p) < .03]; sa = unary_union([sa] + [q.buffer(.002) for q in isl]); say('added', n, len(isl))
own = land.intersection(sa)
near = sa.buffer(.9)
other = land.difference(sa).intersection(near)
def big(g, m2):
    return unary_union([p for p in polys(g) if p.area * 1.11e5 ** 2 * .9 > m2])
own, other = big(own, 400), big(other, 20000)
put('own.json', own.simplify(.00004)); put('other.json', other.simplify(.0003), 4)
line = sa.boundary.intersection(land.buffer(-.0005))
line = linemerge([l for l in (line.geoms if hasattr(line, 'geoms') else [line]) if l.geom_type == 'LineString'])
ls = [l.simplify(.00005) for l in (line.geoms if hasattr(line, 'geoms') else [line])]
json.dump([[[round(x, 5), round(y, 5)] for x, y in l.coords] for l in ls], open('border.json', 'w'), separators=(',', ':'))
say('border', len(ls), sum(len(l.coords) for l in ls))
wide = unary_union([g for _, g in read('wide.geojson')])
put('wide.json', big(wide, 2e7).simplify(.008), 3)
reg = []
for p, g in read('r4.geojson'):
    if p.get('admin_level') == '4' and p.get('boundary') == 'administrative' and g.representative_point().within(sa):
        c = g.intersection(own.buffer(0)) if g.area > 0 else g
        reg.append({'n': p.get('name:ar') or p.get('name'), 'e': p.get('name:en'), 'p': [[[[round(x, 4), round(y, 4)] for x, y in r.coords] for r in [q.exterior]] for q in polys(big(c, 5e6).simplify(.0008))]})
json.dump(reg, open('regions.json', 'w'), ensure_ascii=False, separators=(',', ':'))
say('regions', [(r['n'], len(r['p'])) for r in reg])
