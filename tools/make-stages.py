"""Derive a ladder of fire-condition images from one fireground photograph.

Our photos all show a fully-involved fire, so the earlier and later stages have
to be built rather than shot. The approach:

  1. Find the flame by colour (warm, bright), gated to a generous radius around
     the fire zones the scenario already declares. The gate matters: autumn
     foliage reads as flame to a pure colour test.
  2. Build a FLAME-REMOVED base by filling that region with noise-textured
     char, then suppressing any warm fringe the mask missed. An opening with
     the fire knocked down really is a dark, sooty hole, so this is plausible
     rather than a fudge.
  3. Each stage is a blend between the flame-removed base and the original,
     plus a smoke column, soot on the wall, haze and a grade.

Run from the bluecard folder.
"""
import os
import numpy as np
from PIL import Image, ImageFilter

FULL_W, SM_W = 1400, 780
FULL_Q, SM_Q = 78, 76

SCENARIOS = {
    'two-story-alpha': {
        'seed': 11,
        'fire': [(0.69, 0.56, 0.11), (0.71, 0.33, 0.07), (0.70, 0.20, 0.07)],
        'column': (0.73, 0.10, 0.11, 14),
    },
    'single-story-alpha': {
        'seed': 23,
        'fire': [(0.70, 0.52, 0.12), (0.72, 0.27, 0.10)],
        'column': (0.66, 0.10, 0.12, 10),
    },
    'singlewide-alpha': {
        'seed': 37,
        'fire': [(0.33, 0.30, 0.09)],
        'column': (0.36, 0.12, 0.11, 16),
    },
}

STAGES = [
    dict(n='s0', vis=0.00, plume=0.45, smoke=(166, 168, 169), rise=2.0,
         soot=1.00, haze=0.050, sat=0.62, bright=0.84, contrast=0.98),
    dict(n='s1', vis=0.05, plume=0.65, smoke=(72, 68, 64), rise=2.6,
         soot=0.30, haze=0.040, sat=0.95, bright=0.96, contrast=1.00),
    dict(n='s2', vis=0.50, plume=0.82, smoke=(62, 58, 54), rise=2.8,
         soot=0.55, haze=0.080, sat=0.93, bright=0.94, contrast=0.99),
    dict(n='s3', vis=1.00, plume=0.95, smoke=(56, 52, 48), rise=3.0,
         soot=0.80, haze=0.120, sat=0.88, bright=0.91, contrast=0.96),
    dict(n='s4', vis=0.80, plume=1.25, smoke=(44, 41, 38), rise=3.4,
         soot=1.25, haze=0.200, sat=0.58, bright=0.72, contrast=0.93),
]

LUMA = np.array([0.299, 0.587, 0.114], np.float32)


def fbm(w, h, seed, octaves=6, base=3, pers=0.56):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), np.float32)
    amp, tot, n = 1.0, 0.0, base
    for _ in range(octaves):
        g = (rng.random((n, max(2, int(round(n * w / h))))) * 255).astype(np.uint8)
        acc += np.asarray(Image.fromarray(g).resize((w, h), Image.BICUBIC),
                          np.float32) / 255.0 * amp
        tot += amp
        amp *= pers
        n *= 2
    a = acc / tot
    return ((a - a.min()) / max(1e-6, float(np.ptp(a)))).astype(np.float32)


def discs(xx, yy, w, h, zx, zy, zr, rise, lean, grow, steps=16):
    R = zr * w
    m = np.zeros(xx.shape, np.float32)
    for i in range(steps):
        t = i / (steps - 1.0)
        cx = zx * w + lean * R * (t ** 1.6) * 2.2
        cy = zy * h - rise * R * t
        rr = R * (0.85 + grow * t)
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
        np.maximum(m, np.clip(1.0 - d / rr, 0, 1), out=m)
    return m


def build(img, cfg):
    """Returns (flame_removed_base, flame_mask, soot_mask, noise, grids)."""
    w, h = img.size
    yy, xx = np.mgrid[0:h, 0:w]
    xx = xx.astype(np.float32)
    yy = yy.astype(np.float32)
    a = np.asarray(img, np.float32) / 255.0

    # --- where could fire plausibly be? ---
    gate = np.zeros((h, w), np.float32)
    soot = np.zeros((h, w), np.float32)
    for (x, y, r) in cfg['fire']:
        d = np.sqrt((xx - x * w) ** 2 + (yy - y * h) ** 2)
        np.maximum(gate, np.clip(1.0 - d / (r * w * 3.4), 0, 1), out=gate)
        np.maximum(soot, discs(xx, yy, w, h, x, y, r, 1.6, 0.25, 1.5, 12), out=soot)
    gate = np.clip(gate * 2.2, 0, 1)

    # --- flame by colour, inside the gate ---
    warm = a[..., 0] - a[..., 2]
    mx = a.max(-1)
    fm = np.clip((warm - 0.20) / 0.22, 0, 1) * np.clip((mx - 0.52) / 0.30, 0, 1)
    fm = np.asarray(Image.fromarray((fm * 255).astype(np.uint8))
                    .filter(ImageFilter.GaussianBlur(7)), np.float32) / 255.0
    fm = np.clip(fm * 1.7, 0, 1) * gate

    noise = fbm(w, h, cfg['seed'])

    # --- flame removed: char, then kill the warm fringe the mask missed ---
    char = np.stack([28 + 26 * noise, 24 + 22 * noise, 21 + 19 * noise], -1) / 255.0
    base = a * (1 - fm[..., None]) + char.astype(np.float32) * fm[..., None]

    warm2 = base[..., 0] - base[..., 2]
    resid = np.clip((warm2 - 0.10) / 0.22, 0, 1) * gate * 0.88
    lum = (base * LUMA).sum(-1, keepdims=True)
    base = base * (1 - resid[..., None]) + (lum * 0.55) * resid[..., None]

    return base, a, fm, soot, noise, (xx, yy)


def render(base, orig, soot, noise, grids, w, h, cfg, p):
    xx, yy = grids
    a = base * (1.0 - p['vis']) + orig * p['vis']

    if p['soot'] > 0:
        st = np.clip(soot * p['soot'] * (0.5 + 0.6 * noise), 0, 1) * 0.5
        a = a * (1.0 - st[..., None] * 0.8)

    plm = np.zeros((h, w), np.float32)
    for (x, y, r) in cfg['fire']:
        np.maximum(plm, discs(xx, yy, w, h, x, y, r, p['rise'], 0.55, 2.6), out=plm)
    if cfg.get('column'):
        cx, cy, cr, drift = cfg['column']
        np.maximum(plm, discs(xx, yy, w, h, cx, cy, cr,
                              p['rise'] * 1.2, drift / 20.0, 3.0), out=plm)
    sm = np.clip(plm * p['plume'] * (0.45 + 0.75 * noise), 0, 1)
    a = a * (1 - sm[..., None]) + (np.array(p['smoke'], np.float32) / 255.0) * sm[..., None]

    if p['haze'] > 0:
        a = a * (1 - p['haze']) + np.array([0.58, 0.57, 0.555], np.float32) * p['haze']

    lum = (a * LUMA).sum(-1, keepdims=True)
    a = lum + (a - lum) * p['sat']
    a = a * p['bright']
    a = (a - 0.5) * p['contrast'] + 0.5
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def main():
    total = 0
    for name, cfg in SCENARIOS.items():
        src = Image.open(os.path.join('img', name + '.jpg')).convert('RGB')
        w = FULL_W
        h = int(round(src.height * w / src.width))
        img = src.resize((w, h), Image.LANCZOS)
        base, orig, fm, soot, noise, grids = build(img, cfg)
        print('\n%s  %dx%d  flame=%.1f%%' % (name, w, h, 100 * float((fm > 0.5).mean())))
        for p in STAGES:
            out = render(base, orig, soot, noise, grids, w, h, cfg, p)
            f1 = os.path.join('img', '%s-%s.jpg' % (name, p['n']))
            out.save(f1, quality=FULL_Q, optimize=True, progressive=True)
            f2 = os.path.join('img', '%s-%s-sm.jpg' % (name, p['n']))
            out.resize((SM_W, int(round(h * SM_W / w))), Image.LANCZOS).save(
                f2, quality=SM_Q, optimize=True, progressive=True)
            k1, k2 = os.path.getsize(f1) // 1024, os.path.getsize(f2) // 1024
            total += k1 + k2
            print('   %s  vis=%.2f  %4d KB  sm %3d KB' % (p['n'], p['vis'], k1, k2))
    print('\ntotal: %.1f MB' % (total / 1024.0))


if __name__ == '__main__':
    main()
