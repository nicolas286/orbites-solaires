"""Fetch geometric ICRF/ecliptic state vectors from Horizons, one request at a time."""
from pathlib import Path
import gzip, io, json, time, urllib.parse, urllib.request
import numpy as np

cache = Path(".work/moons")
cache.mkdir(exist_ok=True, parents=True)
# Minutes per step. Allow a margin for the interpolation stencil at both ends.
steps = {
    505: 120, 506: 1440, 514: 144, 515: 72, 516: 72,
    609: 1440, 610: 144, 611: 144, 615: 120, 616: 120, 617: 120, 618: 120,
    706: 72, 707: 80, 715: 144,
    803: 60, 804: 60, 805: 72, 806: 90, 807: 108, 808: 240, 814: 180,
    901: 720,
}

def fetch(code, step, check=False):
    key = f"{code}-{'check' if check else step}"
    file = cache / (key + ".npy")
    if file.exists():
        return np.load(file)
    parent = code // 100 * 100 + 99
    params = dict(COMMAND=code, CENTER=f"500@{parent}", EPHEM_TYPE="VECTORS",
                  OBJ_DATA="NO", VEC_TABLE=2, CSV_FORMAT="YES", OUT_UNITS="KM-S",
                  REF_PLANE="ECLIPTIC", REF_SYSTEM="ICRF", VEC_CORR="NONE",
                  START_TIME="2025-01-01 00:17" if check else "2024-12-20",
                  STOP_TIME="2032-01-12", STEP_SIZE="234567m" if check else f"{step}m")
    url = "https://ssd.jpl.nasa.gov/api/horizons.api?format=text&" + urllib.parse.urlencode(
        {k:f"'{v}'" for k,v in params.items()})
    request = urllib.request.Request(url,headers={"Accept-Encoding":"gzip"})
    with urllib.request.urlopen(request,timeout=140) as response:
        raw = response.read()
        if response.headers.get("Content-Encoding")=="gzip":
            raw = gzip.decompress(raw)
    if b"$$SOE" not in raw:
        raise ValueError(raw[:460])
    header, data = raw.split(b"$$SOE")
    assert f"({code})".encode() in header and f"({parent})".encode() in header
    rows = np.loadtxt(io.BytesIO(data.split(b"$$EOE")[0]), delimiter=",", usecols=(0,2,3,4,5,6,7))
    assert np.isfinite(rows).all() and rows[-1,0] >= (2463100 if check else 2463238)
    np.save(file,rows)
    print(key,len(rows),flush=True)
    time.sleep(.5)
    return rows

def encode(code, step, states):
    # Rotate at the mean orbital rate. The slowly varying remainder compresses
    # well, and Hermite interpolation need not approximate the main sinusoid.
    r, v = states[:,1:4], states[:,4:7] * step * 60
    normal = np.cross(r,v).mean(axis=0)
    normal /= np.linalg.norm(normal)
    x = np.cross(normal,[1.,0,0])
    x /= np.linalg.norm(x)
    y = np.cross(normal,x)
    z = r@x + 1j*(r@y)
    rate = np.mean(np.diff(np.unwrap(np.angle(z))))
    spin = np.exp(-1j*rate*np.arange(len(z)))
    a = z*spin
    b = (v@x + 1j*(v@y) - 1j*rate*z)*spin
    values = np.array([a.real,a.imag,r@normal,b.real,b.imag,v@normal])
    scale = .02
    assert np.abs(values).max()/scale < 2**31
    words = np.rint(values / scale).astype("<i4")
    # Byte planes, component, time. No floating-point byte-order dependency in JS.
    raw = words.view('u1').reshape(6,-1,4).transpose(2,0,1).tobytes()
    (cache / f"{code}.dat").write_bytes(raw)
    return dict(id=code, count=len(z), step=step/1440, rate=rate, scale=scale,
                axes=[x.tolist(),y.tolist(),normal.tolist()])

def build():
    meta = [encode(code,step,fetch(code,step)) for code,step in steps.items()]
    (cache / "index.json").write_text(json.dumps(meta))
    checks = {code:fetch(code,step,True) for code,step in steps.items()}
    epochs = next(iter(checks.values()))[:,0]
    assert all(np.array_equal(rows[:,0],epochs) for rows in checks.values())
    sample = dict(jd=epochs.tolist(), positions={code:np.round(rows[:,1:4],4).tolist()
                  for code,rows in checks.items()})
    Path("tests/moon-samples.json").write_text(json.dumps(sample)+"\n")

if __name__ == "__main__":
    build()
