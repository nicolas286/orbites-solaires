"""Build the Melas Chasma pyramid from the four USGS CC0 assets in docs/terrain-mars.md."""
import gzip
import hashlib
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window
from rasterio.fill import fillnodata
from rasterio.enums import Resampling
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

RAW = Path(".work/raw")
DEST = Path("public/terrain/melas")
CTX = "D18_034092_1713_XN_08S076W__D19_034514_1712_XN_08S076W"
X, Y = -4515300, -591400  # Mars equirectangular metres, positive east and north
SOURCES = {
    CTX + "_dtm": "16363f821bf176625cb5acd580ce71c03356ea306a1c9455d43a5e1ac9ecaf19",
    CTX + "_orthoimage": "630bda41ffe65e35f3f7bcc8e2248135397eadb3281b7dd349291bb379cf2e3b",
    "DTEEC_007377_1700_008379_1700_U01": "6fb6bc9e18b6518c3377be7bb6c00b09c75bde6558a4fc1c59f6e1d8d3e416e2",
    "PSP_007377_1700_RED_C_01_ORTHO": "48fa4e85d40618631fddcbccfe0e9f9103fc3f1c6648585b35c651b3403b6f70",
}


class Layer:
    def __init__(self, name, half, median=None, factor=1):
        path = RAW / (name + ".tif")
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != SOURCES[name]:
                raise ValueError(f"Unverified terrain source {path}")
        with rasterio.open(path) as src:
            self.step = src.res[0]
            row, col = src.index(X, Y)
            n = int(half / self.step / factor) * factor
            win = Window(col-n, row-n, n*2, n*2)
            v = src.read(1, window=win, masked=True, boundless=True, out_dtype="float32",
                         out_shape=(2*n//factor, 2*n//factor), resampling=Resampling.average)
            i, j = ~src.window_transform(win) * (X, Y)
            self.origin = np.array([j/factor-.5, i/factor-.5])[:, None, None]
            self.step *= factor
        # GDAL's boundless average may return unmasked sentinel values at
        # the swath edge. Reject those before filtering neighbouring pixels.
        valid = ~np.ma.getmaskarray(v) & np.isfinite(v.data) & (v.data > -9000)
        if median:
            valid &= v.data > 0
        self.mask = None
        a = np.where(valid, v.data, 0)
        if not valid.all():
            feather = 100 if self.step > 10 else 380
            self.mask = np.minimum(1, distance_transform_edt(valid) * self.step / feather).astype("f")
            indices = distance_transform_edt(~valid, return_distances=False, return_indices=True)
            a = a[tuple(indices)]
            # Missing CTX pixels must not snap back to the much coarser global
            # mesh. Interpolate locally, retaining the original validity mask.
            if self.step > 10:
                a = fillnodata(a, valid.astype("u1"), max_search_distance=200,
                               smoothing_iterations=5)
        if median:
            # Remove most of the broad illumination before re-lighting the monochrome data.
            base = gaussian_filter(a, 12/factor)
            a = 155 * (.35 * a / median + .65 * a / np.maximum(base, median*.25))
        self.data = a

    def sample(self, coords):
        uv = coords / self.step + self.origin
        def read(a):
            return map_coordinates(a, uv, order=1, mode="nearest")
        return read(self.data), 1 if self.mask is None else read(self.mask)


def sample(pair, coords):
    h, hm = pair[0].sample(coords)
    b, bm = pair[1].sample(coords)
    return h, b, np.minimum(hm, bm)


def tile(ctx, regional, hirise, coords):
    r = np.max(abs(coords), axis=0)
    h, b, alpha = sample(ctx, coords)
    for pair, edge in [(regional, 4096), (hirise, 2048)]:
        if r.min() >= edge:
            continue
        high, gray, mask = sample(pair, coords)
        t = np.clip((edge-r)/(edge*.16), 0, 1) * mask
        h += (high-h)*t
        b += (gray-b)*t
        alpha = alpha*(1-t) + t
    if h.min() < -8192 or h.max() >= 8192:
        raise ValueError("Height out of range")
    height = np.rint((h+8192)*4).astype("u2")
    rgba = np.stack([height >> 8, height & 255, np.clip(b, 0, 255), alpha*255], axis=-1)
    # Horizontal predictor per channel. One shared sample and a halo at every border.
    data = np.rint(rgba).astype("u1")
    data[:, 1:] -= data[:, :-1]
    return gzip.compress(data.tobytes(), compresslevel=5, mtime=0)


def main():
    a, b, c, d = SOURCES
    ctx = Layer(a, 18000), Layer(b, 18000, .53)
    regional = Layer(c, 4200, factor=4), Layer(d, 4200, 146, factor=4)
    hirise = Layer(c, 2080), Layer(d, 2080, 146)
    DEST.mkdir(parents=True, exist_ok=True)
    for level in range(8):
        n = 1 << level
        extent = n if level < 4 else n//8 if level <= 5 else n//16
        indices = range(max(0, n//2-extent), min(n, n//2+extent))
        side = 32768 / n
        grid = np.arange(-1, 258, dtype="f") * (side/256) - 16384
        for i in indices:
            for j in indices:
                coords = np.array(np.meshgrid(grid+j*side, grid+i*side, indexing="ij"))
                (DEST / f"{level}-{i}-{j}.bin").write_bytes(tile(ctx, regional, hirise, coords))
        print(level, len(indices)**2, flush=True)


if __name__ == "__main__":
    main()
