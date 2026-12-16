"""Convert scientific rasters to normalized 12-bit height fields (not imagery)."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates
import spiceypy as spice
import tifffile

root = Path('.work/raw')

def export(body, values, lo, hi, widths):
    # Longitude increases eastward from -180, first row north.
    h, w = values.shape
    print(body, values.min(), values.max(), flush=True)
    for width in widths:
        out = np.empty((width // 2, width, 3), dtype=np.uint8)
        for start in range(0, width // 2, 128):
            y, x = np.mgrid[start:min(width//2, start+128), :width]
            samples = map_coordinates(values, [(y+.5)*w/width-.5, (x+.5)*w/width-.5], order=1, mode='nearest', output=np.float32)
            quantized = np.rint(np.clip((samples-lo)/(hi-lo), 0, 1)*4095).astype(np.uint16)
            out[start:start+len(y), :, 0] = quantized >> 4
            out[start:start+len(y), :, 1] = (quantized & 15)*17
            out[start:start+len(y), :, 2] = 0
        out.tofile(root/f'{body}-{width}.rgb')

def radial(body, name, mean):
    handle = spice.dasopr(str(root/name))
    segment = spice.dlabfs(handle)
    width = 512 if body == 401 else 256
    result = np.empty((width//2, width))
    for j in range(width//2):
        for i in range(width):
            p = spice.latrec(1, ((i+.5)/width-.5)*2*np.pi, (.5-(j+.5)*2/width)*np.pi)
            point = spice.dskx02(handle, segment, 40*p, -p)[1]
            result[j,i] = np.linalg.norm(point) - mean
    spice.dascls(handle)
    export(body, result, -mean*.45, mean*.45, [width])

# LDEM uint: half-metres above 1 727 400 m, relative to 1 737.4 km.
export(301, tifffile.imread(root/'ldem_16_uint.tif').astype(np.float32)*.0005-10, -11, 12, [2048,4096])
# MOLA topography and Mercury DEM are centred on 180°.
mola = np.fromfile(root/'mola.img', dtype='>i2').reshape(2880,5760)
export(499, np.roll(mola, 2880, axis=1), -9000, 22000, [2048,4096])
radial(401, 'phobos.bds', 11.08)
radial(402, 'deimos.bds', 6.2)
mercury = tifffile.memmap(root/'mercury.tif')
# Average 4 by 4 samples before resampling the 23k DEM.
data = mercury.reshape(2880,4,5760,4).mean(axis=(1,3), dtype=np.float32)
export(199, np.roll(data, 2880, axis=1)*.5, -6000, 6000, [2048,4096])
