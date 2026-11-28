#!/usr/bin/env python3
"""Generate the FramePlay native app icon from its geometric brand mark."""
import math
from pathlib import Path
import struct
import sys
import zlib

size = 1024
rows = bytearray()
# RGB output is opaque, as required for an iOS marketing icon.
for y in range(size):
    rows.append(0)
    for x in range(size):
        # A mint play mark on the same charcoal as FramePlay's web app.
        edge = min(x - 366, 760 - x - abs(y - 512) * 1.66)
        alpha = min(1.0, max(0.0, edge + 0.5))
        base = (14, 16, 20)
        mint = (82, 223, 192)
        rows.extend(round(a + (b - a) * alpha) for a, b in zip(base, mint))
def chunk(kind, payload):
    return struct.pack('>I', len(payload)) + kind + payload + struct.pack('>I', zlib.crc32(kind + payload) & 0xffffffff)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
png += chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b'')
target = Path(sys.argv[1])
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes(png)
print('Generated FramePlay 1024px RGB app icon.')
