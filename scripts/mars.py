"""Tile the four NASA MGS MOLA MEGDR topography quadrants at 64 px/degree."""
from pathlib import Path
import gzip
import hashlib

import numpy as np
from scipy.ndimage import map_coordinates

raw = Path(".work/raw")
dest = Path("public/terrain/mola")
dest.mkdir(parents=True, exist_ok=True)
width = 23040
height = width // 2
data = np.empty((height, width), dtype="i2")
checks = {
    "megt90n180gb.img": "72c9ea46b2e2485718cddfc0041fec76d9024020d93d6ddf985ac727988d7e9a",
    "megt90n000gb.img": "95b492b0670e0f572736820c13c3907a5294a04aa21cbbddd30e038bbd46f1b6",
    "megt00n180gb.img": "6cec4b2a319dc3f1d699a73cef303e097bcd9cd490ff85c412c725e1d81ae4a3",
    "megt00n000gb.img": "59313efe92045324503e54f130ddc29096668523ae8dd0e6d64553cc8144c193",
}
for row, lat in enumerate(["90", "00"]):
    for col, lon in enumerate(["180", "000"]):
        # The PDS grid begins at zero east. Orbites begins at -180.
        path = raw / f"megt{lat}n{lon}gb.img"
        with path.open("rb") as file:
            if hashlib.file_digest(file,"sha256").hexdigest() != checks[path.name]:
                raise ValueError(path.name)
        raster = np.memmap(path, dtype=">i2", mode="r", shape=(5760,11520))
        data[row*5760:(row+1)*5760,col*11520:(col+1)*11520] = raster


def save(name, grid):
    # Reversible mixed spatial differences, high and low byte planes.
    values = grid.astype("<i2", order="C")
    values[:,1:] -= values[:,:-1]
    values[1:] -= values[:-1]
    ordered = values.view("u1").reshape(-1,2).T.tobytes()
    (dest / f"{name}.bin").write_bytes(gzip.compress(ordered, compresslevel=5, mtime=0))


# One-texel gutters for interpolation across edges, including the dateline.
save("overview",data.reshape(720,16,1440,16).mean(axis=(1,3)))
for row in range(1,17):
    for col in range(36):
        x = (np.arange(-1,641)+640*col) % width
        save(f"{col}-{row}", data[640*row-1:640*(row+1)+1,x])

# The poles have no preferred meridian. A circular equidistant grid keeps
# the same radial spacing while avoiding a fan of 36 simultaneous requests.
for pole in [1,-1]:
    y,x = np.mgrid[-672:673,-672:673]
    distance = np.hypot(x,y)
    row = np.maximum(0,distance-.5)
    col = ((np.arctan2(y,x)/(2*np.pi)+.5)*width-.5) % width
    cap = map_coordinates(data, [row if pole>0 else height-1-row,col],
                          order=1, mode="grid-wrap")
    cap[distance>672] = 0
    save("north" if pole>0 else "south",cap)
print(data.min(),data.max())
