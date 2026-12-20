"""Copy generated pictures into img/ under the game's names.

    python -I tools/import-pictures.py <folder with the originals>

The originals are only read. Each one is written twice: 1400 px wide for a
desktop and 780 px wide (-sm) for a phone.
"""
import os, sys
from PIL import Image

MAP = {
    'Calm Florida Suburban Home': 'two-story-alpha-clean',
    'Florida Garage Fire Under Overcast Skies': 'two-story-alpha-s2',
    'Smoke billowing from a closed garage': 'two-story-alpha-s1',
    'House fire breaks through roof and windows': 'two-story-alpha-s3',
    'Collapsed Roof, Raging House Fire': 'two-story-alpha-s4',
    'Wet Charred Garage After Extinguishment': 'two-story-alpha-s0',
    'Locked side gate, smoke behind house': 'two-story-bravo-s2',
    'Backyard Home Fire With Heavy Smoke': 'two-story-charlie-s2',
    'Garage Side-Wall Fire Near Gas Meter': 'two-story-delta-s2',
    'Aerial View of a Florida House Fire': 'two-story-ap0',
    'Yellow hydrant, distant smoke column': 'two-story-ap1',
    'Distant House Fire on a Florida Street': 'two-story-ap2',
    'Garage Fire Engulfs a Florida Home': 'two-story-ap3',
}
src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'img')
for old, new in MAP.items():
    p = os.path.join(src, old + '.png')
    if not os.path.exists(p):
        print('MISSING', old); continue
    im = Image.open(p).convert('RGB')
    for w, suffix, q in ((1400, '', 84), (780, '-sm', 80)):
        h = round(im.height * w / im.width)
        f = os.path.join(out, new + suffix + '.jpg')
        im.resize((w, h), Image.LANCZOS).save(f, quality=q, optimize=True, progressive=True)
    print('%-24s %d KB / %d KB' % (new, os.path.getsize(os.path.join(out, new + '.jpg')) // 1024,
                                   os.path.getsize(os.path.join(out, new + '-sm.jpg')) // 1024))
