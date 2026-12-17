"""Compile the public IAU/USGS Gazetteer KMZ. See docs/terrain-mars.md."""
import hashlib
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

source = Path(sys.argv[1])
with ZipFile(source) as archive:
    (body,) = [b for b in ("MARS", "MOON") if b + "_nomenclature_center_pts.kml" in archive.namelist()]
    item = archive.getinfo(body + "_nomenclature_center_pts.kml")
    root = ET.fromstring(archive.read(item))
    date = "%04d-%02d-%02d" % item.date_time[:3]

places = []
for marker in root.findall(".//{*}Placemark"):
    fields = {e.attrib["name"]: e.text for e in marker.findall(".//{*}SimpleData")}
    if fields["approval"] != "Adopted by IAU":
        continue
    name = marker.findtext("{*}name")
    lon, lat = map(float, marker.findtext("{*}Point/{*}coordinates").split(",")[:2])
    diameter = float(fields.get("diameter") or 0)
    if not (name and -180 <= lon <= 180 and -90 <= lat <= 90 and math.isfinite(diameter) and diameter >= 0):
        raise ValueError(name)
    places.append([name, fields["code"], lon, lat, round(diameter, 3)])

if len(places) < {"MARS": 2000, "MOON": 9000}[body]:
    raise ValueError(f"Incomplete {body} gazetteer")
data = {
    "source": "IAU WGPSN / USGS, Gazetteer of Planetary Nomenclature",
    "date": date,
    "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
    "places": sorted(places, key=lambda row: (-row[4], row[0])),
}
def write(suffix, catalogue):
    target = Path(__file__).resolve().parents[1] / "public/terrain" / f"{body.lower()}-{suffix}.json"
    target.write_text(json.dumps(catalogue, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(date, target.name, len(catalogue["places"]), target.stat().st_size, "bytes")

satellites = [p for p in data["places"] if p[1] == "SF"]
if satellites:
    write("satellites", {**data, "places": satellites})
    data["places"] = [p for p in data["places"] if p[1] != "SF"]
    data["satellites"] = len(satellites)
write("names", data)
