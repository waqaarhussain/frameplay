#!/usr/bin/env python3
"""Generate an opaque, modern FramePlay icon for native iOS builds."""
from pathlib import Path
import math
import struct
import sys
import zlib

size = 1024
rows = bytearray()
def edge_mask(distance):
    return max(0.0, min(1.0, 0.5 - distance))

def rounded_box(x, y, radius, half):
    u = abs(x - 512) - half + radius
    v = abs(y - 512) - half + radius
    return math.hypot(max(u, 0), max(v, 0)) + min(max(u, v), 0) - radius

def blend(a, b, t):
    return tuple(round(c + (d - c) * t) for c, d in zip(a,b))

for y in range(size):
    rows.append(0)
    for x in range(size):
        tone = 1 - y / (size - 1)
        base = blend((8, 13, 16), (19, 29, 33), tone)
        panel = blend((16, 106, 99), (35, 157, 143), tone)
        pixel = blend(base, panel, edge_mask(rounded_box(x, y, 145, 302)))
        # Smooth triangular play symbol inside the teal panel.
        d = max(415 - x, (x - 700 + abs(y - 512) * 1.65) / math.hypot(1,1.65))
        pixel = blend(pixel, (245, 255, 252), edge_mask(d))
        rows.extend(pixel)

def chunk(kind, payload):
    return struct.pack('>I', len(payload)) + kind + payload + struct.pack('>I', zlib.crc32(kind + payload) & 0xffffffff)

png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
png += chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b'')
target = Path(sys.argv[1])
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes(png)
print('Generated FramePlay 1024px RGB app icon.')
