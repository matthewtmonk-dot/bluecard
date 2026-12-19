"""Slice the contact sheets from the first Blue Card project into single frames.

That project generated 65 views but stored them as nine grid sheets, which is
why nothing could use them individually. The grids are uniform, so cutting them
up is mechanical. Panels are cropped with a small inset to drop the seam lines
between cells.

Point SRC at a checkout of the old repo and run from the bluecard folder:

    python tools/slice-library.py  <path-to-blue_card-command>
"""
import os
import sys
from PIL import Image

OUT = os.path.join('img', 'lib')
INSET = 0.005          # fraction of a panel trimmed off each edge (seam lines)
Q, Q_SM = 80, 76
SITES = ['ranch', 'duplex', 'apartments', 'warehouse']   # grid order, all sheets

# 3x3 crew sheets, one per site. Same layout on every one.
CREW = [
    'rear',      'force',   'entry',
    'roof',      'attack',  'extension',
    'search',    'found',   'overhaul',
]

# 3x3 sheet of views that belong to no single site
SHARED = [
    'command',   'water',   'aerial',
    'ondeck',    'scba',    'rehab',
    'victim',    'removal', 'medical',
]


def cut(sheet, cols, rows, idx):
    w, h = sheet.size
    pw, ph = w / cols, h / rows
    c, r = idx % cols, idx // cols
    ix, iy = pw * INSET, ph * INSET
    return sheet.crop((int(c * pw + ix), int(r * ph + iy),
                       int((c + 1) * pw - ix), int((r + 1) * ph - iy)))


def save(im, name, sm=False):
    p = os.path.join(OUT, name + '.jpg')
    im.save(p, quality=Q, optimize=True, progressive=True)
    n = os.path.getsize(p)
    if sm:
        w = im.width // 2
        s = im.resize((w, int(im.height * w / im.width)), Image.LANCZOS)
        ps = os.path.join(OUT, name + '-sm.jpg')
        s.save(ps, quality=Q_SM, optimize=True, progressive=True)
        n += os.path.getsize(ps)
    return n


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else '.'
    ph = os.path.join(src, 'public', 'photos')
    os.makedirs(OUT, exist_ok=True)
    total = count = 0

    def sheet(p):
        return Image.open(p).convert('RGB')

    # ── the three exterior condition stages, 2x2, one cell per site ────────
    for fn, key in [(os.path.join(src, 'public', 'scenes.png'), 'front'),
                    (os.path.join(ph, 'growth.png'), 'growth'),
                    (os.path.join(ph, 'after.png'), 'out')]:
        sh = sheet(fn)
        for i, site in enumerate(SITES):
            total += save(cut(sh, 2, 2, i), '%s-%s' % (site, key), sm=True)
            count += 1

    # ── side views, 2 wide x 4 tall: fire side then clean side ─────────────
    sh = sheet(os.path.join(ph, 'sides.png'))
    for r, site in enumerate(SITES):
        for c, key in enumerate(['side-fire', 'side-clear']):
            total += save(cut(sh, 2, 4, r * 2 + c), '%s-%s' % (site, key), sm=True)
            count += 1

    # ── per-site crew views, 3x3 ───────────────────────────────────────────
    for site in SITES:
        sh = sheet(os.path.join(ph, '%s.png' % site))
        for i, key in enumerate(CREW):
            total += save(cut(sh, 3, 3, i), '%s-%s' % (site, key))
            count += 1

    # ── shared views, 3x3 ──────────────────────────────────────────────────
    sh = sheet(os.path.join(ph, 'support.png'))
    for i, key in enumerate(SHARED):
        total += save(cut(sh, 3, 3, i), 'shared-%s' % key)
        count += 1

    print('%d frames -> %s   %.1f MB' % (count, OUT, total / 1048576.0))


if __name__ == '__main__':
    main()
