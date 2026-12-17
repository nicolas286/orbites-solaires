"""Filter the measured stereo elevations for orbital viewing, independently of colour."""
import gzip
import hashlib
import numpy as np
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
from scipy.ndimage import distance_transform_edt
from melas import RAW, DEST, X, Y, SOURCES

# Same CRS and vertical datum for both USGS DTMs. Average the original
# measurements over each footprint before blending, to avoid spatial aliasing.
def read(name):
    path = RAW / (name + ".tif")
    with path.open("rb") as f:
        assert hashlib.file_digest(f, "sha256").hexdigest() == SOURCES[name]
    result = np.full((512, 512), np.nan, dtype="f4")
    with rasterio.open(path) as src:
        reproject(rasterio.band(src, 1), result, dst_crs=src.crs,
                  dst_transform=from_origin(X-16384, Y+16384, 64, 64),
                  dst_nodata=np.nan, resampling=Resampling.average)
    return result

ctx, _, hires, _ = SOURCES
base = read(ctx)
fine = read(hires)
valid = np.isfinite(fine)
weight = np.clip(distance_transform_edt(valid)/8, 0, 1)
data = np.where(valid, np.where(np.isfinite(base), base*(1-weight)+fine*weight, fine), base)
print("HiRISE samples at 64 m", valid.sum(), "total", np.isfinite(data).sum())
assert np.isfinite(data[256,256]) and valid[256,256]
assert np.nanmin(data)>-8500 and np.nanmax(data)<22000
values = np.where(np.isfinite(data), np.rint(data), -32768).astype("<i2")
values[:,1:] -= values[:,:-1]
(DEST.parent/"melas-orbit.bin").write_bytes(gzip.compress(values.tobytes(), mtime=0))
