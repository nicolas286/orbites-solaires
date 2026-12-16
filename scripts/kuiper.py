"""Rebuild local ephemerides and the background sample from JPL."""
from pathlib import Path
import struct
from asteroids import fetch, horizons

out = Path("public/assets/kuiper")
out.mkdir(parents=True, exist_ok=True)
numbers = [999, 136199, 136108, 136472, 50000, 90377]

def vectors():
    # Resolve Pluto's motion about the Pluto-Charon barycentre.
    pluto = horizons(999, major=True, step="12h")
    barycentre = horizons(9, major=True, step="12h")
    # Only the illustrative solar ellipse uses the velocity columns. Avoid
    # a six-day wobble in its semi-major axis from Charon's orbital motion.
    # The interpolated positions are always Pluto's actual centre.
    groups = [[p[:3] + b[3:] for p, b in zip(pluto, barycentre, strict=True)]]
    groups.extend(horizons(n) for n in numbers[1:])
    packed = bytearray()
    for n, rows in zip(numbers, groups):
        packed.extend(struct.pack("<II", n, len(rows)))
        for row in rows:
            packed.extend(struct.pack("<6d", *row))
    (out/"vectors.bin").write_bytes(packed)

def population():
    data = fetch("tno.json", "sbdb_query", {
        "fields": "pdes,a,e,i,om,w,ma,n,epoch", "sb-class": "TNO", "full-prec": "true"
    })
    packed = bytearray()
    named = {str(n) for n in numbers} | {"134340"}
    for key, *elements in data["data"]:
        if None in elements or key in named:
            continue
        a, e, i, node, w, m, n, epoch = map(float, elements)
        if 30 <= a <= 50 and 0 <= e < 1 and i <= 90:
            fractions = [(a-30)/20, e, i/90, node/360, w/360, ((m+n*(2460676.5-epoch))%360)/360]
            packed.extend(struct.pack("<6H", *(round(f*65535) for f in fractions)))
    assert packed
    print("Belt objects:", len(packed)//12)
    (out/"overview.bin").write_bytes(packed)

if __name__ == "__main__":
    vectors()
    population()
