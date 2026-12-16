"""Convert USGS Dawn FC global mosaics and radial topography to Orbites maps."""
from pathlib import Path
import numpy as np
from PIL import Image
import tifffile

root = Path('.work/asteroids')
out = Path('public/assets/system')

def convert(number, name, mean, reference, lo, hi, black, white):
    # USGS uses east-positive cylindrical rasters, starting at -180 degrees.
    key = str(2000000 + number)
    data = tifffile.imread(root / (name + 'dem.tif'))
    height = Image.fromarray(data.astype(np.float32))
    del data
    for width in [512,2048,4096]:
        radius = np.asarray(height.resize((width,width//2),Image.Resampling.BILINEAR))*.001 + reference
        q = np.rint(np.clip((radius-mean-lo)/(hi-lo),0,1)*4095).astype(np.uint16)
        rg = np.stack((q>>4,(q&15)*17,np.zeros_like(q)),axis=-1).astype(np.uint8)
        directory = out/'small' if width==512 else out
        Image.fromarray(rg).save(directory/f'{key}-dem-{width}.webp',lossless=True,method=3)
    del height
    raster=Image.fromarray(tifffile.imread(root/(name+'.tif')))
    for width in [512,2048,4096,8192]:
        if width>raster.width:continue
        samples=np.asarray(raster.resize((width,width//2),Image.Resampling.LANCZOS))
        # Reserve alpha for the black no-data margin. The reflectance range is
        # stretched for display, not calibrated for photometry.
        brightness=np.clip((samples.astype(np.float32)-black)*165/(white-black)+48,0,240).astype(np.uint8)
        rgba=np.stack((brightness,brightness,brightness,np.where(samples<=2,0,255)),axis=-1).astype(np.uint8)
        directory=out/'small' if width==512 else out
        Image.fromarray(rgba).save(directory/f'{key}-{width}.webp',quality=88,method=4)

convert(1,'ceres',469.7,470,-29,18,40,222)
convert(4,'vesta',261.6,0,-51,32,14,147)
