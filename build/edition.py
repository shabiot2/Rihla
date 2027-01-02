#!/usr/bin/env python3
"""edition.py — an edition of «رحلة»: the same app with a few things of its own, for one person's screen.

    python3 build/build_private.py PRIVATE_DIR OUT_APK --sealed --edition ts7

editions/NAME/edition.json says what it is made of:
  version   [code, name] of its APK (above the build it replaces on that screen)
  lite      pages taken from رحلة لايت as they are (lite/js/…), so a fix there reaches both
  css, js   its own files, in the order they load: the styles after the app's own, the scripts just before main.js
  skin      the look it opens in, when it is not «قمرة»; family: the looks that one belongs to (body[data-fam])
Nothing of an edition is in the other builds.

The four driving modes (body[data-fam="turbine"]) are laid out like the cockpit: family() writes the cockpit's styles for
«قمرة» again for them, css/cockpit-turbine.css, so a change in cockpit.css reaches them too. build/nogap.py runs it.
"""
import json
import os
import re
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAIN = '<script src="js/main.js"></script>'


def rules(css):
    """(selector or at-rule head, body) pairs of a stylesheet, comments dropped; an @media keeps its rules as its body."""
    css, out, i = re.sub(r'/\*.*?\*/', '', css, flags=re.S), [], 0
    while True:
        j = css.find('{', i)
        if j < 0:
            return out
        head, depth, k = css[i:j].strip(), 1, j + 1
        while depth:
            depth += {'{': 1, '}': -1}.get(css[k], 0)
            k += 1
        out.append((head, css[j + 1:k - 1].strip()))
        i = k


def again(css, old, family):
    """The rules of one look written again for a family of looks: only those that name it, without its day version."""
    mark, out = '[data-skin="%s"]' % old, []
    for head, body in rules(css):
        if head.startswith('@media'):
            inner = again(body, old, family)
            if inner:
                out.append('%s {\n%s}\n' % (head, inner))
            continue
        # commas inside :not(…) are not used in these files
        sel = [s.strip().replace(mark, '[data-fam="%s"]' % family) for s in head.split(',') if mark in s and '.day' not in s]
        if sel:
            out.append('%s { %s }\n' % (', '.join(sel), body))
    return ''.join(out)


def family(web, name='turbine'):
    with open(os.path.join(web, 'css', 'cockpit.css'), encoding='utf-8') as f:
        made = again(f.read(), 'qumra', name)
    with open(os.path.join(web, 'css', 'cockpit-%s.css' % name), 'w', encoding='utf-8') as f:
        f.write('/* written by build/edition.py from cockpit.css: the same page for the driving modes */\n' + made)


def load(name):
    d = os.path.join(ROOT, 'editions', name)
    with open(os.path.join(d, 'edition.json'), encoding='utf-8') as f:
        return d, json.load(f)


def apply(web, name):
    """Put an edition into a copy of the web folder; returns the edition's own description."""
    d, ed = load(name)
    for f in ed.get('lite', []):
        shutil.copy(os.path.join(ROOT, 'lite', f), os.path.join(web, f))
    css, js = list(ed.get('css', [])), list(ed.get('js', []))
    for f in css + js:
        assert not os.path.exists(os.path.join(web, f)), f + ' is already a file of the app'
        shutil.copy(os.path.join(d, f), os.path.join(web, f))
    idx = os.path.join(web, 'index.html')
    page = open(idx, encoding='utf-8').read()
    if ed.get('family'):
        first = '<body class="booting" data-skin="qumra">'
        assert page.count(first) == 1
        page = page.replace(first, '<body class="booting" data-skin="%s" data-fam="%s">' % (ed['skin'], ed['family']))      # the first frame is already its own
    last = '<link rel="stylesheet" href="css/turbine.css">\n'
    assert page.count(last) == 1 and page.count(MAIN) == 1
    page = page.replace(last, last + ''.join('<link rel="stylesheet" href="%s">\n' % f for f in css))
    page = page.replace(MAIN, ''.join('<script src="%s"></script>\n' % f for f in js) + MAIN)
    with open(idx, 'w', encoding='utf-8') as f:
        f.write(page)
    import nogap                                                  # here, not above: nogap reads its rules with this file
    nogap.make(web)
    core = os.path.join(web, 'js', 'core.js')
    text = open(core, encoding='utf-8').read()
    text, n = re.subn(r"(App\.VERSION = )'[^']+'", r"\g<1>'%s'" % ed['version'][1], text)
    assert n == 1, 'core.js: App.VERSION not found once'
    with open(core, 'w', encoding='utf-8') as f:
        f.write(text)
    return ed
