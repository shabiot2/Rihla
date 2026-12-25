#!/usr/bin/env python3
"""lite_themes.py — lite/themes.css: the themes of رحلة لايت, made from the colours of lite/lite.css.

The WebView of Android 4.4 has no CSS variables, so every rule that sets one of the base colours is repeated under
html.th-<name> with that theme's colour. Run by build_apk.py --lite, or by hand:  python3 build/lite_themes.py
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, 'lite', 'lite.css'), os.path.join(ROOT, 'lite', 'themes.css')
# background, panels (4), line, text, muted, dim (2), accent
BASE = ['0A0F16', '16202B', '18222E', '141D28', '1B2633', '263344', 'EEF2F6', '8D9AAB', '5D6979', '4C5868', 'F4B23E']
THEMES = {
    'lc': ['0B0D10', '171B20', '1C2026', '13161A', '1F242B', '2C333C', 'F2F5F8', '9BA6B2', '6B7682', '56606B', '7FC8FF'],
    'desert': ['0B0F1E', '161C30', '1B2238', '121729', '1E2640', '2A3352', 'F3EEE3', 'A9A6B8', '767590', '5F5E7A', 'F0B65A'],
    'carbon': ['0C0C0D', '18181A', '1D1D20', '141416', '222225', '2F2F33', 'F4F4F5', 'A2A2A8', '707076', '5C5C62', 'FF453A'],
    'wood': ['120D09', '22180F', '281C12', '1B130C', '2D2015', '3C2C1E', 'F3E9DA', 'BFA98C', '8C7A63', '74644F', 'D8B27A'],
    'sand': ['15100A', '271E14', '2B2117', '211910', '30251A', '3D3022', 'F4ECDF', 'B6A68C', '85765F', '6E604B', 'E8B460'],
    'sea': ['061219', '0F2331', '132A3B', '0C1D29', '143246', '1E3D52', 'E6F3F7', '8EB2C2', '5C7D8C', '4B6A78', '3FD0C9'],
    'palm': ['08130E', '11261A', '152D20', '0E1F15', '193524', '214030', 'EAF3EC', '97B19F', '627C69', '516A57', 'D9B44A'],
    'day': ['EEF1F4', 'FFFFFF', 'DCE2E9', 'E3E8EE', 'E8ECF1', 'C3CCD6', '101820', '4F5D6E', '7C8999', '8E9AA8', 'B86E00'],
}


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def blocks(css):
    out, i = [], 0
    while True:
        j = css.find('{', i)
        if j < 0:
            return out
        depth, k = 1, j + 1
        while depth:
            depth += {'{': 1, '}': -1}.get(css[k], 0)
            k += 1
        out.append((css[i:j].strip(), css[j + 1:k - 1]))
        i = k


def recolor(value, pal):
    hexmap = {b: t for b, t in zip(BASE, pal)}
    rgbmap = {rgb(b): rgb(t) for b, t in zip(BASE, pal)}
    hit = [False]

    def h(m):
        t = hexmap.get(m.group(1).upper())
        if t:
            hit[0] = True
            return '#' + t
        return m.group(0)

    def r(m):
        t = rgbmap.get(tuple(int(x) for x in m.group(1, 2, 3)))
        if t:
            hit[0] = True
            return 'rgba(%d,%d,%d,%s)' % (t + (m.group(4),))
        return m.group(0)

    colour = bool(re.search(r'#[0-9A-Fa-f]{3,6}\b|rgba?\(', value))
    value = re.sub(r'#([0-9A-Fa-f]{6})\b', h, value)
    value = re.sub(r'rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)', r, value)
    return value, hit[0], colour


def prefix(sel, name):
    out = []
    for s in sel.split(','):
        s = s.strip()
        out.append('html.th-%s' % name if s == 'html' else 'html.th-%s %s' % (name, s))
    return ', '.join(out)


def rules(css, name, pal):
    out = []
    for head, body in blocks(css):
        if head.startswith('@font-face'):
            continue
        if head.startswith('@media'):
            inner = rules(body, name, pal)
            if inner:
                out.append('%s {\n%s\n}' % (head, '\n'.join('  ' + x for x in inner)))
            continue
        # a rule that changes colour is repeated with all its colours (the others unchanged), so the themed rules
        # keep the same order of precedence among themselves as in lite.css
        decls, changed = [], False
        for d in body.split(';'):
            if ':' not in d:
                continue
            prop, val = d.split(':', 1)
            v, hit, colour = recolor(val.strip(), pal)
            if colour:
                decls.append('%s: %s' % (prop.strip(), v))
                changed = changed or hit
        if decls and changed:
            out.append('%s { %s; }' % (prefix(head, name), '; '.join(decls)))
    return out


def main():
    css = re.sub(r'/\*.*?\*/', '', open(SRC, encoding='utf-8').read(), flags=re.S)
    text = ['/* themes of رحلة لايت, made from lite.css by build/lite_themes.py: do not edit by hand */']
    for name, pal in THEMES.items():
        text += rules(css, name, pal)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('\n'.join(text) + '\n')
    other = sorted(set(m.upper() for m in re.findall(r'#([0-9A-Fa-f]{6})\b', css)) - set(BASE))
    print('themes.css: %d themes, %.1f KB; colours kept in every theme: %s' % (len(THEMES), os.path.getsize(OUT) / 1024,
                                                                         ' '.join(other)))


if __name__ == '__main__':
    main()
