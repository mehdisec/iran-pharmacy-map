import json
import os
import requests
import osmium

PBF_URL = "https://download.geofabrik.de/asia/iran-latest.osm.pbf"
PBF_PATH = "d:/1/Pharmacy/data/raw/iran-latest.osm.pbf"
OUT_PATH = "d:/1/Pharmacy/data/raw/pbf_pharmacies.json"


class PharmacyHandler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.items = []

    def _is_pharmacy(self, tags):
        return tags.get("amenity") == "pharmacy" or tags.get("healthcare") == "pharmacy"

    def _extract_tags(self, tags):
        return {t.k: t.v for t in tags}

    def node(self, n):
        if self._is_pharmacy(n.tags):
            self.items.append({
                "osm_type": "node",
                "osm_id": n.id,
                "lat": n.location.lat,
                "lon": n.location.lon,
                "tags": self._extract_tags(n.tags),
            })

    def area(self, a):
        if self._is_pharmacy(a.tags):
            # Compute centroid from outer rings
            lats, lons = [], []
            try:
                for ring in a.outer_rings():
                    for node in ring:
                        lats.append(node.lat)
                        lons.append(node.lon)
            except Exception:
                return
            if lats and lons:
                self.items.append({
                    "osm_type": "way" if a.from_way() else "relation",
                    "osm_id": a.orig_id(),
                    "lat": sum(lats) / len(lats),
                    "lon": sum(lons) / len(lons),
                    "tags": self._extract_tags(a.tags),
                })


def download_pbf():
    if os.path.exists(PBF_PATH) and os.path.getsize(PBF_PATH) > 100_000_000:
        print(f"Using existing {PBF_PATH}", flush=True)
        return
    print(f"Downloading {PBF_URL}...", flush=True)
    with requests.get(PBF_URL, stream=True, timeout=300) as r:
        r.raise_for_status()
        total = int(r.headers.get("content-length", 0))
        downloaded = 0
        with open(PBF_PATH, "wb") as f:
            for chunk in r.iter_content(chunk_size=1024 * 1024):
                if chunk:
                    f.write(chunk)
                    downloaded += len(chunk)
                    if total:
                        pct = downloaded * 100 // total
                        if downloaded % (20 * 1024 * 1024) < 1024 * 1024:
                            print(f"  {downloaded // (1024*1024)} MB / {total // (1024*1024)} MB ({pct}%)", flush=True)
    print("Download complete.", flush=True)


def main():
    os.makedirs(os.path.dirname(PBF_PATH), exist_ok=True)
    download_pbf()
    print("Parsing PBF for pharmacies...", flush=True)
    handler = PharmacyHandler()
    handler.apply_file(PBF_PATH, locations=True)
    print(f"Extracted {len(handler.items)} pharmacy elements from PBF.", flush=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(handler.items, f, ensure_ascii=False)
    print(f"Saved to {OUT_PATH}", flush=True)


if __name__ == "__main__":
    main()
