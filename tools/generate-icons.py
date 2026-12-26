#!/usr/bin/env python3
"""Generate the PWA icon set (pure Python, no Pillow).

Run from the repo root:

    python3 tools/generate-icons.py

Outputs (committed):
    public/icons/icon-192.png
    public/icons/icon-512.png
    public/icons/icon-512-maskable.png
    public/icons/apple-touch-icon.png
    public/icons/favicon-32.png

Design: deep teal tile, gold crescent + star (matches the app's gold/teal
palette). The maskable variant is full-bleed with all artwork inside the 80%
safe zone so Android/Chrome can crop it to any mask shape.
"""

import math
import os
import struct
import zlib

SS = 2  # supersampling factor for anti-aliasing

TEAL_TOP = (18, 76, 70)
TEAL_BOTTOM = (6, 34, 32)
GOLD = (212, 175, 55)
GOLD_LIGHT = (238, 208, 110)


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def in_circle(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def in_star(x, y, cx, cy, outer, inner, points=5, rotation=-math.pi / 2):
    """Point-in-polygon for a star."""
    verts = []
    for i in range(points * 2):
        radius = outer if i % 2 == 0 else inner
        angle = rotation + i * math.pi / points
        verts.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    inside = False
    j = len(verts) - 1
    for i in range(len(verts)):
        xi, yi = verts[i]
        xj, yj = verts[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            inside = not inside
        j = i
    return inside


def render(size, maskable=False):
    """Return a list of RGB rows for `size` (already downsampled)."""
    big = size * SS
    # Maskable icons need full-bleed art; normal icons get a slightly larger motif.
    scale = 0.62 if maskable else 0.72
    cx, cy = 0.5, 0.5

    crescent_outer = 0.5 * scale
    crescent_inner = 0.42 * scale
    inner_cx = cx + 0.10 * scale
    inner_cy = cy - 0.03 * scale
    star_cx, star_cy = cx + 0.30 * scale, cy - 0.26 * scale
    star_outer, star_inner = 0.115 * scale, 0.05 * scale

    big_rows = []
    for py in range(big):
        y = (py + 0.5) / big
        row = []
        for px in range(big):
            x = (px + 0.5) / big
            # background gradient
            color = lerp(TEAL_TOP, TEAL_BOTTOM, y)
            # subtle radial glow behind the crescent
            dist = math.hypot(x - cx, y - cy)
            glow = max(0.0, 1.0 - dist / (0.62 * scale))
            color = lerp(color, (30, 110, 100), 0.18 * glow)
            # crescent = outer disc minus inner offset disc
            if in_circle(x, y, cx, cy, crescent_outer) and not in_circle(x, y, inner_cx, inner_cy, crescent_inner):
                t = min(1.0, max(0.0, (y - (cy - crescent_outer)) / (2 * crescent_outer)))
                color = lerp(GOLD_LIGHT, GOLD, t)
            # star
            if in_star(x, y, star_cx, star_cy, star_outer, star_inner):
                color = GOLD_LIGHT
            row.append(color)
        big_rows.append(row)

    # box downsample
    rows = []
    for py in range(size):
        row = []
        for px in range(size):
            r = g = b = 0.0
            for dy in range(SS):
                for dx in range(SS):
                    sr, sg, sb = big_rows[py * SS + dy][px * SS + dx]
                    r += sr
                    g += sg
                    b += sb
            n = SS * SS
            row.append((int(r / n), int(g / n), int(b / n)))
        rows.append(row)
    return rows


def write_png(path, rows):
    height = len(rows)
    width = len(rows[0])
    raw = bytearray()
    for row in rows:
        raw.append(0)  # filter type 0
        for r, g, b in row:
            raw += bytes((r, g, b))

    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)  # 8-bit RGB
    png = (
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', header)
        + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
        + chunk(b'IEND', b'')
    )
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as handle:
        handle.write(png)
    print(f'{path}: {width}x{height} ({len(png) // 1024} KB)')


if __name__ == '__main__':
    targets = [
        ('public/icons/icon-192.png', 192, False),
        ('public/icons/icon-512.png', 512, False),
        ('public/icons/icon-512-maskable.png', 512, True),
        ('public/icons/apple-touch-icon.png', 180, False),
        ('public/icons/favicon-32.png', 32, False),
    ]
    for path, size, maskable in targets:
        write_png(path, render(size, maskable))
