#!/usr/bin/env python3
"""nogap.py — the space between flex items, for an old WebView (before Chrome 84 «gap» works in grids only).

    python3 build/nogap.py web

Reads the page's stylesheets in their order and writes css/nogap.css: every rule that sets a gap, said again with margins
(and with grid-gap for grids, which Chrome 57–65 know by that name only). core.js puts the file on the page only where the
WebView needs it, so a newer one never reads it. Nothing is written by hand there: run this after changing the styles.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from edition import family, rules  # noqa: E402

PROP = r'(?:^|;)\s*%s\s*:\s*([^;]+)'


def get(body, prop):
    m = re.findall(PROP % prop, body)
    return m[-1].replace('!important', '').strip() if m else None


def walk(css, media=''):
    for head, body in rules(css):
        if head.startswith('@media'):
            yield from walk(body, head)
        elif not head.startswith('@'):
            yield media, [s.strip() for s in head.split(',')], body


def tail(sel):
    """The element a selector ends in, without what it stands in: «body[…] .w-media .mc-ctl» → «.mc-ctl»."""
    return re.sub(r':(not|hover|active|first-child|last-child)(\([^)]*\))?', '', re.split(r'[\s>+~]+', sel)[-1])


def make(web):
    family(web)                                 # the modes' page styles come from the cockpit's: first those
    page = open(os.path.join(web, 'index.html'), encoding='utf-8').read()
    files = [f for f in re.findall(r'<link rel="stylesheet" href="([^"]+)"', page) if not f.endswith('nogap.css')]
    every = [x for f in files for x in walk(open(os.path.join(web, f), encoding='utf-8').read())]
    kind = {}                                   # what is known of an element: its display, direction, wrapping
    for _, sels, body in every:
        for s in sels:
            for k in ('display', 'flex-direction', 'flex-wrap'):
                v = get(body, k)
                if v and v != 'none':
                    kind.setdefault((s, k), v)
                    kind.setdefault((tail(s), k), v)
    out = []
    for media, sels, body in every:
        gap = get(body, 'gap')
        row, col = get(body, 'row-gap'), get(body, 'column-gap')
        if gap is None and row is None and col is None:
            continue
        parts = re.findall(r'(?:calc\([^()]*\)|var\([^()]*\)|[^\s]+)', gap or '0')
        row, col = row or parts[0], col or parts[-1]
        for s in sels:
            def what(k, default):
                return get(body, k) or kind.get((s, k)) or kind.get((tail(s), k)) or default
            show = what('display', 'flex')
            if 'grid' in show:
                t = 'html.no-gap %s { grid-gap: %s %s }' % (s, row, col)
            elif 'flex' not in show:
                continue
            elif what('flex-direction', 'row').startswith('column'):
                t = 'html.no-gap %s > * + * { margin-top: %s }' % (s, row)
            elif what('flex-wrap', 'nowrap') == 'wrap':
                t = 'html.no-gap %s > * { -webkit-margin-end: %s; margin-bottom: %s }' % (s, col, row)
            else:
                t = 'html.no-gap %s > * + * { -webkit-margin-start: %s }' % (s, col)
            out.append('%s { %s }' % (media, t) if media else t)
    with open(os.path.join(web, 'css', 'nogap.css'), 'w', encoding='utf-8') as f:
        f.write('/* written by build/nogap.py from the other stylesheets, for WebViews before Chrome 84 */\n' + '\n'.join(out) + '\n')
    return len(out)


if __name__ == '__main__':
    print('nogap.css: %d rules' % make(sys.argv[1]))
