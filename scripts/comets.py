"""Rebuild local heliocentric comet vectors using the shared Horizons query."""
from pathlib import Path
import struct
from asteroids import horizons

# Numeric Horizons records select a single apparition (not asteroid 2688 Halley).
targets = [90000030, 90002259, 90004313]
if __name__ == "__main__":
    packed = bytearray()
    for number in targets:
        rows = horizons(number)
        packed.extend(struct.pack("<II", number, len(rows)))
        for row in rows:
            packed.extend(struct.pack("<6d", *row))
    out = Path("public/assets/comets")
    out.mkdir(parents=True, exist_ok=True)
    (out / "vectors.bin").write_bytes(packed)
