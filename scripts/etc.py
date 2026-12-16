"""Build raw ETC1 blocks with a complete mip chain, compatible with ETC2 RGB."""
from pathlib import Path
import numpy as np
import ispc_texcomp as tex
root = Path('.work/raw')
for body in (301,699,599,499,10):
    with open(f'public/assets/system/{body}-2048.etc', 'wb') as out:
        for i in reversed(range(12)):
            w,h = 2**i, max(1,2**i//2)
            a = np.fromfile(root/f'{body}-{w}.rgba',dtype=np.uint8).reshape(h,w,4)
            a = np.pad(a, ((0, max(4-h,0)),(0, max(4-w,0)),(0,0)),mode='edge')
            h,w,_ = a.shape
            surface = tex.RGBASurface(a.tobytes(),w,h)
            blocks = tex.compress_blocks_etc1(surface,tex.ETCEncSettings.from_profile('slow'))
            out.write(blocks[:w*h//2])
