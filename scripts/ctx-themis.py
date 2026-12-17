"""Sample daytime THEMIS MC-18 in the CTX output grid. NASA/USGS, CC0."""
from math import pi
import hashlib
import sys
import rasterio
from rasterio.enums import Resampling
from rasterio.windows import from_bounds

west, north, span = map(float, sys.argv[1:4])
size = int(sys.argv[4])
path = ".work/raw/mc18_coprates_dir.tif"
with open(path,"rb") as f:
    if hashlib.file_digest(f,"sha256").hexdigest() != "9ace740f0454e9fd09d4e7d3f02e4d7db30528dbd76844ff0b553ea5719e6f42":
        raise ValueError("THEMIS MC-18 checksum")
with rasterio.open(path) as src:
    m = 3396190 * pi / 180
    bounds = (west*m, (north-span)*m, (west+span)*m, north*m)
    window = from_bounds(*bounds, transform=src.transform)
    grid = src.read(1, window=window, out_shape=(size,size), resampling=Resampling.bilinear)
    sys.stdout.buffer.write(grid.tobytes())
