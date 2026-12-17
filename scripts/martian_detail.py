"""Synthetic, periodic surface grain for illustrative views only (no external assets)."""
import gzip
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter

rng = np.random.default_rng(499)
n = 1024
def field(sigma):
    a = gaussian_filter(rng.normal(size=(n,n)),sigma,mode="wrap")
    return a/a.std()

grain = field(.45) + field(2)*.7 + field(6)*.35
pixels = np.clip(np.rint(128+grain*35),0,255).astype("u1")
Path("public/terrain/detail.bin").write_bytes(gzip.compress(pixels.tobytes(),mtime=0))
